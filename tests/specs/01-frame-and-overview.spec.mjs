// The frame of the page and the overview: what a first-time visitor sees, and the first interaction.
import {
  test, expect, finishVisit, openApp, data, studies, STUDY_IDS, TOTAL, VIEWS, expected, findingsOf, predictionsOf, shown, stateInAddress, choose,
} from './helpers.mjs';

const successOptions = data.requirements.find((requirement) => requirement.id === 'success').options;
const brief = (id) => data.readings.find((reading) => reading.id === id).brief;

test('the page starts with the hypothesis, the central insight and the three studies', async ({ page }) => {
  await openApp(page);
  await expect(page).toHaveTitle(/What counts as a successful invasion\?/);
  await expect(page.locator('#view-h')).toHaveText('What counts as a successful invasion?');
  await expect(page.locator('.lead')).toContainText(shown(data.hypothesis.plain).slice(1));
  await expect(page.locator('.insight')).toContainText('survival, a fish caught in one survey or plant cover');
  await expect(page.locator('.insight')).toContainText('None of the studies established that a population could sustain itself');

  await expect(page.locator('.study-col')).toHaveCount(3);
  for (const id of STUDY_IDS) {
    const column = page.locator(`.study-col[data-study="${id}"]`);
    await expect(column.locator('h2')).toContainText(studies[id].label);
    await expect(column.locator('.study-kicker')).toHaveText(studies[id].kicker);
    await expect(column.locator('.study-facts')).toContainText(shown(studies[id].cardPressure));
    await expect(column.locator('.study-facts')).toContainText(shown(data.contrasts.find((contrast) => contrast.id === 'X-M1').perStudy[id]));
    await expect(column.locator('.timeline')).toHaveCount(1);
    // one shape per evidence record, grouped by prediction
    await expect(column.locator('.strip .outcome-icon')).toHaveCount(findingsOf(id).length);
    await expect(column.locator('.strip .strip-group')).toHaveCount(predictionsOf(id).length);
    await expect(column.locator('.study-count-text')).toHaveText(`${findingsOf(id).length} evidence records`);
  }
});

test('the overview distinguishes short findings from independently expandable explanations', async ({ page }) => {
  await openApp(page);
  const columns = page.locator('.study-col');
  const buttons = columns.locator('.study-toggle');
  const panels = columns.locator('.study-evidence');
  const findings = columns.locator('.study-facts > div:nth-child(3) dd');
  await expect(findings).toHaveCount(data.studies.length);
  for (const [i, study] of data.studies.entries()) {
    await expect(findings.nth(i)).toHaveText(study.cardFinding);
    await expect(buttons.nth(i)).toHaveAccessibleName('Explain findings for ' + study.label);
    await expect(buttons.nth(i)).toHaveAttribute('aria-expanded', 'false');
    await expect(buttons.nth(i)).toHaveAttribute('aria-controls', await panels.nth(i).getAttribute('id'));
    await expect(panels.nth(i)).toBeHidden();
  }
  await expect(findings.nth(0)).toContainText('more likely to survive to day 41');
  await expect(findings.nth(1)).toContainText('if reservoir water increased arrivals');
  await expect(findings.nth(1)).toContainText('bass models gave no support');
  await expect(findings.nth(2)).toContainText('plant presence and cover');
  await expect(findings.nth(2)).toContainText('abstract and Table 1 disagree about both invasion rates');
  const start = page.url();
  for (const [i, study] of data.studies.entries()) {
    await buttons.nth(i).focus();
    await page.keyboard.press(i % 2 ? 'Enter' : 'Space');
    await expect(buttons.nth(i)).toBeFocused();
    await expect(buttons.nth(i)).toHaveAccessibleName('Hide explanation for ' + study.label);
    await expect(buttons.nth(i)).toHaveAttribute('aria-expanded', 'true');
    await expect(panels.nth(i)).toBeVisible();
    await expect(panels.nth(i).locator('p')).toHaveText(study.cardEvidence.split('\n'));
    await expect(columns.locator('.study-evidence:visible')).toHaveCount(i + 1);
    expect(page.url()).toBe(start);
  }
  await buttons.nth(1).click();
  await expect(panels.nth(1)).toBeHidden();
  for (const filter of ['unsupplied', 'selfsustaining']) {
    await choose(page, 'success', filter);
    await expect(findings).toHaveCount(0);
    await expect(panels.nth(0)).toBeVisible();
    await expect(panels.nth(2)).toBeVisible();
    await expect(buttons.nth(1)).toHaveAccessibleName('Whole study findings for ' + data.studies[1].label);
    await expect(columns.locator('.study-evidence:visible strong')).toHaveText(['Across the whole study.', 'Across the whole study.']);
  }
  await choose(page, 'success', 'any');
  await expect(findings).toHaveCount(3);
  await expect(columns.locator('.study-evidence strong')).toHaveCount(0);
  await page.reload();
  await expect(buttons).toHaveCount(3);
  await expect(columns.locator('.study-evidence:visible')).toHaveCount(0);
});

