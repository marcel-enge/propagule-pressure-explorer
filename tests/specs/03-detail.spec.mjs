// The details of one prediction: every evidence record with its outcome and reason, four ways of judging, and the way to the code.
import {
  test, expect, openApp, data, stored, hand, trace, predictions, findings, outcomes, dimensions, variables, FINDING_IDS, DEFAULT_CHOICE,
  expected, hashOf, stateInAddress, chip, choose, sheet, shown, openAllDetails, refHref,
} from './helpers.mjs';

const rule = (id) => data.assessment.rules.find((entry) => entry.id === id);
const esc = (id) => id.replace('.', '\\.');
const requirement = (id) => data.requirements.find((entry) => entry.id === id);

test('every prediction shows every result the paper reports for it, with outcome and reason', async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page, '#view=explore');
  const want = expected();
  for (const prediction of data.predictions) {
    await page.evaluate((id) => { window.location.hash = `view=explore&test=${id}`; }, prediction.id);
    const panel = sheet(page);
    await expect(panel.locator('#detail-h')).toHaveText(shown(prediction.title));
    await expect(panel.locator('.sheet-prediction')).toHaveText(shown(prediction.prediction));
    await expect(panel.locator('.sheet-kicker')).toContainText(prediction.id);
    await expect(panel.locator('.finding')).toHaveCount(prediction.findings.length);
    for (const finding of prediction.findings) {
      const block = panel.locator(`#finding-${esc(finding.id)}`);
      const outcome = want.outcomeOf[finding.id];
      await expect(block).toHaveAttribute('data-outcome', outcome);
      await expect(block.locator('.finding-head .outcome')).toHaveText(outcomes[outcome].label);
      await expect(block.locator('.finding-head h4')).toContainText(shown(finding.label));
      await expect(block.locator('.finding-result')).toHaveText(shown(finding.result));
      // the reason is the reason of the rule step that the Python implementation found (stored in data/trace.json)
      const step = trace.findings[finding.id].rule;
      expect(step.outcome).toBe(outcome);
      await expect(block.locator('.finding-because')).toHaveText(rule(DEFAULT_CHOICE.rule).steps[step.step - 1].because);
      await expect(block.locator('.finding-facts')).toContainText(shown(finding.stats));
      await expect(block.locator('.finding-facts')).toContainText(variables[finding.term].name);
    }
  }
});

test('numbers set by hand from the papers stand in the record of each result', async ({ page }) => {
  for (const item of hand.numbers.cases) {
    await openApp(page, `#view=explore&result=${item.id}`);
    const block = sheet(page).locator(`#finding-${esc(item.id)}`);
    for (const text of item.contains) await expect(block, `${item.id}: ${text}`).toContainText(text);
  }
});

test('a link to one evidence record opens the details at that result', async ({ page }) => {
  await openApp(page, '#view=explore&result=A-E9.1');
  await expect(sheet(page)).toBeVisible();
  const block = sheet(page).locator('#finding-A-E9\\.1');
  await expect(block).toHaveClass(/is-target/);
  await expect(block).toBeFocused();
  await expect(block).toBeInViewport();
  expect(await stateInAddress(page)).toEqual({ view: 'explore', test: 'A-E9', result: 'A-E9.1' });
  // a link to the prediction alone starts at the top
  await openApp(page, '#view=explore&test=A-E3');
  await expect(sheet(page).locator('#detail-h')).toBeFocused();
  await expect(sheet(page).locator('.finding.is-target')).toHaveCount(0);
});

