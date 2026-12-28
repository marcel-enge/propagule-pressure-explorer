/*
 * How much is loaded, how fast does the page answer, and does it hold its memory? Measured in Chromium.
 *
 *   node tests/measure/performance.mjs                    start a local server, measure, print tables (about 4 minutes)
 *   node tests/measure/performance.mjs --out FILE.json    also write the full record
 *   node tests/measure/performance.mjs --runs 3           fewer repetitions per condition (default 5)
 *
 *   --port N reserves N for plain responses and N + 1 for gzip.
 *
 * What is measured
 *   transfer     requests and bytes for the first screen, and what each further view adds; once as the files are,
 *                once compressed with gzip, as static hosts send text
 *   loading      for three conditions of network and processor: when the first content is painted, when the
 *                application has drawn its view, and how long the first interaction takes to answer
 *   answering    how long a change of requirements takes in the explorer, over all options
 *   states       how long the heavier states take to appear when called from within the page
 *   memory       the JavaScript heap and the number of nodes after a forced garbage collection, before and after
 *                many changes of view
 *
 * The conditions of network and processor are set through the DevTools protocol and stated with every result. They
 * are named after what they resemble and are not the presets of any tool:
 *
 *   unthrottled             the local server on the same machine
 *   mobile-like             1.6 Mbit/s down, 0.75 Mbit/s up, 150 ms added per request, processor slowed 4 times
 *   slow mobile-like        0.4 Mbit/s down and up, 400 ms added per request, processor slowed 6 times
 *
 * Numbers depend on the machine. The stored record (docs/measurements/performance.json) names the machine it was
 * made on; compare your own run with it in order of magnitude, not to the millisecond. The hosted copy was not
 * measured: what a content delivery network adds or saves is not in these numbers.
 */
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { chromium } from '@playwright/test';
import { argument, outFile, startServer, ready, median, round } from './common.mjs';

const RUNS = Number(argument('--runs', '5'));
const CONDITIONS = [
  { id: 'unthrottled', label: 'Unthrottled (local server)', network: null, cpu: 1 },
  { id: 'mobile-like', label: '1.6 Mbit/s down, 0.75 up, 150 ms per request, processor 4× slower', network: { down: 1.6e6 / 8, up: 0.75e6 / 8, latency: 150 }, cpu: 4 },
  { id: 'slow-mobile-like', label: '0.4 Mbit/s down and up, 400 ms per request, processor 6× slower', network: { down: 0.4e6 / 8, up: 0.4e6 / 8, latency: 400 }, cpu: 6 },
];
const VIEWS = ['explore', 'compare', 'numbers', 'method'];
// states that load a further module or further data, with the element that shows that they are drawn
const STATES = [
  { id: 'explorer, all settings examined', hash: '#view=explore&success=selfsustaining&more=all', wait: '#all-list' },
  { id: 'comparison, lens with a small model', hash: '#view=compare&part=Q&lens=constant&model=sameTotal', wait: '.lens' },
  { id: 'numbers, rank correlation examined', hash: '#view=numbers&figure=design&more=kendall', wait: '#deep-kendall-body' },
  { id: 'numbers, ranking of rates examined', hash: '#view=numbers&figure=rates&more=ranking', wait: '#deep-ranking-body' },
  { id: 'numbers, the 90 pools', hash: '#view=numbers&figure=pools', wait: '#view svg' },
  { id: 'method, with the table of all settings', hash: '#view=method', wait: '#base-matrix' },
  { id: 'detail sheet of a result', hash: '#view=explore&result=A-E5.1', wait: '#detail #trace-table' },
];

const summary = (values, digits = 0) => ({ median: round(median(values), digits), min: round(Math.min(...values), digits), max: round(Math.max(...values), digits), runs: values.length });