test('the overview aligns arrivals, success and findings even with different amounts of text', async ({ page }) => {
  await openApp(page);
  for (const width of [1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 768 });
    await page.evaluate(() => document.fonts.ready);
    for (const selector of ['div:nth-child(1) dt', 'div:nth-child(2) dt', 'div:nth-child(3) dt']) {
      const tops = await page.locator('.study-facts > ' + selector).evaluateAll(items => items.map(el => el.getBoundingClientRect().top));
      expect(tops).toHaveLength(3);
      expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
    }
    await expect(page.locator('.study-toggle').first()).toBeVisible();
  }
});

test('water flea survival is explained by models across schedules, with the arrival rate accounted for', async ({ page }) => {
  await openApp(page);
  const study = page.locator('.study-col[data-study="drake2005"]');
  await study.locator('.study-toggle').click();
  const results = study.locator('.study-evidence > p');
  await expect(results).toHaveCount(2);
  const rate = results.first();
  const models = results.last();
  await expect(rate).toContainText('Higher arrival rates were linked to larger populations on day 41');
  await expect(rate).toContainText('a greater chance of surviving to that day and later extinction');
  await expect(rate).toContainText('This supports the hypothesis.');
  await expect(models).toContainText('The researchers modelled survival across all 16 introduction schedules.');
  await expect(models).toContainText('Once they accounted for the arrival rate, they found no statistically significant link between survival');
  await expect(models).toContainText('either the number added each time or how often animals were added.');
  await expect(models).not.toContainText(/equally likely|proved|identical|pairwise|no effect/i);
  await choose(page, 'success', 'selfsustaining');
  await expect(rate.locator('strong')).toHaveText('Across the whole study.');
  await expect(models.locator('strong')).toHaveCount(0);
  await expect(models).toContainText('modelled survival across all 16 introduction schedules');
  await choose(page, 'success', 'any');
  await expect(study.locator('.study-evidence strong')).toHaveCount(0);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await page.evaluate(() => document.fonts.ready);
    for (const element of [rate, models]) {
      await expect(element).toBeVisible();
      expect(await element.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
    }
  }
});

test('the water plant overview separates the two invasion rates from the conflicting reports about both', async ({ page }) => {
  await openApp(page);
  const study = page.locator('.study-col[data-study="armstrong2027"]');
  await study.locator('.study-toggle').click();
  const results = study.locator('.study-evidence > p');
  await expect(results).toHaveCount(4);
  const [support, measures, reports, flood] = await results.all();
  await expect(support).toContainText("The authors' models support the hypothesis for plant presence and cover.");
  await expect(measures).toContainText('The absolute invasion rate tracks how fast plant cover changed.');
  await expect(measures).toContainText('The relative invasion rate compares that change with the starting cover.');
  await expect(reports).toContainText('The abstract says the number of introductions affected neither rate.');
  await expect(reports).toContainText('Table 1 links more introductions to higher values for both rates.');
  await expect(reports).toContainText('The discussion calls both effects statistically significant.');
  await expect(reports).not.toContainText(/fragments per|proved|caused|reported in two ways/i);
  await expect(flood).toContainText('The authors did not test whether adding more plant material helped hydrilla survive the flood.');
  await expect(flood).toContainText('At the final survey, pools given fresh fragments after the flood more often contained hydrilla and had higher average cover.');
  await choose(page, 'success', 'selfsustaining');
  await expect(study.locator('.study-evidence strong')).toHaveCount(1);
  await expect(support.locator('strong')).toHaveText('Across the whole study.');
  await expect(reports).toContainText('the number of introductions affected neither rate');
  await choose(page, 'success', 'any');
  await expect(study.locator('.study-evidence strong')).toHaveCount(0);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await page.evaluate(() => document.fonts.ready);
    for (const element of [support, measures, reports, flood]) {
      await expect(element).toBeVisible();
      expect(await element.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
    }
  }
});

