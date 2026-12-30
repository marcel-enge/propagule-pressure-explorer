// Layout: nothing scrolls sideways, the width is used, and narrow screens get their own arrangement.
import { test, expect, openApp, finishVisit, scrollsSideways, VIEWS, sheet, openAllDetails, settle } from './helpers.mjs';

const SIZES = [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 740]];
const STATES = [
  '#view=overview', '#view=explore', '#view=explore&tested=tested&identification=separable&success=unsupplied&pin=any.any.any.any.open.two-tier',
  '#view=compare&part=H', '#view=compare&part=X', '#view=compare&part=Q', '#view=compare&part=Q&lens=constant&model=sameTotal', '#view=compare&part=Q&lens=success',
  '#view=numbers&figure=design', '#view=numbers&figure=trees', '#view=numbers&figure=pools', '#view=numbers&figure=rates', '#view=numbers&figure=cover', '#view=method',
  // the smallest changes, what holds under every setting, and the optional deep-dives
  '#view=explore&success=selfsustaining&more=all', '#view=explore&tested=tested&pressure=controlled&why=kizuka2014&try=any.any.any.any',
  '#view=numbers&figure=design&more=kendall', '#view=numbers&figure=rates&more=ranking', '#view=numbers&figure=cover&more=biomass', '#view=numbers&figure=pools&course=again',
  '#view=compare&part=Q&lens=constant&model=interaction', '#view=compare&part=Q&lens=conclude&model=strata',
];

for (const [width, height] of SIZES) {
  test(`${width}×${height}: no view scrolls sideways, with everything opened`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    for (const hash of STATES) {
      await openApp(page, hash);
      if (hash.includes('figure=cover')) await page.locator('#decomposition').waitFor();
      if (hash.includes('part=Q')) await page.locator('.lens').waitFor();
      if (hash.includes('view=method')) await page.locator('#base-matrix').waitFor();
      await settle(page, hash);
      expect(await scrollsSideways(page), `${hash} as it opens`).toBe(false);
      await openAllDetails(page);
      expect(await scrollsSideways(page), `${hash} with everything opened`).toBe(false);
    }
    // the sheet with the details
    await openApp(page, '#view=explore&result=A-E5.1');
    await openAllDetails(page);
    expect(await scrollsSideways(page)).toBe(false);
    const box = await sheet(page).boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    expect(await sheet(page).evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  });
}

test('wide screens: the three studies stand side by side in every view that compares them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [hash, selector] of [['#view=overview', '.study-col'], ['#view=compare&part=O', '.part .col'], ['#view=explore', '#matrix thead th']]) {
    await openApp(page, hash);
    const boxes = await page.locator(selector).evaluateAll((all) => all.map((element) => { const r = element.getBoundingClientRect(); return { top: Math.round(r.top), left: r.left, width: r.width }; }));
    expect(boxes).toHaveLength(3);
    expect(new Set(boxes.map((box) => box.top)).size, hash).toBe(1);
    expect(boxes[0].left).toBeLessThan(boxes[1].left);
    // the columns use the width: together more than two thirds of the window
    expect(boxes.reduce((sum, box) => sum + box.width, 0), hash).toBeGreaterThan(1440 * (selector.startsWith('#matrix') ? 0.4 : 0.66));
  }
});

test('wide screens: the content uses the window instead of a narrow column', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  for (const view of VIEWS) {
    await openApp(page, `#view=${view}`);
    const width = await page.locator('#view > .wrap').evaluate((element) => element.getBoundingClientRect().width);
    expect(width, view).toBeGreaterThan(1300);
  }
  // text lines stay readable all the same
  await openApp(page, '#view=explore');
  const line = await page.locator('#ex-reading p').first().evaluate((element) => element.getBoundingClientRect().width / parseFloat(window.getComputedStyle(element).fontSize));
  expect(line).toBeLessThan(52);
});

test('narrow screens: the count stays in view while requirements are set, and leads to the results', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, '#view=explore');
  const bar = page.locator('#ex-bar');
  await expect(bar).toBeVisible();
  await page.locator('input[name="tested"][value="tested"]').check({ force: true });
  // counted by hand: 25 of the 48 evidence records come with a significance test or an interval (23 before the two tested interaction terms)
  await expect(bar.locator('strong')).toHaveText('25');
  await page.locator('#ex-out').scrollIntoViewIfNeeded();
  await expect(bar).toBeInViewport();
  await bar.locator('a').click();
  await expect(page.locator('#ex-summary')).toBeInViewport();
  // on a wide screen the bar is not there: the count stands beside the requirements
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(bar).toBeHidden();
});