/** A fresh page with the cache off, the throttling of a condition, and a record of every response. */
async function freshPage(browser, condition) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await client.send('Network.enable');
  await client.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (condition?.network) await client.send('Network.emulateNetworkConditions', { offline: false, downloadThroughput: condition.network.down, uploadThroughput: condition.network.up, latency: condition.network.latency });
  if (condition && condition.cpu > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: condition.cpu });
  const requests = new Map();
  client.on('Network.responseReceived', ({ requestId, response, type }) => requests.set(requestId, { url: response.url, type, wire: 0, body: 0 }));
  client.on('Network.dataReceived', ({ requestId, dataLength }) => { const entry = requests.get(requestId); if (entry) entry.body += dataLength; });
  client.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => { const entry = requests.get(requestId); if (entry) entry.wire = encodedDataLength; });
  // inside the page: when did the application finish drawing its first view?
  await page.addInitScript(() => {
    window.__drawn = null;
    const watch = () => {
      const app = document.getElementById('app');
      if (!app) return requestAnimationFrame(watch);
      const done = () => { if (window.__drawn === null && !app.hasAttribute('aria-busy') && document.getElementById('view-h')) window.__drawn = performance.now(); };
      new MutationObserver(done).observe(app, { attributes: true, childList: true, subtree: true });
      return done();
    };
    watch();
  });
  return { context, page, client, requests };
}

