// Automated accessibility rules (axe-core, WCAG 2.0 to 2.2 levels A and AA, and best practices) in the states of the application.
// Automated rules find only part of the possible barriers; keyboard use, reading without colour and reflow are tested separately.
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { test, expect, openApp, openAllDetails, settle, VIEWS, sheet, conclusions } from './helpers.mjs';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const fixturePath = fileURLToPath(new URL('../fixtures/ratings_technical.json', import.meta.url));

async function violations(page) {
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return result.violations.map((violation) => `${violation.id} (${violation.impact}): ${violation.help} -> ${violation.nodes.slice(0, 3).map((node) => node.target.join(' ')).join(' | ')}`);
}

const waitFor = (selector) => async (page) => { await page.locator(selector).first().waitFor(); await openAllDetails(page); };

const STATES = [
  ['overview', '', async () => {}],
  ['overview with every study explanation open', '', async (page) => {
    for (const toggle of await page.locator('.study-toggle').all()) await toggle.click();
    await expect(page.locator('.study-evidence:visible')).toHaveCount(3);
  }],
  ['overview with links to the two comparisons', '#success=unsupplied', async () => {}],
  ['explorer with two explanations', '#view=explore&success=unsupplied', async () => {}],
  ['four questions about pieces', '#view=explore&success=unsupplied&result=A-E2.3', waitFor('.is-target .guide-counts')],
  ['four questions about additions', '#view=explore&success=unsupplied&result=A-E9.1', waitFor('.is-target .guide-counts')],
  ['overview with the strictest meaning of success', '#success=selfsustaining', async () => {}],
  ['explorer as it opens', '#view=explore', async () => {}],
  ['explorer, strictest requirements (nothing remains), everything opened', '#view=explore&tested=tested&pressure=controlled&identification=separable&success=unsupplied', openAllDetails],
  ['explorer arranged by pressure, counted in predictions, another rule', '#view=explore&by=pressure&unit=prediction&rule=direction&pressure=known', openAllDetails],
  ['explorer with a second selection kept for comparison', '#view=explore&tested=tested&pin=any.any.any.any.open.two-tier', openAllDetails],
  ['a sheet with a result reported in two ways, everything opened', '#view=explore&test=A-E5&reporting=table', openAllDetails],
  ['a sheet of the pond survey, left out', '#view=explore&tested=tested&test=K-E1', openAllDetails],
  ['a sheet opened at one evidence record, with the list of code and tests', '#view=explore&result=D-E2.2', waitFor('#trace-table')],
  ['numbers: the design', '#view=numbers&figure=design', openAllDetails],
  ['numbers: the trees', '#view=numbers&figure=trees', openAllDetails],
  ['numbers: the pools with a followed pool, tables opened', '#view=numbers&figure=pools&pool=182&pools=fragments', openAllDetails],
  ['numbers: the rate result', '#view=numbers&figure=rates', openAllDetails],
  ['numbers: where a difference in cover comes from', '#view=numbers&figure=cover', waitFor('#decomposition')],
  ['compare: hypothesis', '#view=compare&part=H', openAllDetails],
  ['compare: operationalization', '#view=compare&part=O', openAllDetails],
  ['compare: context', '#view=compare&part=C', openAllDetails],
  ['compare: evidence', '#view=compare&part=E', openAllDetails],
  ['compare: the ten differences', '#view=compare&part=X', openAllDetails],
  ['compare: what are we holding constant', '#view=compare&part=Q&lens=constant&model=sameTotal', waitFor('.lens .model')],
  ['compare: what changes with the definition of success', '#view=compare&part=Q&lens=success', waitFor('.lens .model')],
  ['method and sources, everything opened', '#view=method', waitFor('#base-matrix')],
  ['explorer: the smallest changes with a preview open', '#view=explore&tested=tested&identification=separable&success=unsupplied&try=any.any.separable.unsupplied', openAllDetails],
  ['explorer: what would let a study in, and what holds under every setting', '#view=explore&tested=tested&pressure=controlled&why=kizuka2014&more=all', waitFor('#all-list')],
  ['numbers: the rank correlation and its p-value', '#view=numbers&figure=design&more=kendall', waitFor('#deep-kendall-body')],
  ['numbers: which pool has the higher rate', '#view=numbers&figure=rates&more=ranking', waitFor('#deep-ranking-body')],
  ['numbers: cover and dry mass', '#view=numbers&figure=cover&more=biomass', waitFor('#deep-biomass-body')],
  ['numbers: the pools with one kind of course highlighted', '#view=numbers&figure=pools&course=again', openAllDetails],
  ['numbers: how long the populations persisted', '#view=numbers&figure=design&more=survival', waitFor('#deep-survival-body')],
  ['numbers: the article’s figure and single pools', '#view=numbers&figure=pools&more=figure3', waitFor('#deep-figure3-body')],
  ['numbers: more chances', '#view=numbers&figure=pools&more=chances', waitFor('#deep-chances-body')],
  ['numbers: the rank test taken apart', '#view=numbers&figure=cover&more=ranks', waitFor('#deep-ranks-body')],
  ['compare: context and scale', '#view=compare&part=C', openAllDetails],
  ['compare: the list of all questions', '#view=compare&part=Q&more=questions', waitFor('#q-index .q-item')],
];

