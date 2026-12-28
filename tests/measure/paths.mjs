/*
 * How far is it from the first screen to an answer? Operating paths, measured by machine.
 *
 *   node tests/measure/paths.mjs                    start a local server, measure, print a table
 *   node tests/measure/paths.mjs --out FILE.json    also write the full record
 *   node tests/measure/paths.mjs --url https://…/   measure a hosted copy instead
 *
 * For five tasks that a first-time visitor might set herself, the script walks a fixed path through
 * the controls and records, for a desktop with a pointer, a phone with touch, and a desktop with
 * the keyboard alone:
 *
 *   interactions   clicks or taps; for the keyboard, every key press
 *   scrolling      how far outside the window each next target lay, summed over the path, in pixels: the least
 *                  that the page (or the detail sheet) has to be moved, whoever moves it
 *   travel         the distance of the pointer from target to target, in pixels (pointer only)
 *   visible        whether what answers the task lies inside the window at the end, and if not, how far outside
 *   words          the words of the answer itself, and all words inside the window at the end
 *
 * What this is, and what it is not. These are properties of the page: counts and distances that are
 * the same for every visitor. They are NOT observations of people. The two time columns are model
 * estimates, labelled as such:
 *
 *   operating time   keystroke-level model (Card, Moran & Newell 1980, https://doi.org/10.1145/358886.358895):
 *                    per click a mental preparation (1.35 s), pointing (1.1 s) and a click (0.2 s); per key
 *                    press 0.28 s, with one mental preparation per target. The model describes practised,
 *                    error-free operation; a first-time visitor is slower. Scrolling and touch are not
 *                    part of the model, so no time is given for the phone.
 *   reading time     the words of the answer at 238 words per minute, the average for silent reading of
 *                    English non-fiction (Brysbaert 2019, https://doi.org/10.1016/j.jml.2019.104047).
 *
 * Whether a visitor finds the path, understands the answer or misreads it can only be learnt from
 * people; docs/measurements.md holds a protocol for that.
 */
import { writeFileSync } from 'node:fs';
import { chromium, devices } from '@playwright/test';
import { argument, outFile, startServer, ready, round } from './common.mjs';

const KLM = { mental: 1.35, point: 1.1, click: 0.2, key: 0.28 };
const WORDS_PER_MINUTE = 238;

/*
 * A step names what is clicked. `radio: true` marks a choice among radio buttons, which the keyboard
 * reaches with one Tab into the group and arrow keys within it. The goal is what answers the task.
 */
const TASKS = [
  // the studies are named by the headings of their columns or, where the columns stand below one another, by the line under the hypothesis
  { id: 'T1', target: 15, task: 'Identify the hypothesis and the three studies',
    steps: [], goal: ['.lead', ...['drake2005', 'kizuka2014', 'armstrong2027'].map((id) => [`.study-col[data-study="${id}"] h2`, `.hero-studies [data-jump="${id}"]`])] },
  { id: 'T2', target: 30, task: 'Recognize an essential difference in what the studies mean by success',
    steps: [], goal: ['.insight'] },
  { id: 'T2b', target: 30, task: '… and see it study by study',
    steps: [{ click: '#nav a[data-view="compare"]' }], goal: ['#part-h', '#view .compare-grid h3, #view h3'] },
  { id: 'T3', target: 45, task: 'Reach a concrete place in a source',
    steps: [{ click: '#nav a[data-view="compare"]' }, { click: '#view details.refs > summary' }], goal: ['#view details.refs[open] .ref a'] },
  { id: 'T3b', target: 45, task: '… for one evidence record',
    steps: [{ click: '#nav a[data-view="explore"]' }, { click: '.chip[data-test="D-E1"]' }, { click: '#detail details.refs > summary' }], goal: ['#detail details.refs[open] .ref a'] },
  { id: 'T4', target: 60, task: 'Change what counts as evidence and read the consequence',
    steps: [{ click: '.ladder label:has(input[name="success"][value="unsupplied"])', radio: '.ladder input[name="success"][value="unsupplied"]' }],
    goal: ['.ladder-number', '.ladder-reading'] },
  { id: 'T4b', target: 60, task: '… with a second requirement, in the explorer',
    steps: [{ click: '#nav a[data-view="explore"]' },
      { click: '#view label:has(input[name="pressure"][value="controlled"])', radio: '#view input[name="pressure"][value="controlled"]' }],
    // on a narrow screen a bar at the top keeps the count in view while requirements are set
    goal: [['#ex-number', '#ex-bar strong']] },
  { id: 'T5', target: 90, task: 'Trace a statistical result back to the calculation',
    steps: [{ click: '#nav a[data-view="explore"]' }, { click: '.chip[data-test="A-E5"]' }, { click: '#detail details:has(> summary:text("Reporting note")) > summary' },
      { click: '#detail details:has(> summary:text("Reporting note")) details.refs > summary' }],
    goal: ['#detail details:has(> summary:text("Reporting note")) details.refs[open] a[href*="analysis/"]'] },
];

