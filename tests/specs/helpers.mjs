/*
 * Shared helpers for the browser tests.
 *
 * Where the expected values come from
 *   data/evidence.json            what the page shows; a test that reads it checks that the page
 *                                 presents the file faithfully after every interaction
 *   data/combinations.json        what the Python implementation of the rules computes for every
 *                                 combination of settings; a test that reads it checks that the
 *                                 two implementations agree
 *   tests/domain/hand_cases.json  expectations set by hand from the papers; a test that reads it
 *                                 checks the content, not only the consistency
 */
import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
export const data = read('data/evidence.json');
export const stored = read('data/combinations.json');
export const hand = read('tests/domain/hand_cases.json');
export const conclusions = read('data/conclusions.json');
export const derived = read('data/conclusions_derived.json');
export const trace = read('data/trace.json');
export const counts = read('data/hi_knowledge_counts.json');
export const priorities = read('data/review_priorities.json');

export const byId = (list) => Object.fromEntries(list.map((item) => [item.id, item]));
export const studies = byId(data.studies);
export const predictions = byId(data.predictions);
export const statements = byId(data.statements);
export const variables = byId(data.variables);
export const documents = byId(data.documents);
export const outcomes = byId(data.outcomes);
export const dimensions = byId(data.dimensions);
export const findings = Object.fromEntries(data.predictions.flatMap((prediction) => prediction.findings.map((finding) => [finding.id, { finding, prediction }])));
export const figures = data.figures;
export const STUDY_IDS = data.studies.map((study) => study.id);
export const FINDING_IDS = stored.findings;
export const TOTAL = { finding: FINDING_IDS.length, prediction: data.predictions.length, hypothesis: data.studyHypotheses.length, study: data.studies.length };
export const VIEWS = ['overview', 'explore', 'compare', 'numbers', 'method'];
export const REQUIREMENTS = stored.requirements;
export const DEFAULT_CHOICE = { ...Object.fromEntries(data.requirements.map((requirement) => [requirement.id, requirement.default])),
  reporting: data.assessment.reporting.default, rule: data.assessment.rules.find((rule) => rule.default).id };
export const optionsOf = (name) => (name === 'rule' ? data.assessment.rules : name === 'reporting' ? data.assessment.reporting.options
  : data.requirements.find((requirement) => requirement.id === name).options).map((option) => option.id);

/** Text as the page shows it: the asterisks around scientific names become italics. */
export const shown = (text) => String(text).replace(/\*([^*]+)\*/g, '$1');

/** Every combination of requirements and readings (and, on request, rules). */
export function allChoices({ rules = false } = {}) {
  let list = [{}];
  for (const name of [...REQUIREMENTS, 'reporting', ...(rules ? ['rule'] : [])]) list = list.flatMap((partial) => optionsOf(name).map((id) => ({ ...partial, [name]: id })));
  return list.map((choice) => ({ ...DEFAULT_CHOICE, ...choice }));
}

/** What the Python implementation of the rules computes for a choice (missing settings take their defaults). */
export function expected(choice = {}) {
  const full = { ...DEFAULT_CHOICE, ...choice };
  const outcomeList = stored.outcomes[full.rule][full.reporting];
  const bits = stored.meets[REQUIREMENTS.map((name) => full[name]).join('|')];
  const kept = FINDING_IDS.filter((id, index) => bits[index] === '1');
  const outcomeOf = Object.fromEntries(FINDING_IDS.map((id, index) => [id, outcomeList[index]]));
  const keptPredictions = [...new Set(kept.map((id) => stored.predictionOf[id]))];
  const count = (ids, unit) => new Set(ids.map((id) => (unit === 'finding' ? id : unit === 'prediction' ? stored.predictionOf[id]
    : unit === 'hypothesis' ? predictions[stored.predictionOf[id]].hypothesis : predictions[stored.predictionOf[id]].study))).size;
  return {
    choice: full, kept, outcomeOf, keptPredictions,
    tally: Object.fromEntries(data.outcomes.map((outcome) => [outcome.id, kept.filter((id) => outcomeOf[id] === outcome.id).length])),
    units: Object.fromEntries(Object.keys(TOTAL).map((unit) => [unit, count(kept, unit)])),
    unitsByOutcome: Object.fromEntries(data.outcomes.map((outcome) => [outcome.id, Object.fromEntries(Object.keys(TOTAL).map((unit) => [unit, count(kept.filter((id) => outcomeOf[id] === outcome.id), unit)]))])),
  };
}

/** A state as it is written in the address: only what differs from the default. */
export function hashOf(state) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(state)) if (DEFAULT_CHOICE[name] !== value && value !== null && value !== undefined) params.set(name, value);
  return `#${params.toString()}`;
}

export const predictionsOf = (studyId) => data.predictions.filter((prediction) => prediction.study === studyId);
export const findingsOf = (studyId) => predictionsOf(studyId).flatMap((prediction) => prediction.findings);

/** '4 supports, 3 not clear' as the page words a tally. */
export function tallyWords(tally) {
  return data.outcomes.filter((outcome) => tally[outcome.id]).map((outcome) => `${tally[outcome.id]} ${outcome.label.toLowerCase()}`).join(', ');
}

/** The link the page must offer for a source location (files of the repository are linked relatively when served locally). */
export const refHref = (ref) => ref.url || (ref.anchor ? `${documents[ref.doc].url}#${ref.anchor}` : documents[ref.doc].url);

/** Pools with hydrilla and pools with a record, for a group of pools at one survey. */
export function poolCount(pools, surveyIndex) {
  const marks = pools.map((pool) => pool.present[surveyIndex]);
  return { yes: marks.filter((m) => m === '1').length, n: marks.filter((m) => m !== '-').length, missing: marks.filter((m) => m === '-').length };
}

