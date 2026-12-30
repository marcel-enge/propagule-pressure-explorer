// Side by side: the four parts of the framework, the ten differences, and the three questions with their small models.
import {
  test, expect, openApp, finishVisit, data, conclusions, derived, hand, studies, statements, predictions, STUDY_IDS, expected, stateInAddress, choose, sheet, shown,
} from './helpers.mjs';

const PART_NAMES = { H: 'Hypothesis', O: 'Operationalization', C: 'Context', E: 'Evidence' };
const ALL_PARTS = ['H', 'O', 'C', 'E', 'X', 'Q'];

/** Where the six parts to choose from stand, where the heading stands, and what follows them. Places are in px from the top left of the document. */
const partChoice = (page) => page.evaluate(() => {
  const box = (element) => { const r = element.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY, r.width, r.height]; };
  const follows = (first, second) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
  const group = document.querySelector('#view .choice-part');
  const spans = [...group.querySelectorAll('.option > span')];
  const heading = document.querySelector('#view-h');
  const intro = document.querySelector('#view .view-intro');
  const body = document.querySelector('#view .part-body');
  return {
    labels: spans.map((span) => span.textContent), options: spans.map(box), heading: box(heading), headingSize: getComputedStyle(heading).fontSize,
    columns: new Set(spans.map((span) => Math.round(span.getBoundingClientRect().left))).size,
    rows: new Set(spans.map((span) => Math.round(span.getBoundingClientRect().top))).size,
    textSizes: [...new Set(spans.map((span) => getComputedStyle(span).fontSize))],
    labelWidth: group.querySelector('.choice-label').getBoundingClientRect().width,
    inOrder: follows(heading, group) && follows(group, intro) && follows(intro, body),
    stacked: group.getBoundingClientRect().top >= heading.getBoundingClientRect().bottom && intro.getBoundingClientRect().top >= group.getBoundingClientRect().bottom
      && body.getBoundingClientRect().top >= intro.getBoundingClientRect().bottom,
    fits: spans.every((span) => { const r = span.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && span.scrollWidth <= span.clientWidth + 1; }),
    sideways: document.documentElement.scrollWidth > innerWidth,
  };
});
/** Two lists of boxes agree to half a pixel. */
const samePlaces = (now, before) => now.length === before.length && now.every((box, i) => box.every((value, j) => Math.abs(value - before[i][j]) <= 0.5));
const models = Object.fromEntries(conclusions.models.map((model) => [model.id, model]));
const verdictLabel = (id) => conclusions.verdicts.find((entry) => entry.id === id).label;
const isNote = (statement) => Boolean(statement.note) || statement.part === 'N' || statement.basis === 'check';

test('the four parts of the framework are shown side by side, each statement with its basis and its sources', async ({ page }) => {
  await openApp(page, '#view=compare');
  for (const part of Object.keys(PART_NAMES)) {
    await choose(page, 'part', part);
    await expect(page.locator('#part-h')).toHaveText(PART_NAMES[part]);
    await expect(page.locator('.part-question')).toHaveText(data.facets.partQuestions[part].question);
    expect((await stateInAddress(page)).part ?? 'H').toBe(part);
    await expect(page.locator('.part > .cols > .col')).toHaveCount(3);
    for (const id of STUDY_IDS) {
      const column = page.locator(`.part > .cols > .col[data-study="${id}"]`);
      const own = data.statements.filter((statement) => statement.study === id && (statement.part === part || (part === 'E' && statement.part === 'N')));
      const shownIds = await column.locator('.statement[data-statement]').evaluateAll((all) => all.map((element) => element.dataset.statement));
      expect(shownIds.sort(), `${part} ${id}`).toEqual(own.map((statement) => statement.id).sort());
      for (const statement of own.filter((entry) => !isNote(entry))) {
        const block = column.locator(`#statement-${statement.id}`);
        await expect(block.locator('.statement-title')).toHaveText(shown(statement.title));
        await expect(block.locator('.statement-text')).toHaveText(shown(statement.text));
        await expect(block.locator('.basis')).toHaveClass(new RegExp(`basis-${statement.basis}`));
        await expect(block.locator('details.refs .more-count')).toHaveText(new RegExp(`^ ${statement.refs.length} place`));
      }
      // notes and own checks are folded to their titles
      await expect(column.locator('.statement.is-folded')).toHaveCount(own.filter(isNote).length);
    }
  }
});

test('Hypothesis: each study’s question, and what its results can be generalized to', async ({ page }) => {
  await openApp(page, '#view=compare&part=H');
  for (const id of STUDY_IDS) {
    const column = page.locator(`.col[data-study="${id}"]`);
    await expect(column.locator('.col-question')).toHaveText(shown(studies[id].question));
    await expect(column).toContainText(shown(studies[id].scope.unit));
    await expect(column).toContainText(shown(studies[id].scope.generalisation));
    // none of the three compares species, which is what the hypothesis is about
    expect(studies[id].scope.comparison).toMatch(/within/);
  }
});

test('Evidence: the evidence records hang on predictions, and the predictions on study hypotheses', async ({ page }) => {
  await openApp(page, '#view=compare&part=E');
  const want = expected();
  for (const id of STUDY_IDS) {
    const column = page.locator(`.col[data-study="${id}"]`);
    const hypotheses = data.studyHypotheses.filter((hypothesis) => hypothesis.study === id);
    await expect(column.locator('.hierarchy-level')).toHaveText(hypotheses.map((hypothesis) => shown(hypothesis.label)));
    const own = data.predictions.filter((prediction) => prediction.study === id);
    await expect(column.locator('.hierarchy [data-goto]')).toHaveCount(own.length);
    for (const prediction of own) {
      const row = column.locator(`.hierarchy li:has([data-goto="${prediction.id}"])`);
      const shapes = await row.locator('.outcome-icon').evaluateAll((all) => all.map((icon) => [...icon.classList].find((name) => /^outcome-(?!icon)/.test(name)).replace('outcome-', '')));
      expect(shapes, prediction.id).toEqual(prediction.findings.map((finding) => want.outcomeOf[finding.id]));
    }
  }
  await page.locator('.hierarchy [data-goto="K-E2"]').click();
  await expect(sheet(page).locator('#detail-h')).toHaveText(shown(predictions['K-E2'].title));
});

