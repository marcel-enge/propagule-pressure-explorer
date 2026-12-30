// Method and sources: how the material was made, what is counted, the rules, the evidence base, the sources, the review mode.
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import {
  test, expect, openApp, finishVisit, data, stored, counts, priorities, findings, outcomes, documents, STUDY_IDS, FINDING_IDS, TOTAL, DEFAULT_CHOICE,
  expected, stateInAddress, choose, sheet, shown, read,
} from './helpers.mjs';

const SECTIONS = ['made', 'units', 'rule', 'properties', 'base', 'sources', 'graph', 'dataset', 'review', 'files'];
const fixturePath = fileURLToPath(new URL('../fixtures/ratings_technical.json', import.meta.url));
const fixture = read('tests/fixtures/ratings_technical.json');
const PROPERTIES = ['target', 'test', 'observed', 'uncertainty', 'separability', 'conditioning', 'supply'];
const referenceValue = (finding, name) => (name === 'observed' ? finding.observed.sign : finding.classification[name].value);

test('ten sections, a table of contents, and a link to each section', async ({ page }) => {
  await openApp(page, '#view=method');
  await expect(page.locator('.method-section')).toHaveCount(SECTIONS.length);
  await expect(page.locator('.toc a')).toHaveCount(SECTIONS.length);
  for (const id of ['rule', 'sources', 'files']) {
    await page.locator(`.toc a[href*="section=${id}"]`).click();
    await expect(page.locator(`#sec-${id}-h`)).toBeFocused();
    await expect(page.locator(`#sec-${id}-h`)).toBeInViewport();
    expect((await stateInAddress(page)).section).toBe(id);
  }
  // a link to a section arrives there, also when the page is opened with it
  await openApp(page, '#view=method&section=base');
  await expect(page.locator('#sec-base-h')).toBeInViewport();
  await expect(page.locator('#sec-base-h')).toBeFocused();
});

test('how the material was made: one result of each study traced from the source to the outcome', async ({ page }) => {
  await openApp(page, '#view=method');
  const section = page.locator('#sec-made');
  await expect(section).toContainText(`${data.statements.length} statements`);
  await expect(section).toContainText(`${TOTAL.hypothesis} study hypotheses, ${TOTAL.prediction} predictions, ${TOTAL.finding} evidence records`);
  await expect(section).toContainText('The extraction was done with AI assistance');
  await expect(section).toContainText('no second person annotated the papers independently');
  await expect(section.locator('.traced')).toHaveCount(3);
  const want = expected();
  for (const id of STUDY_IDS) {
    const example = section.locator(`.traced[data-study="${id}"]`);
    const findingId = (await example.locator('h4').textContent()).split(': ').at(-1);
    expect(findings[findingId].prediction.study).toBe(id);
    await expect(example.locator('.chain > li')).toHaveCount(4);
    await expect(example.locator('.chain > li').nth(1)).toContainText(shown(findings[findingId].finding.result));
    await expect(example.locator('.chain > li').nth(3)).toContainText(outcomes[want.outcomeOf[findingId]].label);
  }
  await section.locator('.traced[data-study="armstrong2027"] button').click();
  await expect(sheet(page).locator('.finding.is-target')).toHaveCount(1);
});

test('units: the levels of evidence are counted from the data, and the same evidence is counted at four levels', async ({ page }) => {
  await openApp(page, '#view=method&section=units');
  const rows = page.locator('#units-table tbody tr');
  for (const [index, id] of STUDY_IDS.entries()) {
    const own = data.predictions.filter((prediction) => prediction.study === id);
    const all = own.flatMap((prediction) => prediction.findings);
    await expect(rows.nth(index).locator('td')).toHaveText([
      String(data.studyHypotheses.filter((hypothesis) => hypothesis.study === id).length), String(own.length),
      String(new Set(all.map((finding) => finding.analysis)).size), String(all.length), String(all.reduce((sum, finding) => sum + finding.estimates.length, 0)),
    ]);
  }
  await expect(page.locator('#units-table tfoot td').nth(0)).toHaveText(String(TOTAL.hypothesis));
  await expect(page.locator('#units-table tfoot td').nth(3)).toHaveText(String(TOTAL.finding));
  const want = expected();
  for (const [index, unit] of ['finding', 'prediction', 'hypothesis', 'study'].entries()) {
    await expect(page.locator('#unit-sensitivity tbody tr').nth(index).locator('td')).toHaveText([...data.outcomes.map((outcome) => String(want.unitsByOutcome[outcome.id][unit])), String(want.units[unit])]);
  }
  await expect(page.locator('#sec-units ol.steps li')).toHaveCount(data.units.rules.length);
  // set by hand: the laboratory and the field experiment each have a result that a test supports, the pond survey
  // reports no test at all; every study has results that are not clear. The sentence is computed, not typed in.
  await expect(page.locator('#units-note')).toContainText('At the level of studies, 2 of the 3 have at least one result that a test supports, and 3 have at least one that is not clear.');
  await expect(page.locator('#units-table caption')).toContainText('One hypothesis, three independent data sets');
});

