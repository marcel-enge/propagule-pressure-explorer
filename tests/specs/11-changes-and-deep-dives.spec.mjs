// The smallest changes of the requirements that would let something in again, what holds under every setting,
// and the optional deep-dives of the figures (rank correlation, invasion rate, cover and dry mass, courses of the pools).
//
// Expected values come from three places: the rule module evaluated in this process (assets/js/rules.js, which the
// unit tests compare with a second implementation and with the Python one), the value files of the analysis scripts,
// and expectations set by hand in this file.
import { readFileSync } from 'node:fs';
import * as rules from '../../assets/js/rules.js';
import * as deeper from '../../assets/js/deeper.js';
import { poolCourses } from '../../assets/js/charts.js';
import { test, expect, openApp, finishVisit, setHash, stateInAddress, choose, data, conclusions, figures, DEFAULT_CHOICE, TOTAL, REQUIREMENTS, explorerState, expected, read } from './helpers.mjs';

const more = read('data/deeper.json');
const textOf = (choice) => REQUIREMENTS.map((name) => choice[name]).join('.');
const STRICT = { tested: 'tested', identification: 'separable', success: 'unsupplied' };
const STRICT_HASH = '#view=explore&tested=tested&identification=separable&success=unsupplied';
const checked = (page) => page.evaluate((names) => Object.fromEntries(names.map((name) => [name, document.querySelector(`input[name="${name}"]:checked`).value])), REQUIREMENTS);

// ---------------------------------------------------------------------------
// The smallest changes
// ---------------------------------------------------------------------------

test('an empty result shows at once the smallest changes that would let a result qualify, and changes nothing by itself', async ({ page }) => {
  await openApp(page, STRICT_HASH);
  const found = rules.smallestChanges(data, { ...DEFAULT_CHOICE, ...STRICT });
  expect(found.remains).toBe(false);
  await expect(page.locator('#ex-number')).toHaveText('0');
  const block = page.locator('#ex-why');
  await expect(block.locator('#why-h')).toHaveText('What would make a result qualify again?');
  await expect(block).toContainText('Every combination of the requirements was tried.');
  await expect(block).toContainText('nothing changes until you apply a change');
  await expect(block).toContainText('no change is preferred because more results would then support the hypothesis');
  // exactly the proposals of the rule module, in its order, each with the number of results it would leave
  await expect(block.locator('.why-item')).toHaveCount(found.proposals.length);
  expect(await block.locator('.why-item').evaluateAll((items) => items.map((item) => item.dataset.try))).toEqual(found.proposals.map((proposal) => textOf(proposal.choice)));
  for (const [index, proposal] of found.proposals.entries()) {
    await expect(block.locator('.why-item').nth(index).locator('.why-then')).toContainText(`${proposal.units.finding} of ${TOTAL.finding} evidence records would remain`);
  }
  // set by hand: dropping the test requirement leaves the untested count of day 84; dropping the requirement on success leaves the tested, separable results
  await expect(block.locator('.why-item').nth(0).locator('.why-change')).toContainText('Relax ‘Count as evidence’ from ‘Only statistically tested’ to ‘Every evidence record’.');
  await expect(block.locator('.why-item').nth(1).locator('.why-change')).toContainText('Relax ‘Success means’ from ‘Still there after introductions ended’ to ‘Any outcome’.');
  await expect(block.locator('.why-item').nth(0).locator('.why-cost')).toContainText('Results without a significance test or an interval would count again');
  // nothing was relaxed for the reader
  expect(await checked(page)).toEqual({ tested: 'tested', pressure: 'any', identification: 'separable', success: 'unsupplied' });
  expect(await stateInAddress(page)).toEqual({ view: 'explore', ...STRICT });
});