test('the day-84 results on the third introduction keep their properties apart', async ({ page }) => {
  // presence: counts without a test, read after all introductions had ended
  await openApp(page, '#view=explore&result=A-E9.1');
  let block = sheet(page).locator('#finding-A-E9\\.1');
  await expect(block).toHaveAttribute('data-outcome', 'inline');
  await block.locator('details:has-text("How this result is classified") > summary').click();
  await expect(block.locator('.classified > div[data-dimension="test"]')).toHaveAttribute('data-value', 'descriptive');
  await expect(block.locator('.classified > div[data-dimension="supply"]')).toHaveAttribute('data-value', 'ended');
  // our own test of the counts is shown as our own check and does not make the result a tested one
  await expect(block.locator('.own-check')).toContainText('our own check');
  await expect(sheet(page).locator('.judgements')).toContainText('Fisher');

  // cover: a reported rank test, but cover is not presence
  await openApp(page, '#view=explore&result=A-E11.1');
  block = sheet(page).locator('#finding-A-E11\\.1');
  await expect(block).toHaveAttribute('data-outcome', 'supports');
  await expect(block.locator('.finding-facts')).toContainText('W = 156');
  expect(predictions['A-E11'].success).not.toBe('persist');

  // required together, neither qualifies, and each block says which requirement it fails
  await openApp(page, `#view=explore&${hashOf({ tested: 'tested', success: 'unsupplied' }).slice(1)}&test=A-E9`);
  await expect(sheet(page).locator('#finding-A-E9\\.1')).toHaveAttribute('data-kept', 'false');
  await expect(sheet(page).locator('#finding-A-E9\\.1 .finding-meets')).toContainText(`‘${requirement('tested').label}’`);
  await expect(sheet(page).locator('#finding-A-E9\\.1 .finding-meets')).not.toContainText(`‘${requirement('success').label}’`);
  await expect(sheet(page).locator('.sheet-status')).toHaveText(/No evidence record meets your requirements/);
  await page.evaluate(() => { window.location.hash = 'view=explore&tested=tested&success=unsupplied&test=A-E11'; });
  await expect(sheet(page).locator('#finding-A-E11\\.1')).toHaveAttribute('data-kept', 'false');
  await expect(sheet(page).locator('#finding-A-E11\\.1 .finding-meets')).toContainText(`‘${requirement('success').label}’`);
  await expect(sheet(page).locator('#finding-A-E11\\.1 .finding-meets')).not.toContainText(`‘${requirement('tested').label}’`);
});

test('under requirements, every result says whether it meets them', async ({ page }) => {
  const choice = { identification: 'separable' };
  const want = expected(choice);
  for (const id of ['D-E7', 'A-E4', 'K-E2']) {
    await openApp(page, `#view=explore&${hashOf(choice).slice(1)}&test=${id}`);
    for (const finding of predictions[id].findings) {
      const block = sheet(page).locator(`#finding-${esc(finding.id)}`);
      const kept = want.kept.includes(finding.id);
      await expect(block).toHaveAttribute('data-kept', String(kept));
      await expect(block.locator('.finding-meets')).toHaveText(kept ? 'Meets your requirements.' : /^Does not meet your requirements: ‘Cause and effect’/);
    }
    const keptCount = predictions[id].findings.filter((finding) => want.kept.includes(finding.id)).length;
    await expect(sheet(page).locator('.sheet-status')).toContainText(keptCount ? `${keptCount} of ${predictions[id].findings.length} evidence record` : 'No evidence record meets your requirements');
  }
});

test('the chain leads from the hypothesis through the study hypothesis to the prediction and its results', async ({ page }) => {
  for (const id of ['D-E2', 'K-E1', 'A-E9']) {
    const prediction = predictions[id];
    const hypothesis = data.studyHypotheses.find((entry) => entry.id === prediction.hypothesis);
    await openApp(page, `#view=explore&test=${id}`);
    const rows = sheet(page).locator('ol.chain > li');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText(shown(data.hypothesis.plain));
    await expect(rows.nth(1)).toContainText(shown(hypothesis.label));
    await expect(rows.nth(1)).toContainText(shown(hypothesis.text));
    await expect(rows.nth(2)).toContainText(shown(prediction.prediction));
    for (const finding of prediction.findings) await expect(rows.nth(3)).toContainText(shown(finding.label));
    // where the expected direction comes from is said in words, with its places in the paper
    const source = dimensions.directionSource.values.find((value) => value.id === prediction.direction.source);
    await expect(sheet(page).locator('.chain-facts')).toContainText(source.label);
    await expect(sheet(page).locator('.chain-facts')).toContainText(shown(prediction.direction.why));
  }
});

