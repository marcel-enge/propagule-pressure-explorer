// The numbers behind the results: five figures, each checked against the data it is drawn from.
import {
  test, expect, openApp, data, conclusions, trace, figures, findings, predictions, outcomes, FINDING_IDS, expected, stateInAddress, choose, sheet, shown, poolCount,
} from './helpers.mjs';

const pools = figures.armstrongPools;
const trees = figures.kizukaTrees;
const design = figures.drakeDesign;
const FIGURES = ['design', 'trees', 'pools', 'rates', 'cover'];
const share = (yes, n) => `${yes} of ${n}`;

test('five figures, one at a time, each with its own address', async ({ page }) => {
  await openApp(page, '#view=numbers');
  await expect(page.locator('input[name="figure"]')).toHaveCount(FIGURES.length);
  await expect(page.locator('article.figure')).toHaveAttribute('data-figure', 'pools');          // the default
  for (const figure of FIGURES) {
    await choose(page, 'figure', figure);
    await expect(page.locator('article.figure')).toHaveAttribute('data-figure', figure);
    await expect(page.locator('article.figure')).toHaveCount(1);
    expect((await stateInAddress(page)).figure ?? 'pools').toBe(figure);
    await expect(page.locator('#figure-h')).toBeVisible();
  }
});

test('every evidence record is listed in the figure that the trace file names for it', async ({ page }) => {
  for (const figure of FIGURES) {
    await openApp(page, `#view=numbers&figure=${figure}`);
    if (figure === 'cover') await page.locator('#decomposition').waitFor();
    const want = FINDING_IDS.filter((id) => trace.findings[id].shownBy.includes(figure));
    if (figure === 'rates') {
      expect(await page.locator('.forest-one').evaluateAll((all) => all.map((element) => element.dataset.finding))).toEqual(want);
      continue;
    }
    const listed = await page.locator('.result-list [data-goto]').evaluateAll((all) => all.map((element) => element.dataset.goto));
    if (figure === 'trees') {                                 // the trees name predictions at their end nodes instead
      expect(await page.locator('.result-list [data-goto]').count()).toBe(0);
      const named = await page.locator('.tree-fig [data-goto]').evaluateAll((all) => all.map((element) => element.dataset.goto));
      expect(new Set(named)).toEqual(new Set(trees.species.flatMap((species) => species.leaves.map((leaf) => leaf.prediction))));
      continue;
    }
    expect(listed, figure).toEqual(want);
    // each entry carries the outcome under the default rule and opens the details at that result
    const outcome = expected().outcomeOf[want[0]];
    await expect(page.locator(`.result-list li:has([data-goto="${want[0]}"]) .outcome-icon`)).toHaveClass(new RegExp(`outcome-${outcome}`));
    await page.locator(`.result-list [data-goto="${want[0]}"]`).click();
    await expect(sheet(page).locator(`#finding-${want[0].replace('.', '\\.')}`)).toHaveClass(/is-target/);
  }
});

// ---------------------------------------------------------------------------
// Laboratory: the design
// ---------------------------------------------------------------------------

test('laboratory design: sixteen combinations, eleven rates, and what each population was due', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=design');
  const rates = await page.locator('table.design-grid:not(#due-grid) .design-rate').allTextContents();
  expect(rates).toHaveLength(16);
  expect(new Set(rates).size).toBe(11);
  const dueCells = page.locator('#due-grid td.design-cell');
  await expect(dueCells).toHaveCount(16);
  // rows from the slowest rhythm to the fastest, columns by animals per event: events up to day 40 times animals per event
  const expectedDue = design.everyDays.flatMap((days) => design.sizes.map((size) => (Math.floor(40 / days) + 1) * size));
  expect((await page.locator('#due-grid .design-rate').allTextContents()).map(Number)).toEqual(expectedDue);
  expect(design.cells.map((cell) => cell.animalsDue).sort((a, b) => a - b)).toEqual([...expectedDue].sort((a, b) => a - b));
  // eight combinations share their rate with another one; only they are outlined
  const combos = design.sizes.flatMap((size) => design.everyDays.map((days) => size / days));
  const sharedCells = combos.filter((rate) => combos.filter((other) => Math.abs(other - rate) < 1e-12).length > 1);
  await expect(page.locator('#due-grid td.is-shared')).toHaveCount(sharedCells.length);
  expect(sharedCells).toHaveLength(8);
  await expect(page.locator('article.figure')).toContainText(`${design.populations} populations, ${design.extinct} of them died out before day 41`);
});