test('a preview shows what would remain without changing the selection; applying keeps the old selection for an immediate way back', async ({ page }) => {
  await openApp(page, STRICT_HASH);
  const found = rules.smallestChanges(data, { ...DEFAULT_CHOICE, ...STRICT });
  const first = found.proposals[0];
  const preview = page.locator('#try-0');
  await expect(preview).toHaveAttribute('aria-expanded', 'false');
  await preview.click();
  await expect(preview).toHaveAttribute('aria-expanded', 'true');
  await expect(preview).toHaveText('Close the preview');
  await expect(preview).toBeFocused();
  await expect(page.locator('#preview-0')).toContainText('Nothing has been changed yet.');
  await expect(page.locator('#preview-0 .result-list li')).toHaveCount(first.units.finding);
  await expect(page.locator('#preview-0')).toContainText('Counts at the end (Figure 3)');
  // the selection, the count and the grid are what they were
  expect(await checked(page)).toEqual({ tested: 'tested', pressure: 'any', identification: 'separable', success: 'unsupplied' });
  await expect(page.locator('#ex-number')).toHaveText('0');
  expect((await stateInAddress(page)).try).toBe(textOf(first.choice));
  // the preview is part of the address: it survives a reload
  await finishVisit(page);
  await page.reload();
  await page.locator('#preview-0').waitFor();
  await page.locator('#try-0').click();
  await expect(page.locator('#preview-0')).toHaveCount(0);
  expect((await stateInAddress(page)).try).toBeUndefined();

  // apply: the requirement changes, the old selection is kept for comparison
  await page.locator('#apply-0').click();
  expect(await checked(page)).toEqual({ tested: 'any', pressure: 'any', identification: 'separable', success: 'unsupplied' });
  await expect(page.locator('#ex-number')).toHaveText(String(first.units.finding));
  const address = await stateInAddress(page);
  expect(address.pin).toBe(`${textOf({ ...DEFAULT_CHOICE, ...STRICT })}.${DEFAULT_CHOICE.reporting}.${DEFAULT_CHOICE.rule}`);
  expect(address.why).toBeUndefined();
  expect(address.try).toBeUndefined();
  await expect(page.locator('#ex-compare')).toBeVisible();
  await expect(page.locator('#ex-summary')).toBeFocused();
  // and back, in one step
  await page.locator('#restore').click();
  expect(await checked(page)).toEqual({ tested: 'tested', pressure: 'any', identification: 'separable', success: 'unsupplied' });
  await expect(page.locator('#ex-number')).toHaveText('0');
  expect((await stateInAddress(page)).pin).toBeUndefined();
  await expect(page.locator('#ex-why')).toBeVisible();
});

test('for every left-out prediction and study the page says what would let it in, and returns the focus on closing', async ({ page }) => {
  await openApp(page, '#view=explore&identification=separable&success=unsupplied');
  const choice = { ...DEFAULT_CHOICE, identification: 'separable', success: 'unsupplied' };
  await page.locator('#ex-out > summary').click();
  await page.locator('#ask-A-E9').click();
  const block = page.locator('#ex-why');
  await expect(block.locator('#why-h')).toHaveText('What would let ‘fresh fragments after the flood → plants present’ in?');
  await expect(block.locator('#why-h')).toBeFocused();
  expect((await stateInAddress(page)).why).toBe('A-E9');
  const found = rules.smallestChanges(data, choice, { prediction: 'A-E9' });
  await expect(block.locator('.why-item')).toHaveCount(found.proposals.length);
  // set by hand: its one result about presence after the end is tied to the timing of the last introduction, so only 'separable' stands in its way
  await expect(block.locator('.why-item')).toHaveCount(1);
  await expect(block.locator('.why-change')).toContainText('Relax ‘Cause and effect’ from ‘Assigned and separable’ to ‘Assigned by the experimenters’.');
  await expect(block.locator('#why-blocked')).toContainText('‘Cause and effect: Assigned and separable’ alone excludes every record for this prediction.');
  await expect(block.locator('.why-then')).toContainText('this prediction through A-E9.1');
  await expect(block.locator('.why-cost')).toContainText('for the number of introductions: their timing');
  // the list of left-out predictions stays open while a question about one of them is open
  await expect(page.locator('#ex-out')).toHaveAttribute('open', '');
  await page.locator('#why-close').click();
  await expect(page.locator('#ex-why')).toHaveCount(0);
  expect((await stateInAddress(page)).why).toBeUndefined();

  // a whole study: both requirements must go, and one of them by two steps
  await openApp(page, '#view=explore&tested=tested&pressure=controlled');
  await expect(page.locator('#gone-note')).toContainText('Left out entirely: Kizuka et al. 2014');
  await page.locator('#ask-kizuka2014').click();
  await expect(block.locator('#why-h')).toHaveText('What would let the results of Kizuka et al. 2014 in?');
  await expect(block.locator('.why-item')).toHaveCount(1);
  await expect(block.locator('.why-change')).toContainText('relax ‘Introduction pressure’ from ‘Controlled only’ to ‘Any measure’ (2 steps)');
  await expect(block.locator('.why-tag')).toContainText('Both are needed; neither is enough alone.');
  // what is given up on the way is named for both steps
  await expect(block.locator('.why-cost')).toContainText('Arrivals that someone counted without setting them would count again.');
  await expect(block.locator('.why-cost')).toContainText('Stand-ins would count again');
  await block.locator('#apply-0').click();
  expect(await checked(page)).toEqual({ tested: 'any', pressure: 'any', identification: 'any', success: 'any' });
});