for (const [name, hash, prepare] of STATES) {
  test(`no rule violations: ${name}`, async ({ page }) => {
    await openApp(page, hash);
    await prepare(page);
    expect(await violations(page)).toEqual([]);
  });
}

// every small example, with all of its assumptions switched on
for (const model of conclusions.models) {
  const lens = conclusions.lenses.find((entry) => (entry.models ?? []).includes(model.id) || (entry.questions ?? []).some((question) => (question.models ?? []).includes(model.id)))
    ?? conclusions.lenses.find((entry) => entry.id === 'constant');
  const question = (lens.questions ?? []).find((entry) => (entry.models ?? []).includes(model.id));
  const open = question ? question.id : lens.id === 'constant' ? 'moreEvents' : model.id;
  test(`no rule violations: the example ‘${model.title}’`, async ({ page }) => {
    await openApp(page, `#view=compare&part=Q&lens=${lens.id}&model=${open}`);
    await page.locator(`#model-${model.id}`).waitFor();
    if (model.diagram === 'additivity') await page.locator(`#model-${model.id} .add`).waitFor();
    for (const box of await page.locator(`#model-${model.id} .assumptions input`).all()) await box.check();
    await openAllDetails(page);
    // checking the boxes scrolls the card; back at the top, the fixed navigation bar does not lie over a control while the sizes of the targets are measured
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await violations(page)).toEqual([]);
  });
}

test('no rule violations: the review mode, from the list of priorities to the comparison of two sets of ratings', async ({ page }) => {
  await openApp(page, '#view=method&section=review');
  await page.locator('#review-start').click();
  await page.locator('#review-next').waitFor();
  await expect(page.locator('#priority-table')).toBeHidden();
  expect(await violations(page), 'before revealing priority ratings').toEqual([]);
  await page.locator('#review-priorities summary').press('Enter');
  await page.locator('#priority-table').waitFor();
  await page.locator('#review-start').focus();
  const toggle = page.locator('#review-start');
  const checkReviewPosition = async () => {
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toBeInViewport({ ratio: 1 });
    expect(await toggle.evaluate((button) => {
      const box = button.getBoundingClientRect();
      return box.top >= document.querySelector('.top').getBoundingClientRect().bottom
        && button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    })).toBe(true);
  };
  await checkReviewPosition();
  expect(await violations(page), 'start of the review mode').toEqual([]);
  await page.locator('#review-next').click();
  await page.locator('.review-item').waitFor();
  await checkReviewPosition();
  await openAllDetails(page);
  expect(await violations(page), 'a result to rate').toEqual([]);
  for (const group of await page.locator('.review-property').all()) await group.locator('input').first().check({ force: true });
  await page.locator('#review-rate').click();
  await page.locator('#review-reveal').waitFor();
  await checkReviewPosition();
  const heading = page.locator('#review-item-h');
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport({ ratio: 1 });
  expect(await heading.evaluate((node) => node.getBoundingClientRect().top >= document.querySelector('.top').getBoundingClientRect().bottom)).toBe(true);
  for (const button of await page.locator('.review-actions button').all()) {
    const box = await button.boundingBox();
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
  }
  expect(await violations(page), 'the two classifications side by side').toEqual([]);
  await page.locator('.review-actions button', { hasText: 'Back to the start' }).click();
  await page.locator('#review-save').click();
  await checkReviewPosition();
  await page.locator('#review-name').fill('Example');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#review-area')).toBeHidden();
  await page.keyboard.press('Space');
  await expect(page.locator('#review-name')).toHaveValue('Example');
  await checkReviewPosition();
  expect(await violations(page), 'saving the ratings').toEqual([]);
  await page.locator('.review-actions button', { hasText: /^Back$/ }).click();
  await page.locator('#review-file').setInputFiles(fixturePath);
  await page.locator('#review-compare').click();
  await page.locator('#review-agreement').waitFor();
  await checkReviewPosition();
  expect(await violations(page), 'comparison of two sets').toEqual([]);
});