test('the expected direction never rests on a paper’s results or discussion', async ({ page }) => {
  await openApp(page, '#view=explore&test=A-E9');
  // A-E9 is asked as an open question; the direction is the general hypothesis’s, and the page says so
  await expect(sheet(page).locator('.chain-facts')).toContainText('the general hypothesis');
  for (const prediction of data.predictions) {
    for (const ref of prediction.direction.refs) expect(['results', 'discussion'], `${prediction.id}: ${ref.where}`).not.toContain(ref.part);
  }
});

test('four ways of judging stand side by side: the workbook, the authors, the rules, our own checks', async ({ page }) => {
  for (const id of ['D-E1', 'D-E4', 'K-E2', 'A-E5']) {
    const prediction = predictions[id];
    await openApp(page, `#view=explore&test=${id}`);
    const rows = sheet(page).locator('.judgements > div');
    await expect(rows).toHaveCount(4);
    if (prediction.expert) {
      await expect(rows.nth(0)).toContainText(prediction.expert.code);
      await expect(rows.nth(0)).toContainText(`rows ${prediction.expert.rows.join(', ')}`);
    } else if (prediction.study === 'drake2005') {
      await expect(rows.nth(0)).toContainText('no row corresponds to this prediction');
    } else {
      await expect(rows.nth(0)).toContainText('No expert coding exists');
    }
    await expect(rows.nth(1)).toContainText(shown(prediction.authors.text));
    // one column per rule, one row per result, with the outcome the Python rules give under that rule
    const table = rows.nth(2).locator('table');
    await expect(table.locator('thead th')).toHaveCount(1 + data.assessment.rules.length);
    for (const finding of prediction.findings) {
      const cells = table.locator(`tbody tr:has(th:text-is("${finding.id}")) td`);
      const index = FINDING_IDS.indexOf(finding.id);
      await expect(cells).toHaveText(data.assessment.rules.map((entry) => outcomes[stored.outcomes[entry.id][DEFAULT_CHOICE.reporting][index]].label));
    }
    await expect(table.locator('td.is-chosen')).toHaveCount(prediction.findings.length);
  }
  // only the laboratory study is coded in the workbook, in two rows
  expect(data.predictions.filter((prediction) => prediction.expert).map((prediction) => prediction.id)).toEqual(['D-E1', 'D-E4', 'D-E6']);
});

test('from a result to the code: where it is stored, which step decides it, what recomputes and tests it', async ({ page }) => {
  for (const id of ['D-E7', 'K-E2', 'A-E9']) {
    await openApp(page, `#view=explore&test=${id}`);
    const table = sheet(page).locator('#trace-table');
    await expect(table.locator('tbody tr')).toHaveCount(predictions[id].findings.length);
    for (const finding of predictions[id].findings) {
      const entry = trace.findings[finding.id];
      const row = table.locator(`tr[data-finding="${finding.id}"]`);
      await expect(row.locator('code')).toHaveText(entry.pointer);
      await expect(row.locator('td').nth(1)).toContainText(`step ${entry.rule.step} of the rule ‘${entry.rule.id}’`);
      for (const check of entry.checks) await expect(row.locator(`a[href="${check.script}"]`)).toHaveCount(1);
      for (const path of entry.tests) await expect(row.locator(`a[href="${path}"]`)).toHaveCount(1);
    }
    // the functions are named with file and line
    for (const role of ['values', 'judge', 'requirements']) {
      for (const place of trace.functions[role]) await expect(sheet(page).locator('.trace-facts')).toContainText(`${place.name} (${place.file}, line ${place.line})`);
    }
    await expect(sheet(page).locator('.trace-facts')).toContainText('python3 scripts/verify.py quick');
  }
  // the record itself can be read; it is the entry of the data file, field for field
  await sheet(page).locator('details:has-text("Show the record") > summary').click();
  await expect(sheet(page).locator('.record')).toContainText('"id": "A-E9"');
  expect(JSON.parse(await sheet(page).locator('.record').textContent())).toEqual(predictions['A-E9']);
});