export const test = base.extend({
  /*
   * Runs for every test: collects console errors and warnings, uncaught
   * exceptions, failed requests, error responses and requests to other hosts,
   * and fails the test if there were any. A test that provokes errors on
   * purpose carries the annotation "provokes-errors".
   */
  problems: [async ({ page, baseURL }, use, testInfo) => {
    const problems = [];
    const origin = new URL(baseURL).origin;
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type())) problems.push(`console ${message.type()}: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
    page.on('requestfailed', (request) => problems.push(`request failed: ${request.url()}`));
    page.on('response', (response) => {
      if (response.status() >= 400) problems.push(`HTTP ${response.status()}: ${response.url()}`);
    });
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('about:') && !url.startsWith('blob:')) problems.push(`external request: ${url}`);
    });
    await use(problems);
    // A test that serves the page under a stand-in address (see 09-robustness) names that address; requests to it never leave the machine.
    const standIn = testInfo.annotations.find((annotation) => annotation.type === 'stand-in-address')?.description;
    if (standIn) for (let i = problems.length - 1; i >= 0; i -= 1) if (problems[i].startsWith(`external request: ${standIn}`)) problems.splice(i, 1);
    if (!testInfo.annotations.some((annotation) => annotation.type === 'provokes-errors')) {
      expect(problems, 'console errors, failed requests or requests to other hosts').toEqual([]);
    }
  }, { auto: true }],
});

export { expect };

/** Open the application (optionally with a state in the address) and wait until the view is drawn. */
export async function openApp(page, hash = '') {
  await page.goto(`./${hash}`);
  await page.locator('#app:not([aria-busy])').waitFor();
  await page.locator('#view-h').waitFor();
}

/**
 * When a test opens the whole document again, finish the previous visit first.
 * Otherwise a navigation can cancel a successful background fetch in WebKit.
 * Check every expected response. The failed-request and console checks remain active.
 */
export async function finishVisit(page) {
  await page.locator('#app:not([aria-busy]) #view-h').waitFor();
  await page.waitForFunction(() => {
    const resources = performance.getEntriesByType('resource');
    return ['evidence', 'conclusions', 'trace', 'hi_knowledge_counts'].every((name) =>
      resources.some((resource) => resource.name.endsWith('/data/' + name + '.json') && resource.responseEnd > 0));
  });
}

/** Wait for the parts of a state that are loaded after the view is drawn (the optional deep-dives, the chart of an example). */
export async function settle(page, hash) {
  const more = new URLSearchParams(hash.replace(/^#/, '')).get('more');
  if (['kendall', 'ranking', 'biomass'].includes(more)) await page.locator(`#deep-${more}-body`).waitFor();
  if (more === 'all') await page.locator('#all-list').waitFor();
  if (hash.includes('model=interaction')) await page.locator('#model-additivity .add').waitFor();
}

/** Change the state through the address, as a link inside the page would. */
export async function setHash(page, hash) {
  await page.evaluate((value) => { window.location.hash = value; }, hash);
}

/** The state as written in the address bar, as an object. */
export async function stateInAddress(page) {
  // asked of the page itself: what the test runner knows of the address can lag behind a change made by script
  const hash = (await page.evaluate(() => window.location.hash)).replace(/^#/, '');
  return Object.fromEntries(new URLSearchParams(hash));
}

/** True if the document can be scrolled sideways (it never should). */
export async function scrollsSideways(page) {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
}

/** Open every collapsed part of the current view (and of the sheet, if it is open). */
export async function openAllDetails(page) {
  await page.evaluate(() => document.querySelectorAll('details').forEach((element) => { element.open = true; }));
}

/** The first button of a prediction in the explorer (a prediction with two causes stands in two rows when arranged by pressure). */
export const chip = (page, id) => page.locator(`.chip[data-test="${id}"]`).first();

/** Choose an option of a requirement, of the reading of inconsistent reports, or of any other choice drawn as radio buttons. */
export async function choose(page, name, value) {
  // the label is what a reader clicks; the click is refused if anything covers it, which a forced click on the input would not notice
  const input = `input[name="${name}"][value="${value}"]`;
  // the rule, the reading of inconsistent reports, the unit and the arrangement sit in a part of the explorer that is closed at first
  const folded = page.locator(`#view details.ex-advanced:not([open]):has(${input}) > summary`);
  if (await folded.count()) await folded.click();
  await page.locator(`#view label:has(${input})`).click();
  await expect(page.locator(`#view ${input}`)).toBeChecked();
}

export const sheet = (page) => page.locator('#detail');

/** What the explorer shows, read in one go: the number, the tally, and for every prediction whether it remains and through which shapes. */
export async function explorerState(page) {
  return page.evaluate(() => ({
    number: document.getElementById('ex-number').textContent,
    count: document.querySelector('.ex-count').textContent,
    tally: [...document.querySelectorAll('.ex-tally li:not(.ex-tally-out) strong')].map((element) => Number(element.textContent)),
    chips: Object.fromEntries([...document.querySelectorAll('.chip')].map((button) => [button.dataset.test, {
      kept: button.dataset.kept === 'true',
      shapes: [...button.querySelectorAll('.outcome-icon')].map((icon) => [...icon.classList].find((name) => name.startsWith('outcome-') && name !== 'outcome-icon').replace('outcome-', '')),
    }])),
    readings: [...document.querySelectorAll('#ex-reading [data-reading]')].map((element) => element.dataset.reading),
    near: [...document.querySelectorAll('#ex-near [data-goto]')].map((element) => element.dataset.goto),
  }));
}