const PHONE = [
  '#view=overview', '#view=explore&success=unsupplied', '#view=explore&success=unsupplied&result=A-E2.3', '#view=explore&identification=separable', '#view=explore&tested=tested&pressure=controlled&identification=separable&success=unsupplied',
  '#view=explore&test=K-E3', '#view=numbers&figure=pools&pool=25', '#view=numbers&figure=rates', '#view=compare&part=X', '#view=compare&part=Q', '#view=method',
  '#view=explore&success=selfsustaining', '#view=numbers&figure=design&more=kendall', '#view=numbers&figure=rates&more=ranking', '#view=compare&part=Q&lens=constant&model=interaction',
];
for (const hash of PHONE) {
  test(`no rule violations on a phone-sized screen: ${hash}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page, hash);
    if (hash.includes('part=Q')) await page.locator('.lens .model').first().waitFor();
    if (hash.includes('view=method')) await page.locator('#base-matrix').waitFor();
    await settle(page, hash);
    expect(await violations(page)).toEqual([]);
  });
}

test('no rule violations in the error state',
  { annotation: { type: 'provokes-errors', description: 'the data file is withheld on purpose' } },
  async ({ page }) => {
    await page.route('**/data/evidence.json', (route) => route.fulfill({ status: 404, body: 'Not found' }));
    await page.goto('./');
    await page.getByRole('alert').waitFor();
    expect(await violations(page)).toEqual([]);
  });

const OUTLINES = [...VIEWS.map((view) => `#view=${view}`), '#view=compare&part=O', '#view=compare&part=C', '#view=compare&part=E', '#view=compare&part=X', '#view=compare&part=Q', '#view=compare&part=Q&more=questions',
  '#view=numbers&figure=design&more=survival', '#view=numbers&figure=pools&more=chances', '#view=numbers&figure=pools&more=figure3', '#view=numbers&figure=cover&more=ranks', '#view=compare&part=Q&lens=constant', '#view=compare&part=Q&lens=success',
  '#view=numbers&figure=design', '#view=numbers&figure=trees', '#view=numbers&figure=rates', '#view=numbers&figure=cover',
  '#view=explore&tested=tested&pressure=controlled&identification=separable&success=unsupplied&pin=any.any.any.any.open.two-tier'];
for (const hash of OUTLINES) {
  test(`${hash}: exactly one main heading, and the headings form an outline without gaps`, async ({ page }) => {
    await openApp(page, hash);
    if (hash.includes('part=Q')) await page.locator('.lens').waitFor();
    if (hash.includes('figure=cover')) await page.locator('#decomposition').waitFor();
    if (hash.includes('view=method')) { await page.locator('#base-matrix').waitFor(); await page.locator('#review-start').click(); await page.locator('#review-priorities summary').click(); await page.locator('#priority-table').waitFor(); }
    await openAllDetails(page);
    const headings = await page.locator('h1, h2, h3, h4, h5, h6').evaluateAll((all) =>
      all.filter((heading) => heading.getClientRects().length > 0).map((heading) => ({ level: Number(heading.tagName[1]), text: heading.textContent.trim().slice(0, 50) })));
    expect(headings[0].level).toBe(1);
    expect(headings.filter((heading) => heading.level === 1)).toHaveLength(1);
    for (let index = 1; index < headings.length; index += 1) {
      expect(headings[index].level - headings[index - 1].level, `‘${headings[index].text}’ (h${headings[index].level}) follows ‘${headings[index - 1].text}’ (h${headings[index - 1].level})`).toBeLessThanOrEqual(1);
    }
    for (const heading of headings) expect(heading.text.length, 'no empty heading').toBeGreaterThan(0);
  });
}

test('the headings inside the sheet form an outline of their own', async ({ page }) => {
  await openApp(page, '#view=explore&test=A-E5');
  await page.locator('#trace-table').waitFor();
  await openAllDetails(page);
  const levels = await sheet(page).locator('h1, h2, h3, h4, h5, h6').evaluateAll((headings) => headings.map((heading) => Number(heading.tagName[1])));
  expect(levels[0]).toBe(2);
  expect(levels.filter((level) => level === 2)).toHaveLength(1);
  for (let index = 1; index < levels.length; index += 1) expect(levels[index] - levels[index - 1]).toBeLessThanOrEqual(1);
});

test('landmarks, the live region and the names of the drawings are in place', async ({ page }) => {
  await openApp(page);
  await expect(page.getByRole('banner')).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('contentinfo')).toHaveCount(1);
  await expect(page.getByRole('navigation', { name: 'Views' })).toHaveCount(1);
  await expect(page.locator('#status')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  for (const hash of ['#view=overview', '#view=numbers&figure=pools', '#view=compare&part=Q&lens=conclude&model=scm']) {
    await openApp(page, hash);
    if (hash.includes('part=Q')) await page.locator('.lens .model').first().waitFor();
    const names = await page.locator('svg[role="img"], [role="img"]:not(svg)').evaluateAll((all) => all.filter((drawing) => drawing.getClientRects().length > 0)
      .map((drawing) => drawing.getAttribute('aria-label') ?? document.getElementById(drawing.getAttribute('aria-labelledby') ?? '')?.textContent ?? ''));
    expect(names.length, hash).toBeGreaterThan(0);
    for (const name of names) expect(name.length, `${hash}: ‘${name}’`).toBeGreaterThan(15);
  }
  await openApp(page, '#view=numbers&figure=pools');
  await expect(page.locator('.pool-chart')).toHaveAttribute('aria-label', /Introductions on days 0, 28, 56, flood on day 52/);
  // decorative shapes are hidden from assistive technology; their meaning is given in words beside them
  const icons = await page.locator('svg.outcome-icon').evaluateAll((all) => all.map((icon) => icon.getAttribute('aria-hidden')));
  expect(new Set(icons)).toEqual(new Set(['true']));
  // the rows of dots of the trees are drawings of counts that stand in words beside them
  await openApp(page, '#view=numbers&figure=trees');
  const rows = await page.locator('.counts-row').evaluateAll((all) => all.map((row) => ({ hidden: row.querySelector('svg, .dots')?.getAttribute('aria-hidden'), words: row.querySelector('.counts-number').textContent })));
  expect(rows.length).toBeGreaterThan(4);
  for (const row of rows) { expect(row.hidden).toBe('true'); expect(row.words).toMatch(/^\d+ of \d+$/); }
});

test('the sheet is a dialog named by its heading', async ({ page }) => {
  await openApp(page, '#view=explore&test=D-E2');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toHaveAccessibleName(/\S{3,}/);
  await expect(dialog.getByRole('heading', { level: 2 })).toHaveCount(1);
  expect(await dialog.evaluate((element) => element.matches(':modal'))).toBe(true);
});

test('every group of options has a name, and every option a visible label', async ({ page }) => {
  for (const hash of ['#view=overview', '#view=explore', '#view=compare', '#view=compare&part=Q&lens=constant', '#view=numbers&figure=trees', '#view=numbers&figure=pools', '#view=method&section=base']) {
    await openApp(page, hash);
    if (hash.includes('part=Q')) await page.locator('.lens').waitFor();
    if (hash.includes('section=base')) await page.locator('#base-matrix').waitFor();
    await openAllDetails(page);
    const groups = await page.locator('#view input[type="radio"], #view input[type="checkbox"]').evaluateAll((inputs) => inputs.map((input) => {
      const group = input.closest('fieldset, [role="radiogroup"], [role="group"]');
      const named = group ? (group.matches('fieldset') ? Boolean(group.querySelector('legend')?.textContent.trim()) : Boolean(document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent.trim() || group.getAttribute('aria-label'))) : input.type === 'checkbox';
      return { name: input.name || input.value, named, label: (input.labels?.[0]?.textContent ?? '').trim() };
    }));
    expect(groups.length, hash).toBeGreaterThan(0);
    for (const entry of groups) {
      expect(entry.named, `${hash}: the group of ‘${entry.name}’ has a name`).toBe(true);
      expect(entry.label.length, `${hash}: an option of ‘${entry.name}’ has a label`).toBeGreaterThan(0);
    }
  }
  await openApp(page, '#view=explore');
  await expect(page.getByRole('group', { name: 'Count as evidence' }).getByRole('radio')).toHaveCount(2);
  await expect(page.getByRole('radio', { name: /Only statistically tested/ })).toBeVisible();
});

test('sliders say what they set and what the value is', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=turions');
  const slider = page.locator('#model-turions input[type="range"]');
  await expect(slider).toHaveAccessibleName(/\S{5,}/);
  await expect(slider).toHaveAttribute('aria-valuetext', /\d/);
  await openApp(page, '#view=numbers&figure=trees');
  await expect(page.locator('#cost-weight')).toHaveAccessibleName(/\S{5,}/);
  await expect(page.locator('#cost-weight')).toHaveAttribute('aria-valuetext', /%/);
});

