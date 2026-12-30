// The explorer: requirements, what remains under them, why the rest does not, and the comparison of two selections.
import {
  test, expect, openApp, finishVisit, setHash, data, stored, hand, predictions, findings, outcomes, STUDY_IDS, FINDING_IDS, TOTAL, REQUIREMENTS, DEFAULT_CHOICE,
  optionsOf, allChoices, expected, hashOf, tallyWords, stateInAddress, chip, choose, sheet, explorerState, shown,
} from './helpers.mjs';

const UNIT_WORDS = { finding: 'evidence records', prediction: 'predictions', hypothesis: 'study hypotheses', study: 'studies' };
const requirement = (id) => data.requirements.find((entry) => entry.id === id);
const reading = (id) => data.readings.find((entry) => entry.id === id);

/** Which texts the explorer must show for a choice: the most specific leading text, else every fitting exclusion; then rule and reading. */
function expectedReadings(choice, kept) {
  const fits = (entry) => Object.entries(entry.when).every(([name, allowed]) => allowed.includes(choice[name]));
  const weight = (entry) => Object.entries(entry.when).filter(([name, allowed]) => !allowed.includes(DEFAULT_CHOICE[name])).length * 10 + Object.keys(entry.when).length;
  const lead = data.readings.filter((entry) => entry.role === 'lead' && fits(entry)).sort((a, b) => weight(b) - weight(a))[0];
  const ids = lead ? [lead.id] : data.readings.filter((entry) => entry.role === 'exclusion' && fits(entry)).map((entry) => entry.id);
  for (const name of ['reporting', 'rule']) {
    const extra = choice[name] === DEFAULT_CHOICE[name] ? null : data.readings.find((entry) => entry.role === name && fits(entry));
    if (extra && (!extra.needs || extra.needs.some((id) => kept.includes(id)))) ids.push(extra.id);
  }
  return ids;
}

test('every combination of settings: the page computes what the Python rules compute', async ({ page }) => {
  await openApp(page, '#view=explore');
  const computed = await page.evaluate(async () => {
    const rules = await import(new URL('assets/js/rules.js', document.baseURI).href);
    const evidence = await (await fetch('data/evidence.json')).json();
    return rules.allChoices(evidence).map((choice) => {
      const result = rules.evaluate(evidence, choice);
      return { choice, ids: result.findings.map((row) => row.id), outcomes: result.findings.map((row) => row.outcome), kept: result.findings.map((row) => (row.kept ? '1' : '0')).join('') };
    });
  });
  expect(computed).toHaveLength(stored.count.all);
  for (const entry of computed) {
    expect(entry.ids).toEqual(FINDING_IDS);
    expect(entry.outcomes, JSON.stringify(entry.choice)).toEqual(stored.outcomes[entry.choice.rule][entry.choice.reporting]);
    expect(entry.kept, JSON.stringify(entry.choice)).toBe(stored.meets[REQUIREMENTS.map((name) => entry.choice[name]).join('|')]);
  }
});

// Six disjoint sets of 108 settings. Replay the previous boundary as well,
 // so each transition in the complete sequence remains covered.