test('the next study link and its focus outline stay in view when only part of the link was visible', async ({ page }) => {
  await openApp(page);
  const links = page.locator('.study-col .study-more');
  const previous = page.locator('.study-col .study-toggle').nth(2);
  await links.nth(1).focus();
  await page.keyboard.press('Tab');
  await expect(previous).toBeFocused();
  const next = links.nth(2);
  for (const [width, height] of [[1280, 720], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    for (const visiblePixels of [3, 11]) {
      await previous.focus();
      await next.evaluate((link, pixels) => {
        window.scrollBy({ top: link.getBoundingClientRect().top - innerHeight + pixels, behavior: 'instant' });
      }, visiblePixels);
      const start = await next.boundingBox();
      expect(start.y).toBeLessThan(height);
      expect(start.y + start.height).toBeGreaterThan(height);
      await page.keyboard.press('Tab');
      await expect(next).toBeFocused();
      await expect.poll(() => next.evaluate(link => {
        const box = link.getBoundingClientRect();
        const style = getComputedStyle(link);
        const ring = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
        return ring > 0 && box.bottom + ring <= innerHeight && box.top >= ring;
      })).toBe(true);
      await page.keyboard.press('Shift+Tab');
      await expect(previous).toBeFocused();
    }
  }
});

test('the pond survey distinguishes possible arrivals, regional releases and the catch', async ({ page }) => {
  await openApp(page);
  const study = page.locator('.study-col[data-study="kizuka2014"]');
  const arrivals = study.locator('.study-facts div').filter({ hasText: /^Arrivals/ }).locator('dd');
  await expect(arrivals).toBeVisible();
  await expect(arrivals).toContainText('did not track first or later arrivals');
  await expect(arrivals).toContainText(/clues included.*roads.*reservoir/i);
  await expect(study.locator('.study-facts')).toContainText('caught');
  const plot = study.locator('.timeline');
  await expect(plot.locator('.tl-head')).toHaveText('First releases in the region');
  await expect(plot).toHaveAccessibleName(/region: bass, by 1964; Bluegill, by 1987.*might have reached a pond.*no dates.*individual ponds/);
  await expect(plot.locator('.tl-span')).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 720 });
    const outside = await page.locator('.study-col .timeline text').evaluateAll((texts) => texts.filter((text) => {
      const box = text.getBoundingClientRect();
      const svg = text.ownerSVGElement.getBoundingClientRect();
      return box.left < svg.left || box.right > svg.right || box.top < svg.top || box.bottom > svg.bottom;
    }).map((text) => text.textContent));
    expect(outside, 'timeline labels inside the chart at ' + width).toEqual([]);
  }
  await expect(plot.locator('.tl-arrival')).toHaveCount(0);
  await expect(page.locator('.study-col').filter({ hasText: 'Set by the experimenters' })).toHaveCount(2);
});

test('the pond survey counts detection by species and pond, regardless of the number caught', async ({ page }) => {
  await openApp(page);
  const study = page.locator('.study-col[data-study="kizuka2014"]');
  const success = study.locator('.study-facts div').filter({ hasText: /^Success/ }).locator('dd');
  await expect(success).toBeVisible();
  await expect(success).toContainText('Each pond was surveyed once.');
  await expect(success).toContainText('present if at least one fish of that species was caught');
  // The result of a survey is different from the true state of the pond.
  await expect(success).toContainText('If none were caught, the species could still be there.');
  const result = await success.innerText();
  expect(result).toMatch(/that species was caught\. If none were caught, the species could still be there\.$/);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await page.evaluate(() => document.fonts.ready);
    await expect(success).toBeVisible();
    expect(await success.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
  }
  await expect(success).not.toContainText(/caught once|one catch|only one fish/i);
  const survey = data.statements.find((record) => record.id === 'K-O4');
  expect(survey.text).toContain('Bluegill in 40 of 64 ponds, Largemouth bass in 12');
  const timeLabels = data.predictions.filter((record) => record.study === 'kizuka2014')
    .flatMap((record) => record.findings.map((item) => item.time));
  expect(timeLabels).toHaveLength(9);
  expect([...new Set(timeLabels)]).toEqual(['one survey per pond in autumn 2006 or 2007']);
});

