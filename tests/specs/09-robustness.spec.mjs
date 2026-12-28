// What happens when something is missing or wrong: files, addresses, colours, markup in the data. And what the page never does.
import { readFileSync, existsSync } from 'node:fs';
import {
  test, expect, openApp, finishVisit, data, studies, outcomes, VIEWS, TOTAL, expected, choose, chip, sheet, stateInAddress,
} from './helpers.mjs';

const provoked = (description) => ({ annotation: { type: 'provokes-errors', description } });

// ---------------------------------------------------------------------------
// Missing or damaged files
// ---------------------------------------------------------------------------

test('a missing evidence file gives a plain explanation instead of an empty page', provoked('the data file is withheld on purpose'), async ({ page }) => {
  await page.route('**/data/evidence.json', (route) => route.fulfill({ status: 404, body: 'Not found' }));
  await page.goto('./');
  const notice = page.getByRole('alert');
  await expect(notice).toContainText('The evidence file could not be loaded');
  await expect(notice).toContainText('data/evidence.json');
  await expect(notice).toContainText('404');
  await expect(page.locator('#app')).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.locator('.colophon a').first()).toBeVisible();             // the files behind the page stay reachable
});

test('a damaged evidence file gives the same explanation', provoked('the data file is cut off on purpose'), async ({ page }) => {
  await page.route('**/data/evidence.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"schema": "hoce-evidence/4.0", "studies": [' }));
  await page.goto('./');
  await expect(page.getByRole('alert')).toContainText('The evidence file could not be loaded');
});

test('an unreachable server gives the same explanation', provoked('the request is aborted on purpose'), async ({ page }) => {
  await page.route('**/data/evidence.json', (route) => route.abort());
  await page.goto('./');
  await expect(page.getByRole('alert')).toContainText('The evidence file could not be loaded');
});

for (const file of ['dom.js', 'store.js', 'rules.js', 'parts.js', 'charts.js', 'views.js', 'figures.js', 'reference.js']) {
  test(`a missing script file (${file}) is reported instead of an endless loading note`, provoked('a script file is withheld on purpose'), async ({ page }) => {
    await page.route(`**/assets/js/${file}`, (route) => route.fulfill({ status: 404, body: 'Not found' }));
    await page.goto('./');
    await expect(page.locator('#loading')).toContainText('one of its script files did not load');
    await expect(page.locator('#app')).not.toHaveAttribute('aria-busy', 'true');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.lead')).toContainText('propagule pressure hypothesis');      // the first screen still says what the page is about
  });
}

test('missing optional files (typeface, icon) do not break the page', provoked('fonts and icon are withheld on purpose'), async ({ page }) => {
  await page.route(/\.(woff2|svg)$/, (route) => route.fulfill({ status: 404, body: '' }));
  await openApp(page, '#view=explore');
  await expect(page.locator('.chip').first()).toBeVisible();
});

// The explorer itself needs one data file. Every further file serves one part of the page; without it that part says so and the rest works.
const EXTRAS = [
  { file: 'assets/js/deeper.js', at: '#view=numbers&figure=design&more=kendall', says: 'This part could not be loaded', within: '#deep-kendall' },
  { file: 'data/deeper.json', at: '#view=numbers&figure=design&more=kendall', says: 'This part could not be loaded', within: '#deep-kendall' },
  { file: 'data/conclusions.json', at: '#view=compare&part=Q', says: 'The examples could not be loaded', within: '#view' },
  { file: 'assets/js/lenses.js', at: '#view=compare&part=Q', says: 'The examples could not be loaded', within: '#view' },
  { file: 'assets/js/conclude.js', at: '#view=compare&part=Q', says: 'The examples could not be loaded', within: '#view' },
  { file: 'data/conclusions.json', at: '#view=numbers&figure=cover', says: 'This figure could not be loaded', within: '#view' },
  { file: 'data/hi_knowledge_counts.json', at: '#view=method&section=base', says: 'The counts could not be loaded', within: '#sec-base' },
  { file: 'data/trace.json', at: '#view=explore&result=A-E9.1', says: 'could not be loaded. Everything else on this page works without it.', within: '#detail' },
  { file: 'assets/js/review.js', at: '#view=method&section=review', says: 'The review mode could not be loaded', within: '#sec-review', click: '#review-start' },
  { file: 'assets/js/agreement.js', at: '#view=method&section=review', says: 'The review mode could not be loaded', within: '#sec-review', click: '#review-start' },
  { file: 'data/review_priorities.json', at: '#view=method&section=review', says: 'could not be loaded; results are shown in the order of the data file', within: '#sec-review', click: '#review-start' },
];