test('the ten differences: each profiled on four layers, never forced into one of two kinds', async ({ page }) => {
  await openApp(page, '#view=compare&part=X');
  const layers = data.contrastLayers.layers;
  const label = (value) => data.contrastLayers.values.find((entry) => entry.id === value).label;
  await expect(page.locator('#layer-table tbody tr')).toHaveCount(data.contrasts.length);
  await expect(page.locator('.contrast')).toHaveCount(data.contrasts.length);
  for (const contrast of data.contrasts) {
    const row = page.locator(`#layer-table tr[data-contrast="${contrast.id}"]`);
    await expect(row.locator('td')).toHaveText(layers.map((layer) => new RegExp(label(contrast.layers[layer.id].value))));
    const card = page.locator(`#contrast-${contrast.id}`);
    await expect(card.locator('h3')).toHaveText(shown(contrast.title));
    await expect(card.locator('.layer')).toHaveCount(layers.length);
    for (const layer of layers) {
      const entry = contrast.layers[layer.id];
      await expect(card.locator(`.layer[data-layer="${layer.id}"]`)).toHaveAttribute('data-value', entry.value);
      await expect(card.locator(`.layer[data-layer="${layer.id}"] .layer-why`)).toHaveText(shown(entry.why));
    }
    for (const id of STUDY_IDS) await expect(card.locator(`.contrast-cols > p[data-study="${id}"]`)).toContainText(shown(contrast.perStudy[id]));
    // when the studies would be measuring the same thing is said for every difference
    expect(contrast.layers.equivalentIf.length).toBeGreaterThan(20);
  }
  // sorted from the most far-reaching difference to the least
  const changed = await page.locator('.contrast').evaluateAll((all) => all.map((card) => Number(card.dataset.changed)));
  expect(changed).toEqual([...changed].sort((a, b) => b - a));
  // the table leads to the card
  const last = data.contrasts.at(-1);
  await page.locator(`#layer-table tr[data-contrast="${last.id}"] a`).click();
  await expect(page.locator(`#contrast-${last.id}`)).toBeFocused();
  // a statement that a difference rests on can be opened in its place
  const basis = data.contrasts[0].basis[0];
  await page.locator(`#contrast-${data.contrasts[0].id} button`, { hasText: new RegExp(`^${basis}$`) }).click();
  await expect(page.locator(`#statement-${basis}`)).toBeFocused();
});

test('three questions, each with its own address', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q');
  await expect(page.locator('.lens-tab')).toHaveText(conclusions.lenses.map((lens) => lens.title));
  for (const lens of conclusions.lenses) {
    await page.locator(`.lens-tab[data-lens="${lens.id}"]`).click();
    await expect(page.locator('#lens-h')).toHaveText(lens.title);
    await expect(page.locator(`.lens-tab[data-lens="${lens.id}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator(`.lens-tab[data-lens="${lens.id}"]`)).toBeFocused();
    expect((await stateInAddress(page)).lens ?? 'conclude').toBe(lens.id);
    // four kinds of statement are told apart everywhere
    await expect(page.locator('.lens .kinds .kind')).toHaveText(conclusions.kinds.map((kind) => kind.label));
  }
});

test('every small model: the verdicts shown are the ones that the Python implementation derives', async ({ page }) => {
  test.setTimeout(120_000);
  const places = [
    ...conclusions.lenses.find((lens) => lens.id === 'conclude').models.map((id) => ['conclude', id]),
    ...conclusions.lenses.find((lens) => lens.id === 'success').models.map((id) => ['success', id]),
    ['constant', 'sameTotal', 'sametotal'], ['constant', 'sameRate', 'contrast'], ['constant', 'moreEvents', 'recency'], ['constant', 'interaction', 'additivity'],
  ];
  expect(new Set(places.map((place) => place.at(-1)))).toEqual(new Set(Object.keys(models)));
  for (const [lens, open, modelId = open] of places) {
    const model = models[modelId];
    await openApp(page, `#view=compare&part=Q&lens=${lens}&model=${open}`);
    const card = page.locator(`#model-${modelId}`);
    const question = data.questions.find((entry) => entry.id === modelId);
    await expect(card.locator('h3')).toHaveText(question.ask);                                      // the short question is the heading
    await expect(card.locator('.in-short')).toHaveText(`In short: ${question.answer}`);            // and its short answer comes before anything else
    await expect(card.locator('.model-title')).toHaveText(shown(model.title));
    await expect(card.locator('.statement-row')).toHaveCount(model.statements.length);
    for (const [key, verdicts] of Object.entries(derived.models[modelId].verdicts)) {
      const active = key === 'none' ? [] : key.split('+');
      for (const assumption of model.assumptions ?? []) await card.locator(`.assumptions input[value="${assumption.id}"]`).setChecked(active.includes(assumption.id));
      for (const statement of model.statements) {
        const row = card.locator(`.statement-row[data-statement="${statement.id}"]`);
        await expect(row, `${modelId} ${key} ${statement.id}`).toHaveAttribute('data-verdict', verdicts[statement.id]);
        await expect(row.locator('.verdict')).toContainText(verdictLabel(verdicts[statement.id]));
        await expect(row.locator('.statement-claim')).toHaveText(shown(statement.text));
      }
    }
  }
});

test('a verdict is never a matter of the slider: it holds for every possibility, or it is open', async ({ page }) => {
  // Caught is not the same as present: whatever the sliders are set to, the verdicts stay the same
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=detection');
  const card = page.locator('#model-detection');
  // The page shell may finish before the model file. An empty list is never a reference.
  const statements = models.detection.statements;
  const rows = card.locator('.statement-row');
  await expect(rows).toHaveCount(statements.length);
  const before = await rows.evaluateAll((all) => all.map((row) => row.dataset.verdict));
  expect(before).toEqual(statements.map(({ id }) => derived.models.detection.verdicts.none[id]));
  await card.locator('.presets button').last().click();
  expect(await card.locator('.statement-row').evaluateAll((all) => all.map((row) => row.dataset.verdict))).toEqual(before);
  // but the sentence says what is the case at the setting shown
  await expect(card.locator('.statement-row[data-verdict="open"]').first()).toContainText('At the setting shown it is false.');
  // an assumption changes what follows, and the page says that the verdict now depends on it
  await card.locator('.assumptions input[value="complete"]').check();
  await expect(card.locator('.statement-row').nth(2)).toHaveAttribute('data-verdict', derived.models.detection.verdicts.complete[models.detection.statements[2].id]);
  await expect(card).toContainText('This depends on what you chose to assume.');
});

test('values worked out by hand appear in the models', async ({ page }) => {
  const format = (text) => text.replace('-', '−');
  for (const item of hand.conclusions.cases.filter((entry) => entry.at && entry.quantity)) {
    const model = models[item.model];
    const lens = conclusions.lenses.find((entry) => (entry.models ?? []).includes(item.model) || (entry.questions ?? []).some((question) => (question.models ?? []).includes(item.model)));
    const question = (lens.questions ?? []).find((entry) => (entry.models ?? []).includes(item.model));
    const open = question ? question.id : item.model;
    const withState = Object.entries(item.at).map(([name, value]) => `${name}:${value}`).join(';');
    if (lens.id === 'constant' && item.model === 'recency') continue;       // opened below, through its own question
    await openApp(page, `#view=compare&part=Q&lens=${lens.id}&model=${open}&with=${withState}`);
    const card = page.locator(`#model-${item.model}`);
    for (const [name, value] of Object.entries(item.quantity)) {
      const quantity = model.quantities.find((entry) => entry.id === name);
      if (!quantity) continue;                                               // a derived name that the model does not display
      const cell = card.locator(`.q[data-quantity="${name}"] .q-value`);
      const [numerator, denominator = '1'] = value.split('/');
      if (quantity.format === 'share') {
        const percent = Math.round((1000 * Number(numerator)) / Number(denominator)) / 10;
        await expect(cell, `${item.model} ${withState} ${name}`).toContainText(`(${percent}%)`);
      } else if (denominator === '1') {
        if (quantity.format === 'points') await expect(cell).toContainText(`${Number(numerator) > 0 ? '+' : ''}${format(String(Number(numerator) * 100))} points`);
        else await expect(cell, `${item.model} ${withState} ${name}`).toHaveText(format(numerator));
      } else {
        await expect(cell, `${item.model} ${withState} ${name}`).toContainText(format(value));
      }
    }
  }
});

test('the state of a model is part of the address and is restored', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=turions');
  const card = page.locator('#model-turions');
  const slider = card.locator('input[type="range"]');
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  const parameter = models.turions.parameters[0];
  await expect(card.locator('.p-value')).toHaveText(String(parameter.default + 1));
  expect((await stateInAddress(page)).with).toBe(`x:${parameter.default + 1}`);
  await card.locator('.assumptions input').check();
  expect((await stateInAddress(page)).with).toBe(`x:${parameter.default + 1};assume:archive`);
  const address = await page.evaluate(() => window.location.href);
  await finishVisit(page);
  await page.goto('about:blank');
  await page.goto(address);
  await expect(page.locator('#model-turions .p-value')).toHaveText(String(parameter.default + 1));
  await expect(page.locator('#model-turions .assumptions input')).toBeChecked();
  // a preset sets the control and the numbers together
  await page.locator('#model-turions .presets button').first().click();
  await expect(page.locator('#model-turions .p-value')).toHaveText(String(models.turions.presets[0].set.x));
  // a value outside the possible range is not taken over from an address
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=turions&with=x:99');
  await expect(page.locator('#model-turions .p-value')).toHaveText(String(parameter.default));
});

