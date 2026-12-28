// The short questions and short answers, the list of all questions, the optional parts added last
// (survival, the article's figure, chances, ranks) and the records of scale. Numbers are compared with the
// stored outputs of the analyses and with expectations set by hand, not with what the page computes.
import { test, expect, openApp, choose, data, conclusions, read, stateInAddress, scrollsSideways } from './helpers.mjs';

const deeper = read('data/deeper.json');
const questions = data.questions;
const hrefOf = (question) => (question.view === 'numbers' ? `#view=numbers&figure=${question.figure}&more=${question.more}`
  : question.part === 'Q' ? `#view=compare&part=Q&lens=${question.lens}&model=${question.state ?? question.model}` : `#view=compare&part=${question.part}`);

test('the list of all questions: every question with its answer, and a link that opens the place', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q');
  const index = page.locator('#q-index');
  await expect(index).not.toHaveAttribute('open', '');
  await index.locator('> summary').click();
  await expect.poll(async () => (await stateInAddress(page)).more).toBe('questions');
  await expect(index.locator('.q-item')).toHaveCount(questions.length);
  expect(questions.length).toBe(25);                                                    // set by hand: 17 examples, 7 optional parts of figures, scale
  for (const question of questions) {
    const item = index.locator(`.q-item[data-question="${question.id}"]`);
    await expect(item.locator('.q-ask')).toHaveText(question.ask);
    await expect(item.locator('.q-answer')).toHaveText(question.answer);
    await expect(item.locator('.q-ask')).toHaveAttribute('href', hrefOf(question));
  }
  // closing it takes it out of the address again
  await index.locator('> summary').click();
  await expect.poll(async () => (await stateInAddress(page)).more).toBeUndefined();
});

test('every link of the list arrives where it says, and the address is kept as written', async ({ page }) => {
  for (const question of questions) {
    await openApp(page, hrefOf(question));
    const address = await stateInAddress(page);
    if (question.view === 'numbers') {
      expect([address.figure ?? 'pools', address.more], question.id).toEqual([question.figure, question.more]);      // the figure of the pools is the default and is left out of the address
      const part = page.locator(`#deep-${question.more}`);
      await expect(part).toHaveAttribute('open', '');
      await expect(part.locator('> summary')).toHaveText(question.ask);
      await expect(part.locator('> .in-short')).toHaveText(`In short: ${question.answer}`);
      await expect(page.locator(`#deep-${question.more}-body`)).toBeVisible();
    } else if (question.part === 'Q') {
      expect([address.lens ?? 'conclude', address.model], question.id).toEqual([question.lens, question.state]);
      await expect(page.locator(`#model-${question.model} h3`)).toHaveText(question.ask);
    } else {
      await expect(page.locator('#scale-h')).toHaveText(question.ask);
      await expect(page.locator('#scale-answer')).toHaveText(`In short: ${question.answer}`);
    }
  }
});

test('the buttons of the examples carry the short questions', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q&lens=conclude');
  const lens = conclusions.lenses.find((entry) => entry.id === 'conclude');
  // The comparison heading can appear before the model data have arrived.
  const controls = page.locator('.model-tab-buttons .button, .model-tabs > .button');
  await expect(controls).toHaveCount(lens.models.length);
  const labels = Object.fromEntries(await controls.evaluateAll((buttons) => buttons.map((button) => [button.dataset.model, button.textContent.trim()])));
  expect(Object.keys(labels).sort()).toEqual([...lens.models].sort());
  for (const id of lens.models) expect(labels[id].endsWith(questions.find((question) => question.id === id).ask), id).toBe(true);
});