test('the rules are printed step by step, and a table shows how much depends on the rule', async ({ page }) => {
  await openApp(page, '#view=method&section=rule');
  await expect(page.locator('details.rule')).toHaveCount(data.assessment.rules.length);
  for (const rule of data.assessment.rules) {
    const block = page.locator(`details.rule[data-rule="${rule.id}"]`);
    await block.locator('summary').click();
    await expect(block.locator('.rule-steps')).toBeVisible();
    await expect(block.locator(':scope > p')).toHaveText(rule.plain);
    await expect(block.locator('.rule-steps > li')).toHaveCount(rule.steps.length);
    for (const [index, step] of rule.steps.entries()) {
      await expect(block.locator('.rule-steps > li').nth(index)).toContainText(outcomes[step.then].label);
      await expect(block.locator('.rule-steps > li').nth(index)).toContainText(step.because);
    }
    const tally = expected({ rule: rule.id }).tally;
    await expect(page.locator('#rule-sensitivity tbody tr', { hasText: rule.label }).locator('td')).toHaveText(data.outcomes.map((outcome) => String(tally[outcome.id])));
  }
  // the results that depend on the rule are named, and only those
  const differing = FINDING_IDS.filter((id, index) => new Set(data.assessment.rules.map((rule) => stored.outcomes[rule.id][DEFAULT_CHOICE.reporting][index])).size > 1);
  await expect(page.locator('#sec-rule')).toContainText(`${TOTAL.finding - differing.length} of ${TOTAL.finding} results have the same outcome under all four rules`);
  for (const id of differing) await expect(page.locator('#sec-rule button', { hasText: new RegExp(`^${id.replace('.', '\\.')}$`) })).toHaveCount(1);
  // the default rule is symmetric: a result against the prediction is treated like one for it
  expect(data.assessment.rules.find((rule) => rule.default).symmetric).toBe(true);
});

test('properties and requirements are explained with the values they can take', async ({ page }) => {
  await openApp(page, '#view=method&section=properties');
  const section = page.locator('#sec-properties');
  for (const dimension of data.dimensions) {
    await expect(section).toContainText(dimension.question);
    for (const value of dimension.values) await expect(section).toContainText(value.label);
  }
  for (const requirement of data.requirements) for (const option of requirement.options.slice(1)) await expect(section).toContainText(`${requirement.label}: ${option.label}`);
  await expect(section).toContainText('properties of different results are never combined');
});

test('the evidence base of the hypothesis: publications or tests, all habitats or freshwater', async ({ page }) => {
  await openApp(page, '#view=method&section=base');
  const total = page.locator('#base-total');
  // the reference values of the network and of our recount of the workbook
  await expect(total).toHaveText('92 publications: 74 supported, 7 undecided, 11 questioned.');
  await choose(page, 'base-unit', 'tests');
  await expect(total).toHaveText('119 tests: 90 supported, 11 undecided, 18 questioned.');
  await choose(page, 'base-habitat', 'freshwater_only');
  await expect(total).toContainText('17 tests');
  await choose(page, 'base-unit', 'publications');
  await expect(total).toContainText('15 publications');
  await choose(page, 'base-habitat', 'freshwater_included');
  await choose(page, 'base-unit', 'tests');
  await expect(total).toContainText('25 tests');

  for (const [habitat, unit] of [['all', 'publications'], ['freshwater_only', 'tests']]) {
    await choose(page, 'base-habitat', habitat);
    await choose(page, 'base-unit', unit);
    for (const row of counts.pressure) {
      for (const group of counts.successGroups) {
        const cell = counts.matrix[habitat][row.id][group.id];
        await expect(page.locator(`#base-matrix td[data-measure="${row.id}"][data-group="${group.id}"] > strong`)).toHaveText(String(cell[unit]));
      }
    }
  }
  // the workbook codes one of the three studies, in two cells; where we would place the predictions is marked as ours
  await expect(page.locator('#base-matrix .base-coded')).toHaveCount(2);
  await expect(page.locator('#base-matrix td[data-measure="total number released"][data-group="establishment"] .base-coded')).toContainText('D-E4');
  await expect(page.locator('#base-matrix td[data-measure="total number released"][data-group="individual"] .base-coded')).toContainText('D-E1');
  await expect(page.locator('#base-matrix td[data-measure="total number released"][data-group="abundance"] .base-ours')).toContainText('D-E1');
  await expect(page.locator('#base')).toContainText('our assignment and not an expert coding');
  const placed = await page.locator('#base-matrix .base-ours').allTextContents();
  for (const prediction of data.predictions) expect(placed.some((text) => new RegExp(`\\b${prediction.id}\\b`).test(text)), `${prediction.id} is placed`).toBe(true);

  await expect(page.locator('#base-periods tbody tr')).toHaveCount(Object.keys(counts.periods).length);
  const publications = (await page.locator('#base-periods tbody tr td:nth-child(2)').allTextContents()).map(Number);
  expect(publications.reduce((sum, n) => sum + n, 0)).toBe(92);
  // three ways of judging evidence; no expert coding is invented for the two studies that the workbook does not hold
  await expect(page.locator('#frameworks')).toContainText('no coding is invented here');
  await expect(page.locator('#base')).toContainText('27 April 2014');
  await expect(page.locator('#base')).toContainText('12 June 2014');
  await expect(page.locator('#base')).toContainText('14 December 2026');
  await expect(page.locator('#frameworks')).toContainText('no automatic rule');
  await page.locator('#base-check summary').click();
  await expect(page.locator('#base-check')).toContainText('Figure 16.1');
  await expect(page.locator('#base-check')).toContainText('Six geographical counts');
  await choose(page, 'base-habitat', 'all');
  await choose(page, 'base-unit', 'publications');
  const sizeCells = page.locator('#base-matrix td[data-measure="propagule size"]');
  await expect(sizeCells.locator('strong')).toHaveText(['11', '21', '11', '4']);
  await expect(sizeCells.nth(1)).toContainText('16 / 1 / 4');
  await expect(sizeCells.nth(2)).toContainText('9 / 0 / 2');
  await expect(sizeCells.nth(3)).toContainText('2 / 0 / 2');
});

