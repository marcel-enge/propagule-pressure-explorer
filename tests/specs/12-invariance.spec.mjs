// Metamorphic tests on the page itself: the browser is given transformed copies of the data files, and what it
// shows is compared with what must follow for scientific reasons (docs/invariants.md). The transformations are
// those of tests/metamorphic/transforms.mjs; the levels below the page are tested in tests/unit/metamorphic.test.mjs.
import * as rules from '../../assets/js/rules.js';
import * as T from '../metamorphic/transforms.mjs';
import { test, expect, openApp, finishVisit, choose, sheet, data, conclusions, read, explorerState, stateInAddress, TOTAL } from './helpers.mjs';

const base = { evidence: data, conclusions, deeper: read('data/deeper.json') };

/** Let the page load a transformed copy in place of the three data files, from the next opening on. */
async function serve(page, bundle) {
  // Complete the original visit before replacing its data and opening a blank page.
  if (page.url() !== 'about:blank') await finishVisit(page);
  await page.route('**/data/evidence.json', (route) => route.fulfill({ json: bundle.evidence }));
  await page.route('**/data/conclusions.json', (route) => route.fulfill({ json: bundle.conclusions }));
  await page.route('**/data/deeper.json', (route) => route.fulfill({ json: bundle.deeper }));
  // a page that is already open would keep the data it has: a change of the address after '#' loads nothing
  await page.goto('about:blank');
}

/** What the explorer shows, in a form that does not depend on the order of the records. */
async function shown(page, hash, name = (id) => id) {
  await openApp(page, hash);
  const state = await explorerState(page);
  return {
    number: state.number, count: state.count, tally: state.tally,
    chips: Object.fromEntries(Object.entries(state.chips).map(([id, chip]) => [name(id), { kept: chip.kept, shapes: [...chip.shapes].sort() }]).sort(([a], [b]) => a.localeCompare(b))),
    readings: [...state.readings].sort(), near: state.near.map(name).sort(),
  };
}

const SETTINGS = [
  '#view=explore',
  '#view=explore&tested=tested',
  '#view=explore&identification=separable&success=unsupplied',
  '#view=explore&pressure=controlled&rule=direction&reporting=table',
  '#view=explore&tested=tested&pressure=known&identification=assigned&success=unsupplied&rule=planned',
];

let baseline = null;
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  baseline = {};
  for (const hash of SETTINGS) baseline[hash] = await shown(page, hash);
  await page.close();
});

for (const [name, transform] of [
  ['1 days to weeks', (bundle) => T.toWeeks(bundle)],
  ['2 per cent to shares', (bundle) => T.toShares(bundle)],
  ['4 the reference group reversed', (bundle) => T.reverseReference(bundle)],
  ['5 a yes-or-no outcome coded the other way round', (bundle) => T.reverseOutcome(bundle)],
  ['6 another order of the records', (bundle) => T.reorder(bundle, 2)],
]) {
  test(`${name}: the explorer shows the same counts, outcomes and texts`, async ({ page }) => {
    await serve(page, transform(base));
    for (const hash of SETTINGS) expect(await shown(page, hash), hash).toEqual(baseline[hash]);
  });
}

test('4 the reference group reversed: the sheet of a result shows both directions reversed, and the same outcome', async ({ page }) => {
  await openApp(page, '#view=explore&result=A-E6.1');
  const before = await sheet(page).locator('.finding.is-target').getAttribute('data-outcome');
  await expect(sheet(page)).toContainText('Expected');
  await serve(page, T.reverseReference(base));
  await openApp(page, '#view=explore&result=A-E6.1');
  const target = sheet(page).locator('.finding.is-target');
  await expect(target).toHaveAttribute('data-outcome', before);
  // set by hand: the article's Table 1 has a negative coefficient for fragments per event where the hypothesis expects a positive one; reversed, it is the other way round
  const values = rules.valuesOf(...(() => { const bundle = T.reverseReference(base); const prediction = bundle.evidence.predictions.find((entry) => entry.id === 'A-E6'); return [prediction, prediction.findings[0]]; })());
  expect([values.expected, values.observed, values.agreement]).toEqual(['negative', 'positive', 'opposes']);
});