test('survival: the day decides what is known', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=design&more=survival');
  const out = page.locator('#survival-out');
  await expect(out).toHaveAttribute('data-day', '41');
  await expect(page.locator('#survival-alive')).toHaveText('100 of 112');                       // set by hand: 12 of 112 extinct
  await expect(page.locator('#survival-mean')).toHaveText('38.02 to 38.03 of 41 days');          // the comparison value of the task
  await page.locator('.surv-controls button[data-day="40"]').click();
  await expect(page.locator('#survival-alive')).toHaveText('102 of 112');                       // two extinctions on the last day
  await expect(out).toContainText('102 populations would count as persisting instead of 100');
  // a day on which the published numbers leave a range
  await page.locator('#survival-day').fill('7');
  await expect(page.locator('#survival-alive')).toHaveText(`${deeper.survival.aliveByDay[7][0]} to ${deeper.survival.aliveByDay[7][1]} of 112`);
  // after the end nothing is claimed
  await page.locator('.surv-controls button[data-day="60"]').click();
  await expect(page.locator('#survival-verdict')).toContainText('How many populations were alive is not known');
  await expect(page.locator('#survival-mean')).toHaveText('38.02 to 54.99 days');
  // by keyboard: the slider moves one day per key
  await page.locator('#survival-day').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(out).toHaveAttribute('data-day', '59');
  await expect(page.locator('.surv-chart')).toHaveAttribute('aria-label', /Day 59: not observed/);
});

test('the article’s figure: each step narrows the range, and only the records give one number', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=pools&more=figure3');
  const out = page.locator('#figure3-out');
  const expected = { level1: ['13', '41'], level2: ['15', '41'], level3: ['18', '41'], archive: ['30', '30'] };   // set by hand; the first three are the comparison values of the task
  for (const [step, [low, high]] of Object.entries(expected)) {
    await choose(page, 'figure3-step', step);
    await expect(out).toHaveAttribute('data-low', low);
    await expect(out).toHaveAttribute('data-high', high);
    await expect(page.locator('#figure3-range')).toHaveText(low === high ? low : `between ${low} and ${high}`);
  }
  await expect(page.locator('#figure3-table tbody tr')).toHaveCount(9);
  await expect(page.locator('#figure3-meanings li')).toHaveCount(4);
  await expect(page.locator('#figure3-meanings')).toContainText('Found at every survey in between as well: 8 pools.');
  await expect(out).toContainText('the two cannot both be right there');
  await choose(page, 'figure3-step', 'level3');
  await expect(page.locator('#figure3-table tbody tr')).toHaveCount(6);
  await expect(page.locator('#figure3-meanings')).toHaveCount(0);                                // meanings belong to the records, not to the bounds
});

test('chances: one chance per fragment fails with all pools, one chance per event does not', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=pools&more=chances');
  const out = page.locator('#chances-out');
  const set = (id) => deeper.chances.datasets.find((entry) => entry.id === id);
  await expect(out).toHaveAttribute('data-fits', 'false');                                       // day 14, all pools, per fragment
  expect(Number(await out.getAttribute('data-lowest'))).toBeCloseTo(set('archive14').deviance, 2);
  await expect(page.locator('#chances-fit')).toHaveText('No single chance per fragment fits these counts.');
  await choose(page, 'chances-model', 'event');
  await expect(out).toHaveAttribute('data-fits', 'true');
  expect(Number(await out.getAttribute('data-best'))).toBeCloseTo(55 / 88, 3);                    // set by hand
  await choose(page, 'chances-model', 'fragment');
  await choose(page, 'chances-set', 'article42');
  await expect(out).toHaveAttribute('data-fits', 'true');
  expect(Number(await out.getAttribute('data-best'))).toBeCloseTo(set('article42').p, 3);
  await expect(out).toContainText('With ten pools per group size this comparison would miss most alternatives');
  // the slider changes the curve and the deviance, and the button returns to the best value
  await page.locator('#chances-p').fill('0.5');
  expect(Number(await out.getAttribute('data-deviance'))).toBeGreaterThan(10);
  await page.locator('#chances-best').click();
  expect(Number(await out.getAttribute('data-deviance'))).toBeLessThan(0.2);
  // the second introduction
  const rows = page.locator('#chances-second tbody tr');
  await expect(rows).toHaveCount(4);
  await expect(page.locator('#chances-second tbody tr[data-account="one chance per event, whatever its size"] td').first()).toHaveText('62.5%');
  await expect(page.locator('#chances-second tbody tr[data-account="a share of pools in which nothing establishes"] td').last()).toHaveText('less than 0.0001');
  await expect(page.locator('#deep-chances-body')).toContainText('There were 22 such pools; after the second introduction hydrilla was found in 13 of them');
});

