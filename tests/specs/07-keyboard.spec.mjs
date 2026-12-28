// Everything can be reached and operated with the keyboard, and the focus is always visible.
import { test, expect, openApp, figures, conclusions, expected, chip, sheet, stateInAddress } from './helpers.mjs';

const pools = figures.armstrongPools;

test('the skip link is the first stop and leads to the content', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('Tab');
  const skip = page.locator('.skip-link');
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  expect(await page.evaluate(() => window.location.hash)).toBe('');
});

test('the disclosure, the assessment link and the success control follow navigation in order, and arrow keys change the selection', async ({ page }) => {
  await openApp(page);
  await page.locator('#nav a[data-view="method"]').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#ai-use')).toBeFocused();
  await expect(page.locator('#ai-use')).toBeInViewport();
  await page.keyboard.press('Tab');
  const assessment = page.locator('.first-step').getByRole('link', { name: /assess a result yourself/i });
  await expect(assessment).toBeFocused();
  await expect(assessment).toBeInViewport();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#ai-use')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(assessment).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.ladder input[name="success"]:checked')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.ladder input[name="success"][value="unsupplied"]')).toBeChecked();
  await expect(page.locator('.ladder input[name="success"][value="unsupplied"]')).toBeFocused();
  await expect(page.locator('.ladder-number strong').first()).toHaveText(String(expected({ success: 'unsupplied' }).units.finding));
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.ladder-number strong').first()).toHaveText('0');
  await expect(page.locator('.ladder input[name="success"][value="selfsustaining"]')).toBeFocused();
});