test('narrow screens: the chart of the pools turns, so that all six surveys fit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, '#view=numbers&figure=pools');
  await expect(page.locator('.pool-chart')).toHaveAttribute('data-layout', 'tall');
  await expect(page.locator('.scroll-hint')).toBeHidden();
  const chart = await page.locator('.pool-chart').boundingBox();
  expect(chart.width).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('.pool-chart')).toHaveAttribute('data-layout', 'wide');
});

test('narrow screens: an estimate under eight analyses keeps its numbers on the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, '#view=numbers&figure=rates');
  const cells = await page.locator('.forest-one').first().locator('.forest-number').evaluateAll((all) => all.map((cell) => { const r = cell.getBoundingClientRect(); return { left: r.left, right: r.right }; }));
  expect(cells).toHaveLength(8);
  for (const cell of cells) { expect(cell.left).toBeGreaterThanOrEqual(0); expect(cell.right).toBeLessThanOrEqual(390); }
});

test('narrow screens: the grid of predictions becomes a list with the study named in every block', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, '#view=explore');
  await expect(page.locator('#matrix thead')).toBeHidden();
  await expect(page.locator('#matrix .matrix-study').first()).toBeVisible();
  const chipBox = await page.locator('.chip').first().boundingBox();
  expect(chipBox.x + chipBox.width).toBeLessThanOrEqual(390);
  expect(chipBox.height).toBeGreaterThanOrEqual(32);                    // large enough for a finger
});

test('narrow screens: the first screen names the three studies and leads to each; side by side, the line is not needed', async ({ page }) => {
  // an iPhone 13 leaves 390 × 664 px to the page; the three columns stand below one another there, and only the first is near the top
  await page.setViewportSize({ width: 390, height: 664 });
  await openApp(page);
  const jumps = page.locator('.hero-studies button');
  await expect(jumps).toHaveText(['D Drake et al. 2005', 'K Kizuka et al. 2014', 'A Armstrong et al. 2027']);
  for (const box of await jumps.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().toJSON()))) {
    expect(box.bottom, 'on the first screen').toBeLessThanOrEqual(664);
    expect(box.height, 'large enough for a finger (WCAG 2.5.8 asks for 24 px)').toBeGreaterThanOrEqual(24);
  }
  // Check the usable viewport. The full phone screen also includes browser controls.
  const summary = page.locator('.insight');
  await expect(summary).toHaveCount(1);
  await expect(summary).toContainText('None of the studies established');
  const summaryBox = await summary.boundingBox();
  expect(summaryBox.y).toBeGreaterThanOrEqual(await page.locator('.top').evaluate(e => e.getBoundingClientRect().bottom));
  expect(summaryBox.y + summaryBox.height).toBeLessThanOrEqual(664);
  await expect(page.locator('.hero-studies .opening-question')).toHaveText([
    'Did water fleas persist?', 'Where were fish caught?', 'Was the plant still there?',
  ]);
  // The full first choice fits before scrolling.
  for (const option of await page.locator('.ladder .option').all()) expect(await option.evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(664);
  expect(await page.locator('#ladder-h').evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(664);
  // a choice brings its consequence into the window, and the chosen option stays in it
  await page.locator('.ladder label:has(input[name="success"][value="unsupplied"])').click();
  await expect(page.locator('.ladder input[name="success"][value="unsupplied"]')).toBeChecked();
  await expect.poll(() => page.locator('#ladder-result').evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(664);
  const option = await page.locator('.ladder label:has(input[name="success"][value="unsupplied"])').evaluate((element) => element.getBoundingClientRect().toJSON());
  expect(option.top).toBeGreaterThanOrEqual(await page.locator('.top').evaluate((element) => element.getBoundingClientRect().bottom));
  expect(option.bottom).toBeLessThanOrEqual(664);
  await page.locator('.ladder label:has(input[name="success"][value="any"])').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  // a jump brings the heading of the study below the bar at the top and moves the keyboard focus there
  await page.locator('.hero-studies button[data-jump="armstrong2027"]').click();
  const heading = page.locator('.study-col[data-study="armstrong2027"] h2');
  await expect(heading).toBeFocused();
  const bar = await page.locator('.top').evaluate((element) => element.getBoundingClientRect().bottom);
  const top = await heading.evaluate((element) => element.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(bar);
  expect(top).toBeLessThan(664 / 2);
  // where the columns stand side by side the headings are on the first screen themselves
  for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await finishVisit(page);
    await openApp(page);
    await expect(page.locator('.hero-studies')).toBeHidden();
    for (const bottom of await page.locator('.study-col h2').evaluateAll((headings) => headings.map((element) => element.getBoundingClientRect().bottom))) expect(bottom).toBeLessThanOrEqual(height);
  }
});

test('narrow screens: the sheet takes the whole width and its controls are large enough for a finger', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, '#view=explore&test=K-E2');
  const box = await sheet(page).boundingBox();
  expect(Math.round(box.width)).toBe(390);
  for (const id of ['#detail-close', '#detail-prev', '#detail-next']) expect((await page.locator(id).boundingBox()).height).toBeGreaterThanOrEqual(40);
});

