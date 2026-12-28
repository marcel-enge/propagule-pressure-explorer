// A fourth study that the page was not written for. The browser is given the evidence file with an invented
// study added (tests/fourth-study/synthetic.mjs: test material, not a publication), and every view has to take it:
// four studies side by side, outcomes and properties that none of the three real studies has, months instead of
// days. The levels below the page are tested in tests/unit/fourth-study.test.mjs.
//
// The published application shows the three real studies only. What this file establishes is how much of the page
// follows from the data, and that nothing in it assumes the number three.
import * as rules from '../../assets/js/rules.js';
import { addSyntheticStudy, SYNTHETIC, EXPECTED } from '../fourth-study/synthetic.mjs';
import { test, expect, openApp, sheet, data, conclusions, read, explorerState, scrollsSideways, openAllDetails, outcomes, VIEWS } from './helpers.mjs';

const more = addSyntheticStudy({ evidence: data, conclusions, deeper: read('data/deeper.json') });
const evidence = more.evidence;
const standard = rules.evaluate(evidence, rules.defaultChoice(evidence));

/** Let the page load the extended evidence file in place of the real one, from the next opening on. */
async function serve(page) {
  await page.route('**/data/evidence.json', (route) => route.fulfill({ json: evidence }));
  await page.goto('about:blank');
}

test.beforeEach(async ({ page }) => { await serve(page); });

test('overview: four studies side by side, the invented one with its own counts', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.study-col[data-study]')).toHaveCount(4);
  const column = page.locator(`.study-col[data-study="${SYNTHETIC}"]`);
  await expect(column).toContainText('Synthetic test study');
  await expect(column.locator('.study-count-text')).toHaveText('4 evidence records');
  // No short finding was supplied for this study. Its complete explanation stays readable.
  await expect(column.locator('.study-toggle')).toHaveCount(0);
  await expect(column.locator('.study-evidence')).toBeVisible();
  await expect(column.locator('.study-evidence')).toHaveText(evidence.studies.find(s => s.id === SYNTHETIC).cardEvidence);
});

test('explorer: 52 results, and outcomes that no real study has are drawn and counted', async ({ page }) => {
  await openApp(page, '#view=explore');
  const state = await explorerState(page);
  expect(state.number).toBe('52');
  // set by hand in tests/fourth-study/synthetic.mjs: one tested result against its prediction, one untested one
  expect(state.chips['S-E2']).toEqual({ kept: true, shapes: ['contradicts'] });
  expect(state.chips['S-E3']).toEqual({ kept: true, shapes: ['counter'] });
  expect(state.chips['S-E1'].shapes).toEqual([EXPECTED['S-E1.1']]);
  expect(state.chips['S-E4'].shapes).toEqual([EXPECTED['S-E4.1']]);
  // the tally names every outcome that occurs, in the order of the file
  expect(state.tally).toEqual(evidence.outcomes.map((outcome) => standard.tally[outcome.id]).filter((count) => count > 0));
});

test('requirements: a self-sustaining population leaves the invented results; the strictest of each leaves one, against its prediction', async ({ page }) => {
  await openApp(page, '#view=explore&success=selfsustaining');
  expect((await explorerState(page)).number).toBe('4');
  await expect(page.locator('#ex-why')).toHaveCount(0);          // something remains, so no explanation of an empty result
  await openApp(page, '#view=explore&tested=tested&pressure=controlled&identification=separable&success=selfsustaining');
  const state = await explorerState(page);
  expect(state.number).toBe('1');
  expect(state.chips['S-E2']).toEqual({ kept: true, shapes: ['contradicts'] });
  // counted arrivals: 'measured or controlled' and 'controlled only' differ for the first time, so neither is idle
  await openApp(page, '#view=explore&pressure=controlled');
  await expect(page.locator('#idle-note')).toHaveCount(0);
});