test('options that are not nested (constructed data): the change is worded as a replacement, with what would be required instead', async ({ page }) => {
  // technical test data: 'Success means' as two options that exclude each other
  const other = structuredClone(data);
  const success = other.requirements.find((requirement) => requirement.id === 'success');
  success.options.find((option) => option.id === 'unsupplied').keep.successFacet = ['persist'];
  success.options.find((option) => option.id === 'selfsustaining').relaxesTo = ['any'];
  await page.route('**/data/evidence.json', (route) => route.fulfill({ json: other }));
  await page.goto('about:blank');
  await openApp(page, '#view=explore&success=selfsustaining');
  const block = page.locator('#ex-why');
  await expect(block.locator('.why-item')).toHaveCount(2);
  await expect(block.locator('.why-item').nth(1).locator('.why-change')).toContainText('Replace ‘A self-sustaining population’ by ‘Still there after introductions ended’ under ‘Success means’ (a different requirement, not a looser one)');
  await expect(block.locator('.why-item').nth(1).locator('.why-cost')).toContainText('In its place you would require this: The outcome is presence, read when every compared unit had received all its introductions.');
});

test('the smallest step back from the strictest meaning of success is the next weaker one, and a requirement that changes nothing is named', async ({ page }) => {
  await openApp(page, '#view=explore&success=selfsustaining');
  const block = page.locator('#ex-why');
  // set by hand: a self-sustaining population is also 'still there after introductions ended', so that option is the
  // next looser one; it brings back the two counts of the last survey, and dropping the requirement is not offered
  await expect(block.locator('.why-item')).toHaveCount(1);
  await expect(block.locator('#why-blocked')).toContainText('‘Success means: A self-sustaining population’ alone excludes every evidence record.');
  await expect(block.locator('.why-item').locator('.why-change')).toContainText(/relax ‘Success means’ from ‘A self-sustaining population’ to ‘Still there after introductions ended’/i);
  await expect(block.locator('.why-item').locator('.why-cost')).toContainText('Presence after the last introduction would count again without evidence that the population keeps itself going.');
  await expect(block.locator('.why-item').locator('.why-then')).toHaveText('Then: 2 of 48 evidence records would remain, for 2 predictions from 1 study.');
  // the long list of near misses opens on request
  await expect(page.locator('#near-all')).not.toHaveAttribute('open', '');
  await expect(page.locator('#near-all > summary')).toHaveText(`Each of the ${TOTAL.finding}, with what it misses`);

  // set by hand: no study counted arrivals without setting them, so 'controlled only' keeps what 'measured or controlled' keeps
  await openApp(page, '#view=explore&pressure=controlled');
  await expect(page.locator('#idle-note')).toContainText('‘Introduction pressure: Controlled only’ (the same results remain with ‘Measured or controlled’)');
  await openApp(page, '#view=explore');
  await expect(page.locator('#ex-idle')).toHaveCount(0);
});

test('the proposals on the page equal those of the rule module for a spread of selections and targets', async ({ page }) => {
  test.setTimeout(120_000);
  const cases = [
    [{ tested: 'tested', pressure: 'controlled', identification: 'separable', success: 'unsupplied' }, 'any'],
    [{ tested: 'tested', pressure: 'known', identification: 'assigned', success: 'selfsustaining' }, 'any'],
    [{ pressure: 'known' }, 'kizuka2014'],
    [{ identification: 'assigned', success: 'unsupplied' }, 'drake2005'],
    [{ tested: 'tested', success: 'unsupplied' }, 'A-E2'],
    [{ identification: 'separable' }, 'D-E4'],
    [{ tested: 'tested' }, 'K-E3'],
    [{ tested: 'tested', identification: 'separable' }, 'A-E14'],
  ];
  for (const [settings, why] of cases) {
    const choice = { ...DEFAULT_CHOICE, ...settings };
    const target = why === 'any' ? {} : data.studies.some((study) => study.id === why) ? { study: why } : { prediction: why };
    const found = rules.smallestChanges(data, choice, target);
    const params = new URLSearchParams({ view: 'explore', ...settings, ...(why === 'any' ? {} : { why }) });
    if (page.url() !== 'about:blank') await finishVisit(page);
    await openApp(page, `#${params}`);
    const block = page.locator('#ex-why');
    if (found.remains && why === 'any') { await expect(block).toHaveCount(0); continue; }
    await expect(block, `${params}`).toHaveAttribute('data-why', why);
    if (found.remains) { await expect(block).toContainText('Nothing needs to change.'); continue; }
    expect(await block.locator('.why-item').evaluateAll((items) => items.map((item) => item.dataset.try)), `${params}`).toEqual(found.proposals.map((proposal) => textOf(proposal.choice)));
    for (const [index, proposal] of found.proposals.entries()) {
      await finishVisit(page); // Loading the same address again replaces the document. Finish all data requests first.
      await openApp(page, `#${params}`);
      await page.locator(`#apply-${index}`).click();
      await expect(page.locator('#ex-number')).toHaveText(String(proposal.units.finding));
      const now = await explorerState(page);
      const kept = expected(proposal.choice).keptPredictions;
      expect(Object.entries(now.chips).filter(([, chip]) => chip.kept).map(([id]) => id).sort()).toEqual([...kept].sort());
      if (target.prediction) expect(kept).toContain(target.prediction);
    }
  }
});