test('counts keep their denominators: a share is shown as ‘10 of 12’, never as a reduced fraction', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=detection');
  const shares = page.locator('#model-detection .q-share .q-value');
  await expect(shares).toHaveCount(models.detection.quantities.filter((item) => item.format === 'share').length);
  const values = await shares.allTextContents();
  expect(values[0]).toBe('10 of 12 (83.3%)');
  expect(values[1]).toBe('3 of 19 (15.8%)');
  for (const text of values) expect(text).toMatch(/^\d+ of \d+ \(\d+(\.\d)?%\)$/);
});

test('What are we holding constant? Four comparisons and the question of how two components act together, and what each study can say to each', async ({ page }) => {
  const lens = conclusions.lenses.find((entry) => entry.id === 'constant');
  await openApp(page, '#view=compare&part=Q&lens=constant');
  await expect(page.locator('input[name="constant"]')).toHaveCount(5);
  for (const question of lens.questions) {
    await choose(page, 'constant', question.id);
    expect((await stateInAddress(page)).model ?? lens.questions[0].id).toBe(question.id);
    for (const id of STUDY_IDS) {
      const column = page.locator(`.lens .col[data-study="${id}"]`);
      await expect(column).toContainText(shown(question.perStudy[id]));
      const own = data.predictions.filter((prediction) => prediction.study === id).flatMap((prediction) => prediction.findings).filter((finding) => question.holds.includes(finding.holds));
      await expect(column.locator('.result-list [data-goto]')).toHaveCount(own.length);
      if (!own.length) await expect(column).toContainText('No evidence record makes this comparison.');
    }
    for (const model of question.models ?? []) await expect(page.locator(`#model-${model}`)).toBeVisible();
  }
  // the pond survey can answer none of the five
  expect(data.predictions.filter((prediction) => prediction.study === 'kizuka2014').flatMap((prediction) => prediction.findings).every((finding) => finding.holds === 'proxy')).toBe(true);
  await expect(page.locator('.lens')).toContainText(shown(lens.note));
});

test('What changes with the definition of success? Per study: what stays, what changes, what would be needed', async ({ page }) => {
  const lens = conclusions.lenses.find((entry) => entry.id === 'success');
  await openApp(page, '#view=compare&part=Q&lens=success');
  for (const id of STUDY_IDS) {
    const entry = lens.perStudy[id];
    const column = page.locator(`.success-col[data-study="${id}"]`);
    await expect(column).toContainText(shown(entry.reported.label));
    await expect(column).toContainText(shown(entry.alternative.label));
    for (const text of [...entry.kept, ...entry.changed]) await expect(column).toContainText(shown(text));
    await expect(column).toContainText(shown(entry.needs));
  }
  await page.locator('.lens-plain a').click();
  expect(await stateInAddress(page)).toMatchObject({ view: 'numbers', figure: 'cover' });
  await expect(page.locator('#decomposition')).toBeVisible();
});

test('seeing a difference and making one: two stories reproduce the same table', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=scm');
  const card = page.locator('#model-scm');
  await expect(card.locator('.dag svg')).toHaveAttribute('aria-label', /hidden common cause/);
  await expect(card.locator('.kind').first()).toHaveText('Hypothetical example');
  await expect(card).toContainText('136/341');
});

test('a statement can be reached from anywhere and is marked where it stands', async ({ page }) => {
  await openApp(page, '#view=compare&part=O');
  const variable = statements['K-O1'];
  await expect(page.locator('#statement-K-O1 .statement-title')).toHaveText(shown(variable.title));
  await expect(page.locator('#statement-K-O1 .facts')).toContainText('stand-in for arrivals nobody observed');
});

test('a late model file populates all claims and denominators before the first change', async ({ page }) => {
  let resume;
  const held = new Promise((resolve) => { resume = resolve; });
  await page.route('**/data/conclusions.json', async (route) => {
    await held;
    await route.fulfill({ json: conclusions });
  });
  const requested = page.waitForRequest('**/data/conclusions.json');
  try {
    await openApp(page, '#view=compare&part=Q&lens=conclude&model=detection');
    await requested;
    await expect(page.locator('#model-detection .statement-row')).toHaveCount(0);
  } finally { resume(); }
  const card = page.locator('#model-detection');
  const claims = card.locator('.statement-row');
  await expect(claims).toHaveCount(models.detection.statements.length);
  await expect(card.locator('.q-share .q-value')).toHaveCount(6);
  const expected = models.detection.statements.map(({ id }) => derived.models.detection.verdicts.none[id]);
  const read = () => claims.evaluateAll((nodes) => nodes.map((node) => node.dataset.verdict));
  expect(await read()).toEqual(expected);
  await card.locator('.presets button').last().click();
  expect(await read()).toEqual(expected);
  await expect(claims.nth(2)).toContainText('At the setting shown it is false.');
});

// These expectations come from the outcomes reported in the analyses. A definition in the Methods
// alone is not another fitted outcome. Two species or several models can share the same outcome.
const measuredOutcomes = [
  ['drake2005', '3 outcomes', ['D-O4', 'D-O5', 'D-O6']],
  ['kizuka2014', '1 outcome per species', ['K-O4']],
  ['armstrong2027', '4 outcomes', ['A-O3', 'A-O4', 'A-O5', 'A-O6']],
];