for (const extra of EXTRAS) {
  test(`without ${extra.file} (${extra.at}): that part says so, and the explorer works`, provoked('a further file is withheld on purpose'), async ({ page }) => {
    await page.route(`**/${extra.file}`, (route) => route.fulfill({ status: 404, body: 'Not found' }));
    await openApp(page, extra.at);
    if (extra.click) await page.locator(extra.click).click();
    await expect(page.locator(extra.within)).toContainText(extra.says);
    if (extra.within === '#detail') await page.keyboard.press('Escape');
    // the core: requirements, counts and details are all still there
    await page.locator('#nav a[data-view="explore"]').click();
    await choose(page, 'tested', 'tested');
    await expect(page.locator('#ex-number')).toHaveText(String(expected({ tested: 'tested' }).units.finding));
    await chip(page, 'D-E1').click();
    await expect(sheet(page).locator('.finding')).toHaveCount(data.predictions.find((prediction) => prediction.id === 'D-E1').findings.length);
    await page.keyboard.press('Escape');
    for (const view of VIEWS) {
      await page.locator(`#nav a[data-view="${view}"]`).click();
      await expect(page.locator('#view')).toHaveAttribute('data-view', view);
      await expect(page.locator('#view-h')).toBeVisible();
    }
  });
}

test('the review mode without its priority list still lets every result be rated', provoked('a further file is withheld on purpose'), async ({ page }) => {
  await page.route('**/data/review_priorities.json', (route) => route.fulfill({ status: 404, body: 'Not found' }));
  await openApp(page, '#view=method&section=review');
  await page.locator('#review-start').click();
  await page.locator('#review-next').click();
  await expect(page.locator('.review-item')).toHaveAttribute('data-finding', data.predictions[0].findings[0].id);
});

test('where the browser refuses to store anything, the review mode still works and says nothing is kept', async ({ page }) => {
  await page.addInitScript(() => {
    const refuse = () => { throw new DOMException('refused', 'SecurityError'); };
    Object.defineProperty(window, 'localStorage', { get: refuse });
  });
  await openApp(page, '#view=method&section=review');
  await page.locator('#review-start').click();
  await page.locator('#review-next').click();
  for (const group of await page.locator('.review-property').all()) await group.locator('input[value="unsure"]').check({ force: true });
  await page.locator('#review-rate').click();
  await expect(page.locator('#review-reveal')).toBeVisible();
});

// ---------------------------------------------------------------------------
// Reading without colour, without the stylesheet
// ---------------------------------------------------------------------------

test('an outcome is a shape and a word, never a colour', async ({ page }) => {
  await openApp(page);
  const marks = await page.locator('.legend li:has(.outcome-icon)').evaluateAll((items) => items.map((item) => {
    const icon = item.querySelector('svg');
    const shape = icon.firstElementChild;
    const style = window.getComputedStyle(icon);
    return {
      word: item.textContent.trim(), filled: style.fill !== 'none',
      geometry: `${shape.tagName}:${shape.getAttribute('d') ?? shape.getAttribute('r')}`,
      ink: style.fill !== 'none' ? style.fill : style.stroke,
    };
  }));
  expect(marks.slice(0, 6).map((mark) => mark.word)).toEqual(data.outcomes.map((outcome) => outcome.label));
  expect(marks).toHaveLength(7);                                                   // six outcomes and the dot for ‘left out’
  expect(new Set(marks.map((mark) => `${mark.geometry}|${mark.filled}`)).size).toBe(7);
  expect(new Set(marks.slice(0, 6).map((mark) => mark.ink)).size).toBe(1);         // all six in the same ink
  // filled means that a reported test backs the result; up is for the hypothesis, down against it
  const filled = Object.fromEntries(marks.slice(0, 6).map((mark, index) => [data.outcomes[index].id, mark.filled]));
  expect(filled).toEqual({ supports: true, inline: false, unclear: false, counter: false, contradicts: true, none: false });
});

test('a study is a letter as well as a colour', async ({ page }) => {
  await openApp(page);
  for (const study of data.studies) await expect(page.locator(`.study-col[data-study="${study.id}"] .badge`).first()).toHaveText(study.letter);
  expect(new Set(data.studies.map((study) => study.letter)).size).toBe(data.studies.length);
  // every prediction carries the letter of its study in its number
  for (const prediction of data.predictions) expect(prediction.id.startsWith(`${studies[prediction.study].letter}-`)).toBe(true);
});