test('the changes can be used with the keyboard alone', async ({ page }) => {
  await openApp(page, STRICT_HASH);
  await page.locator('#try-0').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#preview-0')).toBeVisible();
  await expect(page.locator('#try-0')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#apply-0')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.locator('#ex-number')).toHaveText('1');
  await expect(page.locator('#ex-summary')).toBeFocused();
  // the way back is a button like any other
  await page.locator('#restore').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#ex-number')).toHaveText('0');
  // 'what would let it in?' is reached by Tab inside the opened list
  await openApp(page, '#view=explore&tested=tested');
  await page.locator('#ex-out > summary').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');           // the first prediction of the list
  await page.keyboard.press('Tab');           // its question
  const asked = await page.evaluate(() => document.activeElement.id);
  expect(asked).toMatch(/^ask-/);
  await page.keyboard.press('Enter');
  await expect(page.locator('#why-h')).toBeFocused();
});

test('states of the changes in the address: reload, values that do not exist, and no extra steps for the Back button', async ({ page }) => {
  await openApp(page, '#view=explore&identification=separable&success=unsupplied&why=A-E9&try=any.any.assigned.unsupplied');
  await expect(page.locator('#ex-why')).toHaveAttribute('data-why', 'A-E9');
  await expect(page.locator('#preview-0')).toBeVisible();
  await finishVisit(page);
  await page.reload();
  await expect(page.locator('#preview-0')).toBeVisible();
  // a preview that is none of the proposals, and a target that does not exist, leave the address
  await openApp(page, '#view=explore&identification=separable&success=unsupplied&why=A-E9&try=tested.any.any.any');
  await expect(page.locator('#ex-why')).toBeVisible();
  expect((await stateInAddress(page)).try).toBeUndefined();
  await openApp(page, '#view=explore&why=NOT-A-RESULT&try=nonsense');
  await expect(page.locator('#ex-why')).toHaveCount(0);
  expect(await stateInAddress(page)).toEqual({ view: 'explore' });
  // a change inside the explorer is no step for the Back button: the way back from an applied change is the button on the page
  await openApp(page, '#view=explore&tested=tested');
  const steps = await page.evaluate(() => window.history.length);
  await page.locator('#ex-out > summary').click();
  await page.locator('#ask-K-E1').click();
  await page.locator('#try-0').click();
  await page.locator('#apply-0').click();
  expect((await stateInAddress(page)).tested).toBeUndefined();
  expect(await page.evaluate(() => window.history.length)).toBe(steps);
  await expect(page.locator('#restore')).toBeVisible();
});

test('what holds under every setting is computed on request and is what the rule module finds', async ({ page }) => {
  await openApp(page, '#view=explore');
  const all = rules.acrossAllChoices(data);
  const block = page.locator('#ex-all');
  await expect(block).not.toHaveAttribute('open', '');
  await block.locator('summary').click();
  await expect.poll(async () => (await stateInAddress(page)).more).toBe('all');
  const fact = (name) => block.locator(`[data-fact="${name}"]`);
  await expect(fact('empty')).toContainText(`${all.empty} of the ${all.requirementCombinations} combinations of requirements leave no evidence record.`);
  await expect(fact('empty')).toContainText('An empty list is missing evidence, not evidence against the hypothesis.');
  for (const study of data.studies) await expect(fact('studies')).toContainText(`for ${study.label} under ${all.perStudy[study.id]}`);
  await expect(fact('against')).toContainText('Under the default rule no setting contains a result that counts or points against the hypothesis');
  await expect(fact('against')).toContainText(`‘Direction alone’: ${all.byRule.direction.against} of ${all.byRule.direction.settings}.`);
  await expect(fact('stable')).toContainText(`${all.sameOutcomeUnderDefaultRule} of the ${all.findings} evidence records get the same outcome`);
  await expect(fact('kept')).toContainText('Which results remain never depends on the rule or the reading');
  await expect(fact('always')).toContainText('No prediction remains in all');
  // set by hand: 3 x 3 x 3 x 2 = 54 combinations of requirements, 3 readings, 4 rules; the pond survey remains only when nothing is required
  expect([all.requirementCombinations, all.readings, all.rules, all.settings]).toEqual([54, 3, 4, 648]);
  expect(all.perStudy.kizuka2014).toBe(1);
  await finishVisit(page);
  await page.reload();
  await expect(page.locator('#ex-all')).toHaveAttribute('open', '');
  await expect(page.locator('#ex-all [data-fact]')).toHaveCount(7);
  await page.locator('#ex-all summary').click();
  await expect(page.locator('#ex-all')).not.toHaveAttribute('open', '');
  await expect.poll(async () => (await stateInAddress(page)).more).toBeUndefined();
});

// ---------------------------------------------------------------------------
// The deep-dives
// ---------------------------------------------------------------------------

test('twelve extinctions, one coefficient: spreads that print as the published value, and their exact p', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=design');
  const block = more.kendall;
  const dive = page.locator('#deep-kendall');
  await expect(dive).not.toHaveAttribute('open', '');
  await dive.locator('summary').click();
  await expect.poll(async () => (await stateInAddress(page)).more).toBe('kendall');
  await page.locator('#deep-kendall-body').waitFor();
  await expect(dive.locator('.kendall-preset')).toHaveCount(block.examples.length);
  await expect(dive.locator('.kendall-preset').first()).toHaveAttribute('aria-pressed', 'true');
  const out = page.locator('#kendall-out');
  const root = Math.sqrt(block.denominatorSquared);
  for (const [index, example] of block.examples.entries()) {
    await dive.locator('.kendall-preset').nth(index).click();
    await expect(dive.locator('.kendall-preset').nth(index)).toHaveAttribute('aria-pressed', 'true');
    expect(await dive.locator('.kendall-input').evaluateAll((inputs) => inputs.map((input) => Number(input.value)))).toEqual(example.extinct);
    await expect(out).toHaveAttribute('data-state', 'fits');
    await expect(page.locator('#kendall-tau')).toHaveText((example.S / root).toFixed(3));
    await expect(out).toContainText(`printed with two decimals: ${block.published.tau}, as in the article`);
    // set by hand for the published pair: clearly below 0.001, not below 0.0001
    await expect(page.locator('#kendall-p')).toHaveText('0.00037');
    await expect(out).toContainText('not below the bound that the article prints (p < 0.0001)');
    // one filled mark per population that died out
    expect(await dive.locator('.kendall-dots .dot-yes').count()).toBe(block.extinct);
    expect(await dive.locator('.kendall-dots .dot').count()).toBe(block.populations);
  }
  // one extinction fewer: the page asks for the twelfth and shows no coefficient
  const first = dive.locator('#kendall-0');
  await first.fill('5');
  await expect(out).toHaveAttribute('data-state', 'incomplete');
  await expect(out).toContainText('11 populations are marked as died out; in the experiment it was 12. Mark 1 more to see the coefficient.');
  // moved to the highest rate: a different statistic, computed here independently
  await dive.locator('#kendall-10').fill('1');
  const spread = await dive.locator('.kendall-input').evaluateAll((inputs) => inputs.map((input) => Number(input.value)));
  const statistic = deeper.kendallStatistic(block, spread);
  await expect(out).toHaveAttribute('data-statistic', String(statistic));
  await expect(page.locator('#kendall-tau')).toHaveText((statistic / root).toFixed(3));
  await expect(page.locator('#kendall-p')).toHaveText(deeper.decimal(block.twoSidedTailByUnits[Math.abs(statistic) / block.step]));
  await expect(out).toHaveAttribute('data-state', (statistic / root).toFixed(2) === block.published.tau ? 'fits' : 'differs');
  await expect(dive.locator('.kendall-preset[aria-pressed="true"]')).toHaveCount(0);
  // a value outside the range is brought back into it
  await first.fill('99');
  await first.blur();
  await expect(first).toHaveValue('7');
  // the other readings of the two printed numbers
  await expect(dive.locator('#kendall-variants tbody tr')).toHaveCount(block.variants.length + 2);
  await expect(dive.locator('#kendall-variants')).toContainText('Stuart\'s τ-c');
  await expect(dive).toContainText('No error is shown.');
  await expect(dive).toContainText(`${block.allSpreads.toLocaleString('en-GB')} ways to spread the extinctions`);
  await expect(dive.locator('.kind')).toHaveText(['Reported in the paper', 'Mathematical identity', 'Our recalculation', 'Our recalculation']);
  await dive.locator('summary').first().click();
  await expect.poll(async () => (await stateInAddress(page)).more).toBeUndefined();
});