test('the rate results show the same data analysed in eight ways', async ({ page }) => {
  for (const id of ['A-E5.1', 'A-E7.1']) {
    const robustness = findings[id].finding.robustness;
    await openApp(page, `#view=explore&result=${id}`);
    const block = sheet(page).locator(`#finding-${esc(id)}`);
    const forest = block.locator('.forest');
    await expect(forest).toBeVisible();                      // open, because the link points at this result
    await expect(forest.locator('tbody tr')).toHaveCount(8);
    await expect(forest.locator('tbody tr.is-published')).toHaveCount(1);
    for (const row of robustness.rows) {
      const number = (value) => (Number(value.toFixed(4)) === 0 ? '0' : value.toFixed(4).replace('-', '−'));
      await expect(forest.locator(`tr[data-row="${row.id}"] .forest-number`)).toContainText(`${number(row.estimate)} (${number(row.low)} to ${number(row.high)})`);
      await expect(forest.locator(`tr[data-row="${row.id}"]`)).toHaveAttribute('data-clear', String(row.low > 0 || row.high < 0));
    }
    const clear = robustness.rows.filter((row) => row.low > 0 || row.high < 0).length;
    await expect(forest.locator('.forest-note')).toContainText(`In ${clear} of 8 versions the interval excludes zero`);
  }
});

test('the sheet closes with its button, with Escape and with a click beside it, and returns the focus', async ({ page }) => {
  await openApp(page, '#view=explore');
  for (const close of [
    () => page.locator('#detail-close').click(),
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(10, 300),
  ]) {
    await chip(page, 'K-E1').click();
    await expect(sheet(page)).toBeVisible();
    expect((await stateInAddress(page)).test).toBe('K-E1');
    await close();
    await expect(sheet(page)).toBeHidden();
    await expect(chip(page, 'K-E1')).toBeFocused();
    await expect.poll(async () => (await stateInAddress(page)).test).toBeUndefined();
    await expect(chip(page, 'K-E1')).toBeFocused();          // still there after the address has settled
  }
});

test('Previous and Next walk through all predictions in the order of the file', async ({ page }) => {
  await openApp(page, `#view=explore&test=${data.predictions[0].id}`);
  for (const [index, prediction] of data.predictions.entries()) {
    await expect(sheet(page).locator('#detail-h')).toHaveText(shown(prediction.title));
    await expect(sheet(page).locator('.sheet-nav .small')).toHaveText(`${index + 1} of ${data.predictions.length}`);
    await page.locator('#detail-next').click();
  }
  await expect(sheet(page).locator('#detail-h')).toHaveText(shown(data.predictions[0].title));       // wraps around
  await page.locator('#detail-prev').click();
  await expect(sheet(page).locator('#detail-h')).toHaveText(shown(data.predictions.at(-1).title));
  // after walking on, closing returns to the chip of the prediction that was open last
  await page.locator('#detail-close').click();
  await expect(chip(page, data.predictions.at(-1).id)).toBeFocused();
});

test('every source of a result is given with its place and a link', async ({ page }) => {
  for (const id of ['D-E1.1', 'K-E2.1', 'A-E9.1']) {
    await openApp(page, `#view=explore&result=${id}`);
    const block = sheet(page).locator(`#finding-${esc(id)}`);
    await block.locator(':scope > details.refs > summary').click();
    const items = block.locator(':scope > details.refs .ref');
    await expect(items).toHaveCount(findings[id].finding.refs.length);
    for (const [index, ref] of findings[id].finding.refs.entries()) {
      await expect(items.nth(index).locator('.ref-where')).toContainText(shown(ref.where));
      await expect(items.nth(index).locator('a')).toHaveAttribute('href', refHref(ref));
      await expect(items.nth(index).locator('a')).toHaveAttribute('rel', 'noopener noreferrer');
    }
  }
});

test('a classification points to the statements it rests on, and the link leads there', async ({ page }) => {
  await openApp(page, '#view=explore&test=A-E9');
  await openAllDetails(page);
  const link = sheet(page).locator('.classified .classified-see button').first();
  const title = await link.textContent();
  await link.click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'compare');
  const target = page.locator('.statement.is-target');
  await expect(target).toHaveCount(1);
  await expect(target.locator('.statement-title').first()).toHaveText(title);
  await expect(target).toBeFocused();
});