// ---------------------------------------------------------------------------
// Ponds: the trees
// ---------------------------------------------------------------------------

test('pond survey: the end nodes of the published trees, one mark per pond', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=trees');
  for (const species of trees.species) {
    const section = page.locator(`.tree-species:has(#tree-${species.id})`);
    await expect(section.locator('h3')).toHaveText(`${species.name}: caught in ${share(species.caught, trees.ponds)} ponds`);
    await expect(section.locator('.counts-row')).toHaveCount(species.leaves.length);
    for (const [index, leaf] of species.leaves.entries()) {
      const row = section.locator('.counts-row').nth(index);
      await expect(row.locator('.counts-number')).toHaveText(share(leaf.yes, leaf.n));
      await expect(row.locator('.dot-yes')).toHaveCount(leaf.yes);
      await expect(row.locator('.dot-no')).toHaveCount(leaf.n - leaf.yes);
    }
    expect(species.leaves.reduce((sum, leaf) => sum + leaf.n, 0)).toBe(trees.ponds);
    expect(species.leaves.reduce((sum, leaf) => sum + leaf.yes, 0)).toBe(species.caught);
  }
});

test('how good a tree is depends on the measure: every value follows from the four counts', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=trees');
  const measures = {
    accuracy: (c) => (c.found + c.correctAbsent) / 64,
    sensitivity: (c) => c.found / (c.found + c.missed),
    specificity: (c) => c.correctAbsent / (c.correctAbsent + c.falseAlarm),
    balanced: (c) => (c.found / (c.found + c.missed) + c.correctAbsent / (c.correctAbsent + c.falseAlarm)) / 2,
  };
  for (const species of trees.species) {
    await choose(page, 'quality-species', species.id);
    const own = trees.confusion.trees.filter((tree) => tree.species === species.id);
    for (const tree of own) {
      const c = tree.cells;
      expect(c.found + c.missed, tree.id).toBe(species.caught);
      expect(c.found + c.missed + c.falseAlarm + c.correctAbsent, tree.id).toBe(trees.ponds);
    }
    for (const [measure, of] of Object.entries(measures)) {
      await choose(page, 'quality-measure', measure);
      for (const tree of own) {
        const cells = page.locator(`.quality-table tr[data-strategy="${tree.id}"] td`);
        await expect(cells).toHaveText([String(tree.cells.found), String(tree.cells.falseAlarm), String(tree.cells.missed), String(tree.cells.correctAbsent), of(tree.cells).toFixed(3)]);
      }
      await expect(page.locator('.quality-table tr[data-strategy="always absent"] td').first()).toHaveText('0');
    }
    // a measure that is not defined says so instead of printing a number
    await choose(page, 'quality-measure', 'ppv');
    await expect(page.locator('.quality-table tr[data-strategy="always absent"] td').last()).toHaveText('not defined');
  }
  // the published values of the article are what these counts give, to two decimals
  const published = trees.performance[0];
  const first = trees.confusion.trees[0].cells;
  expect(measures.sensitivity(first).toFixed(2)).toBe(published.sensitivity.toFixed(2));
  expect(measures.specificity(first).toFixed(2)).toBe(published.specificity.toFixed(2));
  expect(Math.round(100 * (1 - measures.accuracy(first)))).toBe(published.misclassified);
});