test('the comparison keeps the uncertainty about a pond with no catch beside the detection rule', async ({ page }) => {
  await openApp(page, '#view=compare&part=X');
  const pond = page.locator('#contrast-X-M1 .contrast-cols > p[data-study="kizuka2014"]');
  await expect(pond).toBeVisible();
  await expect(pond).toContainText('at least one fish of that species was caught. If none were caught, the species could still be there.');
  await expect(page.locator('#contrast-X-M1 .contrast-cols > p').filter({ hasText: 'If none were caught' })).toHaveCount(1);
});

test('the pond results distinguish catches from support for each species', async ({ page }) => {
  await openApp(page);
  const study = page.locator('.study-col[data-study="kizuka2014"]');
  await study.locator('.study-toggle').click();
  const results = study.locator('.study-evidence > p');
  await expect(results).toHaveCount(3);
  const bluegill = results.nth(0);
  const bass = results.nth(1);
  const limit = results.nth(2);
  await expect(bluegill).toContainText('Bluegill were caught in 27 of 33 ponds with reservoir water and 13 of 31 without');
  await expect(bluegill).toContainText('this pattern fits the hypothesis');
  await expect(bluegill).toContainText('If that water brings in more fish or brings them in more often, this pattern fits the hypothesis.');
  await expect(bluegill).toContainText('The catches alone cannot show whether a population can sustain itself.');
  await expect(bass).toContainText('Largemouth bass were caught in 12 of 64 ponds');
  await expect(bass).toContainText('All three final models predicted catches from a single feature of the water');
  await expect(bass).toContainText('feature of the water (its chlorophyll a level)');
  await expect(bass).toContainText('None used clues about how many fish arrived or how often.');
  await expect(bass).toContainText('gave no support for the hypothesis');
  await expect(limit).toContainText('no significance test for these patterns');
  await expect(study.locator('.study-evidence')).not.toContainText(/no bass were caught|ruled out|proved|nothing for|no effect/i);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await page.evaluate(() => document.fonts.ready);
    for (const row of [bluegill, bass, limit]) {
      await expect(row).toBeVisible();
      expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
    }
  }
});

test('the navigation offers five views and marks the current one', async ({ page }) => {
  await openApp(page);
  const links = page.locator('#nav a');
  await expect(links).toHaveCount(VIEWS.length);
  for (const view of VIEWS) {
    await page.locator(`#nav a[data-view="${view}"]`).click();
    await expect(page.locator('#view')).toHaveAttribute('data-view', view);
    await expect(page.locator(`#nav a[data-view="${view}"]`)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#nav a[aria-current="page"]')).toHaveCount(1);
    await expect(page.locator('#view-h')).toBeFocused();
    if (view !== 'overview') expect((await stateInAddress(page)).view).toBe(view);
  }
  await page.locator('.brand').click();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'overview');
});