test('Back closes the details and Forward opens them again; closing by hand leaves no dead step behind', async ({ page }) => {
  await openApp(page);
  await page.locator('#nav a[data-view="explore"]').click();
  await chip(page, 'A-E2').click();
  await expect(sheet(page)).toBeVisible();
  await page.goBack();
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'explore');
  await expect(chip(page, 'A-E2')).toBeFocused();
  await page.goForward();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).locator('#detail-h')).toHaveText(shown(predictions['A-E2'].title));
  // closing with the button takes the step back, so one more Back leaves the explorer for the overview
  await page.locator('#detail-close').click();
  await expect(sheet(page)).toBeHidden();
  await expect.poll(async () => (await stateInAddress(page)).test).toBeUndefined();
  await page.goBack();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'overview');
});

test('details opened from a link close without leaving the page', async ({ page }) => {
  await openApp(page, '#view=explore&test=A-E2');
  await page.locator('#detail-close').click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'explore');
  expect(await stateInAddress(page)).toEqual({ view: 'explore' });
  await expect(chip(page, 'A-E2')).toBeFocused();
});

const finalCounts = [
  ['A-E2.3', 'Pieces added each time', [['4', '13 of 30'], ['8', '13 of 30'], ['16', '15 of 30']]],
  ['A-E9.1', 'Number of additions', [['1', '9 of 30'], ['2', '4 of 30'], ['3', '28 of 30']]],
];