test('which pool has the higher rate: the hypothetical pair, the constant, and the unit', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=rates&more=ranking');
  await page.locator('#deep-ranking-body').waitFor();
  const out = page.locator('#ranking-out');
  const verdict = page.locator('#ranking-verdict');
  // set by hand: 1% to 3% and 10% to 15%; with the article's constant of one, A has the higher rate and B the larger change; equal at five
  await expect(out).toHaveAttribute('data-by-change', 'B');
  await expect(out).toHaveAttribute('data-by-rate', 'A');
  await expect(out).toHaveAttribute('data-turn', '5');
  await expect(verdict).toContainText('The measures disagree: the change in percentage points is larger for pool B, the rate is higher for pool A.');
  await expect(verdict).toContainText('The two rates are equal at a constant of 5');
  const rateCells = page.locator('#ranking-table tbody tr td:last-child');
  await expect(rateCells.nth(0)).toContainText(deeper.rate(1, 3, 1).toFixed(4));
  await expect(rateCells.nth(1)).toContainText(deeper.rate(10, 15, 1).toFixed(4));
  // above the turning point the two measures agree
  await page.locator('#deep-ranking [data-constant="10"]').click();
  await expect(page.locator('#rank-c')).toHaveValue('10');
  await expect(verdict).toContainText('Both measures rank pool B higher.');
  await page.locator('#deep-ranking [data-constant="1"]').click();
  await expect(out).toHaveAttribute('data-by-rate', 'A');
  // cover as a share with the constant left at one: the ranking by the rate changes, and the page says why
  await choose(page, 'rank-unit', 'share');
  await expect(out).toHaveAttribute('data-by-rate', 'B');
  await expect(out).toContainText('a change of unit that changes the ranking');
  // with the constant converted as well, everything is as in per cent
  await choose(page, 'rank-unit', 'shareScaled');
  await expect(out).toHaveAttribute('data-by-rate', 'A');
  await expect(out).toHaveAttribute('data-turn', '5');
  await expect(rateCells.nth(0)).toContainText(deeper.rate(1, 3, 1).toFixed(4));
  await expect(out).toContainText('only if the constant is converted with it');
  await choose(page, 'rank-unit', 'percent');
  // other values: the same rise from a higher start (no turning point), typed with the keyboard
  await page.locator('#rank-b0').fill('10');
  await page.locator('#rank-b1').fill('12');
  await expect(out).toHaveAttribute('data-turn', 'none');
  await expect(verdict).toContainText('One of the two measures ties the pools');
  await page.locator('#rank-b1').fill('20');
  await expect(verdict).toContainText('the change in percentage points is larger for pool B, the rate is higher for pool A');
  // what is hypothetical, what is mathematics and what was counted in the archive is marked
  await expect(page.locator('#deep-ranking .kind')).toHaveText(['Mathematical identity', 'Hypothetical example', 'Our recalculation']);
  const pairs = more.ranking.pairs;
  await expect(page.locator('#deep-ranking')).toContainText(`ranks ${pairs.reversed.toLocaleString('en-GB')} of them (${Math.round((pairs.reversed / (pairs.bothRising + pairs.bothFalling)) * 100)}%) differently`);
  await expect(page.locator('#ranking-constants tbody tr')).toHaveCount(more.ranking.model.length);
  await expect(page.locator('#ranking-constants tr.is-best th')).toContainText('as in the article');
});