test('what each kind of source contributes is computed from the places recorded for every result', async ({ page }) => {
  await openApp(page, '#view=method&section=sources');
  const kinds = ['abstract', 'text', 'table', 'figure', 'supplement', 'data'];
  const kindOf = (ref) => (ref.kind === 'text' && ref.part === 'abstract' ? 'abstract' : ref.kind);
  const all = Object.values(findings).map((entry) => entry.finding);
  // recomputed here, independently of the page: found = some place in the body of the paper is read
  const found = (on) => all.filter((finding) => finding.refs.some((ref) => kindOf(ref) !== 'abstract' && on.includes(kindOf(ref)))).length;
  const recomputed = (on) => all.filter((finding) => finding.refs.some((ref) => kindOf(ref) !== 'abstract' && on.includes(kindOf(ref))) && finding.recheckFrom.length && finding.recheckFrom.every((kind) => on.includes(kind))).length;
  for (const [index, kind] of kinds.entries()) {
    const on = kinds.slice(0, index + 1);
    const row = page.locator(`#reach-steps tr[data-upto="${kind}"]`);
    await expect(row.locator('td[data-column="found"]')).toHaveText(String(found(on)));
    await expect(row.locator('td[data-column="recomputed"]')).toHaveText(String(recomputed(on)));
  }
  // an abstract alone finds nothing that can be checked; everything is found once text, tables and figures are read
  await expect(page.locator('#reach-steps tr[data-upto="abstract"] td[data-column="found"]')).toHaveText('0');
  await expect(page.locator('#reach-steps tr[data-upto="figure"] td[data-column="found"]')).toHaveText(String(TOTAL.finding));
  const differs = all.filter((finding) => finding.abstract.value === 'differs').map((finding) => finding.id);
  await expect(page.locator('#reach-steps tr[data-upto="data"] td[data-column="corrects"]')).toHaveText(String(differs.length));
  for (const id of differs) await expect(page.locator('#sec-sources .bullet button', { hasText: new RegExp(`^${id.replace('.', '\\.')}$`) })).toHaveCount(1);

  // leaving a source out: without the archive nothing of the field experiment is recomputed; without figures nothing of the pond survey
  const cell = (study, column) => page.locator(`#reach-table tr[data-study="${study}"] td[data-column="${column}"]`);
  // counted by hand: each of the 24 results of the field experiment was recomputed from the authors' archive (20 before the four results on the interaction terms)
  await expect(cell('armstrong2027', 'recomputed')).toHaveText('24');
  await page.locator('input[name="reach"][value="data"]').uncheck();
  await expect(cell('armstrong2027', 'recomputed')).toHaveText('0');
  await expect(cell('kizuka2014', 'recomputed')).toHaveText('9');
  await page.locator('input[name="reach"][value="figure"]').uncheck();
  await expect(cell('kizuka2014', 'recomputed')).toHaveText('0');
  await page.locator('input[name="reach"][value="table"]').uncheck();
  await page.locator('input[name="reach"][value="text"]').uncheck();
  await expect(page.locator('#reach-lost')).toContainText(`${TOTAL.finding} results are no longer found`);
  await expect(page.locator('#sec-sources')).toContainText('they do not measure what a language model would extract');
});