for (const [id, label, rows] of finalCounts) {
  test('four questions with the original survey counts for ' + id, async ({ page }) => {
    await openApp(page, '#view=explore&success=unsupplied');
    const trigger = page.locator('#ex-summary [data-record="' + id + '"]');
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveText(/View counts and explanation/);
    await trigger.press('Enter');
    const target = sheet(page).locator('.finding.is-target');
    await expect(target).toHaveAttribute('data-finding', id);
    await expect(target).toBeFocused();
    const guide = target.locator('.finding-guide');
    await expect(guide).toBeVisible();
    await expect(guide.getByRole('heading', { level: 5 })).toHaveCount(4);
    await expect(guide.locator('.guide-step p').first()).toContainText('90 rock pools');
    await expect(guide.locator('h5').nth(1)).toContainText('What does the hypothesis predict?');
    await expect(guide.locator('h5').last()).toContainText('What does this mean for the hypothesis?');
    const table = guide.getByRole('table', { name: /after 12 weeks/ });
    await expect(table.locator('thead th')).toHaveText([label, 'Pools with the plant after 12 weeks']);
    await expect(table.locator('th:not([scope])')).toHaveCount(0);
    expect(await table.locator('tbody tr').evaluateAll((rs) => rs.map((r) =>
      Array.from(r.cells, (cell) => cell.textContent)))).toEqual(rows);
    await expect(guide.locator('.guide-limit')).toContainText('no statistical test for this comparison at week 12');
    if (id === 'A-E2.3') {
      await expect(guide).toContainText('two more pools');
      await expect(guide).toContainText('the same for 4 and 8');
    } else {
      await expect(guide).toContainText('13 of 60');
      await expect(guide).toContainText('after the flood');
      await expect(guide).toContainText('timing');
      await expect(guide).toContainText('no steady rise');
      await expect(sheet(page).locator('.sheet-status')).toContainText('1 of 1 evidence record meets your requirements');
    }
    const credit = target.locator('.guide-source');
    await expect(credit.locator('a').first()).toHaveAttribute('href', 'https://doi.org/10.5281/zenodo.21266684');
    await expect(credit.locator('a').last()).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
    await target.locator('summary', { hasText: 'Reported figures and assessment' }).click();
    await expect(target.locator('.finding-facts')).toBeVisible();
    await target.locator('summary', { hasText: 'Where is this reported?' }).click();
    await expect(target.locator('details[open]')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(page.locator('#ex-number')).toHaveText('2');
  });
}

test('the short explanation follows the surviving records and assessment rule', async ({ page }) => {
  await openApp(page, '#view=explore&success=unsupplied&identification=separable');
  await expect(page.locator('[data-explanation]')).toHaveCount(1);
  await expect(page.locator('[data-explanation]')).toHaveAttribute('data-explanation', 'A-E2.3');
  await expect(page.locator('.selection-conclusion')).not.toContainText('Both results');
  await openApp(page, '#view=explore&success=unsupplied&tested=tested');
  await expect(page.locator('.selection-explanation')).toHaveCount(0);
  await openApp(page, '#view=explore&success=unsupplied&rule=direction');
  await expect(page.locator('.selection-conclusion')).toContainText('assessment rule');
  await openApp(page, '#view=explore&result=A-E2.1');
  await expect(page.locator('.finding.is-target .finding-guide')).toHaveCount(0);
  await openApp(page, '#view=explore&result=A-E11.1');
  await expect(page.locator('.finding.is-target .finding-guide')).toHaveCount(0);
});

test('a different final count cannot keep the written interpretation', async ({ page }) => {
  const alternate = structuredClone(data);
  const pool = alternate.figures.armstrongPools.pools[0];
  pool.present = pool.present.slice(0, -1) + (pool.present.endsWith('1') ? '0' : '1');
  await page.route('**/data/evidence.json', (route) => route.fulfill({ json: alternate }));
  await openApp(page, '#view=explore&success=unsupplied');
  await expect(page.locator('.selection-explanation')).toHaveCount(0);
  await expect(page.locator('#ex-summary [data-record]')).toHaveCount(2);
  await page.locator('#ex-summary [data-record]').first().click();
  await expect(sheet(page).locator('.finding.is-target .finding-guide')).toHaveCount(0);
  await expect(sheet(page).locator('.finding.is-target .finding-facts')).toBeVisible();
});

test('water flea conditions are visible before the results and lead to the experiment', async ({ page }) => {
  await openApp(page, '#view=explore');
  const source = data.statements.find((entry) => entry.id === 'D-C2');
  const experiment = source.refs.find((ref) => ref.where === '2(a) Experiment');
  expect(experiment.anchor).toBe('sec3');
  for (const [width, height] of [[1366, 768], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const id of ['D-E4', 'D-E5']) {
      const entry = chip(page, id);
      await entry.press('Enter');
      const panel = sheet(page);
      await expect(panel.locator('#detail-h')).toBeFocused();
      const note = panel.locator('.rearing-note');
      await expect(note.locator('strong')).toHaveText('How the water fleas were kept');
      await expect(note.locator('p')).toHaveText('The water fleas had an unlimited supply of cultured algae. All were females that could reproduce without mating.');
      await expect(note).toBeInViewport({ ratio: 1 });
      await expect(panel.locator('.sheet-head + .rearing-note + .sheet-section #results-h')).toHaveCount(1);
      const sources = note.locator('summary');
      await sources.press('Enter');
      await expect(note.locator('a')).toHaveAttribute('href', refHref(experiment));
      await expect(note.locator('a')).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(note.locator('.ref-where')).toHaveText('2(a) Experiment');
      await sources.press('Enter');
      await page.keyboard.press('Escape');
      await expect(entry).toBeFocused();
      await expect.poll(async () => (await stateInAddress(page)).test).toBeUndefined();      // closing takes back a step of the history; wait until that has happened
    }
  }
});

test('water flea conditions follow the study across all predictions', async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page, '#view=explore');
  for (const prediction of data.predictions) {
    await page.evaluate((id) => { window.location.hash = 'view=explore&test=' + id; }, prediction.id);
    const panel = sheet(page);
    await expect(panel.locator('#detail-h')).toHaveText(shown(prediction.title));
    const applicable = prediction.study === 'drake2005' && prediction.relation.conditions.includes('D-C2');
    await expect(panel.locator('.rearing-note')).toHaveCount(applicable ? 1 : 0);
  }
});

test('prediction details reflow at 320 pixels with twice the text size', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page, '#view=explore');
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  for (const prediction of data.predictions) {
    await page.evaluate((id) => { window.location.hash = 'view=explore&test=' + id; }, prediction.id);
    const panel = sheet(page);
    await expect(panel.locator('.sheet-kicker')).toContainText(prediction.id);
    await expect(panel.locator('.trace-facts')).toBeVisible();
    const width = await panel.evaluate((node) => {
      const field = node.querySelector('.trace-facts dd');
      const heading = node.querySelector('.sheet-kicker');
      return { extra: node.scrollWidth - node.clientWidth, field: field.clientWidth, heading: heading.clientWidth };
    });
    expect(width.extra, prediction.id).toBe(0);
    expect(width.field, prediction.id).toBeGreaterThan(180);
    expect(width.heading, prediction.id).toBeGreaterThan(180);
  }
});