test('cover and dry mass: the reported correlation needs one pool removed', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=cover&more=biomass');
  await page.locator('#deep-biomass-body').waitFor();
  const out = page.locator('#biomass-out');
  const block = more.biomass;
  await expect(out).toHaveAttribute('data-pools', '90');
  await expect(page.locator('#biomass-r')).toHaveText(block.allPools.r.toFixed(2));
  await expect(out).toContainText(`The article reports ${block.reported.r}.`);
  await expect(out.locator('.scatter-dot')).toHaveCount(90);
  await expect(out.locator('.scatter-dot.is-removed')).toHaveCount(1);
  await choose(page, 'biomass-set', 'archived');
  await expect(out).toHaveAttribute('data-pools', '89');
  await expect(page.locator('#biomass-r')).toHaveText(block.reported.r);
  await expect(out).toContainText(`This is the ${block.reported.r} of the article.`);
  await expect(out).toContainText(`${block.emptyPools} of them at zero in both measures`);
  await expect(out.locator('.scatter-dot.is-removed')).toHaveCount(0);
  await choose(page, 'biomass-set', 'occupied');
  await expect(out).toHaveAttribute('data-pools', String(block.occupied.pools));
  await expect(page.locator('#biomass-r')).toHaveText(block.occupied.r.toFixed(2));
  // set by hand from the stored output of the analysis: 0.62 with all pools, 0.73 as archived, 0.66 among pools with hydrilla
  expect([block.allPools.r.toFixed(2), block.asArchived.r.toFixed(2), block.occupied.r.toFixed(2)]).toEqual(['0.62', '0.73', '0.66']);
  await expect(page.locator('#deep-biomass')).toContainText(`after removing pool ${block.removed.pool}`);
  await expect(page.locator('#deep-biomass')).toContainText('Neither the article nor its supplement mentions the removal.');
  await expect(page.locator('#deep-biomass a[href*="model=proxy"]')).toHaveCount(1);
});