test('which rule is cheapest turns at the exact weights that the data file gives', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=trees');
  const setWeight = async (value) => {
    await page.locator('#cost-weight').fill(String(value));
    await expect(page.locator('#quality-cost')).toContainText(`weighs ${value}%`);
  };
  const fraction = (text) => { const [a, b] = text.split('/').map(Number); return b ? a / b : a; };
  const name = { A: 'the tree offered visibility', L: 'the published tree', 'always absent': '‘always absent’', 'always present': '‘always present’' };
  for (const [species, key] of [['bluegill', 'bluegillFive'], ['bass', 'bass']]) {
    await choose(page, 'quality-species', species);
    const steps = trees.confusion.thresholds[key];
    for (const [index, step] of steps.slice(0, -1).entries()) {
      const turn = 100 * fraction(step.upTo);
      await setWeight(Math.floor(turn));                       // just below the turning point
      await expect(page.locator('#quality-cost strong')).toHaveText(name[step.best]);
      await setWeight(Math.ceil(turn));                        // just above it
      await expect(page.locator('#quality-cost strong')).toHaveText(name[steps[index + 1].best]);
    }
  }
  // the turning points themselves, recomputed here from the four counts of each rule
  const cost = (c, w) => w * c.missed + (1 - w) * c.falseAlarm;
  const a = trees.confusion.trees.find((tree) => tree.id === 'A').cells;
  const absent = { missed: 40, falseAlarm: 0 };
  const present = { missed: 0, falseAlarm: 24 };
  expect(Math.abs(cost(a, 8 / 45) - cost(absent, 8 / 45))).toBeLessThan(1e-12);
  expect(Math.abs(cost(a, 16 / 19) - cost(present, 16 / 19))).toBeLessThan(1e-12);
});

// ---------------------------------------------------------------------------
// Rock pools: survey by survey
// ---------------------------------------------------------------------------

test('rock pools: one mark per pool and survey, counted as in the data', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=pools');
  await expect(page.locator('.pool-chart .pool-dot')).toHaveCount(pools.pools.length * pools.surveys.length);
  for (const [grouping, key] of [['number', 'assigned'], ['fragments', 'fragments']]) {
    await choose(page, 'pools', grouping);
    const levels = [...new Set(pools.pools.map((pool) => pool[key]))].sort((x, y) => x - y);
    for (const level of levels) {
      const group = pools.pools.filter((pool) => pool[key] === level);
      for (const [index, day] of pools.surveys.entries()) {
        const count = poolCount(group, index);
        const cell = page.locator(`.pool-chart .pool-cell[data-day="${day}"][data-level="${level}"]`);
        await expect(cell.locator('.pool-count')).toHaveText(share(count.yes, count.n));
        await expect(cell.locator('.pool-dot.dot-yes')).toHaveCount(count.yes);
        await expect(cell.locator('.pool-dot.dot-missing')).toHaveCount(count.missing);
      }
    }
  }
  // the counts that the hand-set cases name for day 84
  const last = pools.surveys.length - 1;
  expect(poolCount(pools.pools.filter((pool) => pool.assigned === 3), last)).toMatchObject({ yes: 28, n: 30 });
  expect(poolCount(pools.pools.filter((pool) => pool.assigned < 3), last)).toMatchObject({ yes: 13, n: 60 });
});

test('the same counts as a table: one number per cell, and what each group had received in a row of its own', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=pools');
  await page.locator('details:has(#pool-table) > summary').click();
  const table = page.locator('#pool-table');
  // by number of introductions: two rows per group
  await expect(table.locator('tbody')).toHaveCount(3);
  for (const level of [1, 2, 3]) {
    const group = pools.pools.filter((pool) => pool.assigned === level);
    const body = table.locator(`tbody[data-level="${level}"]`);
    await expect(body.locator('tr')).toHaveCount(2);
    await expect(body.locator('tr').nth(0).locator('td')).toHaveText(pools.surveys.map((day, index) => { const c = poolCount(group, index); return new RegExp(`^${c.yes} of ${c.n}`); }));
    const received = pools.surveys.map((day) => pools.introductions.filter((introDay, index) => index < level && introDay < day).length);
    await expect(body.locator('tr').nth(1).locator('td')).toHaveText(received.map(String));
  }
  // no cell holds two numbers of different kinds
  const cells = await table.locator('tbody td, tfoot td').allTextContents();
  for (const text of cells) expect(text, text).toMatch(/^(\d+ of \d+(, \d+ without a record)?|\d)$/);
  await expect(table.locator('tfoot td')).toHaveText(pools.surveys.map((day, index) => { const c = poolCount(pools.pools, index); return new RegExp(`^${c.yes} of ${c.n}`); }));

  // by fragments per event there is nothing to add, so one row per group
  await choose(page, 'pools', 'fragments');
  await page.locator('details:has(#pool-table) > summary').click();
  await expect(page.locator('#pool-table tbody tr')).toHaveCount(3);
});