test('the first interaction: changing what counts as success recounts the evidence at once', async ({ page }) => {
  await openApp(page);
  const numbers = page.locator('.ladder-number strong');
  await expect(page.locator('.ladder input[name="success"]')).toHaveCount(successOptions.length);
  await expect(numbers).toHaveText([String(TOTAL.finding), String(TOTAL.prediction), String(TOTAL.study)]);
  await expect(page.locator('.ladder-reading')).toHaveText(brief('all'));

  for (const option of successOptions.slice(1)) {
    const want = expected({ success: option.id });
    await choose(page, 'success', option.id);
    await expect(numbers).toHaveText([String(want.units.finding), String(want.units.prediction), String(want.units.study)]);
    expect((await stateInAddress(page)).success).toBe(option.id);
    // the choice keeps the keyboard focus, so that the options can be walked through with the arrow keys
    await expect(page.locator(`.ladder input[name="success"][value="${option.id}"]`)).toBeFocused();
    for (const id of STUDY_IDS) {
      const kept = findingsOf(id).filter((finding) => want.kept.includes(finding.id)).length;
      await expect(page.locator(`.study-col[data-study="${id}"] .strip .outcome-out`)).toHaveCount(findingsOf(id).length - kept);
      await expect(page.locator(`.study-col[data-study="${id}"] .study-count-text`)).toHaveText(`${kept} of ${findingsOf(id).length} evidence records remain`);
    }
  }
  // the strictest definition leaves nothing, and the page says what that means
  await expect(numbers).toHaveText(['0', '0', '0']);
  await expect(page.locator('.ladder-reading')).toHaveText(brief('selfsustaining'));
  await expect(page.locator('.ladder-reading')).toContainText('not a result against the hypothesis');

  // the explorer continues with the same definition
  await page.locator('.ladder-go a', { hasText: 'Set further requirements' }).click();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'explore');
  await expect(page.locator('input[name="success"][value="selfsustaining"]')).toBeChecked();
  await expect(page.locator('#ex-number')).toHaveText('0');

  await openApp(page, '#view=overview&tested=tested');
  await choose(page, 'success', 'unsupplied');
  await expect(numbers.first()).toHaveText('2');
  await expect(page.locator('#status')).toContainText('2 of 48 evidence records');
  await expect(page.locator('.ladder')).toContainText('Explore keeps your other requirements');
  await page.locator('.ladder-go a').first().click();
  await expect(page.locator('#ex-number')).toHaveText('0');
  await expect(page.locator('input[name="tested"][value="tested"]')).toBeChecked();
});

test('the three differences lead to the states they describe', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.highlight')).toHaveCount(data.highlights.length);
  for (const [index, item] of data.highlights.entries()) {
    // Finish this visit before a fresh document cancels the outstanding requests.
    await finishVisit(page);
    await openApp(page);
    const card = page.locator('.highlight').nth(index);
    await expect(card.locator('h3')).toHaveText(shown(item.title));
    await card.locator('a').click();
    const state = await stateInAddress(page);
    for (const [name, value] of Object.entries(item.view)) expect(state[name] ?? (name === 'figure' ? 'pools' : undefined), `${item.id}: ${name}`).toBe(value);
    await expect(page.locator('#view')).toHaveAttribute('data-view', item.view.view);
  }
});

test('the scope note says that the hypothesis compares species and links to an example', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.scope-note')).toContainText(shown(data.hypothesis.scope.title));
  await page.locator('.scope-note a').click();
  await expect(page.locator('#model-simpson')).toBeVisible();
  expect(await stateInAddress(page)).toMatchObject({ view: 'compare', part: 'Q', model: 'simpson' });
});

for (const [width, height] of [[1280, 720], [1366, 768], [1440, 900], [1920, 1080]]) {
  test(`first screen at ${width}×${height}: hypothesis, insight, interaction and all three studies without scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page);
    const bottomOf = async (selector) => {
      const boxes = await page.locator(selector).evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().bottom));
      return Math.max(...boxes);
    };
    for (const selector of ['#view-h', '.lead', '.insight', '#ladder-h', '.ladder .option', '.ladder-number', '.ladder-reading', '.overview-legend', '.study-col h2', '.study-col .study-system', '.study-col .strip']) {
      expect(await bottomOf(selector), `${selector} ends above the fold`).toBeLessThanOrEqual(height);
    }
    // the studies stand side by side
    const tops = await page.locator('.study-col').evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    // at least the first line that says how each study measured arrivals is on the first screen as well
    const facts = await page.locator('.study-col .study-facts dt').evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().bottom));
    expect(Math.min(...facts)).toBeLessThanOrEqual(height);
    const firstLines = await page.locator('.study-col .study-facts > div:first-child dd').evaluateAll((cells) =>
      cells.map((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return range.getClientRects()[0].bottom;
      }));
    expect(firstLines).toHaveLength(3);
    expect(Math.max(...firstLines)).toBeLessThanOrEqual(height);
  });
}

test('the skip link moves to the content without changing the address', async ({ page }) => {
  await openApp(page, '#view=explore&tested=tested');
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  expect(await stateInAddress(page)).toEqual({ view: 'explore', tested: 'tested' });
});

test('the footer names the material and the licences, and its local links work', async ({ page, request, baseURL }) => {
  await openApp(page);
  const footer = page.locator('.colophon');
  await expect(footer).toContainText(`${TOTAL.prediction} predictions`);
  await expect(footer).toContainText(`${TOTAL.finding} evidence records`);
  await expect(footer).toContainText('MIT License');
  await expect(footer).toContainText('CC BY 4.0');
  const links = await footer.locator('a:not([hidden])').evaluateAll((all) => all.map((link) => link.getAttribute('href')));
  for (const href of links.filter((link) => !/^https?:/.test(link) && link !== '#')) {
    expect((await request.get(new URL(href, baseURL).href)).status(), href).toBe(200);
  }
});

test('the two last-survey records open at the evidence and return focus to the same control', async ({ page }) => {
  await openApp(page);
  const links = page.locator('#ladder-result [data-record]');
  await expect(links).toHaveCount(0);
  await choose(page, 'success', 'unsupplied');
  await expect(links).toHaveCount(2);
  for (const id of ['A-E2.3', 'A-E9.1']) {
    const link = page.locator(`#ladder-result [data-record="${id}"]`);
    if (id === 'A-E2.3') await link.press('Enter');
    else await link.click();
    const target = page.locator(`[id="finding-${id}"].is-target`);
    await expect(target).toBeFocused();
    await expect(target).toBeInViewport();
    expect((await stateInAddress(page)).result).toBe(id);
    await page.keyboard.press('Escape');
    await expect(link).toBeFocused();
    await expect.poll(async () => (await stateInAddress(page)).test).toBeUndefined();
  }
  await choose(page, 'success', 'selfsustaining');
  await expect(links).toHaveCount(0);
});