test('the page still reads in forced colours', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openApp(page, '#view=explore&tested=tested');
  const left = data.predictions.find((prediction) => !expected({ tested: 'tested' }).keptPredictions.includes(prediction.id));
  await expect(chip(page, left.id)).toBeVisible();
  expect(await chip(page, left.id).evaluate((button) => window.getComputedStyle(button).borderTopStyle)).toBe('dashed');
  // the chosen option is marked by more than a background colour
  const outline = await page.locator('#view input[name="tested"]:checked').evaluate((input) => window.getComputedStyle(input.closest('label')).outlineStyle);
  expect(outline).not.toBe('none');
});

test('the page still reads without its stylesheet', provoked('the stylesheet is withheld on purpose'), async ({ page }) => {
  await page.route('**/assets/css/styles.css', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await openApp(page, '#view=explore');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Explore the evidence');
  await expect(page.locator('#ex-number')).toHaveText(String(TOTAL.finding));
  await chip(page, 'K-E1').click();
  await expect(sheet(page).locator('#detail-h')).toBeVisible();
});

test('print: the controls are left out, the content stays', async ({ page }) => {
  await openApp(page, '#view=explore&tested=tested');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.top')).toBeHidden();
  await expect(page.locator('#ex-number')).toBeVisible();
  await expect(page.locator('.chip').first()).toBeVisible();
});

// ---------------------------------------------------------------------------
// What the page never does
// ---------------------------------------------------------------------------

test('nothing is stored in the browser and nothing is requested from another host', async ({ page }) => {
  await openApp(page, '#view=explore');
  await choose(page, 'tested', 'tested');
  await chip(page, 'A-E9').click();
  await page.keyboard.press('Escape');
  for (const view of VIEWS) await page.locator(`#nav a[data-view="${view}"]`).click();
  await page.locator('#review-start').click();                                     // opening the review mode stores nothing either
  await page.locator('#review').waitFor();
  const stored = await page.evaluate(() => ({ local: window.localStorage.length, session: window.sessionStorage.length, cookies: document.cookie }));
  expect(stored).toEqual({ local: 0, session: 0, cookies: '' });
  // requests to other hosts would have failed the test through the fixture in helpers.mjs
});

test('external links open in a new tab without handing over the opener', async ({ page }) => {
  await openApp(page, '#view=method');
  await page.locator('#base-matrix').waitFor();
  const links = await page.locator('a[href^="http"]').evaluateAll((all) => all.map((link) => ({ href: link.href, target: link.target, rel: link.rel })));
  expect(links.length).toBeGreaterThan(10);
  for (const link of links.filter((entry) => entry.target === '_blank')) expect(link.rel, link.href).toContain('noopener');
  for (const link of links) expect(link.href).toMatch(/^https:\/\//);
});

test('text from the evidence file is shown as text, never run as markup', provoked('markup is put into the data on purpose'), async ({ page }) => {
  await page.route('**/data/evidence.json', async (route) => {
    const response = await route.fetch();
    const evidence = await response.json();
    evidence.studies[0].kicker = '<img src=x onerror="window.injected = true"><b>bold</b>';
    evidence.predictions[0].short = '<script>window.injected = true</script>rate';
    evidence.predictions[0].findings[0].result = '<img src=x onerror="window.injected = true">result';
    evidence.statements[0].text = '<svg onload="window.injected = true"></svg>text';
    await route.fulfill({ response, json: evidence });
  });
  await openApp(page);
  await expect(page.locator('.study-col').first()).toContainText('<img src=x onerror="window.injected = true"><b>bold</b>');
  await page.locator('#nav a[data-view="explore"]').click();
  await expect(chip(page, data.predictions[0].id)).toContainText('<script>');
  await chip(page, data.predictions[0].id).click();
  await expect(sheet(page).locator('.finding').first()).toContainText('<img src=x onerror=');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await stateInAddress(page)).test).toBeUndefined();      // closing takes back a step of the history; wait until that has happened
  await page.evaluate(() => { window.location.hash = 'view=compare&part=H'; });
  await expect(page.locator(`#statement-${data.statements[0].id}`)).toContainText('<svg onload=');
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
});