test('the comparison distinguishes outcomes from pressure, definitions and limits', async ({ page }) => {
  await openApp(page, '#view=compare');
  await expect(page.locator('#statement-K-H2 .statement-text')).toHaveText(shown(statements['K-H2'].text));
  await choose(page, 'part', 'O');
  const overview = page.locator('.measure-overview');
  for (const [study, title, ids] of measuredOutcomes) {
    const summary = overview.locator('.measure-summary[data-study="' + study + '"]');
    await expect(summary).toHaveAccessibleName(/outcomes at a glance/);
    await expect(page.locator('.col[data-study="' + study + '"]')).toHaveAccessibleName(/definitions and sources/);
    await expect(summary.locator('.outcome-overview h4')).toHaveText('Invasion success · ' + title);
    expect(await summary.locator('.to-outcome').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-controls'))))
      .toEqual(ids.map((id) => 'statement-' + id));
    const groups = page.locator('.measure-group').filter({ has: page.locator('#statement-' + ids[0]) });
    await expect(groups.locator('h4')).toHaveText('Invasion success · Outcomes in the analyses');
    expect(await groups.locator('[data-statement]').evaluateAll((nodes) => nodes.map((n) => n.dataset.statement))).toEqual(ids);
  }
  for (const [id, label] of [['D-O7', 'Other definitions and limits'], ['K-O5', 'Other definitions and limits'],
    ['D-O3', 'Measures of introduction pressure'], ['K-O7', 'Measures of introduction pressure'], ['A-O7', 'Measures of introduction pressure']]) {
    const group = page.locator('.measure-group').filter({ has: page.locator('#statement-' + id) });
    await expect(group.locator('h4')).toHaveText(label);
  }
  await expect(overview).toContainText('Releases were not counted');
  await expect(overview).toContainText('how many fish entered each pond or how often');
  await expect(overview).toContainText('stock ponds they could see from roads');
  await expect(overview).toContainText('Water from reservoirs could also carry fish');
  await expect(overview).toContainText('Only the third addition came after the flood');
  await choose(page, 'part', 'H');
  await expect(overview).toHaveCount(0);
  await expect(page.locator('#statement-K-H2 .statement-text')).toHaveText(shown(statements['K-H2'].text));
});

test('each outcome leads to its own sources and returns keyboard focus to the same question', async ({ page }) => {
  await openApp(page, '#view=compare&part=O');
  for (const [, , ids] of measuredOutcomes) {
    for (const id of ids) {
      const question = page.locator('#to-' + id);
      await question.press('Enter');
      const target = page.locator('#statement-' + id);
      await expect(target).toBeFocused();
      await expect(target.locator('.statement-title')).toBeInViewport();
      await target.locator('details.refs > summary').press('Space');
      await expect(target.locator('details.refs[open]')).toBeVisible();
      if (id === 'D-O5') await expect(target.locator('details.refs')).toContainText('Hypothesis 2');
      await target.locator('.measure-back').press('Enter');
      await expect(question).toBeFocused();
      await expect(question).toBeInViewport();
    }
  }
});

for (const [width, height] of [[1366, 768], [1280, 720], [390, 664], [320, 568]]) {
  test('outcome questions come before the detailed measures at ' + width + ' × ' + height, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page, '#view=compare&part=O');
    await page.evaluate(() => document.fonts.ready);
    const overview = page.locator('.outcome-overview');
    await expect(overview).toHaveCount(3);
    const boxes = await overview.evaluateAll((nodes) => nodes.map((e) => {
      const { top, bottom } = e.getBoundingClientRect();
      return { top, bottom };
    }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width >= 1280) {
      expect(new Set(boxes.map((b) => Math.round(b.top))).size).toBe(1);
      expect(Math.max(...boxes.map((b) => b.bottom))).toBeLessThanOrEqual(height);
    } else {
      await expect(page.locator('#to-D-O4')).toBeInViewport();
      expect(boxes[1].top).toBeGreaterThan(boxes[0].bottom);
    }
    const last = page.locator('#to-A-O6');
    await last.click();
    await expect(page.locator('#statement-A-O6')).toBeFocused();
    await expect(page.locator('#statement-A-O6 .statement-title')).toBeInViewport();
    await page.locator('#statement-A-O6 .measure-back').click();
    await expect(last).toBeFocused();
  });
}

test('repeating a model leaves the count unchanged and removing the last analysis of an outcome changes it', async ({ page }) => {
  const less = structuredClone(data);
  less.analyses = less.analyses.filter((a) => !a.outcomes.includes('D-O6'));
  less.analyses.push({ ...less.analyses.find((a) => a.outcomes.includes('D-O5')), id: 'alternate-model' });
  await page.route('**/data/evidence.json', (route) => route.fulfill({ json: less }));
  await openApp(page, '#view=compare&part=O');
  const summary = page.locator('.measure-summary[data-study="drake2005"]');
  await expect(summary.locator('.outcome-overview h4')).toHaveText('Invasion success · 2 outcomes');
  await expect(page.locator('.col[data-study="drake2005"] .success-meaning')).toHaveCount(0);
  await expect(summary.locator('.to-outcome')).toHaveCount(2);
  await expect(page.locator('#to-D-O6')).toHaveCount(0);
  await expect(page.locator('#statement-D-O6')).toBeVisible();
});