test('direct links follow the joint filters and never imply that the overview applied hidden filters', async ({ page }) => {
  await openApp(page, '#view=explore&success=unsupplied');
  const links = page.locator('#ex-summary [data-record]');
  await expect(links).toHaveCount(2);
  await choose(page, 'identification', 'separable');
  await expect(links).toHaveCount(1);
  await expect(links).toHaveAttribute('data-record', 'A-E2.3');
  await choose(page, 'tested', 'tested');
  await expect(links).toHaveCount(0);
  await openApp(page, '#view=overview&success=unsupplied&identification=separable');
  await expect(page.locator('#ladder-result .ladder-number[data-unit="finding"] strong')).toHaveText('2');
  await expect(page.locator('#ladder-result [data-record]')).toHaveCount(0);
});

test('a missing flood comparison counts as a record but cannot supply statistical support', async ({ page }) => {
  const groups = { test: [], model: [], descriptive: [], none: [] };
  for (const prediction of data.predictions) {
    for (const row of prediction.findings) groups[row.classification.test.value].push(row.id);
  }
  expect(groups.none).toEqual(['A-E8.1']);
  expect([groups.test.length, groups.model.length, groups.descriptive.length]).toEqual([25, 12, 10]);
  await openApp(page);
  await expect(page.locator('#ladder-result')).toContainText('47 records describe comparisons');
  await openApp(page, '#view=explore&result=A-E8.1');
  const gap = page.locator('[id="finding-A-E8.1"].is-target');
  await expect(gap).toBeFocused();
  await expect(gap).toContainText('No comparison by what pools had received');
});

test('the overview keeps both shortcuts and Explore explains both comparisons without opening a record', async ({ page }) => {
  await openApp(page);
  const notes = page.locator('#ex-summary [data-explanation]');
  await expect(notes).toHaveCount(0);
  await choose(page, 'success', 'unsupplied');
  await expect(page.locator('#ladder-result [data-explanation]')).toHaveCount(0);
  await expect(page.locator('#ladder-result')).not.toContainText('Both results fit the hypothesis');
  await expect(page.locator('#ladder-result [data-record]')).toHaveCount(2);
  await expect(page.locator('.study-evidence strong')).toHaveCount(STUDY_IDS.length);
  await page.getByRole('link', { name: 'Explore both results' }).click();
  await expect(page.locator('.selection-conclusion')).toContainText('Both results fit the hypothesis');
  await expect(page.locator('.selection-conclusion')).toContainText('no statistical test');
  await expect(notes).toHaveCount(2);
  const size = page.locator('#ex-summary [data-explanation="A-E2.3"]');
  const extra = page.locator('#ex-summary [data-explanation="A-E9.1"]');
  await expect(size).toContainText('slightly more common');
  await expect(extra).toContainText('much more common');
  await expect(extra).toContainText('after the flood');
  await expect(extra).toContainText('timing');
  for (const note of [size, extra]) {
    const id = await note.getAttribute('data-explanation');
    await expect(note.locator('p')).toBeVisible();
    await expect(note.getByRole('button', { name: /View counts and explanation for/i })).toHaveAttribute('data-record', id);
  }
  await expect(page.locator('#detail[open]')).toHaveCount(0);
  await choose(page, 'success', 'selfsustaining');
  await expect(notes).toHaveCount(0);
  await choose(page, 'success', 'any');
  await page.locator('#nav a[data-view=overview]').click();
  await expect(page.locator('.study-evidence strong')).toHaveCount(0);
});