test('ranks: the reported statistic follows from three numbers, and most of it from two', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=cover&more=ranks');
  const out = page.locator('#ranks-out');
  await expect(page.locator('#ranks-theta')).toHaveText('91.33%');                               // the comparison values of the task
  await expect(page.locator('#ranks-presence')).toHaveText('35.83');
  await expect(page.locator('#ranks-cover')).toHaveText('5.5');
  await expect(page.locator('#ranks-share')).toHaveText('87%');
  await expect(out).toHaveAttribute('data-w', '156.00');                                         // the W of the article
  await page.locator('#ranks-same-cover').click();
  await expect(out).toHaveAttribute('data-w', '255.00');                                         // set by hand: 1800 × (1/2 − 0.358333)
  await expect(out).toHaveAttribute('data-cover', '0.000000');
  await page.locator('#ranks-same-presence').click();
  await expect(page.locator('#ranks-k1')).toHaveValue('7');                                      // 13 of 60 is 6.5 of 30
  await page.locator('#ranks-observed').click();
  await expect(out).toHaveAttribute('data-w', '156.00');
  await page.locator('#ranks-k1').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#ranks-k1')).toHaveValue('29');
  await expect(page.locator('#ranks-scales tbody tr')).toHaveCount(3);
  await expect(page.locator('#ranks-scales tbody td')).toHaveText(['87%', '71%', '68%']);
});

test('scale: one record per study, and what is shown is told apart from what is claimed or open', async ({ page }) => {
  await openApp(page, '#view=compare&part=C');
  await expect(page.locator('#scale .scale-col')).toHaveCount(3);
  for (const record of data.scales) {
    const column = page.locator(`#scale .scale-col[data-study="${record.study}"]`);
    await expect(column.locator('.scale-item[data-basis]')).toHaveCount(record.assumptions.length);
    await expect(column.locator('.scale-item[data-status]')).toHaveCount(record.effects.length);
    for (const effect of record.effects) {
      const item = column.locator(`.scale-item[data-scale="${effect.id}"]`);
      await expect(item).toHaveAttribute('data-status', effect.status);
      await expect(item.locator('.scale-tag')).toHaveText({ shown: 'Shown in the numbers', claimed: 'Claimed, not tested here', hypothetical: 'Not varied: open' }[effect.status]);
      await expect(item).toContainText(effect.text);
    }
    for (const item of [...record.space, ...record.time]) await expect(column).toContainText(item.text);
  }
  // set by hand: the one effect that the authors state without testing it
  await expect(page.locator('#scale .scale-item[data-status="claimed"]')).toHaveCount(1);
  await expect(page.locator('#scale .scale-item[data-scale="K-X3"]')).toHaveAttribute('data-status', 'claimed');
  expect(await scrollsSideways(page)).toBe(false);
});

for (const [width, height] of [[390, 844], [1366, 768]]) {
  test(`the new parts fit a window of ${width} by ${height} without scrolling sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const hash of ['#view=numbers&figure=design&more=survival', '#view=numbers&figure=pools&more=figure3', '#view=numbers&figure=pools&more=chances', '#view=numbers&figure=cover&more=ranks',
      '#view=compare&part=C', '#view=compare&part=Q&more=questions']) {
      await openApp(page, hash);
      await page.waitForTimeout(150);
      expect(await scrollsSideways(page), `${hash} at ${width}`).toBe(false);
    }
  });
}