test('one pool can be followed through the six surveys', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=pools');
  const first = pools.pools.find((pool) => pool.assigned === 3 && pool.present.endsWith('1'));
  await page.locator('#pool-select').selectOption(String(first.id));
  await expect(page.locator(`.pool-dot.is-followed[data-pool="${first.id}"]`)).toHaveCount(pools.surveys.length);
  expect((await stateInAddress(page)).pool).toBe(String(first.id));
  const rows = page.locator('#pool-record-table tbody tr');
  await expect(rows).toHaveCount(pools.surveys.length);
  for (const [index, day] of pools.surveys.entries()) {
    const received = pools.introductions.filter((introDay, i) => i < first.assigned && introDay < day).length;
    const cells = rows.nth(index).locator('td');
    await expect(cells.nth(0)).toHaveText(String(received));
    await expect(cells.nth(1)).toHaveText(String(day - pools.introductions[received - 1]));         // one more introduction, 28 days more recent
    await expect(cells.nth(2)).toHaveText({ 1: 'present', 0: 'absent', '-': 'no record' }[first.present[index]]);
    await expect(cells.nth(3)).toHaveText(first.cover[index] === null ? 'no record' : `${first.cover[index]}%`);
  }
  // the next and the previous pool, in the order of the chart; a click on a mark; letting go
  await page.locator('#pool-next').click();
  const next = Number((await stateInAddress(page)).pool);
  expect(next).not.toBe(first.id);
  await page.locator('#pool-prev').click();
  expect(Number((await stateInAddress(page)).pool)).toBe(first.id);
  const other = pools.pools.find((pool) => pool.id !== first.id);
  await page.locator(`.pool-hit[data-pool="${other.id}"][data-survey="0"]`).click();
  await expect(page.locator('#pool-select')).toHaveValue(String(other.id));
  await expect(page.locator('#pool-record')).toContainText(`Pool ${other.id}`);
  await page.locator('#pool-clear').click();
  await expect(page.locator('.pool-dot.is-followed')).toHaveCount(0);
  expect((await stateInAddress(page)).pool).toBeUndefined();
  // a link to a followed pool restores it
  await openApp(page, `#view=numbers&figure=pools&pool=${first.id}&pools=fragments`);
  await expect(page.locator('#pool-select')).toHaveValue(String(first.id));
  await expect(page.locator('input[name="pools"][value="fragments"]')).toBeChecked();
});

test('Figure 3 of the article against the archive: one cell differs, and it is marked', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=pools');
  await page.locator('details:has-text("Figure 3 of the article against the archive") > summary').click();
  const table = page.locator('details:has-text("Figure 3 of the article against the archive") table');
  await expect(table.locator('tbody tr')).toHaveCount(5);
  await expect(table.locator('td.is-different')).toHaveCount(1);
  const row = table.locator('tbody tr').first();           // before the flood, one introduction
  await expect(row.locator('td')).toHaveText(['4 of 10', '4 of 10', '6 of 10', '6 of 10', '9 of 10', /7 of 10/]);
});

// ---------------------------------------------------------------------------
// Rock pools: the rates, and cover
// ---------------------------------------------------------------------------

test('the rate results: two estimates, each under eight analyses, with the archived analysis marked', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=rates');
  await expect(page.locator('.forest-one')).toHaveCount(figures.armstrongRates.findings.length);
  for (const id of figures.armstrongRates.findings) {
    const robustness = findings[id].finding.robustness;
    const block = page.locator(`.forest-one[data-finding="${id}"]`);
    await expect(block.locator('h3')).toHaveText(shown(findings[id].prediction.title));
    await expect(block.locator('tbody tr')).toHaveCount(robustness.rows.length);
    await expect(block.locator('tbody tr.is-published')).toHaveAttribute('data-row', robustness.asPublished);
    const signs = robustness.rows.map((row) => Math.sign(Number(row.estimate.toFixed(4))));
    const shownSigns = (await block.locator('.forest-number').evaluateAll((all) => all.map((cell) => cell.firstChild.textContent))).map((text) => (text.startsWith('−') ? -1 : text === '0' ? 0 : 1));
    expect(shownSigns).toEqual(signs);
  }
  // the page says that these are our own calculations and that no version is ‘the corrected’ one
  await expect(page.locator('article.figure')).toContainText('Our own calculation');
});