test('the navigation is operated with Tab and Enter; the heading of the new view takes the focus', async ({ page }) => {
  await openApp(page);
  await page.locator('#nav a[data-view="explore"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'explore');
  await expect(page.locator('#view-h')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#view input[name="tested"]:checked')).toBeFocused();
});

test('requirements: the arrow keys move within a group, the result follows, the focus stays', async ({ page }) => {
  await openApp(page, '#view=explore');
  await page.locator('#view input[name="identification"][value="any"]').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#view input[name="identification"][value="assigned"]')).toBeChecked();
  await expect(page.locator('#view input[name="identification"][value="assigned"]')).toBeFocused();
  await expect(page.locator('#ex-number')).toHaveText(String(expected({ identification: 'assigned' }).units.finding));
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#view input[name="identification"][value="separable"]')).toBeFocused();
  await expect(page.locator('#ex-number')).toHaveText(String(expected({ identification: 'separable' }).units.finding));
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#view input[name="identification"][value="assigned"]')).toBeChecked();
});

test('a group of options is one stop for Tab', async ({ page }) => {
  await openApp(page, '#view=explore');
  await page.locator('#view input[name="tested"]:checked').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#view input[name="pressure"]:checked')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#view input[name="identification"]:checked')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#view input[name="success"]:checked')).toBeFocused();
});

test('a prediction opens with Enter, the sheet keeps the focus inside, Escape gives it back', async ({ page }) => {
  await openApp(page, '#view=explore');
  await chip(page, 'A-E3').focus();
  await page.keyboard.press('Enter');
  await expect(sheet(page).locator('#detail-h')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(sheet(page).locator('#detail-close')).toBeFocused();
  // Tab never leaves the sheet while it is open
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => { const active = document.activeElement; return active === document.body || Boolean(active.closest('#detail')); });
    expect(inside, `after ${i + 2} tabs`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(chip(page, 'A-E3')).toBeFocused();

  // A known result can be reached even with zero matches in the selection.
  await expect(page).toHaveURL(/#view=explore$/);
  await page.locator('#view input[name="success"]:checked').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#ex-number')).toHaveText('0');
  const field = page.getByRole('searchbox', { name: 'Find a prediction' });
  await field.fill('a–e9.1');
  await field.press('Enter');
  await expect(sheet(page).locator('.finding.is-target')).toHaveId('finding-A-E9.1');
  await page.keyboard.press('Escape');
  await expect(field).toBeFocused();
  await expect(page).toHaveURL(/#view=explore&success=selfsustaining$/);
  await expect(page.locator('#ex-number')).toHaveText('0');
  await field.fill('drake');
  await field.press('Enter');
  const options = page.locator('.lookup-results button');
  await expect(options.first()).toContainText('(excluded)');
  expect(await options.count()).toBeGreaterThan(1);
  await field.press('Tab');
  await page.keyboard.press('Tab');
  await expect(options.first()).toBeFocused();
  await options.first().press('Enter');
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(options.first()).toBeFocused();
  await expect(page).toHaveURL(/#view=explore&success=selfsustaining$/);
  await field.fill('<b>no such study</b>');
  await field.press('Enter');
  await expect(page.getByRole('search')).toContainText('No match');
  await expect(options).toHaveCount(0);
  await expect(page.locator('#ex-number')).toHaveText('0');
});

test('collapsed parts open with Enter or Space', async ({ page }) => {
  await openApp(page, '#view=explore&test=A-E9');
  const summary = sheet(page).locator('.finding details.more > summary').first();
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(sheet(page).locator('.finding details.more').first()).toHaveAttribute('open', '');
  await page.keyboard.press('Space');
  await expect(sheet(page).locator('.finding details.more').first()).not.toHaveAttribute('open', '');
});

test('the three questions, the examples and their sliders work without a mouse', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q');
  await page.locator('.lens-tab').nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#lens-h')).toHaveText(conclusions.lenses[1].title);
  await expect(page.locator('.lens-tab').nth(1)).toBeFocused();
  await page.locator('.lens-tab').nth(0).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#lens-h')).toHaveText(conclusions.lenses[0].title);
  // another example
  const second = page.locator('.model-tabs button').nth(1);
  await second.focus();
  await page.keyboard.press('Enter');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.model-tabs button').nth(1)).toBeFocused();
  // a slider: the arrow keys change the value, the numbers and the verdict lines follow, the slider keeps the focus
  await page.evaluate(() => { window.location.hash = 'view=compare&part=Q&lens=conclude&model=turions'; });
  const slider = page.locator('#model-turions input[type="range"]');
  await slider.focus();
  const before = await page.locator('#model-turions .p-value').textContent();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#model-turions .p-value')).toHaveText(String(Number(before) - 1));
  await expect(slider).toBeFocused();
  await expect(slider).toHaveAttribute('aria-valuetext', String(Number(before) - 1));
  // an assumption is a checkbox
  await page.locator('#model-turions .assumptions input').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#model-turions .assumptions input')).toBeChecked();
  await expect(page.locator('#model-turions .assumptions input')).toBeFocused();
});

test('the figures: choosing a figure, following a pool and weighing errors with the keyboard', async ({ page }) => {
  await openApp(page, '#view=numbers');
  await page.locator('input[name="figure"]:checked').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('article.figure')).toHaveAttribute('data-figure', 'trees');
  await expect(page.locator('input[name="figure"][value="trees"]')).toBeFocused();
  await page.locator('#cost-weight').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#quality-cost')).toContainText('weighs 51%');
  await expect(page.locator('#cost-weight')).toBeFocused();

  await page.keyboard.press('Shift+Tab');
  await page.locator('input[name="figure"]:checked').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('article.figure')).toHaveAttribute('data-figure', 'pools');
  await page.locator('#pool-next').focus();
  await page.keyboard.press('Enter');
  const first = Number((await stateInAddress(page)).pool);
  expect(pools.pools.some((pool) => pool.id === first)).toBe(true);
  await expect(page.locator('#pool-next')).toBeFocused();
  await page.keyboard.press('Enter');
  expect(Number((await stateInAddress(page)).pool)).not.toBe(first);
  await page.locator('#pool-clear').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#pool-select')).toBeFocused();              // the button is gone, so the focus moves to the list
});

test('the focus is always visible', async ({ page }) => {
  await openApp(page, '#view=explore');
  for (const selector of ['#nav a[data-view="compare"]', '#view input[name="tested"]:checked', '.chip', '#reset + button', '.ex-table > summary']) {
    const element = page.locator(selector).first();
    await element.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');                        // arrive by keyboard, so that the ring is drawn
    const ring = await element.evaluate((node) => {
      const target = node.matches('input[type="radio"]') ? node.closest('label') : node;
      const style = window.getComputedStyle(target);
      return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
    expect(ring.style, selector).not.toBe('none');
    expect(ring.width, selector).toBeGreaterThanOrEqual(2);
  }
});


test('search by species, author and study DOI preserves the selected population', async ({ page }) => {
  await openApp(page, '#view=explore&success=selfsustaining');
  const field = page.getByRole('searchbox', { name: 'Find a prediction' });
  const list = page.locator('.lookup-results button');
  for (const [query, n, author] of [
    ['Daphnia magna', 8, 'Drake'], ['Drake, 2005', 8, 'Drake'], ['Lodge', 8, 'Drake'],
    ['https://doi.org/10.1098/rsbl.2005.0375', 8, 'Drake'],
    ['Hydrilla verticillata', 17, 'Armstrong'], ['Kizuka ponds', 4, 'Kizuka'],
    ['DOI: 10.1371/journal.pone.0099709', 4, 'Kizuka'],
    ['Lepomis macrochirus', 2, 'Bluegill'], ['Micropterus salmoides', 2, 'bass'],
  ]) {
    await field.fill(query);
    await field.press('Enter');
    await expect(list).toHaveCount(n);
    for (const text of await list.allTextContents()) {
      expect(text).toContain(author);
      expect(text).toContain('(excluded)');
    }
    await expect(page.locator('#ex-number')).toHaveText('0');
    await expect(page).toHaveURL(/#view=explore&success=selfsustaining$/);
  }
  await list.first().press('Enter');
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list.first()).toBeFocused();
  await expect(field).toHaveValue('Micropterus salmoides');
  for (const query of ['Daphnia hydrilla', 'Lepomis bass', 'Micropterus Bluegill', '10.1098/rsbl.2005.03750', 'day 8', '...', 'day 84 day 42', 'Kizuka figure 3 figure 4']) {
    await field.fill(query);
    await field.press('Enter');
    await expect(page.getByRole('search')).toContainText('No match');
    await expect(list).toHaveCount(0);
  }
});

test('the privacy link precedes both storage choices and stays available on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await openApp(page, '#view=method&section=review');
  const detail = page.locator('#review-privacy');
  await expect(detail).toHaveAttribute('href', await page.locator('#legal-notice').getAttribute('href'));
  await expect(detail).toHaveAttribute('rel', 'noreferrer noopener');
  await expect(detail).toHaveAttribute('target', '_blank');
  await detail.focus();
  await expect(detail).toBeInViewport();
  await page.keyboard.press('Tab');
  await expect(page.locator('#review-memory')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#review-start')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a named day must be an explicit finding time, not just the study duration', async ({ page }) => {
  await openApp(page, '#view=explore');
  const field = page.getByRole('searchbox', { name: 'Find a prediction' });
  for (const [query, expectedIds] of [
    ['day 84', ['A-E2', 'A-E9', 'A-E11', 'A-E12', 'A-E13']],
    ['Hydrilla day 84', ['A-E2', 'A-E9', 'A-E11', 'A-E12', 'A-E13']],
    ['Kizuka Figure 4', ['K-E3', 'K-E4']],
    ['Kizuka Figure 3A', ['K-E1', 'K-E2']],
    ['Kizuka Figure 3C', ['K-E1', 'K-E2']],
    ['day 70 day 84', ['A-E12', 'A-E13']],
    ['day 84 day 70', ['A-E12', 'A-E13']],
  ]) {
    await field.fill(query);
    await field.press('Enter');
    const list = page.locator('.lookup-results button');
    await expect(list).toHaveCount(expectedIds.length);
    expect((await list.allTextContents()).map((line) => line.split(' · ')[0])).toEqual(expectedIds);
  }
  await field.fill('day 840');
  await field.press('Enter');
  await expect(page.getByRole('search')).toContainText('No match');
});