test('outdated explanations do not describe a different set of findings', async ({ page }) => {
  const alternate = structuredClone(data);
  const reading = alternate.readings.find((item) => item.id === 'unsupplied');
  reading.overviewItems[0].record = 'A-E2.1';
  await page.route('**/data/evidence.json', (route) => route.fulfill({ json: alternate }));
  await openApp(page, '#success=unsupplied');
  const box = page.locator('#ladder-result');
  await expect(box.locator('[data-explanation]')).toHaveCount(0);
  await expect(box).not.toContainText(reading.brief);
  await expect(box.locator('[data-record]')).toHaveCount(2);
  await page.locator('#nav a[data-view=explore]').click();
  await expect(page.locator('#ex-summary .selection-explanation')).toHaveCount(0);
  await expect(page.locator('#ex-summary [data-record]')).toHaveCount(2);
  await page.locator('#nav a[data-view=overview]').click();
  await expect(box.locator('[data-record="A-E2.3"]')).toBeVisible();
});

test('the opening questions precede the choice and its two comparisons refer to one experiment', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.ladder input:checked')).toHaveValue('any');
  await expect(page.locator('.first-step')).toContainText('Compare');
  const questions = page.locator('.opening-question:visible');
  await expect(questions).toHaveCount(3);
  for (const [i, term] of ['water flea', 'ponds', 'plant'].entries()) {
    await expect(questions.nth(i)).toContainText(term);
  }
  await expect(page.locator('.study-context')).toHaveCount(0);
  await choose(page, 'success', 'unsupplied');
  await expect(page.locator('#ladder-result .study-context')).toHaveCount(0);
  await page.locator('#nav a[data-view=explore]').click();
  const box = page.locator('#ex-summary .selection-explanation');
  const setup = box.locator('.study-context');
  await expect(setup).toHaveAttribute('data-study', 'armstrong2027');
  for (const term of ['same pools', '90 rock pools', 'water plant', 'flood', 'third addition', 'Four weeks after the last addition']) {
    await expect(setup).toContainText(term);
  }
  await expect(box.locator('[data-explanation="A-E2.3"]')).toContainText('16 pieces');
  await expect(box.locator('[data-explanation="A-E9.1"]')).toContainText('one or two');
  const order = await box.evaluate((element) => ['.study-context', '.selection-notes', '.selection-conclusion']
    .map((selector) => [...element.children].indexOf(element.querySelector(selector))));
  expect(order).toEqual([0, 1, 2]);
  await expect(page.locator('#ex-summary .ex-count')).toContainText('2 of 48');
  await choose(page, 'success', 'selfsustaining');
  await expect(setup).toHaveCount(0);
  await choose(page, 'success', 'any');
  await expect(setup).toHaveCount(0);
  await page.locator('#nav a[data-view=overview]').click();
  await page.locator('.ladder-go a').last().click();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'compare');
  expect((await stateInAddress(page)).lens).toBe('success');
});

test('a missing experiment description cannot leave the two interpretations on their own', async ({ page }) => {
  const alternate = structuredClone(data);
  const reading = alternate.readings.find((item) => item.id === 'unsupplied');
  delete reading.overviewContext;
  await page.route('**/data/evidence.json', (route) => route.fulfill({ json: alternate }));
  await openApp(page, '#success=unsupplied');
  const box = page.locator('#ladder-result');
  await expect(box.locator('.study-context, [data-explanation]')).toHaveCount(0);
  await expect(box).not.toContainText(reading.brief);
  await expect(box.locator('[data-record]')).toHaveCount(2);
  await page.locator('#nav a[data-view=explore]').click();
  await expect(page.locator('#ex-summary .selection-explanation')).toHaveCount(0);
  await expect(page.locator('#ex-summary [data-record]')).toHaveCount(2);
  await page.locator('#nav a[data-view=overview]').click();
});