const DEVICES = [
  { id: 'desktop', label: 'Desktop, pointer (1366 × 768)', context: { viewport: { width: 1366, height: 768 } }, input: 'pointer' },
  { id: 'phone', label: 'Phone, touch (390 × 664 viewport, 390 × 844 screen)', context: { ...devices['iPhone 13'], defaultBrowserType: undefined }, input: 'touch' },
  { id: 'keyboard', label: 'Desktop, keyboard only (1366 × 768)', context: { viewport: { width: 1366, height: 768 } }, input: 'keyboard' },
];

/** Where an element is: its centre, and how far it lies outside the window (0 if all of it is inside). */
const position = (page, selector) => page.locator(selector).first().evaluate((element) => {
  const box = element.getBoundingClientRect();
  const outside = box.width === 0 ? null : box.bottom > window.innerHeight ? box.bottom - window.innerHeight : box.top < 0 ? -box.top : 0;
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, outside, inside: outside === 0 };
});
const wordsOf = (text) => (text.trim().match(/\S+/g) || []).length;

/** Press Tab until the focus is on (or inside) the target; returns the number of presses. */
async function tabTo(page, selector, limit = 400) {
  for (let presses = 0; presses <= limit; presses += 1) {
    const there = await page.locator(selector).first().evaluate((element) => element === document.activeElement || element.contains(document.activeElement) || document.activeElement?.contains?.(element) && document.activeElement !== document.body);
    if (there) return presses;
    await page.keyboard.press('Tab');
  }
  throw new Error(`The keyboard did not reach ${selector} within ${limit} presses of Tab.`);
}

async function walk(browser, url, device, task) {
  const context = await browser.newContext({ ...device.context, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(url);
  await ready(page);
  const record = { interactions: 0, keys: 0, targets: 0, scrolling: 0, travel: 0, steps: [] };
  let pointer = { x: page.viewportSize().width / 2, y: page.viewportSize().height / 2 };
  for (const step of task.steps) {
    await page.locator(step.click).first().waitFor({ state: 'visible', timeout: 5000 });
    const start = await position(page, step.click);
    if (device.input === 'keyboard') {
      let presses;
      if (step.query) {
        presses = await tabTo(page, step.click);
        for (const key of step.query) { await page.keyboard.press(key); presses += 1; }
        await page.keyboard.press('Enter');
        presses += 1;
      } else if (step.radio) {                                   // Tab into the group, then arrow keys to the option
        const group = `${step.radio.replace(/\[value="[^"]+"\]/, '')}`;
        presses = await tabTo(page, group);
        for (let moves = 0; !(await page.locator(step.radio).isChecked()); moves += 1) {
          if (moves > 12) throw new Error(`Arrow keys did not reach ${step.radio}.`);
          await page.keyboard.press('ArrowDown');
          presses += 1;
        }
      } else {
        presses = await tabTo(page, step.click);
        await page.keyboard.press('Enter');
        presses += 1;
      }
      record.keys += presses;
      record.interactions += presses;
    } else {
      const target = page.locator(step.click).first();
      await target.scrollIntoViewIfNeeded();
      const at = await position(page, step.click);
      record.travel += Math.hypot(at.x - pointer.x, at.y - pointer.y);
      pointer = at;
      if (device.input === 'touch') await target.tap(); else await target.click();
      record.interactions += 1;
    }
    record.targets += 1;
    await page.waitForTimeout(250);                        // let the view settle; nothing is timed here
    record.steps.push({ target: step.click, outsideWindowBy: Math.round(start.outside), keyPressesSoFar: device.input === 'keyboard' ? record.keys : undefined });
    record.scrolling += start.outside;
  }
  // the goal: is the answer inside the window without further scrolling, and how much is there to read?
  const goals = [];
  for (const entry of task.goal) {                         // an entry is a selector, or alternatives of which the first that is shown counts
    let selector = null;
    for (const candidate of [entry].flat()) {              // one that lies inside the window is preferred
      if (!(await page.locator(candidate).first().isVisible())) continue;
      selector ??= candidate;
      if ((await position(page, candidate)).inside) { selector = candidate; break; }
    }
    if (!selector) throw new Error(`${task.id}, ${device.id}: nothing of ${[entry].flat().join(' / ')} is shown at the end of the path.`);
    goals.push({ selector, ...(await position(page, selector)), text: (await page.locator(selector).first().innerText()).trim() });
  }
  record.goalInsideWindow = goals.every((goal) => goal.inside);
  record.goalOutsideWindowBy = Math.round(Math.max(...goals.map((goal) => goal.outside)));
  record.answerWords = goals.reduce((sum, goal) => sum + wordsOf(goal.text), 0);
  record.answer = goals.map((goal) => goal.text.replace(/\s+/g, ' ').slice(0, 140));
  record.wordsInWindow = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let words = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent.trim();
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      const style = getComputedStyle(node.parentElement);
      if (box.width > 0 && box.bottom > 0 && box.top < window.innerHeight && style.visibility !== 'hidden' && style.display !== 'none') words += (text.match(/\S+/g) || []).length;
    }
    return words;
  });
  record.scrolling = Math.round(record.scrolling);
  record.travel = device.input === 'pointer' ? Math.round(record.travel) : null;
  record.operatingSeconds = device.input === 'pointer' ? round(record.targets * (KLM.mental + KLM.point + KLM.click), 1)
    : device.input === 'keyboard' ? round(record.targets * KLM.mental + record.keys * KLM.key, 1) : null;
  record.readingSeconds = round((record.answerWords / WORDS_PER_MINUTE) * 60, 1);
  await context.close();
  return record;
}