test('an immediate return after opening a source keeps the selected question on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await openApp(page, '#view=compare&part=O');
  const button = page.locator('#to-A-O6');
  await button.press('Enter');
  const block = page.locator('#statement-A-O6');
  await expect(block).toBeFocused();
  // Both actions in the same frame. The pending reveal must respect the subsequent focus change.
  await block.evaluate(async (element) => {
    const source = element.querySelector('details.refs > summary');
    source.focus();
    source.click();
    element.querySelector('.measure-back').click();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(block.locator('details.refs')).toHaveAttribute('open', '');
  await expect(button).toBeFocused();
  const bounds = await button.evaluate((element) => ({
    belowHeader: element.getBoundingClientRect().top >= document.querySelector('.top').getBoundingClientRect().bottom,
    aboveFold: element.getBoundingClientRect().bottom <= innerHeight,
  }));
  expect(bounds).toEqual({ belowHeader: true, aboveFold: true });
});

test('the flood prediction distinguishes the paper from the separate check and leads directly to it', async ({ page }) => {
  await openApp(page, '#view=compare&part=H');
  const summary = page.locator('#statement-A-H3 + .flood-check');
  await expect(page.locator('.flood-check')).toHaveCount(1);
  await expect(summary.getByRole('heading')).toHaveText('Did the authors test the flood prediction?');
  await expect(summary).toContainText('did not report a statistical test of whether adding more hydrilla reduced that risk');
  const jump = summary.getByRole('button', { name: 'See our separate analysis of the flood data' });
  await jump.focus();
  await jump.press('Enter');
  await expect(page.locator('#part-h')).toHaveText('Evidence');
  const note = page.locator('#statement-A-N5');
  await expect(note).toBeFocused();
  await expect(note.locator('details.fold > p')).toBeVisible();
  await expect(note).toContainText('Our own count');
  await expect(note.locator('details.refs')).toHaveAttribute('open', '');
  await page.goBack();
  await expect(page.locator('#part-h')).toHaveText('Hypothesis');
  await expect(jump).toBeVisible();
});

for (const place of ['comparison', 'prediction']) {
  test('the flood result precedes the counts and preserves its sources in the ' + place, async ({ page }) => {
    const compare = place === 'comparison';
    await openApp(page, compare ? '#view=compare&part=E' : '#view=explore&test=A-E8');
    const note = compare ? page.locator('#statement-A-N5 > details') : sheet(page).locator('details[data-note="A-N5"]');
    await note.locator(':scope > summary').click();
    const lead = note.locator(':scope > p > strong');
    await expect(lead).toBeVisible();
    await expect(lead).toHaveText('We found no clear evidence that adding more hydrilla helped it survive the flood.');
    await expect(note.locator('.note-limits')).toContainText('Only nine pools');
    await expect(note.locator('.note-limits')).toContainText('we could have missed a real effect');
    await expect(note.locator('.note-limits')).toContainText('Armstrong et al. did not report this comparison.');
    const counts = note.locator('details.note-counts');
    const toggle = counts.locator('summary');
    await expect(toggle).toHaveText('Our own counts and tests');
    await expect(counts).not.toHaveAttribute('open', '');
    expect(await note.innerText()).not.toContain('p =');
    await toggle.focus();
    await toggle.press('Enter');
    await expect(counts).toHaveAttribute('open', '');
    const expanded = await note.innerText();
    expect(expanded.indexOf('We found no clear evidence')).toBeLessThan(expanded.indexOf('4 of 17'));
    for (const value of ['4 of 17', '5 of 43', 'p = 0.26', '3 of 18', '3 of 19', '3 of 23', 'p = 0.78',
      '60 pools', 'reports 62', '51 losses', 'cannot establish cause and effect']) expect(expanded).toContain(value);
    await toggle.press('Space');
    await expect(toggle).toBeFocused();
    expect(await note.innerText()).not.toContain('4 of 17');
    await note.locator('details.refs > summary').click();
    await expect(note.locator('details.refs .ref')).toHaveCount(5);
    await expect(lead).toBeVisible();
  });
}

test('invasion success is named both before choosing a measure and beside the study definitions', async ({ page }) => {
  await openApp(page, '#view=compare&part=O');
  await expect(page.locator('.measure-view .view-intro')).toContainText('How did each study measure invasion success?');
  const meanings = [
    ['drake2005', 'Population size and survival during repeated introductions.'],
    ['kizuka2014', 'Detection of each fish species in a single pond survey.'],
    ['armstrong2027', 'Plant presence, surface cover and the rate of change in cover.'],
  ];
  for (const [study, expectedMeaning] of meanings) {
    const column = page.locator('.measure-view .col[data-study="' + study + '"]');
    const group = column.locator('.measure-group').first();
    await expect(group.locator('h4')).toHaveAccessibleName('Invasion success · Outcomes in the analyses');
    await expect(group.locator('.success-meaning')).toHaveText(expectedMeaning);
    await expect(group.locator('.success-meaning')).toBeVisible();
    await expect(column.locator('.measure-group:not(:first-of-type) .success-meaning')).toHaveCount(0);
    await expect(column.locator('h4').filter({ hasText: 'Invasion success' })).toHaveCount(1);
  }
  await finishVisit(page);
});

test('the first difference explains survival versus detection before showing the four columns', async ({ page }) => {
  await openApp(page, '#view=compare&part=O');
  await choose(page, 'part', 'X');
  const example = page.locator('.difference-example');
  await expect(example.getByRole('heading')).toHaveText(['Different questions in the studies']);
  await expect(example).toContainText('Kizuka checked for fish once in each pond.');
  await expect(example).toContainText('Drake checked whether water flea populations were still alive on day 41 while new animals kept arriving.');
  await expect(example).toContainText('A single catch shows presence that day. It cannot show survival over several weeks.');
  await expect(example.locator('p')).toHaveCount(2);
  const row = page.locator('#layer-table tbody tr').first();
  await expect(row).toHaveAttribute('data-contrast', 'X-M1');
  const link = row.getByRole('link', { name: 'What counts as invasion success?', exact: true });
  await expect(link).toBeVisible();
  await expect(row.locator('.row-question')).toHaveText('Did a population survive? Was a fish species found? Was the plant present, and how much of the pool did it cover over time?');
  expect(await row.locator('td').evaluateAll((cells) => cells.map((cell) => cell.dataset.value)))
    .toEqual(['different', 'different', 'partly', 'different']);
  expect(await example.evaluate((e) => e.getBoundingClientRect().bottom <= document.querySelector('#layer-table').getBoundingClientRect().top)).toBe(true);
  await link.focus();
  await page.keyboard.press('Enter');
  const description = page.locator('#contrast-X-M1');
  await expect(description).toBeFocused();
  await expect(description.locator('.layer')).toHaveCount(4);
  await expect(description.locator('.contrast-summary')).toContainText('These results do not establish that a population could sustain itself in the long term.');
  await description.getByRole('button', { name: 'K-O4', exact: true }).click();
  await expect(page.locator('#statement-K-O4')).toBeFocused();
  await finishVisit(page);
});

test('the detection example fits a narrow screen without moving the table sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page, '#view=compare&part=X');
  const table = page.locator('.table-scroll:has(#layer-table)');
  await expect(table).toHaveAttribute('tabindex', '0');
  await expect(table).toHaveAccessibleName(/scrolls sideways/);
  const hint = page.locator('.difference-hint');
  await expect(hint).toBeVisible();
  expect(await table.locator('.difference-hint').count()).toBe(0);
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(hint).toBeHidden();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(hint).toBeVisible();
  const example = page.locator('.difference-example');
  for (const size of ['100%', '200%']) {
    await page.locator('html').evaluate((node, value) => { node.style.fontSize = value; }, size);
    expect(await example.evaluate((e) => [e, ...e.querySelectorAll('h3, p')].every((piece) => {
      const rect = piece.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth && piece.scrollWidth <= piece.clientWidth + 1;
    }))).toBe(true);
    expect(await table.evaluate((e) => e.scrollLeft)).toBe(0);
  }
  await finishVisit(page);
});