const numberOfBatches = 6;
for (let batch = 0; batch < numberOfBatches; batch += 1) test('every combination of settings is shown correctly: number, tally, every shape of every prediction, and the fitting texts, batch ' + (batch + 1), async ({ page }) => {
  test.setTimeout(180_000);
  await openApp(page, '#view=explore');
  const choices = allChoices({ rules: true });
  expect(choices).toHaveLength(stored.count.all);
  const batchSize = choices.length / numberOfBatches;
  expect(Number.isInteger(batchSize)).toBe(true);
  for (const choice of choices.slice(Math.max(0, batch * batchSize - 1), (batch + 1) * batchSize)) {
    const want = expected(choice);
    await setHash(page, `view=explore&${hashOf(choice).slice(1)}`);
    await expect(page.locator('#ex-number')).toHaveText(String(want.units.finding));
    const state = await explorerState(page);
    const label = JSON.stringify(hashOf(choice));
    expect(state.count, label).toBe(`${want.units.finding} of ${TOTAL.finding} evidence records remain`);
    expect(state.tally, label).toEqual(data.outcomes.map((outcome) => want.tally[outcome.id]));
    // every prediction: remains or not, and one shape per evidence record with the right outcome
    expect(Object.keys(state.chips).sort(), label).toEqual(Object.keys(predictions).sort());
    for (const prediction of data.predictions) {
      const shapes = prediction.findings.map((finding) => (want.kept.includes(finding.id) ? want.outcomeOf[finding.id] : 'out'));
      expect(state.chips[prediction.id], `${label} ${prediction.id}`).toEqual({ kept: want.keptPredictions.includes(prediction.id), shapes });
    }
    // the texts that explain the selection
    expect(state.readings, label).toEqual(expectedReadings(want.choice, want.kept));
    for (const id of state.readings) {
      const claim = reading(id).expect ?? {};
      if (claim.kept) for (const kept of want.keptPredictions) expect(claim.kept, `${label}: text ‘${id}’ names what remains`).toContain(kept);
      for (const gone of claim.gone ?? []) expect(want.keptPredictions, `${label}: text ‘${id}’ says ${gone} is gone`).not.toContain(gone);
    }
    // an empty result offers the results that miss by one requirement
    const oneOff = want.units.finding ? [] : FINDING_IDS.filter((id, i) =>
      REQUIREMENTS.filter(name => stored.meets[REQUIREMENTS.map(other => other === name ? choice[name] : 'any').join('|')][i] === '0').length === 1);
    expect([...state.near].sort(), label).toEqual(oneOff.sort());
  }
});

test('each requirement is set with its own control, and the address follows', async ({ page }) => {
  await openApp(page, '#view=explore');
  for (const name of [...REQUIREMENTS, 'rule', 'reporting']) {
    if (['rule', 'reporting'].includes(name)) await page.locator('.ex-advanced').evaluate((element) => { element.open = true; });
    for (const value of optionsOf(name).filter((id) => id !== DEFAULT_CHOICE[name])) {
      await choose(page, name, value);
      await expect(page.locator(`input[name="${name}"][value="${value}"]`)).toBeChecked();
      await expect(page.locator(`input[name="${name}"][value="${value}"]`)).toBeFocused();
      const state = await stateInAddress(page);
      expect(state[name] ?? DEFAULT_CHOICE[name]).toBe(value);
      const want = expected({ [name]: value });
      await expect(page.locator('#ex-number')).toHaveText(String(want.units.finding));
    }
    await choose(page, name, DEFAULT_CHOICE[name]);
  }
  expect(await stateInAddress(page)).toEqual({ view: 'explore' });
});