const server = await startServer();
const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME, args: ['--no-sandbox'] } : {});
const results = { schema: 'operating-paths/1.0', measured: new Date().toISOString().slice(0, 10), address: argument('--url') ? server.url : 'local server (tests/serve.mjs)',
  whatThisIs: 'Properties of the page measured by a script. No person took part. operatingSeconds and readingSeconds are model estimates (see the head of tests/measure/paths.mjs).',
  model: { keystrokeLevel: KLM, wordsPerMinute: WORDS_PER_MINUTE }, devices: DEVICES.map(({ id, label }) => ({ id, label })), tasks: [] };
try {
  for (const task of TASKS) {
    const row = { id: task.id, task: task.task, targetSeconds: task.target, steps: task.steps.map((step) => step.click), goal: task.goal, byDevice: {} };
    for (const device of DEVICES) row.byDevice[device.id] = await walk(browser, server.url, device, task);
    results.tasks.push(row);
    // Compare the unassisted route with a separate task where the visitor knows the prediction ID.
    const knownId = { T3b: 'd-e1', T5: 'a-e5' }[task.id];
    if (knownId) {
      const steps = task.steps.map((step, index) => index === 1 ? { click: '#prediction-search', query: knownId } : step);
      row.knownId = { query: knownId, keyboard: await walk(browser, server.url, DEVICES.find((d) => d.id === 'keyboard'), { ...task, steps }) };
    }
  }
} finally {
  await browser.close();
  server.stop();
}

const file = outFile('paths.json');
writeFileSync(file, `${JSON.stringify(results, null, 1)}\n`);
const cell = (value) => (value === null || value === undefined ? '–' : String(value));
console.log('| Task | Target | Device | Interactions | Scrolling (px) | Pointer travel (px) | Answer inside the window | Words of the answer | Operating time, model (s) | Reading time, model (s) |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
for (const task of results.tasks) {
  for (const device of DEVICES) {
    const r = task.byDevice[device.id];
    console.log(`| ${task.id} ${task.task} | ${task.targetSeconds} s | ${device.id} | ${r.interactions} | ${r.scrolling} | ${cell(r.travel)} | ${r.goalInsideWindow ? 'yes' : `no, ${r.goalOutsideWindowBy} px outside`} | ${r.answerWords} | ${cell(r.operatingSeconds)} | ${r.readingSeconds} |`);
  }
}
console.log(`\nFull record: ${file}`);