test('7 identifiers renamed: the same explorer under the new names, and addresses with the new names work', async ({ page }) => {
  const kinds = ['prediction', 'finding'];                      // the views of single figures name their notes, so statements keep their names here
  const name = (id) => T.renamed(id, kinds);
  await serve(page, T.rename(base, kinds));
  for (const hash of SETTINGS) {
    const expected = baseline[hash];
    expect(await shown(page, hash), hash).toEqual({ ...expected,
      chips: Object.fromEntries(Object.entries(expected.chips).map(([id, chip]) => [name(id), chip]).sort(([a], [b]) => a.localeCompare(b))), near: expected.near.map(name).sort() });
  }
  await openApp(page, `#view=explore&identification=separable&success=unsupplied&why=${name('A-E9')}`);
  await expect(page.locator('#ex-why')).toHaveAttribute('data-why', name('A-E9'));
  await expect(page.locator('#ex-why .why-then')).toContainText(`this prediction through ${name('A-E9.1')}`);
  await openApp(page, `#view=explore&result=${name('A-E9.1')}`);
  await expect(sheet(page).locator('.finding.is-target')).toBeVisible();
  expect((await stateInAddress(page)).result).toBe(name('A-E9.1'));
  // the old name is no longer a result: the address is repaired, nothing breaks
  await openApp(page, '#view=explore&result=A-E9.1');
  expect((await stateInAddress(page)).result).toBeUndefined();
});

test('8 a result entered twice: one more evidence record, the same predictions, hypotheses and studies', async ({ page }) => {
  const units = ['prediction', 'hypothesis', 'study'];
  const before = {};
  for (const unit of units) { await openApp(page, `#view=explore&unit=${unit}`); before[unit] = await explorerState(page); }
  await serve(page, T.duplicate(base, 'A-E1.1'));
  await openApp(page, '#view=explore');
  await expect(page.locator('#ex-number')).toHaveText(String(TOTAL.finding + 1));
  await expect(page.locator('.ex-count')).toContainText(`of ${TOTAL.finding + 1} evidence records`);
  // set by hand: A-E1.1 is one of the eight results that a test backs in favour; entered twice there seem to be nine
  expect((await explorerState(page)).tally[0]).toBe(9);
  for (const unit of units) {
    await openApp(page, `#view=explore&unit=${unit}`);
    const now = await explorerState(page);
    // the count in brackets is the one of evidence records, which has risen; the count of the chosen unit and its tally have not
    expect([now.number, now.count.split(' (')[0], now.tally], unit).toEqual([before[unit].number, before[unit].count.split(' (')[0], before[unit].tally]);
  }
});

test('9 final stock replaced by change in stock: a test of the starting number is no longer a test of the prediction', async ({ page }) => {
  const changed = T.stockToChange(base);
  const moved = changed.evidence.predictions.flatMap((prediction) => prediction.findings).filter((finding) => changed.touched.includes(finding.id) && finding.term === 'D-O1');
  expect(moved.length).toBeGreaterThan(0);
  await serve(page, changed);
  for (const finding of moved) {
    await openApp(page, `#view=explore&result=${finding.id}`);
    const target = sheet(page).locator('.finding.is-target');
    await expect(target).toHaveAttribute('data-outcome', 'unclear');
    await expect(target).toContainText('its coefficient for growth is the coefficient for final size minus one');
  }
});

test('10 a cause that nobody set: the prediction no longer passes for an experiment', async ({ page }) => {
  await openApp(page, '#view=explore&pressure=controlled');
  expect((await explorerState(page)).chips['A-E4'].kept).toBe(true);
  await serve(page, T.toStandIn(base, 'A-E4'));
  for (const [hash, kept] of [['#view=explore', true], ['#view=explore&pressure=controlled', false], ['#view=explore&pressure=known', false], ['#view=explore&identification=assigned', false], ['#view=explore&tested=tested', true]]) {
    await openApp(page, hash);
    expect((await explorerState(page)).chips['A-E4'].kept, hash).toBe(kept);
  }
  await openApp(page, '#view=explore&pressure=controlled&why=A-E4');
  await expect(page.locator('#ex-why .why-change')).toContainText('Relax ‘Introduction pressure’ from ‘Controlled only’ to ‘Any measure’ (2 steps).');
});

test('11 a result read before the last introduction: no longer ‘still there after introductions ended’', async ({ page }) => {
  const hash = '#view=explore&identification=separable&success=unsupplied';
  expect(baseline[hash].number).toBe('1');
  await serve(page, T.moveSurveys(base, 'A-E2.3', [42]));
  await openApp(page, hash);
  await expect(page.locator('#ex-number')).toHaveText('0');
  await expect(page.locator('#ex-why')).toBeVisible();
  await openApp(page, '#view=explore&result=A-E2.3');
  await expect(sheet(page).locator('.finding.is-target')).toContainText('recomputed from the schedule for the moved surveys');
  // with every other requirement the result is where it was
  await openApp(page, '#view=explore&identification=separable');
  expect((await explorerState(page)).chips['A-E2']).toEqual({ kept: baseline['#view=explore'].chips['A-E2'].kept, shapes: (await explorerState(page)).chips['A-E2'].shapes });
});