test('the chosen option explains itself; the others keep their explanation for screen readers', async ({ page }) => {
  await openApp(page, '#view=explore');
  for (const name of REQUIREMENTS) {
    for (const option of requirement(name).options.filter((entry) => entry.plain)) {
      await choose(page, name, option.id);
      const row = page.locator(`label.way:has(input[name="${name}"][value="${option.id}"])`);
      await expect(row.locator('.way-plain')).toHaveText(shown(option.plain));
      expect(await row.locator('.way-plain').evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(10);
    }
    await choose(page, name, DEFAULT_CHOICE[name]);
    const hiddenHeights = await page.locator(`label.way:has(input[name="${name}"]:not(:checked)) .way-plain`).evaluateAll((all) => all.map((element) => element.getBoundingClientRect().height));
    for (const height of hiddenHeights) expect(height).toBeLessThanOrEqual(1);
  }
});

test('the reset button returns to every evidence record', async ({ page }) => {
  await openApp(page, '#view=explore');
  await expect(page.locator('#reset')).toBeDisabled();
  await choose(page, 'tested', 'tested');
  await choose(page, 'success', 'unsupplied');
  await expect(page.locator('#ex-number')).toHaveText('0');
  await page.locator('#reset').click();
  await expect(page.locator('#ex-number')).toHaveText(String(TOTAL.finding));
  expect(await stateInAddress(page)).toEqual({ view: 'explore' });
  await expect(page.locator('#reset')).toBeDisabled();
});

test('the same evidence can be counted as results, predictions, study hypotheses or studies', async ({ page }) => {
  for (const choice of [{}, { tested: 'tested' }, { identification: 'separable' }, { success: 'unsupplied' }]) {
    const want = expected(choice);
    for (const unit of Object.keys(TOTAL)) {
      await openApp(page, `#view=explore&${hashOf({ ...choice, unit }).slice(1)}${unit === 'finding' ? '' : ''}`);
      await page.locator('.ex-advanced').evaluate((element) => { element.open = true; });
      await choose(page, 'unit', unit);
      await expect(page.locator('#ex-number')).toHaveText(String(want.units[unit]));
      await expect(page.locator('.ex-count')).toContainText(`of ${TOTAL[unit]} ${UNIT_WORDS[unit]} remain`);
      const tally = await page.locator('.ex-tally li:not(.ex-tally-out) strong').allTextContents();
      expect(tally.map(Number), `${JSON.stringify(choice)} ${unit}`).toEqual(data.outcomes.map((outcome) => want.unitsByOutcome[outcome.id][unit]));
    }
  }
});

test('the predictions can be arranged by what counted as success or by how arrivals were measured', async ({ page }) => {
  await openApp(page, '#view=explore');
  // by success: each prediction stands in exactly one row; the row of self-sustaining populations is empty and says so
  for (const facet of data.facets.success) {
    const ids = await page.locator(`#matrix tr[data-facet="${facet.id}"] .chip`).evaluateAll((all) => all.map((button) => button.dataset.test));
    expect(ids.sort(), facet.id).toEqual(data.predictions.filter((prediction) => prediction.success === facet.id).map((prediction) => prediction.id).sort());
  }
  await expect(page.locator('#matrix tr[data-facet="established"] .matrix-none')).toHaveText('Not observed in any of the three studies.');
  // columns are the studies
  await expect(page.locator('#matrix thead th')).toHaveText(STUDY_IDS.map((id) => new RegExp(data.studies.find((study) => study.id === id).label)));
  for (const id of STUDY_IDS) {
    const inColumn = await page.locator(`#matrix td[data-study="${id}"] .chip`).evaluateAll((all) => all.map((button) => button.dataset.study));
    expect(new Set(inColumn)).toEqual(new Set([id]));
  }

  await page.locator('.ex-advanced').evaluate((element) => { element.open = true; });
  await choose(page, 'by', 'pressure');
  expect((await stateInAddress(page)).by).toBe('pressure');
  for (const facet of data.facets.pressure) {
    const ids = await page.locator(`#matrix tr[data-facet="${facet.id}"] .chip`).evaluateAll((all) => all.map((button) => button.dataset.test));
    expect(ids.sort(), facet.id).toEqual(data.predictions.filter((prediction) => prediction.pressure.includes(facet.id)).map((prediction) => prediction.id).sort());
  }
});

test('expectations set by hand from the papers hold in the page', async ({ page }) => {
  for (const item of hand.combinations.cases) {
    await openApp(page, `#view=explore&${hashOf(item.choice).slice(1)}`);
    const state = await explorerState(page);
    const kept = Object.keys(state.chips).filter((id) => state.chips[id].kept);
    if (item.keeps) expect(kept.sort(), item.name).toEqual([...item.keeps].sort());
    for (const id of item.mustKeep ?? []) expect(kept, `${item.name}: ${id} remains`).toContain(id);
    for (const id of item.mustNotKeep ?? []) expect(kept, `${item.name}: ${id} does not remain`).not.toContain(id);
    for (const [id, by] of Object.entries(item.by ?? {})) {
      if (!kept.includes(id)) continue;
      // the shapes that are not dots are exactly the results through which the prediction remains
      const through = predictions[id].findings.filter((finding, index) => state.chips[id].shapes[index] !== 'out').map((finding) => finding.id);
      expect(through, `${item.name}: ${id}`).toEqual(by);
    }
    if (item.nearMisses) expect(state.near.sort(), item.name).toEqual(Object.keys(item.nearMisses).sort());
  }
});

test('an empty result is explained: what it means, and which results miss by one requirement', async ({ page }) => {
  const strict = { tested: 'tested', pressure: 'controlled', identification: 'separable', success: 'unsupplied' };
  await openApp(page, `#view=explore&${hashOf(strict).slice(1)}`);
  await expect(page.locator('#ex-number')).toHaveText('0');
  await expect(page.locator('#ex-reading [data-reading="strict"]')).toHaveText(shown(reading('strict').text));
  await expect(page.locator('#ex-reading')).toContainText('not a result against the hypothesis');
  await expect(page.locator('#ex-near')).toContainText('An empty list means that no evidence record qualifies. It does not mean that a result speaks against the hypothesis.');

  const want = hand.combinations.cases.find((item) => item.nearMisses).nearMisses;
  await expect(page.locator('#ex-near h3')).toHaveText(`${Object.keys(want).length} evidence records miss by one requirement`);
  for (const [id, failed] of Object.entries(want)) {
    const row = page.locator(`#ex-near li:has([data-goto="${id}"])`);
    await expect(row.locator('.near-why')).toContainText(`misses ‘${requirement(failed).label}’`);
  }
  // a near miss opens with the result marked
  await page.locator('#ex-near [data-goto="A-E2.3"]').click();
  await expect(sheet(page).locator('#finding-A-E2\\.3')).toHaveClass(/is-target/);
  await expect(sheet(page).locator('#finding-A-E2\\.3 .finding-meets')).toContainText(`‘${requirement('tested').label}’`);
});

test('the results that are left out are listed with the requirement and the property that excludes them', async ({ page }) => {
  await openApp(page, '#view=explore&tested=tested');
  const want = expected({ tested: 'tested' });
  const out = data.predictions.filter((prediction) => !want.keptPredictions.includes(prediction.id));
  await expect(page.locator('#ex-out > summary')).toHaveText(`Why ${out.length} predictions are left out`);
  await page.locator('#ex-out > summary').click();
  await expect(page.locator('#ex-out li')).toHaveCount(out.length);
  for (const prediction of out) {
    const row = page.locator(`#ex-out li:has([data-goto="${prediction.id}"])`);
    await expect(row).toContainText(`‘${requirement('tested').label}’`);
    await expect(row).toContainText('statistical backing');
  }
  // the table lists every evidence record with its outcome and whether it meets the requirements
  await page.locator('#ex-table > summary').click();
  await expect(page.locator('#ex-table tbody tr')).toHaveCount(TOTAL.finding);
  for (const id of FINDING_IDS) {
    const row = page.locator(`#ex-table tr[data-finding="${id}"]`);
    await expect(row.locator('td').nth(3)).toHaveText(new RegExp(outcomes[want.outcomeOf[id]].label));
    await expect(row.locator('td').nth(4)).toHaveText(want.kept.includes(id) ? 'met' : /^not met: count as evidence$/);
  }
});

test('two selections can be compared: what is gained, lost and judged differently, and which requirement is responsible', async ({ page }) => {
  // the two examples named in the review of the third version
  const first = { tested: 'tested', success: 'unsupplied' };
  const second = { identification: 'separable', success: 'unsupplied' };
  const a = expected(first);
  const b = expected(second);
  expect(a.keptPredictions).toEqual([]);
  expect(b.keptPredictions).toEqual(['A-E2']);

  await openApp(page, `#view=explore&${hashOf(first).slice(1)}`);
  await expect(page.locator('#ex-compare')).toHaveCount(0);
  await page.locator('#pin').click();
  expect((await stateInAddress(page)).pin).toBe(`${REQUIREMENTS.map((name) => ({ ...DEFAULT_CHOICE, ...first })[name]).join('.')}.${DEFAULT_CHOICE.reporting}.${DEFAULT_CHOICE.rule}`);
  await expect(page.locator('#ex-compare')).toContainText('The two selections are the same');

  await choose(page, 'tested', 'any');
  await choose(page, 'identification', 'separable');
  const compare = page.locator('#ex-compare');
  const row = (term) => compare.locator(`.compare-facts > div:has(dt:text-is("${term}")) dd`);
  await expect(row('Predictions')).toHaveText(`${a.units.prediction} then, ${b.units.prediction} now`);
  await expect(row('Evidence records')).toHaveText(`${a.units.finding} then, ${b.units.finding} now`);
  await expect(row('No longer remaining')).toHaveText('none');
  await expect(row('Newly remaining')).toHaveText('A-E2');
  await expect(row('Results added')).toHaveText('A-E2.3');
  await expect(row('Outcomes now')).toHaveText(tallyWords(b.tally));

  // the comparison is part of the address, so it survives a reload and can be passed on
  const address = await page.evaluate(() => window.location.href);
  await finishVisit(page);
  await page.goto(address);
  await finishVisit(page);
  await page.reload();
  await expect(page.locator('#ex-compare .compare-facts')).toContainText(`${a.units.prediction} then, ${b.units.prediction} now`);

  // going the other way names the requirement that removes the result
  await page.locator('#pin').click();                       // keep the second selection instead
  await choose(page, 'identification', 'any');
  await choose(page, 'tested', 'tested');
  await expect(row('No longer remaining')).toHaveText('A-E2');
  await compare.locator('details:has-text("Which requirement removes which result") > summary').click();
  await expect(compare.locator('details:has-text("Which requirement removes which result") li')).toContainText([`A-E2.3: ‘${requirement('tested').label}’`]);

  await page.locator('#unpin').click();
  await expect(page.locator('#ex-compare')).toHaveCount(0);
  expect((await stateInAddress(page)).pin).toBeUndefined();
});

test('with these three studies, two selections of equal size always hold the same predictions', async ({ page }) => {
  // The comparison has a warning for selections that are equally large but not the same (tests/unit covers it with
  // made-up data). The stored results of the Python rules show that the warning cannot arise here: under the default
  // rule, any two selections with equally many predictions hold the same ones. The page must therefore never show it.
  const choices = allChoices();
  const bySize = new Map();
  for (const choice of choices) {
    const kept = expected(choice).keptPredictions.join(' ');
    const size = expected(choice).keptPredictions.length;
    if (!bySize.has(size)) bySize.set(size, new Set());
    bySize.get(size).add(kept);
  }
  for (const [size, sets] of bySize) expect(sets.size, `selections with ${size} predictions`).toBe(1);

  const [one, two] = [{ tested: 'tested' }, { pressure: 'controlled', tested: 'tested' }];
  const pin = `${REQUIREMENTS.map((name) => ({ ...DEFAULT_CHOICE, ...one })[name]).join('.')}.${DEFAULT_CHOICE.reporting}.${DEFAULT_CHOICE.rule}`;
  await openApp(page, `#view=explore&${hashOf(two).slice(1)}&pin=${pin}`);
  await expect(page.locator('#ex-compare')).toBeVisible();
  await expect(page.locator('#ex-compare .compare-flag')).toHaveCount(0);
});

test('a rule or a reading changes how results are judged, never which results meet the requirements', async ({ page }) => {
  await openApp(page, '#view=explore');
  await page.locator('#pin').click();
  await page.locator('.ex-advanced').evaluate((element) => { element.open = true; });
  await choose(page, 'rule', 'direction');
  const compare = page.locator('#ex-compare');
  await expect(compare.locator('.compare-facts > div:has(dt:text-is("Results dropped")) dd')).toHaveText('none');
  const before = expected();
  const after = expected({ rule: 'direction' });
  const changed = FINDING_IDS.filter((id) => before.outcomeOf[id] !== after.outcomeOf[id]);
  const cell = compare.locator('.compare-facts > div:has(dt:text-is("Judged differently")) dd');
  for (const id of changed) await expect(cell).toContainText(`${id}: ${outcomes[before.outcomeOf[id]].label} → ${outcomes[after.outcomeOf[id]].label}`);
  await expect(page.locator('#ex-reading [data-reading="rule-direction"]')).toHaveText(shown(reading('rule-direction').text));
});

test('a link to the selection can be copied', async ({ page, browserName, context }) => {
  await openApp(page, '#view=explore&tested=tested&identification=separable');
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.locator('#copy-link').click();
    await expect(page.locator('#copy-link')).toHaveText('Link copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await page.evaluate(() => window.location.href));
    await expect(page.locator('#copy-link')).toHaveText('Copy a link to this selection');
  } else {
    // where the browser does not let a page write to the clipboard, the link is shown, selected, for copying by hand
    await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('not allowed')) }, configurable: true }); });
    await page.locator('#copy-link').click();
    await expect(page.locator('.link-field')).toHaveValue(await page.evaluate(() => window.location.href));
    await expect(page.locator('.link-field')).toBeFocused();
  }
});