test('tables have captions or names, and header cells say what they head', async ({ page }) => {
  for (const hash of ['#view=explore', '#view=numbers&figure=design', '#view=numbers&figure=trees', '#view=numbers&figure=pools', '#view=numbers&figure=rates', '#view=numbers&figure=cover', '#view=compare&part=X', '#view=method']) {
    await openApp(page, hash);
    if (hash.includes('figure=cover')) await page.locator('#decomposition').waitFor();
    if (hash.includes('view=method')) await page.locator('#base-matrix').waitFor();
    await openAllDetails(page);
    const tables = await page.locator('#view table').evaluateAll((all) => all.filter((table) => table.getClientRects().length > 0).map((table) => ({
      id: table.id || table.className,
      named: Boolean(table.caption?.textContent.trim() || table.getAttribute('aria-label') || document.getElementById(table.getAttribute('aria-labelledby') ?? '')?.textContent.trim()),
      headers: table.querySelectorAll('th').length,
      unscoped: [...table.querySelectorAll('th')].filter((cell) => !cell.getAttribute('scope')).length,
    })));
    expect(tables.length, hash).toBeGreaterThan(0);
    for (const table of tables) {
      expect(table.named, `${hash}: table ‘${table.id}’ has a caption or a name`).toBe(true);
      expect(table.headers, `${hash}: table ‘${table.id}’ has header cells`).toBeGreaterThan(0);
      expect(table.unscoped, `${hash}: every header cell of ‘${table.id}’ has a scope`).toBe(0);
    }
  }
});