test('1 days to weeks at the pools: other labels, the same marks, counts and courses', async ({ page }) => {
  const read = async () => ({
    counts: await page.locator('.pool-count').allTextContents(),
    marks: await page.locator('.pool-dot').evaluateAll((dots) => dots.map((dot) => `${dot.dataset.pool}:${dot.dataset.survey}:${[...dot.classList].find((name) => name.startsWith('dot-'))}`).sort().join(' ')),
    figure3: await page.locator('details:has(> summary:text-is("Figure 3 of the article against the archive")) tbody').innerText(),
    course: (await page.locator('#course-count').innerText()).replace(/found on (day|week) \S+, not on (day|week) \S+,/, 'found before, not after,'),
  });
  await openApp(page, '#view=numbers&figure=pools&course=back-after-flood');
  const days = await read();
  await expect(page.locator('.pool-day').first()).toHaveText('day 14');
  await serve(page, T.toWeeks(base));
  await openApp(page, '#view=numbers&figure=pools&course=back-after-flood');
  const weeks = await read();
  expect(weeks).toEqual(days);
  await expect(page.locator('.pool-day')).toHaveText(['week 2', 'week 4', 'week 6', 'week 8', 'week 10', 'week 12']);
  await expect(page.locator('.pool-event-flood')).toHaveText('flood, week 7.43');
  await expect(page.locator('#course-count')).toContainText('22 of 90 pools were found on week 6, not on week 8, found again later');
  // one pool followed: received and time since the last introduction, in weeks
  await openApp(page, '#view=numbers&figure=pools&pool=331');
  await expect(page.locator('#pool-record-table thead')).toContainText('Weeks since the last');
  await expect(page.locator('#pool-record-table tbody tr').first().locator('th')).toHaveText('Week 2');
  await expect(page.locator('#pool-record-table tbody tr').first().locator('td').nth(1)).toHaveText('2');
});

test('5 the outcome coded the other way round at the trees: accuracy stays, sensitivity and specificity change places', async ({ page }) => {
  const column = async (measure) => {
    await choose(page, 'quality-measure', measure);
    return Object.fromEntries(await page.locator('.quality-table tbody tr').evaluateAll((rows) => rows.map((row) => [row.dataset.strategy, row.querySelector('td:last-child').textContent])));
  };
  await openApp(page, '#view=numbers&figure=trees');
  const before = { accuracy: await column('accuracy'), sensitivity: await column('sensitivity'), specificity: await column('specificity'), balanced: await column('balanced') };
  await serve(page, T.reverseOutcome(base));
  await openApp(page, '#view=numbers&figure=trees');
  const swap = (values) => ({ ...values, 'always absent': values['always present'], 'always present': values['always absent'] });
  expect(await column('accuracy')).toEqual(swap(before.accuracy));
  expect(await column('balanced')).toEqual(swap(before.balanced));
  expect(await column('sensitivity')).toEqual(swap(before.specificity));
  expect(await column('specificity')).toEqual(swap(before.sensitivity));
});

test('3 square metres to hectares in the example on visibility: the same verdicts and the same points', async ({ page }) => {
  const verdicts = async () => page.locator('#model-viewshed .statement-row').evaluateAll((rows) => rows.map((row) => `${row.dataset.statement}:${row.dataset.verdict}`));
  const values = async () => page.locator('#model-viewshed [data-quantity^="value"] .q-value').allTextContents();
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=viewshed');
  await page.locator('#model-viewshed').waitFor();
  const before = [await verdicts(), await values()];
  await serve(page, T.toHectares(base));
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=viewshed');
  await page.locator('#model-viewshed').waitFor();
  expect([await verdicts(), await values()]).toEqual(before);
  // set by hand: 0.8 ha and 0.9 ha at 50,000 points per hectare
  expect(before[1]).toEqual(['40000', '45000']);
});

test('2 and 12 cover as a share: the correlations are the same; the rate changes only if its constant is not converted', async ({ page }) => {
  const rs = async () => {
    const out = [];
    for (const set of ['all', 'archived', 'occupied']) { await choose(page, 'biomass-set', set); out.push(await page.locator('#biomass-out').getAttribute('data-r')); }
    return out;
  };
  await openApp(page, '#view=numbers&figure=cover&more=biomass');
  await page.locator('#deep-biomass-body').waitFor();
  const before = await rs();
  await serve(page, T.toShares(base));
  await openApp(page, '#view=numbers&figure=cover&more=biomass');
  await page.locator('#deep-biomass-body').waitFor();
  expect(await rs()).toEqual(before);
  // the page's own demonstration of test 12
  await openApp(page, '#view=numbers&figure=rates&more=ranking');
  await page.locator('#deep-ranking-body').waitFor();
  await choose(page, 'rank-unit', 'shareScaled');
  await expect(page.locator('#ranking-out')).toHaveAttribute('data-by-rate', 'A');
  await choose(page, 'rank-unit', 'share');
  await expect(page.locator('#ranking-out')).toHaveAttribute('data-by-rate', 'B');
});