test('a chip opens the details of its prediction', async ({ page }) => {
  await openApp(page, '#view=explore');
  for (const id of ['D-E1', 'K-E2', 'A-E9']) {
    await chip(page, id).click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('#detail-h')).toHaveText(shown(predictions[id].title));
    await expect(sheet(page).locator('.finding')).toHaveCount(predictions[id].findings.length);
    await page.locator('#detail-close').click();
    await expect(chip(page, id)).toBeFocused();
  }
  expect(findings['A-E9.1'].prediction.id).toBe('A-E9');
});

// Deliberately hold responses from a stand-in clipboard. Only the feedback
// timer is stepped here. The real clipboard check above still runs separately.
test('copy feedback follows the latest action and restores the original label', async ({ page }) => {
  await openApp(page, '#view=explore&tested=tested&identification=separable');
  await finishVisit(page);
  const state = await page.evaluate(async () => {
    const button = document.getElementById('copy-link');
    const original = button.textContent;
    const pending = [], timers = new Map(), set = window.setTimeout, clear = window.clearTimeout;
    const old = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let counter = -1;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: value => new Promise((resolve, reject) => pending.push({ resolve, reject, value })),
    } });
    window.setTimeout = (fn, delay, ...args) => {
      if (delay !== 1600) return set.call(window, fn, delay, ...args);
      timers.set(counter, fn);
      return counter--;
    };
    window.clearTimeout = id => { if (!timers.delete(id)) clear.call(window, id); };
    const finish = () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } };
    try {
      button.click();
      pending[0].resolve();
      await Promise.resolve();
      const first = button.textContent;
      button.click();
      pending[1].resolve();
      await Promise.resolve();
      const active = timers.size;
      finish();
      const restored = button.textContent === original;
      button.click();
      button.click();
      pending[3].resolve();
      await Promise.resolve();
      pending[2].reject(new Error('Earlier attempt'));
      await Promise.resolve();
      const newest = button.isConnected && button.textContent === 'Link copied' && !document.querySelector('.link-field');
      finish();
      const again = button.textContent === original;
      button.click();
      pending[4].reject(new Error('Current attempt'));
      await Promise.resolve();
      const field = document.querySelector('.link-field');
      return { first, active, restored, newest, again, fallback: field?.value === location.href && document.activeElement === field,
        correct: pending.length === 5 && pending.every(entry => entry.value === location.href) };
    } finally {
      window.setTimeout = set;
      window.clearTimeout = clear;
      if (old) Object.defineProperty(navigator, 'clipboard', old);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
  expect(state).toEqual({ first: 'Link copied', active: 1, restored: true, newest: true, again: true, fallback: true, correct: true });
});