test('the overview never attaches a different study to the right records', async ({ page }) => {
  const alternate = structuredClone(data);
  const reading = alternate.readings.find((item) => item.id === 'unsupplied');
  reading.overviewContext.study = 'drake2005';
  await page.route('**/data/evidence.json', (route) => route.fulfill({ json: alternate }));
  await openApp(page, '#success=unsupplied');
  const box = page.locator('#ladder-result');
  await expect(box.locator('.study-context, [data-explanation]')).toHaveCount(0);
  await expect(box).not.toContainText(reading.brief);
  await expect(box.locator('[data-record]')).toHaveCount(2);
  await page.locator('#nav a[data-view=explore]').click();
  await expect(page.locator('#ex-summary .selection-explanation')).toHaveCount(0);
  await expect(page.locator('#ex-summary [data-record]')).toHaveCount(2);
  await page.locator('#nav a[data-view=overview]').click();
});
test('the overview wraps names, counts, links and explanations at twice the text size', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => document.fonts.ready);
    for (const choice of ['any', 'unsupplied', 'selfsustaining']) {
      await choose(page, 'success', choice);
      const issues = await page.evaluate(() => {
        const bad = [];
        if (document.documentElement.scrollWidth > innerWidth) bad.push('page');
        for (const el of document.querySelectorAll('.study-facts dd, .study-tools > *, .study-evidence p, .ladder-number, .hero-studies button, .colophon .button')) {
          if (!el.getClientRects().length) continue;
          const rect = el.getBoundingClientRect();
          if (rect.left < -1 || rect.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1) bad.push(el.className || el.tagName);
        }
        return bad;
      });
      expect(issues, width + ' ' + choice).toEqual([]);
      if (width === 320 && choice === 'any') {
        for (const button of await page.locator('.study-toggle').all()) await button.click();
        await expect(page.locator('.study-evidence:visible')).toHaveCount(3);
      }
    }
  }
});

test('the title of the tab names the current view', async ({ page }) => {
  const site = 'What counts as a successful invasion?';
  const titles = {
    overview: `${site} Three freshwater tests of the propagule pressure hypothesis`,
    explore: `Explore the evidence · ${site}`,
    compare: `Compare side by side · ${site}`,
    numbers: `The numbers behind the results · ${site}`,
    method: `Method and sources · ${site}`,
  };
  expect(Object.keys(titles).sort()).toEqual([...VIEWS].sort());
  await openApp(page);
  for (const view of [...VIEWS].reverse()) {
    await page.locator(`#nav a[data-view="${view}"]`).click();
    await expect(page.locator('#view')).toHaveAttribute('data-view', view);
    await expect(page).toHaveTitle(titles[view]);
  }
});

test('the button to the legal notice reads as one run of text, with a space on both sides of its dot', async ({ page }) => {
  const layout = () => page.evaluate(() => {
    const link = document.querySelector('#legal-notice');
    const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
    const marks = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (let index = 0; index < node.data.length; index += 1) {
        if (/\s/.test(node.data[index])) continue;
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        const box = range.getBoundingClientRect();
        marks.push({ mark: node.data[index], left: box.left, right: box.right, top: box.top });
      }
    }
    const dot = marks.findIndex((entry) => entry.mark === '·');
    return {
      text: link.textContent,
      before: marks[dot].left - marks[dot - 1].right,
      after: marks[dot + 1].left - marks[dot].right,
      // in a run of text no character sits on an earlier line than the character before it
      climbs: marks.filter((entry, index) => index > 0 && entry.top < marks[index - 1].top - 2).length,
    };
  });
  await openApp(page);
  await page.locator('#legal-notice').scrollIntoViewIfNeeded();
  const wide = await layout();
  expect(wide.text).toBe('Impressum & Datenschutz · Legal notice and privacy');
  expect(wide.climbs).toBe(0);
  expect(wide.before).toBeGreaterThan(2);
  expect(Math.abs(wide.before - wide.after)).toBeLessThan(1.5);
  // on a phone the label wraps; it still reads in order
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#legal-notice').scrollIntoViewIfNeeded();
  expect((await layout()).climbs).toBe(0);
});