test('text from an address is never put into the page as markup', async ({ page }) => {
  const attempt = encodeURIComponent('<img src=x onerror="window.injected = true">');
  await openApp(page, `#view=explore&test=${attempt}&result=${attempt}&model=${attempt}&with=${attempt}&section=${attempt}&pin=${attempt}`);
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'explore');
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
  expect(await page.evaluate(() => window.location.hash)).toBe('#view=explore');
  await page.evaluate((text) => { window.location.hash = `view=compare&part=Q&model=turions&with=x:${text}`; }, attempt);
  await page.locator('#model-turions').waitFor();
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
});

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

test('the repository link appears only where its address can be derived', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('#repo-line')).toBeHidden();                           // served from 127.0.0.1: nothing is invented
});

const hosted = 'https://some-account.github.io/some-repository/';      // an address of the form GitHub Pages uses; never contacted
test('served from GitHub Pages, the page links to its repository and opens documents and code there',
  { annotation: { type: 'stand-in-address', description: hosted } }, async ({ page, baseURL }) => {
    // The application is answered from the local server under that address.
    // Nothing is requested from the network: every other address is refused.
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (!url.startsWith(hosted)) return route.abort();
      return route.fulfill({ response: await page.request.fetch(url.replace(hosted, baseURL)) });
    });
    await page.goto(`${hosted}#view=method`);
    await page.locator('#app:not([aria-busy])').waitFor();
    await expect(page.locator('#repo-line')).toBeVisible();
    await expect(page.locator('#repo-link')).toHaveAttribute('href', 'https://github.com/some-account/some-repository');
    // Markdown documents and code are read on GitHub, where they are rendered; data files stay on the page's own host
    const onGitHub = await page.locator('#view a[href^="https://github.com/some-account/some-repository/blob/HEAD/"]').evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute('href').split('/blob/HEAD/')[1]))]);
    for (const path of ['docs/data-model.md', 'docs/statistical-audit.md', 'docs/reproduce.md', 'docs/testing.md']) expect(onGitHub).toContain(path);
    for (const path of onGitHub) expect(existsSync(new URL(`../../${path.split('#')[0]}`, import.meta.url)), path).toBe(true);
    await expect(page.locator('#sec-files a[href="data/evidence.json"]').first()).toBeVisible();
    // an evidence record leads to the lines of code that classify it
    await page.goto(`${hosted}#view=explore&result=D-E2.2`);
    // The trace loads separately. Check the requested row before taking a snapshot of all links.
    const traceRow = sheet(page).locator('#trace-table [data-finding="D-E2.2"]');
    await expect(traceRow.locator('a[href$="/scripts/build_trace.py"]')).toHaveCount(1);
    await expect(traceRow.locator('a[href*="/assets/js/rules.js#L"]').first()).toBeAttached();
    const lines = await sheet(page).locator('#trace-table a[href*="/blob/HEAD/"]').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(lines.length).toBeGreaterThan(4);
    for (const href of lines.filter((entry) => /\.(js|py)#/.test(entry))) expect(href).toMatch(/#L\d+$/);
    // The trace can finish before the other data requests. Keep the local
    // responses alive until the browser has received all four files and fonts.
    await finishVisit(page);
    await page.evaluate(() => document.fonts.ready);
  });

test('a reload keeps the view, the requirements, the comparison and an open sheet', async ({ page }) => {
  await openApp(page, '#view=explore');
  await choose(page, 'pressure', 'controlled');
  await page.locator('#pin').click();
  await choose(page, 'tested', 'tested');
  await choose(page, 'by', 'pressure');
  await chip(page, 'A-E4').click();
  const before = await stateInAddress(page);
  await finishVisit(page);
  await page.reload();
  await page.locator('#view-h').waitFor();
  expect(await stateInAddress(page)).toEqual(before);
  await expect(page.locator('#view input[name="pressure"][value="controlled"]')).toBeChecked();
  await expect(page.locator('#view input[name="tested"][value="tested"]')).toBeChecked();
  await expect(page.locator('#matrix')).toHaveAttribute('data-by', 'pressure');
  await expect(page.locator('#ex-compare')).toBeVisible();
  await expect(sheet(page).locator('.sheet-head')).toHaveAttribute('data-test', 'A-E4');
});