// Preserve the complete sequence in the six combination tests above.
// These cases additionally control how often the page touches the history.
test('a correct fragment needs no replacement, even after repeated reads', async ({ page }) => {
  await openApp(page, '?probe=1#view=explore&rule=planned');
  const result = await page.evaluate(async () => {
    const store = await import(new URL('assets/js/store.js', document.baseURI).href);
    const original = window.history.replaceState;
    const before = window.location.href;
    let writes = 0;
    window.history.replaceState = function (...args) { writes += 1; return original.apply(this, args); };
    try {
      for (let i = 0; i < 160; i += 1) { store.readHash(); store.writeHash(); }
      return { unchanged: window.location.href === before, writes, rule: store.state.rule, query: location.search };
    } finally { window.history.replaceState = original; }
  });
  expect(result).toEqual({ unchanged: true, writes: 0, rule: 'planned', query: '?probe=1' });
});

test('a burst of history changes preserves the last link, including an immediate copy', async ({ page }) => {
  await openApp(page, '?probe=1#view=explore');
  const result = await page.evaluate(async () => {
    const store = await import(new URL('assets/js/store.js', document.baseURI).href);
    const old = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const original = history.replaceState;
    let writes = 0, copied = '';
    history.replaceState = function (...args) { writes += 1; return original.apply(this, args); };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async value => { copied = value; },
    } });
    try {
      const expected = location.href.split('#')[0] + '#view=explore&rule=planned';
      for (let i = 0; i < 160; i += 1) {
        store.state.rule = i % 2 ? 'direction' : 'planned';
        store.writeHash();
      }
      store.state.rule = 'planned';
      store.writeHash();
      document.getElementById('copy-link').click();
      return { correct: copied === expected, writes };
    } finally {
      history.replaceState = original;
      if (old) Object.defineProperty(navigator, 'clipboard', old);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
  expect(result.correct).toBe(true);
  expect(result.writes).toBeLessThan(90);
  await expect.poll(() => page.evaluate(() => location.search + location.hash)).toBe('?probe=1#view=explore&rule=planned');
});