test('cover: a difference in mean cover is split into two parts that add up', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=cover');
  const table = conclusions.tables.decomposition;
  await expect(page.locator('#split-select option')).toHaveCount(table.comparisons.length);
  for (const item of table.comparisons) {
    await page.locator('#split-select').selectOption(item.id);
    // the two parts add up to the difference (to the precision of the stored values)
    expect(Math.abs(item.throughShare + item.throughCover - item.difference)).toBeLessThan(5e-3);
    const rows = page.locator('#decomposition .split-row');
    await expect(rows).toHaveCount(3);
    const sign = (value) => (value < 0 ? '−' : '');
    await expect(rows.nth(0).locator('.split-value')).toContainText(`${sign(item.difference)}${Math.abs(Number(item.difference.toPrecision(3)))}`);
    // each group: mean cover of all pools = share of pools with hydrilla x cover where present
    for (const group of [item.a, item.b]) {
      const row = page.locator(`#decomposition tbody tr:has(th:text-is("${group.label}"))`);
      await expect(row.locator('td').nth(2)).toHaveText(`${Number((group.share * group.coverWherePresent).toPrecision(3))}%`);
    }
  }
});

test('cover: which pools enter the test of the rates decides the result', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=cover');
  const table = conclusions.tables.selection;
  const block = page.locator('#selection');
  await block.waitFor();
  const [selected, all] = table.results;
  await expect(block.locator('.counts-number')).toHaveText(table.groups.map((group) => `${group.kept} of ${group.assigned}`));
  await expect(block).toContainText(`W = ${selected.absoluteRate.W}`);
  await choose(page, 'selection', all.id);
  await expect(block.locator('.counts-number')).toHaveText(table.groups.map((group) => `${group.assigned} of ${group.assigned}`));
  await expect(block).toContainText(`W = ${all.absoluteRate.W}`);
  await expect(block).toContainText('not defined for a pool that was empty two weeks earlier');
  // the hand-set numbers: 28 of 30 and 14 of 60 enter the published test
  expect(table.groups.map((group) => [group.kept, group.assigned])).toEqual([[28, 30], [14, 60]]);
  expect(predictions['A-E12'].findings[0].stats).toContain(`W = ${selected.absoluteRate.W}`);
  expect(outcomes.unclear.label).toBe('Not clear');
});