test('the pools: one kind of course is highlighted, counted, and kept in the address', async ({ page }) => {
  const figure = figures.armstrongPools;
  const courses = poolCourses(figure);
  await openApp(page, '#view=numbers&figure=pools');
  const select = page.locator('#course-select');
  await expect(select.locator('option')).toHaveCount(courses.length + 1);
  await expect(page.locator('.pool-chart')).not.toHaveClass(/has-course/);
  for (const course of courses) {
    await select.selectOption(course.id);
    const pools = figure.pools.filter(course.test);
    expect((await stateInAddress(page)).course).toBe(course.id);
    await expect(page.locator('.pool-chart')).toHaveClass(/has-course/);
    await expect(page.locator('.pool-dot.is-course')).toHaveCount(pools.length * figure.surveys.length);
    await expect(page.locator('#course-count')).toContainText(`${pools.length} of ${figure.pools.length} pools were ${course.label}`);
    for (const assigned of [1, 2, 3]) {
      await expect(page.locator('#course-count')).toContainText(`${pools.filter((pool) => pool.assigned === assigned).length} of 30 with ${assigned} introduction${assigned === 1 ? '' : 's'}`);
    }
    await expect(page.locator('#course-out')).toContainText('A pool that was not found is not known to have been empty');
  }
  // set by hand from the transition table of the analysis
  await select.selectOption('back-after-flood');
  await expect(page.locator('#course-count')).toContainText('22 of 90 pools');
  await expect(page.locator('#course-out')).toContainText('17 of the 19 pools that then received a third introduction were found again, and 5 of the 32 that received nothing more.');
  // the highlight survives another grouping and a reload, and the followed pool stays visible
  await choose(page, 'pools', 'fragments');
  await expect(page.locator('.pool-dot.is-course')).toHaveCount(22 * 6);
  await expect(page.locator('#course-count')).toContainText('with 16 fragments per event');
  await finishVisit(page);
  await page.reload();
  await expect(page.locator('#course-select')).toHaveValue('back-after-flood');
  await expect(page.locator('.pool-dot.is-course')).toHaveCount(22 * 6);
  await select.selectOption('');
  await expect(page.locator('.pool-chart')).not.toHaveClass(/has-course/);
  expect((await stateInAddress(page)).course).toBeUndefined();
  await expect(page.locator('#course-out')).toBeEmpty();
  // a course that does not exist leaves the address
  await openApp(page, '#view=numbers&figure=pools&course=sideways');
  expect((await stateInAddress(page)).course).toBeUndefined();
  await setHash(page, '#view=numbers&figure=pools&course=never&pools=number');
  await expect(page.locator('#course-count')).toContainText('12 of 90 pools were never found');
});