test('comparison controls fit at twice the text size without clipping a label', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page, '#view=compare&part=O');
  await page.locator('html').evaluate((node) => { node.style.fontSize = '200%'; });
  const places = {};
  for (const part of ['O', 'X', 'H', 'C', 'E', 'Q']) {
    await choose(page, 'part', part);
    for (const width of [320, 375, 390, 480, 1366]) {
      await page.setViewportSize({ width, height: 720 });
      const names = page.locator('.choice-part .option span');
      await expect(names).toHaveCount(6);
      expect(await names.evaluateAll((items) => items.every((el) => {
        const rect = el.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1;
      })), `${part} at ${width}`).toBe(true);
      // enlarged text leaves room for one column in a narrow window and for three in a wide one; the parts stay where they are
      const now = await partChoice(page);
      expect(now.columns, `${part} at ${width}`).toBe(width === 1366 ? 3 : 1);
      places[width] ??= now.options;
      expect(samePlaces(now.options, places[width]), `${part} at ${width}`).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${part} at ${width}`).toBe(true);   // in every part, tags and model buttons included
    }
  }
  await finishVisit(page);
});

test('the design comparison separates the known gap after introductions from the shared limit', async ({ page }) => {
  await openApp(page, '#view=compare&part=X');
  const first = page.locator('#layer-table tr[data-contrast="X-M1"]');
  await first.getByRole('link').press('Enter');
  const card = page.locator('#contrast-X-M1');
  await expect(card).toBeFocused();
  const reason = card.locator('[data-layer="identification"]');
  await expect(reason).toHaveAttribute('data-value', 'partly');
  await expect(reason.locator('dd > strong')).toHaveText('partly changed');
  const paragraphs = reason.locator('.layer-why p');
  await expect(paragraphs).toHaveCount(2);
  await expect(paragraphs.locator('strong')).toHaveText(['What differed', 'What all three leave open']);
  await expect(paragraphs.first()).toContainText('at least four weeks after the researchers stopped adding fragments');
  await expect(paragraphs.first()).toContainText('Drake kept adding water fleas to surviving populations.');
  await expect(paragraphs.first()).toContainText('the survey could not show when fish last arrived');
  await expect(paragraphs.last()).toContainText('Could the population sustain itself in the long run without new arrivals?');
  for (const id of ['D-C4', 'K-O4', 'K-O5', 'A-O1', 'A-C2']) {
    await expect(card.getByRole('button', { name: id, exact: true })).toBeVisible();
  }
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: 768 });
    expect(await paragraphs.evaluateAll((items) => items.every((p) => {
      const r = p.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && p.scrollWidth <= p.clientWidth + 1;
    }))).toBe(true);
  }
  await page.locator('html').evaluate((root) => { root.style.fontSize = '200%'; });
  for (const width of [1280, 1366, 920]) {
    await page.setViewportSize({ width, height: 768 });
    const room = await paragraphs.first().evaluate((p) => {
      const root = document.documentElement;
      return {
        widthInRem: p.getBoundingClientRect().width / parseFloat(getComputedStyle(root).fontSize),
        overflow: root.scrollWidth - innerWidth
      };
    });
    expect(room.widthInRem).toBeGreaterThanOrEqual(16);
    expect(room.overflow).toBeLessThanOrEqual(1);
  }
  await page.locator('html').evaluate((root) => { root.style.fontSize = ''; });
  await page.setViewportSize({ width: 320, height: 768 });
  await card.getByRole('button', { name: 'A-O1', exact: true }).click();
  const events = page.locator('#statement-A-O1');
  await expect(events).toBeFocused();
  await expect(events.locator('.statement-text')).toContainText('days 0, 28 and 56');
  await expect(events.locator('details.refs[open] .ref-list')).toBeVisible();
  await finishVisit(page);
});

test('the arrivals comparison distinguishes observed opportunities from experimental additions', async ({ page }) => {
  await openApp(page, '#view=compare&part=X');
  const row = page.locator('#layer-table tbody tr').nth(1);
  await expect(row).toHaveAttribute('data-contrast', 'X-M2');
  const title = 'Which aspects of arrivals might explain invasion success?';
  const prompt = 'How many arrive at a time? How often? Or how likely are they to arrive at all?';
  const entry = row.getByRole('link', { name: title, exact: true });
  await expect(row.locator('.row-question')).toHaveText(prompt);
  await entry.press('Enter');
  const card = page.locator('#contrast-X-M2');
  await expect(card).toBeFocused();
  await expect(card.locator('h3')).toHaveText(title);
  await expect(card.locator('.contrast-question')).toHaveText(prompt);
  await expect(card.locator('.layer[data-value="different"]')).toHaveCount(4);
  await expect(card.locator('.contrast-cols > p[data-study="drake2005"]')).toContainText('At the same rate');
  await expect(card.locator('.contrast-cols > p[data-study="kizuka2014"]')).toContainText('neither the size nor the frequency');
  await expect(card.locator('.contrast-cols > p[data-study="armstrong2027"]')).toContainText('fragments per addition');
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: 768 });
    const text = card.locator('h3, .contrast-question, .contrast-summary, .contrast-cols p, .layer dd');
    expect(await text.evaluateAll((items) => items.every((node) => {
      const area = node.getBoundingClientRect();
      return area.left >= 0 && area.right <= innerWidth + 1 && node.scrollWidth <= node.clientWidth + 1;
    }))).toBe(true);
    expect(await row.locator('th').evaluate((th) => th.scrollWidth <= th.clientWidth + 1)).toBe(true);
  }
  for (const id of ['D-H3', 'D-O3', 'K-H2', 'K-O2', 'A-H3', 'A-O1']) {
    await expect(card.getByRole('button', { name: id, exact: true })).toBeVisible();
  }
  await card.getByRole('button', { name: 'K-O2', exact: true }).press('Enter');
  const link = page.locator('#statement-K-O2');
  await expect(link).toBeFocused();
  await expect(link.locator('details.refs[open] .ref-list')).toBeVisible();
  await finishVisit(page);
});

test('arrival timing distinguishes one to three introductions from the spacing between them', async ({ page }) => {
  await openApp(page, '#view=compare&part=X');
  const row = page.locator('#layer-table tbody tr').nth(2);
  await expect(row).toHaveAttribute('data-contrast', 'X-M5');
  const title = 'A steady stream, a few introductions, or an unknown history';
  const link = row.getByRole('link', { name: title, exact: true });
  await link.press('Enter');
  const card = page.locator('#contrast-X-M5');
  await expect(card).toBeFocused();
  await expect(card.locator('h3')).toHaveText(title);
  const study = (id) => card.locator('.contrast-cols > p[data-study="' + id + '"]');
  await expect(study('armstrong2027')).toContainText('once, twice or three times, with four weeks between additions');
  await expect(study('drake2005')).toContainText('while the population was still alive');
  await expect(study('kizuka2014')).toContainText('when fish first or last reached each pond');
  await expect(card.locator('.layer[data-value="different"]')).toHaveCount(4);
  const schedule = data.studies.find((item) => item.id === 'armstrong2027').schedule;
  expect(schedule.groups).toEqual({ 1: [0], 2: [0, 28], 3: [0, 28, 56] });
  expect(schedule.groups[3][2] - schedule.disturbance).toBe(4);
  await card.getByRole('button', { name: 'A-O1', exact: true }).press('Enter');
  const source = page.locator('#statement-A-O1');
  await expect(source).toBeFocused();
  await expect(source.locator('details.refs[open] .ref-list')).toBeVisible();
  await finishVisit(page);
});

test('the unit comparison explains why pond measurements cannot count fish arrivals', async ({ page }) => {
  await openApp(page, '#view=compare&part=X');
  const row = page.locator('#layer-table tr[data-contrast="X-S1"]');
  await row.getByRole('link', { name: 'Units of pressure', exact: true }).press('Enter');
  const card = page.locator('#contrast-X-S1');
  await expect(card).toBeFocused();
  const reason = card.locator('[data-layer="identification"] .layer-why');
  await expect(reason.locator('strong')).toHaveText('Drake and Armstrong knew how many water fleas or plant fragments they added each time.');
  await expect(reason).toContainText('how visible each pond was from the road');
  await expect(reason).toContainText('connections to reservoirs');
  await expect(reason).toContainText('Neither measure tells us how many fish arrived or how often.');
  for (const id of ['K-O1', 'K-O2', 'K-O5']) {
    await expect(card.getByRole('button', { name: id, exact: true })).toBeVisible();
  }
  await card.getByRole('button', { name: 'K-O5', exact: true }).press('Enter');
  const note = page.locator('#statement-K-O5');
  await expect(note).toBeFocused();
  await expect(note.locator('details.refs[open] .ref-list')).toBeVisible();
  await finishVisit(page);
});

test('named shares preserve the original denominators for both sources and the worked example', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page, '#view=compare&part=Q&lens=constant&model=sameTotal');
  const card = page.locator('#model-sametotal');
  const source = card.locator('input[name="p-sametotal-source"]');
  for (const index of [0, 1, 0]) {
    await source.nth(index).check();
    await expect(source.nth(index)).toBeChecked();
    await expect(card.locator('.q-share .q-value')).toHaveText([
      '60% (6 of 10)', '70% (14 of 20)', index ? '70% (7 of 10)' : '90% (9 of 10)', '65% (13 of 20)',
    ]);
    await expect(card.locator('.q-share .q-value strong')).toHaveText(['60%', '70%', index ? '70%' : '90%', '65%']);
    await expect(card.locator('[data-quantity="d8"] .q-value')).toContainText('+10 points');
    await expect(card.locator('[data-quantity="d16"] .q-value')).toContainText(index ? '−5 points' : '−25 points');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await finishVisit(page);
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=simpson');
  const other = page.locator('#model-simpson');
  for (const [id, text] of [['lowA_', '24 of 30 (80%)'], ['highA_', '9 of 10 (90%)'], ['lowB_', '1 of 10 (10%)'], ['highB_', '6 of 30 (20%)']]) {
    await expect(other.locator('[data-quantity="' + id + '"] .q-value')).toHaveText(text);
  }
});

test('evidence filter compares every record with those reporting a test or interval, by study', async ({ page }) => {
  await openApp(page);
  await page.getByRole('link', { name: 'Compare', exact: true }).click();
  await choose(page, 'part', 'E');
  await expect(page.getByRole('radio', { name: 'All evidence records (48)' })).toBeChecked();
  const tested = page.getByRole('radio', { name: 'Only statistically tested (25)' });
  await choose(page, 'evidenceFilter', 'tested');
  await expect(tested).toBeChecked();
  await expect(page.locator('#status')).toContainText('25 of 48 evidence records meet this filter. 23 excluded.');
  const ids = (selector) => page.locator(selector + ' [data-record]').evaluateAll(nodes => nodes.map(node => node.dataset.record).sort());
  const filtered = expected({ tested: 'tested' });
  expect(await ids('.test-kept')).toEqual([...filtered.kept].sort());
  expect(await ids('.test-omitted')).toEqual(expected().kept.filter(id => !filtered.kept.includes(id)).sort());
  await expect(page.locator('.test-count')).toHaveText(['13 of 15 records meet this filter', 'None of the 9 records meets this filter', '12 of 24 records meet this filter']);
  await expect(page.locator('.test-kept .outcome-is-supports')).toHaveCount(8);
  await expect(page.locator('.test-kept .outcome-is-unclear')).toHaveCount(17);
  for (const [study, keep, drop] of [['drake2005', 13, 2], ['kizuka2014', 0, 9], ['armstrong2027', 12, 12]]) {
    const column = page.locator(`.tested-column[data-study="${study}"]`);
    await expect(column.locator('.test-kept [data-record]')).toHaveCount(keep);
    await expect(column.locator('.test-omitted [data-record]')).toHaveCount(drop);
    await expect(column.locator('.test-omitted [data-record]:visible')).toHaveCount(0);
    await column.locator('summary').click();
    await expect(column.locator('.test-omitted [data-record]:visible')).toHaveCount(drop);
    await expect(column.locator('.test-omitted .test-reason:visible')).toHaveCount(drop);
  }
  const ponds = page.locator('[data-study="kizuka2014"].tested-column');
  await expect(ponds).toContainText('received reservoir water');
  await expect(ponds).toContainText('no separate significance test or interval');
  await choose(page, 'evidenceFilter', 'any');
  await expect(page.locator('.hierarchy [data-goto]')).toHaveCount(29);
  await expect(page.locator('.test-omitted')).toHaveCount(0);
});

test('evidence filter keeps the selection in Explore separate and opens the right evidence record', async ({ page }) => {
  await openApp(page, '#view=compare&part=E&success=selfsustaining&pin=any.any.any.any.open.two-tier');
  const any = page.locator('input[name=evidenceFilter][value=any]');
  await any.press('ArrowRight');
  const chosen = page.locator('input[name=evidenceFilter][value=tested]');
  await expect(chosen).toBeChecked();
  await expect(chosen).toBeFocused();
  const start = await stateInAddress(page);
  expect(start.success).toBe('selfsustaining');
  expect(start.pin).toBe('any.any.any.any.open.two-tier');
  expect(start.evidenceFilter).toBe('tested');
  const included = page.locator('.test-kept [data-goto]').first();
  const target = await included.getAttribute('data-goto');
  await included.press('Enter');
  await expect(sheet(page).locator(`[data-finding="${target}"][data-kept=true]`)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(included).toBeFocused();
  await expect(page).not.toHaveURL(/result=/);
  const ponds = page.locator('.tested-column[data-study="kizuka2014"]');
  await ponds.locator('summary').press('Enter');
  const omitted = ponds.locator('[data-goto="K-E1.1"]');
  await omitted.press('Enter');
  const record = sheet(page).locator('article[data-finding="K-E1.1"]');
  await expect(record).toBeFocused();
  await expect(record).toHaveAttribute('data-kept', 'false');
  await expect(record.locator('.finding-meets')).toContainText('a fitted model without a test');
  await expect(record.locator(':scope > details.refs')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(omitted).toBeFocused();
  await expect(page).not.toHaveURL(/result=/);
  await page.getByRole('link', { name: 'Explore', exact: true }).click();
  await expect(page.locator('input[name=success][value=selfsustaining]')).toBeChecked();
  await expect(page.locator('input[name=tested][value=any]')).toBeChecked();
  await expect(page.locator('#ex-compare')).toBeVisible();
  await page.goBack();
  await expect(chosen).toBeChecked();
  await finishVisit(page);
  await page.reload();
  await expect(chosen).toBeChecked();
  await expect(page.locator('.test-kept [data-record]')).toHaveCount(25);
});

test('evidence filter rejects unknown settings and its controls reflow at twice the text size', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page, '#view=compare&part=E&evidenceFilter=other');
  await expect(page.locator('input[name=evidenceFilter][value=any]')).toBeChecked();
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await choose(page, 'evidenceFilter', 'tested');
  for (const item of await page.locator('.test-omitted summary').all()) await item.click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await expect(page.locator('[data-record]:visible')).toHaveCount(48);
  await choose(page, 'evidenceFilter', 'any');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect((await stateInAddress(page)).evidenceFilter).toBeUndefined();
});

test('evidence filter groups repeated questions but keeps the two reservoir findings and their sources distinct', async ({ page }) => {
  await openApp(page, '#view=compare&part=E&evidenceFilter=tested');
  const column = page.locator('.tested-column[data-study=kizuka2014]');
  await column.locator('summary').press('Enter');
  const groups = column.locator('.test-group');
  await expect(groups).toHaveCount(4);
  const water = groups.first();
  await expect(water.locator('h4')).toHaveText('Did the models use reservoir water to predict where bluegill were caught?');
  await expect(water).toContainText('the same 64 ponds three times');
  await expect(water.locator('[data-record]')).toHaveCount(2);
  for (const [index, title, explanation] of [
    [1, 'Two models used the reservoir connection (Figures 3A and 3C)', 'One model considered pond visibility, the other the share of urban land. Both first divided the ponds by whether they received reservoir water.'],
    [2, 'One model used road density alone (Figure 3B)', 'This model made no distinction between ponds with and without reservoir water.']
  ]) {
    const id = 'K-E1.' + index;
    const row = water.locator(`[data-record="${id}"]`);
    const button = row.locator('button');
    await expect(button).toContainText(title);
    expect(await button.evaluate((element) => element.firstChild.textContent)).toBe(title);
    await expect(row.locator('.test-record-label')).toHaveText(explanation);
    await button.press('Enter');
    const finding = sheet(page).locator(`article[data-finding="${id}"]`);
    await expect(finding).toBeFocused();
    await expect(finding.locator('h4')).toContainText(shown(predictions['K-E1'].findings[index - 1].label));
    await expect(finding.locator(':scope > details.refs')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
    await expect(page).not.toHaveURL(/result=/);
  }
  await expect(groups.nth(1).locator('[data-record]')).toHaveCount(3);
  await expect(groups.nth(2).locator('[data-record]')).toHaveCount(3);
  await expect(groups.nth(2)).toContainText('chlorophyll a concentration alone');
  await expect(groups.last().locator('[data-record]')).toHaveCount(1);
  await expect(page.locator('.test-kept .test-group')).toHaveCount(19);
});

// ---------- One frame for all six parts ----------

for (const [width, height, columns] of [[320, 640, 2], [360, 740, 2], [412, 915, 2], [600, 900, 3], [768, 1024, 3], [915, 412, 3], [1024, 768, 6], [1366, 768, 6]]) {
  test(`${width}×${height}: the six parts of Compare keep one arrangement and one place, whichever part is open`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page, '#view=compare');
    const first = await partChoice(page);
    expect(first.labels).toEqual(['Hypothesis', 'Operationalization', 'Context', 'Evidence', 'Differences', 'Three questions']);
    await expect(page.getByRole('radiogroup', { name: 'Show' }).getByRole('radio')).toHaveCount(6);   // the name stays for assistive technology
    for (const part of [...ALL_PARTS.slice(1), 'H']) {
      await choose(page, 'part', part);
      await expect(page.locator('#view .wrap')).toHaveClass(/(^| )compare-view( |$)/);
      const now = await partChoice(page);
      expect(now.columns, part).toBe(columns);                       // an even grid: six, three or two columns by the width of the view
      expect(now.rows, part).toBe(6 / columns);
      expect(Math.max(...now.options.map((box) => box[2])) - Math.min(...now.options.map((box) => box[2])), part).toBeLessThanOrEqual(0.5);
      expect(now.labelWidth, part).toBeLessThanOrEqual(1);          // no visible label takes room beside or above the parts
      expect(now.textSizes, part).toEqual(first.textSizes);
      expect(now.inOrder && now.stacked, part).toBe(true);           // heading, the parts, the sentence for the chosen part, its content
      expect(now.fits, part).toBe(true);
      expect(now.sideways, part).toBe(false);
      expect(samePlaces(now.options, first.options), part).toBe(true);
      expect(samePlaces([now.heading], [first.heading]), part).toBe(true);
    }
  });
}

test('each part of Compare, opened by its address, shows the parts to choose from where a click leaves them', async ({ page }) => {
  for (const [width, height] of [[412, 915], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await openApp(page, '#view=compare');
    const first = await partChoice(page);
    for (const part of ALL_PARTS.slice(1)) {
      await finishVisit(page);
      await page.goto('about:blank');
      await openApp(page, `#view=compare&part=${part}`);
      await expect(page.locator(`input[name="part"][value="${part}"]`)).toBeChecked();
      const now = await partChoice(page);
      expect(samePlaces(now.options, first.options), `${part} at ${width}`).toBe(true);
      expect(samePlaces([now.heading], [first.heading]), `${part} at ${width}`).toBe(true);
    }
    await finishVisit(page);
  }
});