const totals = (requests) => {
  const list = [...requests.values()];
  const kind = (entry) => (/\.m?js(\?|$)/.test(entry.url) ? 'scripts' : /\.json(\?|$)/.test(entry.url) ? 'data' : /\.css(\?|$)/.test(entry.url) ? 'styles' : /\.woff2(\?|$)/.test(entry.url) ? 'fonts' : /\/$|\.html(\?|$)/.test(entry.url) ? 'document' : 'other');
  const byKind = {};
  for (const entry of list) {
    const row = byKind[kind(entry)] ??= { requests: 0, wireBytes: 0, bytes: 0 };
    row.requests += 1; row.wireBytes += entry.wire; row.bytes += entry.body;
  }
  return { requests: list.length, wireBytes: list.reduce((sum, entry) => sum + entry.wire, 0), bytes: list.reduce((sum, entry) => sum + entry.body, 0), byKind,
    files: list.map((entry) => ({ file: entry.url.replace(/^.*\/pages-subdirectory\//, '') || 'index.html', wireBytes: entry.wire, bytes: entry.body })) };
};

async function transfer(browser, url) {
  const { context, page, requests } = await freshPage(browser, null);
  await page.goto(url);
  await ready(page);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
  const first = totals(requests);
  const added = {};
  for (const view of VIEWS) {
    const before = new Set(requests.keys());
    await page.locator(`#nav a[data-view="${view}"]`).click();
    await page.locator(`#view[data-view="${view}"]`).waitFor();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    const fresh = new Map([...requests].filter(([id]) => !before.has(id)));
    added[view] = totals(fresh);
  }
  const everything = totals(requests);
  await context.close();
  return { firstScreen: first, addedByView: added, afterAllViews: { requests: everything.requests, wireBytes: everything.wireBytes, bytes: everything.bytes } };
}

async function loading(browser, url, condition) {
  const rows = { firstContentfulPaint: [], viewDrawn: [], loadEvent: [], firstInteraction: [] };
  for (let run = 0; run < RUNS; run += 1) {
    const { context, page } = await freshPage(browser, condition);
    await page.goto(url, { timeout: 120_000 });
    await page.waitForFunction(() => window.__drawn !== null, null, { timeout: 120_000 });
    await page.waitForLoadState('load', { timeout: 120_000 });
    // Chromium can deliver paint entries after the load event. Use the recorded timestamp.
    await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0 &&
      performance.getEntriesByType('navigation')[0]?.loadEventEnd > 0, null, { timeout: 120_000 });
    const timing = await page.evaluate(() => ({
      paint: performance.getEntriesByName('first-contentful-paint')[0].startTime,
      drawn: window.__drawn,
      load: performance.getEntriesByType('navigation')[0].loadEventEnd,
    }));
    // the first interaction: choose another meaning of success; from the click to the first frame that shows the new count
    const interaction = await page.evaluate(() => new Promise((resolve) => {
      const input = document.querySelector('.ladder input[name="success"][value="unsupplied"]');
      const before = document.querySelector('.ladder-number strong').textContent;
      const start = performance.now();
      input.click();
      const check = () => (document.querySelector('.ladder-number strong').textContent !== before ? requestAnimationFrame(() => resolve(performance.now() - start)) : requestAnimationFrame(check));
      check();
    }));
    rows.firstContentfulPaint.push(timing.paint);
    rows.viewDrawn.push(timing.drawn);
    rows.loadEvent.push(timing.load);
    rows.firstInteraction.push(interaction);
    await context.close();
  }
  return Object.fromEntries(Object.entries(rows).map(([name, values]) => [name, summary(values)]));
}

async function answering(browser, url, condition) {
  const { context, page } = await freshPage(browser, condition);
  await page.goto(`${url}#view=explore`);
  await ready(page);
  await page.waitForLoadState('networkidle');
  const times = await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const out = [];
    const names = ['tested', 'pressure', 'identification', 'success'];
    for (let round = 0; round < 3; round += 1) {
      for (const name of names) {
        const values = [...document.querySelectorAll(`#view input[name="${name}"]`)].map((input) => input.value);
        for (const value of [...values.slice(1), values[0]]) {            // every option, then back to the first
          const start = performance.now();
          document.querySelector(`#view input[name="${name}"][value="${value}"]`).click();
          const handled = performance.now() - start;
          await frame();
          out.push({ name, value, handled, shown: performance.now() - start });
        }
      }
    }
    return out;
  });
  await context.close();
  return { changes: times.length, handled: summary(times.map((row) => row.handled), 1), untilShown: summary(times.map((row) => row.shown), 1),
    slowest: times.reduce((worst, row) => (row.handled > worst.handled ? row : worst)) };
}

async function states(browser, url, condition) {
  const { context, page } = await freshPage(browser, condition);
  await page.goto(url);
  await ready(page);
  await page.waitForLoadState('networkidle');
  const out = {};
  for (const state of STATES) {
    // first call: includes loading the module or data that the state needs; second call: everything is there
    const timesOf = [];
    for (const which of ['first', 'again']) {
      await page.evaluate(() => { window.location.hash = '#view=overview'; });
      await page.locator('#view[data-view="overview"]').waitFor();
      await page.locator('#detail[open]').waitFor({ state: 'detached' });
      // Allow the previous hashchange and any queued close event to finish before starting the timer.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const start = Date.now();
      await page.evaluate((hash) => { window.location.hash = hash; }, state.hash);
      await page.locator(state.wait).first().waitFor({ timeout: 120_000 });
      timesOf.push([which, Date.now() - start]);
    }
    out[state.id] = Object.fromEntries(timesOf);
  }
  await context.close();
  return out;
}

async function memory(browser, url) {
  const { context, page, client } = await freshPage(browser, null);
  await client.send('Performance.enable');
  await client.send('HeapProfiler.enable');
  await page.goto(url);
  await ready(page);
  const cycle = async () => {
    for (const view of [...VIEWS, 'overview']) {
      await page.evaluate((name) => { window.location.hash = `#view=${name}`; }, view);
      await page.locator(`#view[data-view="${view}"]`).waitFor();
    }
    await page.evaluate(() => { window.location.hash = '#view=explore&test=A-E9'; });
    await page.locator('#detail #trace-table').waitFor();
    await page.keyboard.press('Escape');
    await page.evaluate(() => { window.location.hash = '#view=overview'; });
    await page.locator('#view[data-view="overview"]').waitFor();
  };
  const measure = async () => {
    await client.send('HeapProfiler.collectGarbage');
    await client.send('HeapProfiler.collectGarbage');
    const { metrics } = await client.send('Performance.getMetrics');
    const value = (name) => metrics.find((metric) => metric.name === name).value;
    return { heapBytes: value('JSHeapUsedSize'), nodes: value('Nodes'), listeners: value('JSEventListeners') };
  };
  for (let warm = 0; warm < 5; warm += 1) await cycle();          // every module and every file is loaded after this
  const before = await measure();
  const CYCLES = 50;
  for (let turn = 0; turn < CYCLES; turn += 1) await cycle();
  const after = await measure();
  await context.close();
  return { cycles: CYCLES, changesOfViewPerCycle: 7, afterWarmUp: before, afterCycles: after,
    growthPerCycle: { heapBytes: round((after.heapBytes - before.heapBytes) / CYCLES), nodes: round((after.nodes - before.nodes) / CYCLES, 2), listeners: round((after.listeners - before.listeners) / CYCLES, 2) } };
}

if (argument('--url')) throw new Error('Use two local servers for the compression comparison. Use paths.mjs for a hosted copy.');
const plain = await startServer();
const zipped = await startServer({ gzip: true }).catch(error => { plain.stop(); throw error; });
const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME, args: ['--no-sandbox'] } : {}).catch(error => { plain.stop(); zipped.stop(); throw error; });
const results = { schema: 'performance-measurements/1.0', measured: new Date().toISOString().slice(0, 10),
  machine: { processors: cpus().length, model: cpus()[0]?.model ?? 'unknown', platform: process.platform, node: process.version, browser: `Chromium ${browser.version()} (headless)` },
  window: '1366 × 768', runsPerCondition: RUNS, conditions: CONDITIONS.map(({ id, label }) => ({ id, label })),
  note: 'Measured against a local server. Times are medians of the runs, in milliseconds, with the smallest and the largest. They depend on the machine.' };