test('do the two effects add up? Counts of the figure and of the archive stay side by side', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q&lens=constant&model=interaction');
  const card = page.locator('#model-additivity');
  await card.locator('.add').waitFor();
  await expect(card.locator('.add')).toHaveAttribute('data-source', 'figure');
  await expect(card.locator('.add-chart')).toHaveCount(2);
  // the count of the other source is always in the drawing
  await expect(card.locator('.add-chart').first()).toContainText('archive: 7 of 10');
  expect(await card.locator('.add-chart').nth(1).getAttribute('aria-label')).toContain('+30 (−6.13 to 57.9) at 4 fragments; +5 (−26.8 to 38.3) at 8 fragments; −10 (−33.1 to 22.7) at 16 fragments');
  await expect(card.locator('.add figcaption')).toContainText('none of these patterns is ruled out');
  await expect(card.locator('[data-quantity="gain16"] .q-value')).toContainText('−10 points');
  await card.locator('input[name="p-additivity-source"]').nth(1).check({ force: true });
  await expect(card.locator('.add')).toHaveAttribute('data-source', 'archive');
  await expect(card.locator('.add-chart').first()).toContainText('figure: 9 of 10');
  await expect(card.locator('[data-quantity="gain16"] .q-value')).toContainText('+10 points');
  expect((await stateInAddress(page)).with).toBe('source:1');
  // set by hand: +30, +5 and -10 points with the figure, +30, +5 and +10 with the archive; the sign at 16 fragments depends on the source
  expect(more.additivity.gain.figure.map((entry) => Math.round(entry.difference * 100))).toEqual([30, 5, -10]);
  expect(more.additivity.gain.archive.map((entry) => Math.round(entry.difference * 100))).toEqual([30, 5, 10]);
  // whichever source is taken, neither 'they add up' nor 'they interact' follows
  for (const id of ['s3', 's4', 's5']) await expect(card.locator(`.statement-row[data-statement="${id}"]`)).toHaveAttribute('data-verdict', 'open');
  await expect(card.locator('.statement-row[data-statement="s1"]')).toHaveAttribute('data-verdict', 'open');
  await expect(card.locator('.statement-row[data-statement="s2"]')).toHaveAttribute('data-verdict', 'follows');
});

test('many examples are sorted by study, and the table of presence at the end is what the records give', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q&lens=conclude');
  const lens = conclusions.lenses.find((entry) => entry.id === 'conclude');
  await page.locator('.lens .model').waitFor();
  await expect(page.locator('.model-tabs.is-grouped .model-tab-group')).toHaveCount(4);
  await expect(page.locator('.model-tab-label')).toHaveText([...data.studies.map((study) => study.label), 'All three studies']);
  await expect(page.locator('.model-tabs button')).toHaveCount(lens.models.length);
  for (const study of data.studies) {
    const own = lens.models.filter((id) => conclusions.models.find((model) => model.id === id).study === study.id);
    await expect(page.locator(`.model-tab-group[data-study="${study.id}"] button`)).toHaveCount(own.length);
  }
  await page.locator('.model-tabs button[data-model="strata"]').click();
  await expect(page.locator('#model-strata h3')).toBeVisible();
  await expect(page.locator('.model-tabs button[data-model="strata"]')).toBeFocused();

  await openApp(page, '#view=compare&part=Q&lens=success');
  const table = conclusions.tables.presence;
  await page.locator('#presence').waitFor();
  const rows = page.locator('#presence tbody tr');
  await expect(rows).toHaveCount(3);
  for (const [index, row] of table.rows.entries()) {
    await expect(rows.nth(index).locator('th')).toHaveText(row.label);
    await expect(rows.nth(index).locator('td')).toHaveText([String(row.pools), String(row.end), String(row.through), String(row.again)]);
  }
  // set by hand: 41 pools with hydrilla at the end, 10 of them found at every survey since the flood
  await expect(page.locator('#presence tfoot td')).toHaveText(['90', '41', '10', '31']);
  await expect(page.locator('#presence a[href*="course=back-after-flood"]')).toHaveCount(1);
});

test('the own checks added to the figures can be opened where they belong', async ({ page }) => {
  const places = { design: ['D-N5'], trees: ['K-N6', 'K-N7'], pools: ['A-N19', 'A-N20', 'A-N23'], rates: ['A-N21'], cover: ['A-N22'] };
  for (const [figure, notes] of Object.entries(places)) {
    await openApp(page, `#view=numbers&figure=${figure}`);
    for (const id of notes) {
      const note = data.statements.find((statement) => statement.id === id);
      const details = page.locator(`details.note[data-note="${id}"]`);
      await expect(details.locator('> summary')).toHaveText(note.title);
      await details.locator('> summary').click();
      await expect(details).toContainText(note.text.slice(0, 80));
    }
  }
  // the text of the stored output of the analysis that a deep-dive links to exists in the repository
  for (const block of [more.kendall, more.ranking, more.biomass, more.additivity]) {
    expect(readFileSync(new URL(`../../${block.source}`, import.meta.url), 'utf8').length).toBeGreaterThan(500);
    expect(readFileSync(new URL(`../../${block.script}`, import.meta.url), 'utf8').length).toBeGreaterThan(500);
  }
});