test('same total: both schedules can be read above the survey table under either grouping', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, '#view=numbers&figure=pools');
  const panel = page.locator('#fig-pools .pool-totals');
  const eight = panel.locator('[data-total="8"]');
  const sixteen = panel.locator('[data-total="16"]');
  for (const by of ['number', 'fragments']) {
    if (by === 'fragments') await choose(page, 'pools', by);
    await page.locator('details:has(#pool-table) > summary').press('Enter');
    await expect(panel.locator('summary')).toHaveText(['8 fragments in total · 1 × 8 vs 2 × 4', '16 fragments in total · 1 × 16 vs 2 × 8']);
    await expect(panel.locator('details[open]')).toHaveCount(0);
    await eight.locator('summary').press('Enter');
    await expect(eight.locator('caption')).toContainText('day 42');
    await expect(eight.locator('tbody th')).toHaveText(['1 × 8', '2 × 4']);
    await expect(eight.locator('tbody td')).toHaveText(['60%', '6 of 10', '70%', '14 of 20']);
    await expect(eight).toContainText('Both counts from the archive match Figure 3');
    await expect(sixteen.locator('table')).toBeHidden();
    await expect(eight.locator('.pool-reading')).toBeVisible();
    await expect(eight.locator('.pool-reading')).toContainText('With sixteen, it was the other way round.');
    await sixteen.locator('summary').press('Space');
    await expect(sixteen.locator('tbody th')).toHaveText(['1 × 16', '2 × 8']);
    await expect(sixteen.locator('tbody td')).toHaveText(['70%', '7 of 10', '65%', '13 of 20']);
    await expect(sixteen).toContainText('For 1 × 16, Figure 3 shows 9 of 10 (90%). The table uses 7 of 10 (70%) from the archive.');
    await expect(panel.locator('details[open]')).toHaveCount(2);
    await expect(panel.locator('.pool-reading:visible')).toHaveCount(1);
    await expect(sixteen.locator('.pool-reading')).toBeVisible();
    await expect(sixteen.locator('.pool-reading strong').last()).toHaveText('We cannot tell whether the two approaches work equally well.');
    await expect(eight.locator('p strong').first()).toHaveText('10 percentage points higher');
    await expect(sixteen.locator('p strong').first()).toHaveText('5 percentage points lower');
    for (const box of [eight, sixteen]) {
      await expect(box.locator('thead th')).toHaveText(['Added', 'Share', 'Pools']);
      await expect(box.locator('tbody td:nth-child(2) strong')).toHaveCount(2);
      await expect(box).toContainText('The second addition came on day 28.');
      await expect(box).toContainText('We cannot separate those effects here.');
      expect(await box.locator('.table-scroll').evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    }
    await expect(page.locator('#pool-table tfoot td').nth(2)).toHaveText('60 of 90');
    expect(await panel.evaluate((node) => node.getBoundingClientRect().bottom <= document.querySelector('#pool-table').getBoundingClientRect().top + 1)).toBe(true);
    await sixteen.locator('summary').press('Enter');
    await expect(eight.locator('table')).toBeVisible();
    await expect(eight.locator('.pool-reading')).toBeVisible();
  }
  await eight.getByRole('link').press('Enter');
  const target = page.locator('#model-h-sametotal');
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport();
  await expect.poll(() => target.evaluate((node) => node.getBoundingClientRect().top >= document.querySelector('.top').getBoundingClientRect().bottom - 1)).toBe(true);
});

test('constant comparisons: all four addresses focus their respective examples', async ({ page }) => {
  await openApp(page, '#view=numbers');
  for (const [choice, model] of [['sameTotal', 'sametotal'], ['moreEvents', 'recency'], ['sameRate', 'contrast'], ['interaction', 'additivity']]) {
    await page.evaluate((id) => { location.hash = 'view=compare&part=Q&lens=constant&model=' + id; }, choice);
    const heading = page.locator('#model-h-' + model);
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
  }
});

test('the source for 1 × 16 changes only that comparison and follows the reader into Compare', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, '#view=numbers&pools=fragments');
  await page.locator('details:has(#pool-table) > summary').click();
  const panel = page.locator('.pool-totals');
  const eight = panel.locator('[data-total="8"]');
  const sixteen = panel.locator('[data-total="16"]');
  await eight.locator('summary').click();
  await sixteen.locator('summary').click();
  const picker = sixteen.getByRole('group', { name: 'Which count should the table use for 1 × 16?' });
  const archive = picker.getByRole('radio', { name: 'Research archive · 7 of 10 pools' });
  const article = picker.getByRole('radio', { name: 'Article, Figure 3 · 9 of 10 pools' });
  const longTable = await page.locator('#pool-table').innerText();
  const before = await eight.locator('table').innerText();
  await expect(panel.locator('fieldset')).toHaveCount(1);
  await expect(archive).toBeChecked();
  for (const useArticle of [true, false]) {
    const item = useArticle ? article : archive;
    await item.check();
    await expect(item).toBeChecked();
    await expect(sixteen.locator('tbody td')).toHaveText(useArticle
      ? ['90%', '9 of 10', '65%', '13 of 20'] : ['70%', '7 of 10', '65%', '13 of 20']);
    const change = useArticle ? '25 percentage points lower' : '5 percentage points lower';
    await expect(sixteen.locator('.total-counts')).toContainText(change);
    await expect(page.locator('#status')).toContainText(change);
    await expect(sixteen.locator('.pool-reading')).toContainText('We cannot tell whether the two approaches work equally well.');
    await expect(sixteen).toContainText(useArticle ? 'The table uses 9 of 10 (90%) from Figure 3.' : 'The table uses 7 of 10 (70%) from the archive.');
    expect(await page.locator('#pool-table').innerText()).toBe(longTable);
    expect(await eight.locator('table').innerText()).toBe(before);
    expect((await stateInAddress(page)).poolSource).toBe(useArticle ? 'article' : 'archive');
    const href = '#view=compare&part=Q&lens=constant&model=sameTotal' + (useArticle ? '' : '&with=source:1');
    for (const box of [eight, sixteen]) await expect(box.getByRole('link')).toHaveAttribute('href', href);
  }
  await sixteen.getByRole('link').click();
  await expect(page.locator('#model-h-sametotal')).toBeFocused();
  await expect(page.locator('input[name="p-sametotal-source"][value="1"]')).toBeChecked();
  await expect(page.locator('[data-quantity="one16"] .q-value')).toHaveText('70% (7 of 10)');
  await page.goBack();
  await expect(archive).toBeVisible();
  await expect(archive).toBeChecked();
  await archive.press('ArrowDown');
  await expect(article).toBeChecked();
  await expect(article).toBeFocused();
  await sixteen.getByRole('link').press('Enter');
  await expect(page.locator('[data-quantity="one16"] .q-value')).toHaveText('90% (9 of 10)');
});