test('every source is listed with what was read and its terms of use', async ({ page }) => {
  await openApp(page, '#view=method&section=sources');
  await expect(page.locator('#sources-table tbody tr')).toHaveCount(data.documents.length);
  for (const doc of data.documents) {
    const row = page.locator(`#sources-table tr[data-doc="${doc.id}"]`);
    await expect(row.locator('th')).toContainText(shown(doc.citation));
    await expect(row.locator('th a')).toHaveAttribute('href', doc.url);
    await expect(row.locator('td').first()).toHaveText(shown(doc.read));
  }
  // Report the precise reading scope separately from the inferred mapping.
  await expect(page.locator('#sources-table tr[data-doc="jeschke-starzer2018"]')).toContainText('Chapter 16, pp. 147–153');
  await expect(page.locator('#sources-table tr[data-doc="jeschke-starzer2018"]')).toContainText('is a reconstruction');
  expect(documents.drake2005.url).toMatch(/^https:\/\/pmc\.ncbi\.nlm\.nih\.gov\//);
});

test('the local files that the method view links to exist', async ({ page, request, baseURL }) => {
  await openApp(page, '#view=method');
  await page.locator('#base-matrix').waitFor();
  const links = await page.locator('#view a[href]').evaluateAll((all) => [...new Set(all.map((link) => link.getAttribute('href')))]);
  const local = links.filter((href) => !/^(https?:|#|mailto:)/.test(href));
  expect(local.length).toBeGreaterThan(15);
  for (const href of local) expect((await request.get(new URL(href, baseURL).href)).status(), href).toBe(200);
});

// ---------------------------------------------------------------------------
// The review mode
// ---------------------------------------------------------------------------

async function openReview(page) {
  await openApp(page, '#view=method&section=review');
  await page.locator('#review-start').click();
  await page.locator('#review').waitFor();
}

async function rate(page, values) {
  for (const name of PROPERTIES) await page.locator(`.review-form input[name="rv-${name}"][value="${values[name] ?? 'unsure'}"]`).check({ force: true });
}

test('review mode: where a second opinion matters most is shown as a simulation, not as a judgement', async ({ page }) => {
  await openReview(page);
  const prioritiesBox = page.locator('#review-priorities');
  await expect(prioritiesBox).not.toHaveAttribute('open', '');
  await expect(prioritiesBox.locator('summary')).toContainText('reveals our classifications');
  await expect(page.locator('#priority-table')).toBeHidden();
  await prioritiesBox.locator('summary').press('Enter');
  await expect(page.locator('#priority-table')).toBeVisible();
  const rows = page.locator('#priority-table tbody tr');
  await expect(rows).toHaveCount(8);
  const top = priorities.items.filter((item) => item.level === 'finding').slice(0, 8);
  expect(await rows.evaluateAll((all) => all.map((row) => `${row.dataset.finding} ${row.dataset.property}`))).toEqual(top.map((item) => `${item.id} ${item.property}`));
  await expect(page.locator('#review')).toContainText('simulated');
  await expect(page.locator('#review')).toContainText('not where an annotation is wrong');
  await expect(page.locator('#review')).toContainText(`Of ${priorities.summary.annotations} annotations, ${priorities.summary.canChangeAnOutcome} can change how a result counts`);
  await expect(page.locator('#review')).toContainText('It is not an independent human annotation');
});

test('review mode: a result is rated before the explorer’s classification is shown', async ({ page }) => {
  await openReview(page);
  await page.locator('#review-next').click();
  const first = priorities.order[0];
  const { finding, prediction } = findings[first];
  const item = page.locator('.review-item');
  await expect(item).toHaveAttribute('data-finding', first);
  await expect(item).toContainText(shown(prediction.prediction));
  await expect(item).toContainText(shown(finding.label));
  await expect(item.locator('.ref')).toHaveCount(finding.refs.length);
  // blind: no outcome and no classification of ours, and the summary of the result stays closed unless asked for
  await expect(item.locator('.outcome')).toHaveCount(0);
  await expect(item.locator('#review-reveal')).toHaveCount(0);
  await expect(item.locator('details:has-text("summary of this result")')).not.toHaveAttribute('open', '');
  await expect(item.locator('.review-property')).toHaveCount(PROPERTIES.length);
  await expect(page.locator('#review-rate')).toBeDisabled();

  // rate it as the explorer does, except for one property; one question is left open
  const mine = Object.fromEntries(PROPERTIES.map((name) => [name, referenceValue(finding, name)]));
  const original = mine.supply;
  mine.supply = original === 'ended' ? 'continuing' : 'ended';
  mine.conditioning = null;
  await rate(page, mine);
  await expect(page.locator('#review-rate')).toBeEnabled();
  await page.locator('#review-note').fill('Read from the Methods: animals were added until the end.');
  await page.locator('#review-rate').click();

  // now the two are shown side by side, with the outcome that each would give
  const reveal = page.locator('#review-reveal');
  await expect(reveal.locator('tbody tr')).toHaveCount(PROPERTIES.length);
  await expect(reveal.locator('tr[data-property="supply"]')).toHaveAttribute('data-same', 'false');
  await expect(reveal.locator('tr[data-property="conditioning"] td').first()).toHaveText('cannot tell');
  await expect(reveal.locator('tr[data-property="test"]')).toHaveAttribute('data-same', 'true');
  await expect(page.locator('.review-item .review-facts .outcome')).toHaveCount(2);
  await expect(page.locator('.review-item')).toContainText('neither is thereby right');

  // the rating is kept in this browser
  await finishVisit(page);
  await page.reload();
  await page.locator('#review-start').click();
  await expect(page.locator('#review')).toContainText(`1 of ${TOTAL.finding} results are rated in this browser.`);
  const kept = await page.evaluate(() => JSON.parse(window.localStorage.getItem('propagule-pressure-explorer.review.v1')));
  expect(kept.ratings[first].values).toEqual(mine);
  expect(kept.ratings[first].ratedBeforeReveal).toBe(true);
  expect(kept.ratings[first].sawParaphrase).toBe(false);
});

test('review mode: ratings are saved as a file that says what kind of ratings it holds', async ({ page }) => {
  await openReview(page);
  await page.locator('#review-next').click();
  const first = priorities.order[0];
  await rate(page, Object.fromEntries(PROPERTIES.map((name) => [name, referenceValue(findings[first].finding, name)])));
  await page.locator('.review-item details:has-text("summary of this result") > summary').click();      // recorded with the rating
  await page.locator('#review-rate').click();
  await page.locator('.review-actions button', { hasText: 'Back to the start' }).click();
  await page.locator('#review-save').click();
  await page.locator('#review-name').fill('Reviewer A');
  await choose(page, 'review-kind', 'simulated');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#review-download').click()]);
  expect(download.suggestedFilename()).toBe('ratings-reviewer-a.json');
  const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(file.schema).toBe('review/1.0');
  expect(file.kind).toBe('simulated');
  expect(file.kindMeans).toMatch(/Not a judgement/);
  expect(file.reviewer).toBe('Reviewer A');
  expect(file.evidence.schema).toBe(data.schema);
  expect(file.ratings).toHaveLength(1);
  expect(file.ratings[0]).toMatchObject({ finding: first, sawParaphrase: true, ratedBeforeReveal: true });
});

test('review mode: two sets of ratings are compared property by property, and the page says what kind they are', async ({ page }) => {
  await openReview(page);
  await page.locator('#review-file').setInputFiles(fixturePath);
  await expect(page.locator('#review-imported')).toContainText('technical test data');
  await page.locator('#review-compare').click();
  await expect(page.locator('#review-kinds')).toContainText('Not agreement between independent reviewers.');
  await expect(page.locator('#review-kinds')).toContainText('technical test data');
  await expect(page.locator('#review-kinds')).toContainText('not an independent human annotation');

  const table = page.locator('#review-agreement');
  await expect(table.locator('caption')).toHaveText(`${fixture.ratings.length} results rated in both sets`);
  await expect(table.locator('tbody tr')).toHaveCount(PROPERTIES.length);
  // the fixture equals the explorer's annotation except in the kind of backing (5 of 20 differ) and one missing value
  const differing = fixture.ratings.filter((rating) => rating.values.test !== referenceValue(findings[rating.finding].finding, 'test')).length;
  expect(differing).toBe(5);
  const testRow = table.locator('tr[data-property="test"] td');
  await expect(testRow.nth(0)).toHaveText(String(fixture.ratings.length));
  await expect(testRow.nth(1)).toHaveText(`${Math.round((100 * (fixture.ratings.length - differing)) / fixture.ratings.length)}%`);
  await expect(testRow.nth(5)).toHaveText('ordered');
  const supplyRow = table.locator('tr[data-property="supply"] td');
  await expect(supplyRow.nth(0)).toHaveText(String(fixture.ratings.length - 1));            // one rating is missing and is left out
  await expect(supplyRow.nth(1)).toHaveText('100%');
  const targetRow = table.locator('tr[data-property="target"] td');
  await expect(targetRow.nth(1)).toHaveText('100%');
  await expect(page.locator('#review')).toContainText(`The two sets overlap on ${fixture.ratings.length} results.`);
  await expect(page.locator('#review')).toContainText('only pairs rated by both');
  await expect(page.locator('#review')).toContainText('can understate uncertainty');
  await expect(page.locator('#review')).toContainText('more than 10% of resamples give no estimate');

  // what the differences would mean for the conclusions
  const facts = page.locator('#review .review-facts');
  await expect(facts).toContainText('Results judged differently');
  await expect(facts).toContainText('Settings that lose every supported result');
  await expect(facts.locator('div:has(dt:text-is("Settings that lose every supported result")) dd')).toHaveText(/^\d+$/);
});

test('review mode: a file that is not a ratings file is refused with a reason, and ratings can be deleted', async ({ page }) => {
  await openReview(page);
  await page.locator('#review-file').setInputFiles({ name: 'wrong.json', mimeType: 'application/json', buffer: Buffer.from('{"schema":"other/1.0"}') });
  await expect(page.locator('#review .notice')).toContainText('wrong.json is not a ratings file of this explorer');
  await expect(page.locator('#review-compare')).toHaveCount(0);

  await page.locator('#review-next').click();
  await rate(page, {});
  await page.locator('#review-rate').click();
  await page.locator('.review-actions button', { hasText: 'Back to the start' }).click();
  await page.locator('#review-forget').click();
  await expect(page.locator('#review-forget')).toHaveText('Really delete? Press again');
  await page.locator('#review-forget').click();
  await expect(page.locator('#review')).toContainText('Your ratings were deleted from this browser.');
  expect(await page.evaluate(() => window.localStorage.getItem('propagule-pressure-explorer.review.v1'))).toBeNull();
});


test('review import: reject a stale file, keep a valid file and refuse its duplicate', async ({ page }) => {
  await openReview(page);
  const localFile = (name, value) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) });
  const stale = { ...fixture, evidence: { ...fixture.evidence, updated: '2001-01-01' } };
  await page.locator('#review-file').setInputFiles([
    localFile('control.json', fixture), localFile('stale.json', stale), localFile('copy.json', fixture),
  ]);
  await expect(page.locator('#review-imported li')).toHaveCount(1);
  await expect(page.locator('#review-imported')).toContainText('control.json');
  await expect(page.locator('#review .notice')).toContainText('does not match the evidence schema and date');
  await expect(page.locator('#review .notice')).toContainText('No duplicate was added');
  await page.locator('#review-compare').click();
  await expect(page.locator('#review-agreement caption')).toContainText('20 results rated in both sets');
  await expect(page.locator('#impact-readings')).toHaveCount(0);
});
test('review export: a first rating has no automatic reviewer type', async ({ page }) => {
  await openReview(page);
  await page.locator('#review-next').click();
  await rate(page, {});
  await page.locator('#review-rate').click();
  await page.locator('.review-actions button', { hasText: 'Back to the start' }).click();
  await page.locator('#review-save').click();
  await expect(page.locator('input[name="review-kind"]:checked')).toHaveCount(0);
  await expect(page.locator('#review-download')).toBeDisabled();
  await choose(page, 'review-kind', 'technical');
  await expect(page.locator('#review-download')).toBeEnabled();
});
test('review comparison: matching ratings in separate files do not establish independence', async ({ page }) => {
  await openReview(page);
  const independent = { ...fixture, kind: 'independent', kindMeans: 'Made by a person in this mode, before seeing the explorer’s classification.' };
  const make = (name, second) => ({ name, mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...independent, created: second ? '2026-12-25T01:02:03Z' : '2026-12-25T01:02:02Z' })) });
  await page.locator('#review-file').setInputFiles([make('first.json', false), make('second.json', true)]);
  await expect(page.locator('#review-imported li')).toHaveCount(2);
  await page.locator('#review-compare').click();
  await page.locator('#review-b').selectOption('file-2');
  await expect(page.locator('#review-kinds')).toContainText('Check for a duplicate');
  await expect(page.locator('#review-kinds')).toContainText('Both sets are labelled independent');
  await expect(page.locator('#review-kinds')).not.toContainText('Two independent sets of ratings.');
});