try {
  results.transfer = { asStored: await transfer(browser, plain.url), gzip: await transfer(browser, zipped.url) };
  const first = results.transfer.asStored.firstScreen;
  const compressed = results.transfer.gzip.firstScreen;
  if (first.bytes !== compressed.bytes || first.requests !== compressed.requests || compressed.wireBytes >= first.wireBytes) {
    throw new Error('The transfer comparison did not deliver the same application with a smaller gzip transfer.');
  }
  results.loading = {};
  for (const condition of CONDITIONS) results.loading[condition.id] = await loading(browser, zipped.url, condition);
  results.answering = { unthrottled: await answering(browser, zipped.url, CONDITIONS[0]), 'processor 4× slower': await answering(browser, zipped.url, { network: null, cpu: 4 }) };
  results.states = { unthrottled: await states(browser, zipped.url, CONDITIONS[0]), 'mobile-like': await states(browser, zipped.url, CONDITIONS[1]) };
  results.memory = await memory(browser, zipped.url);
} finally {
  await browser.close();
  plain.stop();
  zipped.stop();
}

const file = outFile('performance.json');
writeFileSync(file, `${JSON.stringify(results, null, 1)}\n`);
const kb = (bytes) => `${round(bytes / 1000, 0)} kB`;
const ms = (entry) => `${entry.median} (${entry.min} to ${entry.max})`;
console.log(`Machine: ${results.machine.processors} processors (${results.machine.model}), ${results.machine.browser}; ${RUNS} runs per condition.\n`);
console.log('| What is loaded | Requests | As stored | With gzip |');
console.log('|---|---|---|---|');
const t = results.transfer;
console.log(`| First screen | ${t.gzip.firstScreen.requests} | ${kb(t.asStored.firstScreen.wireBytes)} | ${kb(t.gzip.firstScreen.wireBytes)} |`);
for (const view of VIEWS) console.log(`| added by ‘${view}’ | ${t.gzip.addedByView[view].requests} | ${kb(t.asStored.addedByView[view].wireBytes)} | ${kb(t.gzip.addedByView[view].wireBytes)} |`);
console.log(`| After all five views | ${t.gzip.afterAllViews.requests} | ${kb(t.asStored.afterAllViews.wireBytes)} | ${kb(t.gzip.afterAllViews.wireBytes)} |`);
console.log('\n| Condition | First content painted (ms) | View drawn by the application (ms) | First interaction answered (ms) |');
console.log('|---|---|---|---|');
for (const condition of CONDITIONS) { const row = results.loading[condition.id]; console.log(`| ${condition.label} | ${ms(row.firstContentfulPaint)} | ${ms(row.viewDrawn)} | ${ms(row.firstInteraction)} |`); }
console.log('\n| Changing a requirement in the explorer | Changes | Handled (ms) | Until shown (ms) |');
console.log('|---|---|---|---|');
for (const [name, row] of Object.entries(results.answering)) console.log(`| ${name} | ${row.changes} | ${ms(row.handled)} | ${ms(row.untilShown)} |`);
console.log('\n| State | Unthrottled: first call / again (ms) | Mobile-like: first call / again (ms) |');
console.log('|---|---|---|');
for (const state of STATES) console.log(`| ${state.id} | ${results.states.unthrottled[state.id].first} / ${results.states.unthrottled[state.id].again} | ${results.states['mobile-like'][state.id].first} / ${results.states['mobile-like'][state.id].again} |`);
const m = results.memory;
console.log(`\nMemory after ${m.cycles} cycles of ${m.changesOfViewPerCycle} changes of view: heap ${kb(m.afterWarmUp.heapBytes)} -> ${kb(m.afterCycles.heapBytes)} (${m.growthPerCycle.heapBytes} bytes per cycle); nodes ${m.afterWarmUp.nodes} -> ${m.afterCycles.nodes}; listeners ${m.afterWarmUp.listeners} -> ${m.afterCycles.listeners}.`);
console.log(`\nFull record: ${file}`);
