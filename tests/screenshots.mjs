/*
 * Recreate the screenshots in docs/screenshots/ from the current state of the application.
 *
 *   cd tests
 *   npm ci && npx playwright install chromium
 *   node screenshots.mjs NEW_OUTPUT_DIRECTORY [--check]
 *
 * The script starts the local server itself (serve.mjs, on a port of its own)
 * and stops it again. Set PW_CHROME to use an installed Chrome or Chromium.
 */
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const PORT = 4174;
const BASE = `http://127.0.0.1:${PORT}/pages-subdirectory/`;
const EXPECTED = fileURLToPath(new URL('../docs/screenshots/', import.meta.url));
const [destination, flag, ...rest] = process.argv.slice(2);
if (!destination || destination.startsWith('--') || (flag && flag !== '--check') || rest.length) {
  throw new Error('Use a new output directory, optionally followed by --check.');
}
const OUT = destination + '/';

// Rebuild on the same platform. The inventory alone cannot reveal an outdated view.
async function compareCaptures() {
  const names = async (directory) => (await readdir(directory)).filter((name) => name.endsWith('.png'));
  const current = new Set(await names(OUT));
  const saved = new Set(await names(EXPECTED));
  const differences = [];
  for (const name of new Set([...current, ...saved])) {
    if (!current.has(name) || !saved.has(name) ||
        !(await readFile(OUT + name)).equals(await readFile(EXPECTED + name))) differences.push(name);
  }
  if (!current.size || differences.length) {
    throw new Error('Review capture differences on the reference platform: ' + differences.sort().join(', '));
  }
  console.log(`All ${current.size} captured images match the stored PNG files.`);
}

const server = spawn(process.execPath, [fileURLToPath(new URL('./serve.mjs', import.meta.url))], {
  env: { ...process.env, PORT: String(PORT), BASE: '/pages-subdirectory/' },
  stdio: 'ignore',
});

async function serverReady() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch { /* not listening yet */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('The local server did not start.');
}

try {
  await serverReady();
  await mkdir(OUT, { recursive: false });
  const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME, args: ['--no-sandbox'] } : {});

  async function capture(name, { width, height, hash = '', prepare = async () => {} }) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(BASE + hash, { waitUntil: 'networkidle' });
    await page.locator('#app:not([aria-busy])').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await prepare(page);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({ path: `${OUT}${name}.png` });
    await context.close();
    console.log(`Captured ${name}.png`);
  }

  const to = (selector) => (page) => page.evaluate((target) => document.querySelector(target).scrollIntoView({ block: 'start' }), selector);
  const laptop = { width: 1366, height: 768 };
  const tall = { width: 1366, height: 900 };
  const phone = { width: 390, height: 844 };

  await capture('01-overview', { ...laptop });
  await capture('02-explorer', { ...tall, hash: '#view=explore' });
  await capture('03-explorer-strictest-requirements', { ...tall, height: 962, hash: '#view=explore&tested=tested&pressure=controlled&identification=separable&success=unsupplied' });   // what 'Strictest of each' sets
  await capture('04-one-prediction', { width: 1366, height: 1500, hash: '#view=explore&test=A-E5' });
  await capture('05-numbers-pools', { width: 1366, height: 1150, hash: '#view=numbers&figure=pools&pool=182', prepare: to('.figure') });
  await capture('06-numbers-rate-result', { ...tall, hash: '#view=numbers&figure=rates', prepare: to('.figure') });
  await capture('07-compare-operationalization', { ...laptop, hash: '#view=compare&part=O' });
  await capture('08-compare-differences', { ...tall, height: 1146, hash: '#view=compare&part=X' });
  await capture('09-method-rule', { ...tall, height: 834, hash: '#view=method&section=rule', prepare: async (page) => {
    await page.locator('#sec-rule .support-example > summary').click();
    await to('#sec-rule-h')(page);
  } });
  await capture('10-phone-overview', { ...phone });
  await capture('11-phone-explorer', { ...phone, height: 804, hash: '#view=explore&identification=separable', prepare: async (page) => {
    await to('#ex-summary')(page);
    // Keep the summary just below the fixed count, without a clipped row of buttons.
    await page.evaluate(() => {
      const top = document.getElementById('ex-summary').getBoundingClientRect().top;
      const bottom = document.getElementById('ex-bar').getBoundingClientRect().bottom;
      window.scrollBy(0, top - bottom - 16);
    });
  } });
  await capture('12-phone-pools', { ...phone, hash: '#view=numbers&figure=pools&pool=25', prepare: to('.pool-area') });

  await capture('13-contrast', { ...tall, hash: '#view=compare&part=Q&lens=constant&model=sameTotal', prepare: to('.lens') });
  await capture('14-flood', { ...tall, height: 995, hash: '#view=numbers&figure=pools', prepare: async (page) => {
    await page.locator('.boundary summary').click();
    const note = page.locator('.figure-note').filter({ hasText: 'Six small examples' });
    await note.evaluate((node) => {
      const bottom = document.querySelector('.top').getBoundingClientRect().bottom;
      window.scrollBy(0, node.getBoundingClientRect().top - bottom - 14);
    });
  } });
  await browser.close();
  if (flag === '--check') await compareCaptures();
} finally {
  server.kill();
}