test('motion is switched off for readers who ask for that', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#view=explore&test=D-E1');
  expect(await sheet(page).evaluate((element) => window.getComputedStyle(element).animationName)).toBe('none');
  const moving = await page.locator('#app *').evaluateAll((all) => all.filter((element) => { const style = window.getComputedStyle(element); return style.animationName !== 'none' || parseFloat(style.transitionDuration) > 0; }).length);
  expect(moving).toBe(0);
});

test('touch targets are at least 24 by 24 CSS pixels, or have that much room', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const hash of ['#view=overview', '#view=explore', '#view=numbers&figure=pools', '#view=compare&part=Q']) {
    await openApp(page, hash);
    if (hash.includes('part=Q')) await page.locator('.lens .model').first().waitFor();
    const small = await page.locator('#app button, #app a.button, #app summary, #app label.option, #app label.way, #nav a').evaluateAll((all) => all
      .filter((element) => element.getClientRects().length > 0)
      .map((element) => { const r = element.getBoundingClientRect(); return { text: element.textContent.trim().slice(0, 30), width: Math.round(r.width), height: Math.round(r.height) }; })
      .filter((box) => box.width < 24 || box.height < 24));
    expect(small, hash).toEqual([]);
  }
});

test('evidence filter passes automated accessibility checks with excluded records open', async ({ page }) => {
  await openApp(page, '#view=compare&part=E&evidenceFilter=tested');
  await openAllDetails(page);
  await expect(page.locator('.test-records [data-record]:visible')).toHaveCount(48);
  expect(await violations(page)).toEqual([]);
});