test('the bar at the top never covers what a link jumps to', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page, '#view=method&section=rule');
  const top = await page.locator('.top').evaluate((element) => element.getBoundingClientRect().bottom);
  const heading = await page.locator('#sec-rule-h').evaluate((element) => element.getBoundingClientRect().top);
  expect(heading).toBeGreaterThanOrEqual(top);
});

// Zooming a 1280 px window to 200% leaves 640 px, to 400% leaves 320 px: the two sizes that WCAG 1.4.4 and 1.4.10 name.
// (A user style sheet that enlarges only the root font size, without the window getting narrower, is not covered.)
for (const [zoom, width, height] of [[200, 640, 360], [400, 320, 256]]) {
  test(`zoomed to ${zoom}% (${width}×${height}): everything reflows into one column, nothing is lost`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    for (const hash of STATES) {
      await openApp(page, hash);
      if (hash.includes('figure=cover')) await page.locator('#decomposition').waitFor();
      if (hash.includes('part=Q')) await page.locator('.lens').waitFor();
      if (hash.includes('view=method')) await page.locator('#base-matrix').waitFor();
      await settle(page, hash);
      await openAllDetails(page);
      expect(await scrollsSideways(page), hash).toBe(false);
    }
    await openApp(page, '#view=explore');
    await expect(page.locator('#ex-number')).toBeVisible();
    await expect(page.locator('.chip').first()).toBeVisible();
    await page.locator('input[name="tested"][value="tested"]').check({ force: true });
    await expect(page.locator('#ex-bar strong')).toHaveText('25');
    await openApp(page, '#view=explore&result=A-E9.1');
    await openAllDetails(page);
    expect(await scrollsSideways(page)).toBe(false);
    await expect(sheet(page).locator('.finding.is-target')).toBeVisible();
    await expect(sheet(page).locator('#detail-close')).toBeVisible();
  });
}

// The row of the five views needs about 350 px. On a narrower screen it scrolls by itself, as before.
test('narrow screens: from 360 px on, the five views are all in sight in the navigation; below that, the row scrolls', async ({ page }) => {
  const row = () => page.locator('#nav').evaluate((nav) => ({
    scrolls: nav.scrollWidth > nav.clientWidth,
    outside: [...nav.querySelectorAll('a')].filter((link) => { const r = link.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).map((link) => link.textContent),
    sizes: [...new Set([...nav.querySelectorAll('a')].map((link) => getComputedStyle(link).fontSize))],
  }));
  await page.setViewportSize({ width: 360, height: 740 });
  await openApp(page, '#view=compare');
  for (const width of [360, 375, 384, 390, 412]) {
    await page.setViewportSize({ width, height: 740 });
    const now = await row();
    expect(now.outside, `at ${width}`).toEqual([]);
    expect(now.scrolls, `at ${width}`).toBe(false);
    expect(now.sizes, `at ${width}`).toEqual(['15px']);              // closer together, not smaller
  }
  await page.locator('#nav a[data-view="method"]').click();          // the last of the five can be reached without moving the row
  await expect(page.locator('#nav a[aria-current="page"]')).toHaveAttribute('data-view', 'method');
  await page.setViewportSize({ width: 320, height: 640 });
  const narrow = await row();
  expect(narrow.scrolls).toBe(true);
  expect(await scrollsSideways(page)).toBe(false);                    // the row scrolls, the page does not
});