// On a narrow screen the heading of Compare is smaller than the others in all six parts, which keeps the first outcome question on the first screen (see above).
test('on wide screens the heading of Compare has the size and the place of the headings of Explore, Numbers and Method, in all six parts', async ({ page }) => {
  const heading = () => page.locator('#view-h').evaluate((h1) => { const r = h1.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY, parseFloat(getComputedStyle(h1).fontSize)]; });
  for (const [width, height] of [[1024, 768], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await openApp(page, '#view=explore');
    const reference = await heading();
    for (const view of ['numbers', 'method']) {
      await page.locator(`#nav a[data-view="${view}"]`).click();
      await expect(page.locator('#nav a[aria-current="page"]')).toHaveAttribute('data-view', view);
      expect(samePlaces([await heading()], [reference]), `${view} at ${width}`).toBe(true);
    }
    await page.locator('#nav a[data-view="compare"]').click();
    for (const part of ALL_PARTS) {
      await choose(page, 'part', part);
      expect(samePlaces([await heading()], [reference]), `${part} at ${width}`).toBe(true);
    }
    await finishVisit(page);
  }
});

test('the arrow keys move through the six parts; the focus stays on the chosen part and no part moves', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await openApp(page, '#view=compare');
  await page.locator('input[name="part"]:checked').focus();
  const first = await partChoice(page);
  for (const [key, part] of [['ArrowRight', 'O'], ['ArrowRight', 'C'], ['ArrowDown', 'E'], ['ArrowRight', 'X'], ['ArrowRight', 'Q'], ['ArrowLeft', 'X'], ['ArrowUp', 'E']]) {
    await page.keyboard.press(key);
    const chosen = page.locator(`input[name="part"][value="${part}"]`);
    await expect(chosen).toBeChecked();
    await expect(chosen).toBeFocused();
    expect(await chosen.evaluate((input) => getComputedStyle(input.nextElementSibling).outlineStyle), part).toBe('solid');   // the ring of the keyboard focus
    expect(samePlaces((await partChoice(page)).options, first.options), part).toBe(true);
    expect(await page.evaluate(() => scrollY), part).toBe(0);
  }
});