test('the details of an invented result: its outcome, and authors who read it as evidence against', async ({ page }) => {
  await openApp(page, '#view=explore&result=S-E2.1');
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).toContainText(outcomes.contradicts.label);
  await expect(sheet(page)).toContainText('Read as evidence against');
  await expect(sheet(page)).toContainText('Synthetic test study');
});

test('compare: four columns under every part of the framework', async ({ page }) => {
  for (const part of ['H', 'O', 'C', 'E']) {
    await openApp(page, `#view=compare&part=${part}`);
    await expect(page.locator('.part > .cols > .col')).toHaveCount(4);
    await expect(page.locator('.part > .cols > .col').nth(3)).toContainText('Synthetic test study');
  }
});

test('texts of the page count the studies; none of them says three', async ({ page }) => {
  await openApp(page, '#view=method');
  await expect(page.locator('#units-table caption')).toContainText('One hypothesis, four independent data sets');
  // by hand: three of the four studies have a result that a test supports (not the pond survey); the invented study has no result that is not clear
  await expect(page.locator('#units-note')).toContainText('At the level of studies, 3 of the 4 have at least one result that a test supports, and 3 have at least one that is not clear.');
  await openApp(page, '#view=overview');
  await expect(page.locator('section.trio')).toHaveAttribute('aria-label', 'The four studies');
  await openApp(page, '#view=compare&part=Q');
  await expect(page.locator('.model-tab-label').last()).toHaveText('All four studies');
});

for (const [name, size] of [['a laptop', { width: 1366, height: 768 }], ['a phone', { width: 390, height: 844 }]]) {
  test(`every view opens with four studies on ${name}, with everything unfolded, and nothing scrolls sideways`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const view of VIEWS) {
      await openApp(page, `#view=${view}`);
      await openAllDetails(page);
      expect(await scrollsSideways(page), view).toBe(false);
    }
  });
}

test('the invented study has its own outcome, even when two analyses use it', async ({ page }) => {
  await openApp(page, '#view=compare&part=O');
  await expect(page.locator('.measure-summary')).toHaveCount(4);
  const added = page.locator('.measure-summary').nth(3);
  await expect(added).toContainText('Synthetic test study');
  await expect(added.locator('.outcome-overview h4')).toHaveText('Invasion success · 1 outcome');
  await expect(page.locator('.measure-view .col').nth(3).locator('.success-meaning')).toHaveCount(0);
  await expect(added.locator('.to-outcome')).toHaveCount(1);
  await added.locator('.to-outcome').click();
  await expect(page.locator('#statement-S-O3')).toBeFocused();
  await expect(page.locator('#statement-S-O3')).toContainText('invented');
});

test('the named comparison of two studies keeps the invented study separate', async ({ page }) => {
  await openApp(page, '#view=compare&part=X');
  const article = page.locator('#contrast-X-M1');
  await expect(article.locator('.contrast-cols > p[data-study]')).toHaveCount(4);
  await expect(article.locator('.contrast-cols > p[data-study="' + SYNTHETIC + '"]')).toContainText('Invented');
  await expect(page.locator('.difference-example')).toHaveCount(1);
  await expect(page.locator('.difference-example')).not.toContainText('Invented');
});

test('evidence filter recomputes the totals for a synthetic fourth study', async ({ page }) => {
  await openApp(page, '#view=compare&part=E&evidenceFilter=tested');
  await expect(page.locator('.tested-column')).toHaveCount(4);
  const extra = page.locator(`.tested-column[data-study="${SYNTHETIC}"]`);
  await expect(extra.locator('.test-kept [data-record]')).toHaveCount(3);
  await expect(extra.locator('.test-omitted [data-record]')).toHaveCount(1);
  await expect(extra.locator('.test-count')).toHaveText('3 of 4 records meet this filter');
  await expect(page.getByRole('radio', { name: 'Only statistically tested (28)' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'All evidence records (52)' })).toHaveCount(1);
});