test('the address never grows beyond the state: defaults are left out', async ({ page }) => {
  await openApp(page, '#view=explore');
  await choose(page, 'tested', 'tested');
  await choose(page, 'tested', 'any');
  expect(await page.evaluate(() => window.location.hash)).toBe('#view=explore');
  await page.locator('#nav a[data-view="overview"]').click();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'overview');
  expect(await page.evaluate(() => window.location.hash)).toBe('');
});

const INVALID = [
  ['#view=nowhere', {}],
  ['#view=explore&tested=maybe&pressure=&identification=separable', { view: 'explore', identification: 'separable' }],
  ['#view=explore&rule=none&reporting=everything&unit=pond&by=colour', { view: 'explore' }],
  ['#view=explore&pin=any.any.any', { view: 'explore' }],
  ['#view=explore&pin=any.any.any.any.open.nonsense', { view: 'explore' }],
  ['#view=explore&test=X-E99', { view: 'explore' }],
  ['#view=explore&result=A-E9.7', { view: 'explore' }],
  ['#view=explore&test=D-E1&result=A-E9.1', { view: 'explore', test: 'A-E9', result: 'A-E9.1' }],      // the result decides which prediction is open
  ['#view=numbers&figure=pie&pools=colour&pool=9999', { view: 'numbers' }],
  ['#view=numbers&pool=abc', { view: 'numbers' }],
  ['#view=compare&part=Z&lens=wide', { view: 'compare' }],
  ['#view=method&section=nowhere', { view: 'method' }],
  ['#unknown=1&view=method&another=two', { view: 'method' }],
  ['#view=explore&view=method', { view: 'explore' }],
  ['#%E0%A4%A', {}],
  ['#&&&===', {}],
  [`#view=explore&tested=${'x'.repeat(5000)}`, { view: 'explore' }],
];

for (const [hash, understood] of INVALID) {
  test(`an address the page does not understand is repaired, not obeyed: ${hash.slice(0, 70)}`, async ({ page }) => {
    await openApp(page, hash);
    expect(await stateInAddress(page)).toEqual(understood);
    await expect(page.locator('#view')).toHaveAttribute('data-view', understood.view ?? 'overview');
    await expect(page.locator('#view-h')).toBeVisible();
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
  });
}

test('the state of an example that the page does not understand is dropped from the address', async ({ page }) => {
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=nosuchmodel&with=x:99;assume:nothing');
  await page.locator('.lens .model').first().waitFor();
  const state = await stateInAddress(page);
  expect(state.model).toBeUndefined();
  expect(state.with).toBeUndefined();
  await openApp(page, '#view=compare&part=Q&lens=conclude&model=turions&with=x:99;assume:nothing;y:3');
  await page.locator('#model-turions').waitFor();
  expect((await stateInAddress(page)).with).toBeUndefined();
});

test('Back and Forward walk through the views and restore what was set in each', async ({ page }) => {
  await openApp(page);
  await page.locator('#nav a[data-view="explore"]').click();
  await choose(page, 'identification', 'separable');
  await page.locator('#nav a[data-view="numbers"]').click();
  await choose(page, 'figure', 'trees');
  await page.locator('#nav a[data-view="compare"]').click();
  await choose(page, 'part', 'X');
  await page.locator('#nav a[data-view="method"]').click();

  await page.goBack();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'compare');
  await expect(page.locator('#layer-table')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'numbers');
  await expect(page.locator('article.figure')).toHaveAttribute('data-figure', 'trees');
  await page.goBack();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'explore');
  await expect(page.locator('#view input[name="identification"][value="separable"]')).toBeChecked();
  await expect(page.locator('#ex-number')).toHaveText(String(expected({ identification: 'separable' }).units.finding));
  await page.goBack();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'overview');
  await page.goForward();
  await page.goForward();
  await expect(page.locator('#view')).toHaveAttribute('data-view', 'numbers');
  await expect(page.locator('article.figure')).toHaveAttribute('data-figure', 'trees');
  // what was set in the explorer is still set when the reader comes back by the navigation
  await page.locator('#nav a[data-view="explore"]').click();
  await expect(page.locator('#view input[name="identification"][value="separable"]')).toBeChecked();
});

test('an address typed into a page that is already open is followed', async ({ page }) => {
  await openApp(page, '#view=explore');
  await page.evaluate(() => { window.location.hash = 'view=numbers&figure=design'; });
  await expect(page.locator('article.figure')).toHaveAttribute('data-figure', 'design');
  await page.evaluate(() => { window.location.hash = 'view=explore&success=unsupplied&result=A-E2.3'; });
  await expect(sheet(page).locator('.finding.is-target')).toHaveAttribute('data-finding', 'A-E2.3');
  await expect(page.locator('#view input[name="success"][value="unsupplied"]')).toBeChecked();
});

