/*
 * Browser tests for the comparison page.
 *
 * The page is served under a path prefix (see serve.mjs), which is how GitHub
 * Pages serves a project site. Run from this folder:
 *
 *   npm install
 *   npx playwright install chromium firefox webkit
 *   npx playwright test                       (all three browser engines)
 *   npx playwright test --project=chromium    (one engine)
 *
 * To use a Chrome or Chromium that is already installed instead of the
 * downloaded one, set PW_CHROME to its executable.
 */
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.TEST_PORT || 4173);      // set TEST_PORT if this port is taken
const BASE = '/pages-subdirectory/';

export default defineConfig({
  testDir: './specs',
  fullyParallel: true,
  workers: 2,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://127.0.0.1:${PORT}${BASE}`,
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',                 // jumps inside the page are instant, so the tests need no waiting
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        launchOptions: process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME, args: ['--no-sandbox'] } : {},
      },
    },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: 'node serve.mjs',
    url: `http://127.0.0.1:${PORT}${BASE}`,
    env: { PORT: String(PORT), BASE },
    reuseExistingServer: false,
    stdout: 'ignore',
  },
});