test('review comparison distinguishes the agreement table from the sensitivity analysis', async ({ page }) => {
  await openReview(page);
  const same = structuredClone(fixture);
  // The small export fixture omits both results with alternative readings. Cover the full evidence here.
  same.ratings = Object.entries(findings).map(([id, { finding }]) => ({
    finding: id, note: '', ratedBeforeReveal: true, sawParaphrase: false,
    values: Object.fromEntries(PROPERTIES.map((key) => [key, referenceValue(finding, key)])),
  }));
  expect(same.ratings).toHaveLength(48);
  expect(same.ratings.filter((r) => findings[r.finding].finding.alternatives).map((r) => r.finding).sort()).toEqual(['A-E5.1', 'A-E7.1']);
  const input = (name, value) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) });
  const reordered = { ...same, ratings: [...same.ratings].reverse(), extra: true };
  const subset = { ...same, ratings: same.ratings.slice(0, 1), created: '2026-12-25T02:03:00Z' };
  await page.locator('#review-file').setInputFiles([
    input('all.json', same), input('reordered.json', reordered),
    input('bad.json', { ...same, reviewer: { toString: 'invalid' } }), input('one.json', subset),
  ]);
  await expect(page.locator('#review-imported li')).toHaveCount(2);
  await expect(page.locator('#review .notice')).toContainText('No duplicate was added');
  await expect(page.locator('#review .notice')).toContainText('invalid export label');
  await page.locator('#review-compare').click();
  await expect(page.locator('#impact-readings')).toContainText('12 of 162');
  await expect(page.locator('#impact-readings')).toContainText('0 of 162');
  await page.locator('#review-b').selectOption('file-2');
  await expect(page.locator('#impact-scope')).toContainText('Only the agreement table compares');
  await expect(page.locator('#review-agreement caption')).toContainText('1 result rated in both sets');
  await expect(page.locator('#impact-readings')).toContainText('12 of 162');
});