test('the question under the heading of a part has one size in Hypothesis, Operationalization, Context and Evidence', async ({ page }) => {
  for (const [width, height, size] of [[412, 915, '15px'], [1366, 768, '17px']]) {
    await page.setViewportSize({ width, height });
    await openApp(page, '#view=compare');
    for (const part of Object.keys(PART_NAMES)) {
      await choose(page, 'part', part);
      await expect(page.locator('.part-question')).toHaveCSS('font-size', size);
    }
    await finishVisit(page);
  }
});

test('the section headings of Compare have one size in all six parts', async ({ page }) => {
  await openApp(page, '#view=compare');
  const sizes = new Set();
  for (const part of ALL_PARTS) {
    await choose(page, 'part', part);
    if (part === 'Q') await page.locator('.lens > h2').waitFor();
    const found = await page.locator('#view .part-body h2').evaluateAll((headings) => headings.filter((h2) => h2.getClientRects().length).map((h2) => getComputedStyle(h2).fontSize));
    expect(found.length, part).toBeGreaterThan(0);
    for (const size of found) sizes.add(size);
  }
  expect([...sizes]).toEqual(['24px']);
  await choose(page, 'part', 'C');
  await expect(page.locator('.scale > h2')).toHaveCount(1);         // the heading that had the size of the browser, not of the page
  await choose(page, 'part', 'O');
  await expect(page.locator('h2.measure-definitions')).toHaveCount(1);
});