// ---------------------------------------------------------------------------
// The links of the README lead to the states they promise
// ---------------------------------------------------------------------------

const PAGES = 'https://marcel-enge.github.io/propagule-pressure-explorer/';
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
const stateLinks = [...readme.matchAll(/\[([^\]]+)\]\((https:\/\/marcel-enge\.github\.io\/propagule-pressure-explorer\/(#[^)\s]*)?)\)/g)].map((match) => ({ text: match[1], hash: match[3] ?? '' }));

test('the README opens the application at particular states, and every such link is understood completely', async ({ page }) => {
  expect(readme.includes(PAGES), `the README names ${PAGES}`).toBe(true);
  const withState = stateLinks.filter((link) => link.hash);
  expect(withState.length).toBeGreaterThanOrEqual(6);
  for (const link of withState) {
    await openApp(page, link.hash);
    const asked = Object.fromEntries(new URLSearchParams(link.hash.slice(1)));
    expect(await stateInAddress(page), `${link.text}: ${link.hash}`).toEqual(asked);      // nothing was dropped or repaired
    await expect(page.locator('#view')).toHaveAttribute('data-view', asked.view ?? 'overview');
    if (asked.test) await expect(sheet(page).locator('.sheet-head')).toHaveAttribute('data-test', asked.test);
    if (asked.figure) await expect(page.locator('article.figure')).toHaveAttribute('data-figure', asked.figure);
    if (asked.section) await expect(page.locator(`#sec-${asked.section}-h`)).toBeInViewport();
    if (asked.model) await expect(page.locator('.lens .model').first()).toBeVisible();
  }
});

// Hold just the file used by the linked view until the other idle loads have
// completed. A request from the view and a preload must share one transfer.
for (const [name, hash, marker] of [
  ['conclusions', '#view=compare&part=Q&lens=conclude&model=detection', '#model-detection .statement-row'],
  ['hi_knowledge_counts', '#view=method&section=base', '#base-matrix'],
  ['trace', '#view=explore&result=A-E9.1', '#trace-table'],
]) {
  test(`a direct visit and the background load share ${name}.json`, async ({ page }) => {
    const path = `data/${name}.json`;
    const body = readFileSync(new URL(`../../${path}`, import.meta.url));
    let release, requests = 0;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route(`**/${path}`, async (route) => {
      requests++;
      await held;
      await route.fulfill({ contentType: 'application/json', body });
    });
    const others = ['conclusions', 'hi_knowledge_counts', 'trace'].filter((item) => item !== name);
    const background = Promise.all(others.map((item) => page.waitForResponse(`**/data/${item}.json`)));
    try {
      await openApp(page, hash);
      for (const response of await background) expect(response.ok()).toBe(true);
      await expect(page.locator(marker)).toHaveCount(0);
    } finally { release(); }
    await expect(page.locator(marker).first()).toBeAttached();
    await finishVisit(page);
    expect(requests).toBe(1);
  });
}

test('the opening screenshot leads to the same three outcome summaries as the main navigation', async ({ page }) => {
  const match = readme.match(/\[!\[([^\]]+)\]\((docs\/screenshots\/[^)]+\.png)\)\]\(([^)]+)\)/);
  expect(match, 'linked screenshot with alternative text').not.toBeNull();
  const [, alt, path, target] = match;
  expect(alt).toContain('outcomes');
  expect(path).toBe('docs/screenshots/07-compare-operationalization.png');
  expect(existsSync(new URL('../../' + path, import.meta.url))).toBe(true);
  expect(target).toBe(PAGES + '#view=compare&part=O');
  await openApp(page, new URL(target).hash);
  const summaries = page.locator('.measure-view .outcome-overview');
  await expect(summaries).toHaveCount(data.studies.length);
  const expectedText = await summaries.allTextContents();
  // Finish all background loads before requesting the document again.
  await finishVisit(page);
  await openApp(page, '');
  await page.getByRole('link', { name: 'Compare', exact: true }).click();
  await choose(page, 'part', 'O');
  await expect(page.locator('#part-h')).toHaveText('Operationalization');
  await expect(summaries).toHaveText(expectedText);
  expect(await stateInAddress(page)).toEqual({ view: 'compare', part: 'O' });
  await finishVisit(page);
});