// Two reviews share one browser profile. These tests use constructed notes only.
const deviceKey = 'propagule-pressure-explorer.review.v1';
const readDevice = page => page.evaluate(key => localStorage.getItem(key), deviceKey);

async function submitTestRating(page, marker) {
  await page.locator('#review-next').click();
  await rate(page, {});
  await page.locator('#review-note').fill(marker);
  await page.locator('#review-rate').click();
  await page.locator('#review-reveal').waitFor();
}

async function toReviewStart(page) {
  await page.locator('.review-actions button', { hasText: 'Back to the start' }).click();
  await page.locator('#review-next').waitFor();
}

async function confirmClearing(page) {
  await page.locator('#review-forget').click();
  await expect(page.locator('#review-forget')).toHaveText('Really delete? Press again');
  await page.locator('#review-forget').click();
  await page.locator('#review .notice').waitFor();
}

async function secondReview(page) {
  const other = await page.context().newPage();
  const failures = [];
  other.on('pageerror', e => failures.push(e.name));
  other.on('requestfailed', req => failures.push(req.url()));
  other.on('request', req => {
    if (!req.url().startsWith(new URL(page.url()).origin + '/')) failures.push(req.url());
  });
  other.on('response', r => { if (!r.ok() && r.status() !== 304) failures.push(r.status()); });
  await openReview(other);
  await finishVisit(other);
  return { other, failures };
}