test('the source selection restores a valid link and ignores unknown sources', async ({ page }) => {
  await openApp(page, '#view=numbers&poolSource=invalid');
  expect((await stateInAddress(page)).poolSource).toBeUndefined();
  await page.locator('details:has(#pool-table) > summary').click();
  const sixteen = page.locator('.pool-totals [data-total="16"]');
  await sixteen.locator('summary').click();
  await expect(sixteen.locator('input[value="archive"]')).toBeChecked();
  await sixteen.locator('input[value="article"]').check();
  await page.reload();
  await expect(sixteen.locator('input[value="article"]')).toBeVisible();
  await expect(sixteen.locator('input[value="article"]')).toBeChecked();
  await expect(sixteen.locator('tbody td')).toHaveText(['90%', '9 of 10', '65%', '13 of 20']);
  await expect(sixteen.locator('.total-counts')).toContainText('25 percentage points lower');
});

test('direct survey shortcuts open the table and both comparisons above the fold at their destination', async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await openApp(page, width === 390 ? '#view=numbers&pools=fragments' : '#view=numbers');
    const actions = page.locator('.pool-shortcuts');
    const panel = page.locator('details:has(#pool-table)');
    const sixteen = panel.locator('[data-total="16"]');
    await expect(actions.getByRole('button')).toHaveCount(3);
    expect(await actions.evaluate(el => el.getBoundingClientRect().bottom <= document.querySelector('.pool-area').getBoundingClientRect().top)).toBe(true);
    for (const [label, target] of [
      ['1 × 16 vs 2 × 8 · Choose source', sixteen.locator('summary')],
      ['1 × 8 vs 2 × 4', panel.locator('[data-total="8"] summary')],
      ['Survey table', panel.locator('#pool-table caption')]
    ]) {
      const shortcut = actions.getByRole('button', { name: label, exact: true });
      if (width === 390) await shortcut.click();
      else await shortcut.press('Enter');
      await expect(target).toBeFocused();
      await expect(target).toBeInViewport();
      expect(await target.evaluate(el => el.getBoundingClientRect().top >= document.querySelector('.top').getBoundingClientRect().bottom - 1)).toBe(true);
      if (label.includes('Choose source')) {
        await expect(sixteen.getByRole('radio', { name: /Article/ })).toBeInViewport();
        await sixteen.getByRole('radio', { name: /Article/ }).check();
        await expect(sixteen.locator('tbody td').first()).toHaveText('90%');
        await expect(sixteen.locator('.total-counts')).toContainText('25 percentage points lower');
      }
    }
    await actions.getByRole('button', { name: /Choose source/ }).click();
    await expect(sixteen.getByRole('radio', { name: /Article/ })).toBeChecked();
  }
});