test('a pending replacement yields to a newly followed link', async ({ page }) => {
  await openApp(page, '#view=explore');
  const result = await page.evaluate(async () => {
    const store = await import(new URL('assets/js/store.js', document.baseURI).href);
    const set = window.setTimeout, clear = window.clearTimeout;
    const queued = new Map();
    let next = -1;
    window.setTimeout = fn => { queued.set(next, fn); return next--; };
    window.clearTimeout = id => { queued.delete(id); };
    try {
      for (let i = 0; i < 151; i += 1) {
        store.state.rule = i % 2 ? 'direction' : 'planned';
        store.writeHash();
      }
    } finally { window.setTimeout = set; window.clearTimeout = clear; }
    location.hash = 'view=compare&part=E';
    for (const fn of queued.values()) fn();
    return { pending: queued.size, hash: location.hash };
  });
  expect(result).toEqual({ pending: 1, hash: '#view=compare&part=E' });
  await expect.poll(() => page.evaluate(async () =>
    (await import(new URL('assets/js/store.js', document.baseURI).href)).state.view)).toBe('compare');
  expect(await stateInAddress(page)).toEqual({ view: 'compare', part: 'E' });
});

test('a rapid slider change survives a change of view and Back', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q&model=turions');
  const slider = page.locator('#model-turions input[type="range"]');
  const expected = await slider.evaluate(input => {
    const start = input.value;
    for (let i = 0; i < 121; i += 1) {
      input.value = i % 2 ? start : start === input.min ? input.max : input.min;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const result = input.getAttribute('aria-valuetext');
    document.querySelector('#nav a[data-view="explore"]').click();
    return result;
  });
  await expect(page.locator('#ex-number')).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(slider).toHaveAttribute('aria-valuetext', expected);
  await expect(page.locator('#model-turions .p-value')).toHaveText(expected);
  expect((await stateInAddress(page)).with).toContain(':' + expected);
  await page.evaluate(() => history.forward());
  await expect(page.locator('#ex-number')).toBeVisible();
  expect((await stateInAddress(page)).view).toBe('explore');
});