test('two reviews: an older tab preserves the newer note and can export its own version', async ({ page }) => {
  await openReview(page);
  const { other, failures } = await secondReview(page);
  try {
    await submitTestRating(other, 'First saved note');
    const before = await readDevice(other);
    expect(JSON.parse(before).ratings[priorities.order[0]].note).toBe('First saved note');
    await submitTestRating(page, 'Second draft');
    await expect(page.locator('#review .notice')).toContainText('changed elsewhere');
    await toReviewStart(page);
    await expect(page.locator('#storage-mode')).toContainText('Temporary review');
    await page.locator('#review-save').click();
    await choose(page, 'review-kind', 'technical');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#review-download').click()]);
    const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
    expect(file.kind).toBe('technical');
    expect(file.ratings).toHaveLength(1);
    expect(file.ratings[0].note).toBe('Second draft');
    expect(await readDevice(page)).toBe(before);
    expect(failures).toEqual([]);
  } finally { await other.close(); }
});

for (const action of ['save after clearing', 'clear after an update', 'change the export type']) {
  test('two reviews: a stale tab cannot overwrite device storage when asked to ' + action, async ({ page }) => {
    await openReview(page);
    await submitTestRating(page, 'Original');
    await toReviewStart(page);
    const { other, failures } = await secondReview(page);
    try {
      if (action === 'save after clearing') {
        await confirmClearing(other);
        expect(await readDevice(other)).toBeNull();
      } else {
        await submitTestRating(other, 'New rating');
        expect(Object.keys(JSON.parse(await readDevice(other)).ratings)).toHaveLength(2);
      }
      const before = await readDevice(other);
      if (action === 'save after clearing') await submitTestRating(page, 'Later');
      if (action === 'clear after an update') await confirmClearing(page);
      if (action === 'change the export type') {
        await page.locator('#review-save').click();
        await choose(page, 'review-kind', 'technical');
        await expect(page.locator('#review-download')).toBeEnabled();
      }
      await expect(page.locator('#review .notice, #export-status')).toContainText('changed elsewhere');
      expect(await readDevice(page)).toBe(before);
      expect(failures).toEqual([]);
    } finally { await other.close(); }
  });
}

test('device review: a lock already in use preserves the draft without waiting or writing', async ({ page }) => {
  await openReview(page);
  await page.evaluate(key => new Promise(resolve => {
    navigator.locks.request(key, () => new Promise(release => {
      window.releaseReviewLock = release;
      resolve();
    }));
  }), deviceKey);
  try {
    await submitTestRating(page, 'Kept locally');
    await expect(page.locator('#review .notice')).toContainText('busy in another tab');
    expect(await readDevice(page)).toBeNull();
  } finally { await page.evaluate(() => window.releaseReviewLock()); }
});

test('device review: without Web Locks the application leaves saved data untouched', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
  await openReview(page);
  await submitTestRating(page, 'Local copy');
  await expect(page.locator('#review .notice')).toContainText('cannot coordinate changes');
  await toReviewStart(page);
  await expect(page.locator('#storage-mode')).toContainText('Temporary review');
  expect(await readDevice(page)).toBeNull();
});
test('device review: a blocked write keeps the local draft and leaves the device copy intact', async ({ page }) => {
  await openReview(page);
  await submitTestRating(page, 'Saved before the interruption');
  await toReviewStart(page);
  const original = await readDevice(page);
  expect(Object.keys(JSON.parse(original).ratings)).toHaveLength(1);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Quota reached', 'QuotaExceededError'); };
  });
  await submitTestRating(page, 'Second rating');
  await expect(page.locator('#review .notice')).toContainText('could not save');
  await toReviewStart(page);
  await expect(page.locator('#storage-mode')).toContainText('Temporary review');
  await expect(page.locator('#review')).toContainText('2 of ' + TOTAL.finding);
  expect(await readDevice(page)).toBe(original);
});

test('temporary review: no interaction with the saved copy or the device lock', async ({ page }) => {
  await page.addInitScript(() => {
    window.storageActions = [];
    for (const method of ['getItem', 'setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        window.storageActions.push(method);
        return original.apply(this, args);
      };
    }
    const original = navigator.locks.request.bind(navigator.locks);
    navigator.locks.request = (...args) => { window.storageActions.push('lock'); return original(...args); };
  });
  await openApp(page, '#view=method&section=review');
  await page.locator('#review-memory').click();
  await submitTestRating(page, 'Temporary');
  await toReviewStart(page);
  await confirmClearing(page);
  await expect(page.locator('#review .notice')).toContainText('Device storage was not changed');
  expect(await page.evaluate(() => window.storageActions)).toEqual([]);
});

for (const operation of ['getItem', 'removeItem']) {
  test('device review: a blocked ' + operation + ' inside the lock preserves both copies', async ({ page }) => {
    await openReview(page);
    await submitTestRating(page, 'Before the block');
    await toReviewStart(page);
    const before = await readDevice(page);
    expect(Object.keys(JSON.parse(before).ratings)).toHaveLength(1);
    await page.evaluate(method => {
      const original = Storage.prototype[method];
      window.restoreAccess = () => { Storage.prototype[method] = original; };
      Storage.prototype[method] = () => { throw new DOMException('Access denied', 'SecurityError'); };
    }, operation);
    try {
      if (operation === 'getItem') {
        await submitTestRating(page, 'Local addition');
        await expect(page.locator('#review .notice')).toContainText('could not save');
        await toReviewStart(page);
      } else {
        await confirmClearing(page);
        await expect(page.locator('#review .notice')).toContainText('could not remove');
      }
    } finally { await page.evaluate(() => window.restoreAccess()); }
    await expect(page.locator('#storage-mode')).toContainText('Temporary review');
    await expect(page.locator('#review')).toContainText((operation === 'getItem' ? '2' : '1') + ' of ' + TOTAL.finding);
    expect(await readDevice(page)).toBe(before);
  });
}

