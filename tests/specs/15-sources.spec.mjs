import { test, expect, openApp, finishVisit } from './helpers.mjs';

test('disclosure on entry and credit on every rock-pool view', async ({ page }) => {
  for (const figure of ['pools', 'rates', 'cover']) {
    await openApp(page, '#view=numbers&figure=' + figure);
    await expect(page.locator('.disclosure')).toContainText('AI-generated text and analyses');
    await expect(page.locator('#ai-use')).toHaveAttribute('href', /README\.md#use-of-ai-tools$/);
    const credit = page.locator('article .archive-credit');
    await expect(credit).toContainText('Joshua9280 (2026)');
    await expect(credit.locator('a').first()).toHaveAttribute('href', 'https://doi.org/10.5281/zenodo.21266684');
    await expect(credit.locator('a').last()).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
    await finishVisit(page);
  }
});

test('the trace of D-E2.2 includes the rule implementation and the generator', async ({ page }) => {
  await openApp(page, '#view=explore&result=D-E2.2');
  const row = page.locator('#trace-table [data-finding="D-E2.2"]');
  await expect(row.locator('a[href*="build_trace.py"]')).toHaveCount(1);
  await expect(row.locator('a[href*="rules.js"]').first()).toBeAttached();
});

test('the flood comparison distinguishes retention and the after-survey total', async ({ page }) => {
  await openApp(page, '#view=numbers&figure=pools');
  const note = page.locator('.boundary');
  await note.locator('summary').click();
  await expect(note).toContainText('nine retained and two newly positive');
  await expect(note).toContainText('outside the 90 treated pools');
  await expect(note.locator('a')).toHaveAttribute('href', /endpoint-checks\.md$/);
});

test('disclosure on a direct prediction link and minimum reference dimensions', async ({ page }) => {
  await openApp(page, '#view=explore&test=A-E9');
  await expect(page.locator('.sheet-kicker')).toContainText('AI-generated analysis');
  // A new document must not interrupt the previous visit's data requests.
  await finishVisit(page);
  for (const width of [390, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    await openApp(page, '#view=numbers&figure=trees');
    await page.evaluate(() => document.querySelectorAll('details').forEach(item => { item.open = true; }));
    const sizes = await page.locator('.ref-link').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect())
      .filter(rect => rect.width && rect.height).map(rect => Math.min(rect.height, rect.width)));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(24);
    await finishVisit(page);
  }
});

test('a direct link retains a visible disclosure at the selected record, model or method', async ({ page }) => {
  for (const width of [390, 1366]) {
    await page.setViewportSize({ width, height: 664 });
    for (const hash of ['#view=explore&result=A-E8.1', '#view=explore&result=A-E9.1',
      '#view=compare&part=Q&lens=constant&model=sameTotal', '#view=method&section=base']) {
      await openApp(page, hash);
      const record = hash.includes('result=');
      const selector = record ? (width === 390 ? '.finding.is-target .record-disclosure' : '.sheet-kicker') : '.disclosure';
      const notice = page.locator(selector);
      await expect(notice).toContainText('AI-generated');
      await expect(notice).toBeInViewport({ ratio: 0.99 });
      if (record) {
        const target = page.locator('.finding.is-target');
        await expect(target).toBeFocused();
        await page.evaluate(() => document.fonts.ready);
        // Being in the viewport is insufficient if a sticky heading covers the outcome.
        await expect.poll(() => target.evaluate(entry => {
          const header = entry.closest('dialog').querySelector('.sheet-head');
          const edge = getComputedStyle(header).position === 'sticky' ? header.getBoundingClientRect().bottom : 0;
          return ['.finding-head h4', '.finding-head .outcome'].every(selector => {
            const text = entry.querySelector(selector);
            const box = text.getBoundingClientRect();
            const topmost = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
            return box.top >= edge && box.bottom <= innerHeight && text.contains(topmost);
          });
        })).toBe(true);
      }
      await finishVisit(page);
    }
  }
});