test('the live status follows the selection through links, Back and Forward', async ({ page }) => {
  await openApp(page, '#view=explore');
  const status = page.locator('#status');
  const checkSelection = async (count) => {
    await expect(page.locator('#ex-number')).toHaveText(String(count));
    const summary = page.locator('#ex-summary > p.visually-hidden');
    await expect(summary).toContainText(count ? `${count} of ${TOTAL.finding} evidence records` : 'No evidence record');
    await expect(status).toHaveText(await summary.innerText());
  };
  await choose(page, 'success', 'selfsustaining');
  await checkSelection(0);
  await setHash(page, '#view=explore');
  await checkSelection(TOTAL.finding);
  await page.goBack();
  await checkSelection(0);
  await page.goForward();
  await checkSelection(TOTAL.finding);
  await setHash(page, '#view=explore&success=unsupplied');
  await checkSelection(2);
  await setHash(page, '#view=method');
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'method');
  await expect(status).toBeEmpty();
  await page.goBack();
  await checkSelection(2);
});

test('left-out results stay marked in the list and in the table, and every option keeps its description', async ({ page }) => {
  await openApp(page, '#view=explore');
  await choose(page, 'tested', 'tested');
  const chips = await page.locator('button.chip[data-kept]').evaluateAll((all) => all.map((entry) => ({
    kept: entry.dataset.kept === 'true', marked: entry.classList.contains('is-out'), outline: getComputedStyle(entry).borderTopStyle,
  })));
  expect(chips).toHaveLength(TOTAL.prediction);
  expect(chips.some((entry) => entry.kept)).toBe(true);
  expect(chips.some((entry) => !entry.kept)).toBe(true);
  for (const entry of chips) {
    expect(entry.marked).toBe(!entry.kept);
    expect(entry.outline).toBe(entry.kept ? 'solid' : 'dashed');
  }
  const rows = await page.locator('#ex-table tbody tr[data-finding]').evaluateAll((all) => all.map((row) => ({
    met: row.lastElementChild.textContent.trim() === 'met', marked: row.classList.contains('is-out'),
  })));
  expect(rows).toHaveLength(TOTAL.finding);
  expect(rows.some((row) => row.met)).toBe(true);
  expect(rows.some((row) => !row.met)).toBe(true);
  for (const row of rows) expect(row.marked).toBe(!row.met);
  const notes = await page.locator('span.visually-hidden[id$="-about"]').evaluateAll((all) => all.map((note) => ({
    text: note.textContent.trim(), described: document.querySelectorAll(`input[type="radio"][aria-describedby="${note.id}"]`).length,
  })));
  expect(notes.length).toBeGreaterThan(0);
  for (const note of notes) {
    expect(note.text).not.toBe('');
    expect(note.described).toBe(1);
  }
});