for (const [view, route, target] of [
  ['Overview', '#view=overview', '.first-step'],
  ['Explore', '#view=explore&success=unsupplied', '#ex-summary'],
  ['Method', '#view=method', '.toc'],
]) {
  test(view + ' offers a direct route to assess a result without opening a record or choosing storage', async ({ page }) => {
    await openApp(page, route);
    const link = page.locator(target).getByRole('link', { name: /^assess a result yourself$/i });
    await expect(link).toHaveAttribute('href', /section=review/);
    const original = await stateInAddress(page);
    await link.press('Enter');
    const heading = page.getByRole('heading', { name: 'Assess a result yourself', exact: true });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport({ ratio: 1 });
    expect((await stateInAddress(page)).section).toBe('review');
    await expect(page.locator('#detail')).not.toBeVisible();
    await expect(page.locator('#review-area')).toBeHidden();
    await expect(page.locator('#review-memory')).toBeVisible();
    await expect(page.locator('#review-start')).toBeVisible();
    await expect(page.locator('#sec-review')).toContainText('regardless of your filters');
    if (view !== 'Method') {
      await page.goBack();
      await expect(link).toBeVisible();
      expect(await stateInAddress(page)).toEqual(original);
    }
  });
}

test('the first review opens without showing the priority ratings, including after a return', async ({ page }) => {
  await openApp(page, '#view=method&section=review');
  await page.locator('#review-memory').click();
  const note = page.locator('#review-priorities summary');
  const table = page.locator('#priority-table');
  await expect(note).toBeVisible();
  await expect(table).toBeHidden();
  await expect(page.locator('#review').getByRole('table')).toHaveCount(0);
  await note.press('Space');
  await expect(table).toBeVisible();
  await expect(table.locator('tbody tr')).toHaveCount(8);
  await page.locator('#review-next').click();
  await expect(page.locator('.review-item')).toHaveAttribute('data-finding', priorities.order[0]);
  await expect(page.locator('#review .outcome, #review-reveal, #priority-table')).toHaveCount(0);
  await expect(page.locator('#review .review-property')).toHaveCount(PROPERTIES.length);
  await expect(page.locator('#review input:checked')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to the start of the review mode' }).click();
  await expect(note).toBeVisible();
  await expect(table).toBeHidden();
});

test('Method shows both routes to support before any detailed steps', async ({ page }) => {
  await openApp(page, '#view=method&section=rule');
  const section = page.locator('#sec-rule');
  const guide = section.locator('.support-guide');
  await expect(guide.locator('.support-intro .outcome')).toHaveText('Supports');
  await expect(guide.locator('.outcome:visible')).toHaveCount(1);
  await expect(guide.locator(':scope > dl')).toHaveCSS('display', 'grid');
  await expect(guide.locator(':scope > dl dt')).toHaveText(['An increase or decrease was predicted', 'No effect was predicted']);
  const cases = guide.locator(':scope > dl dd');
  await expect(cases.first()).toContainText('predicted direction');
  await expect(cases.first()).toContainText('rule out a zero effect');
  await expect(cases.last()).toContainText('effects large enough to matter');
  await expect(cases.last()).toContainText('non-significant result alone is not enough');
  await expect(section.locator('details.rule[open]')).toHaveCount(0);
  const rule = section.locator('details.rule[data-rule="two-tier"]');
  await rule.locator('summary').press('Enter');
  const steps = rule.locator('.rule-steps > li');
  await expect(steps).toHaveCount(16);
  await expect(steps.nth(4)).toBeVisible();
  await expect(steps.nth(4)).toContainText('Supports');
  await expect(steps.nth(6)).toContainText('Supports');
  await rule.locator('summary').press('Space');
  await expect(steps.first()).toBeHidden();
});

test('one cover prediction links to a tested result and an untested comparison without changing the rule', async ({ page }) => {
  await openApp(page, '#view=method&section=rule&rule=direction');
  const example = page.locator('#sec-rule .support-example');
  await example.locator('summary').click();
  await expect(example.locator('dt')).toHaveText(['Supports', 'In line, not tested']);
  await expect(example).toContainText('The details use the rule selected in Explore.');
  for (const id of ['A-E3.1', 'A-E3.2']) {
    const jump = example.locator('button[data-goto="' + id + '"]');
    await jump.focus();
    await jump.press('Enter');
    const finding = sheet(page).locator('.finding.is-target');
    await expect(finding).toHaveAttribute('id', 'finding-' + id);
    await expect(finding).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(jump).toBeFocused();
    await expect.poll(async () => (await stateInAddress(page)).test).toBeUndefined();      // closing takes back a step of the history; wait until that has happened
    expect((await stateInAddress(page)).rule).toBe('direction');
  }
});
