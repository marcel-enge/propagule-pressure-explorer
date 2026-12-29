/*
 * What counts as a successful invasion?
 * An interactive comparison of three freshwater tests of the propagule pressure hypothesis.
 *
 * Everything shown comes from the files in data/. The code only arranges it.
 * There are no dependencies and no build step.
 *
 *   dom.js        helpers for building elements
 *   store.js      the evidence file, look-up tables, the state and its mirror in the address bar
 *   rules.js      the decision rules and the requirements, evaluated from the evidence file
 *   conclude.js   the small models behind 'what can we conclude?', evaluated with exact fractions
 *   parts.js      shared building blocks (study badge, outcome mark, source locations, choices)
 *   charts.js     drawings (timelines, one mark per unit, the pools, estimates with intervals)
 *   views.js      overview, explorer, details of one prediction
 *   figures.js    the numbers behind the results
 *   reference.js  side by side, method and sources
 *   lenses.js     the three questions of the side-by-side view (loaded when first needed)
 *   review.js     the review mode (loaded when first needed)
 *   app.js        this file: start-up, the five views, the details sheet, updates
 */

import { h, replace, announce, focusOn } from './dom.js';
import { db, state, DEFAULT_STATE, VIEWS, index, readHash, writeHash, currentHash, selectionAddress, hrefFor, repoFileUrl, choice, choiceNames, loadExtra } from './store.js';
import { evaluate } from './rules.js';
import * as views from './views.js';
import * as figures from './figures.js';
import * as reference from './reference.js';

const RENDER = {
  overview: views.renderOverview,
  explore: views.renderExplore,
  compare: reference.renderCompare,
  numbers: figures.renderNumbers,
  method: reference.renderMethod,
};
const SITE = 'What counts as a successful invasion?';

let viewBox = null;        // holds the current view
document.getElementById('ai-use').href = repoFileUrl('README.md') + '#use-of-ai-tools';
let sheet = null;          // <dialog> with the details of one prediction
let sheetBody = null;
let headingObserver = null;
let opener = null;         // what had the focus when the details were opened, and for which prediction
let openerId = null;
let sheetPushed = false;   // opening the sheet added a step to the history, which closing takes back
let closedByCode = false;  // the sheet is being closed because the address says so, not by the reader
let pendingTarget = null;  // id of an element to scroll to once a part that loads later has arrived

// ---------------------------------------------------------------------------
// The frame: navigation, the box for the view, the sheet for details
// ---------------------------------------------------------------------------

function buildFrame(app) {
  replace(document.getElementById('nav'),
    h('ul', {}, VIEWS.map(([id, label]) =>
      h('li', {}, h('a', { href: `#view=${id}`, dataset: { view: id }, onclick: onViewLink }, label)))));
  document.querySelector('.brand').addEventListener('click', onViewLink);

  viewBox = h('div', { id: 'view', class: 'view' });
  sheetBody = h('div', { id: 'detail-body' });
  sheet = h('dialog', { id: 'detail', class: 'sheet', 'aria-labelledby': 'detail-h' }, sheetBody);
  replace(app, h('p', { id: 'status', class: 'visually-hidden', role: 'status', 'aria-live': 'polite' }), viewBox, sheet);
  app.removeAttribute('aria-busy');

  sheet.addEventListener('close', onSheetClosed);
  sheet.addEventListener('click', (event) => { if (event.target === sheet) sheet.close(); });   // a click beside the sheet closes it
}

function onViewLink(event) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;      // let the browser open a new tab or window
  event.preventDefault();
  go({ view: event.currentTarget.dataset.view });
}

/** Show the state: the view, the marked entry of the navigation, the title of the tab, the sheet. */
function render() {
  viewBox.dataset.view = state.view;
  RENDER[state.view](viewBox);

  for (const link of document.querySelectorAll('#nav a')) {
    if (link.dataset.view === state.view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
    link.href = hrefFor({ view: link.dataset.view, test: null, result: null });
  }
  const title = VIEWS.find(([id]) => id === state.view)[2];
  document.title = state.view === 'overview' ? `${SITE} Three freshwater tests of the propagule pressure hypothesis` : `${title} · ${SITE}`;

  syncSheet();
}

/** Open, redraw or close the sheet so that it shows what the state says. */
function syncSheet(previous = null) {
  if (state.test) {
    views.renderDetail(sheetBody);
    if (!sheet.open) sheet.showModal();
  } else if (sheet.open) {
    closedByCode = true;
    sheet.close();
    if (previous) returnFocus(previous.test, previous.result);
  }
}

/** The element that a link to this state points at inside the view, if any. */
function targetOfState() {
  if (state.view === 'method' && state.section) return `sec-${state.section}-h`;
  if (state.view === 'compare' && state.part === 'Q' && state.model) {
    // The address names the choice. Its worked example can have a different identifier.
    const question = db.data.questions.find((entry) => entry.lens === state.lens && entry.state === state.model);
    return `model-h-${question?.model ?? state.model}`;
  }
  return null;
}

/** Scroll to the place a link points at. Parts that load later call this again through actions.afterLoad. */
function settle() {
  const target = pendingTarget ? document.getElementById(pendingTarget) : null;
  if (target) focusOn(target);
}

// ---------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------

/** Use the same evidence selection for filter controls and browser navigation. */
function selectionSummary() {
  const selected = state.view === 'overview' ? views.overviewChoice() : choice();
  return views.summarySentence(evaluate(db.data, selected));
}

/** What a change means, in one sentence for screen-reader users. */
function describe(patch) {
  const names = Object.keys(patch);
  if (names.some((name) => choiceNames().includes(name))) return selectionSummary();
  if (names.includes('unit')) return `Counting ${db.data.units.levels.find((level) => level.id === state.unit).label.toLowerCase()}.`;
  if (names.includes('by')) return `Arranged by ${db.data.facets.lensQuestions[state.by].label}.`;
  if (names.includes('part')) return `Showing ${{ X: 'the differences', Q: 'three questions' }[state.part] ?? db.data.facets.partQuestions[state.part].name.toLowerCase()}.`;
  if (names.includes('figure')) return `Figure: ${document.getElementById('figure-h')?.textContent}.`;
  if (names.includes('pools')) return `Pools grouped by ${state.pools === 'number' ? 'number of introductions' : 'fragments per event'}.`;
  return '';
}

/** Change something inside the current view, redraw, and keep the keyboard focus on the control that was used. */
function setState(patch, message) {
  const active = document.activeElement;
  let marker = null;
  if (active?.name) marker = `input[name="${active.name}"][value="${active.value}"]`;
  else if (active?.id) marker = `#${active.id}`;
  else if (active?.dataset?.model) marker = `button[data-model="${active.dataset.model}"]`;
  else if (active?.dataset?.lens) marker = `button[data-lens="${active.dataset.lens}"]`;

  pendingTarget = null;
  Object.assign(state, patch);
  writeHash();
  render();
  if (marker) document.querySelector(marker)?.focus({ preventScroll: true });
  announce(message || describe(patch));
}

function resetChoice() {
  setState(Object.fromEntries(choiceNames().map((name) => [name, DEFAULT_STATE[name]])));
}

/** Go to another view (or to a particular state of one). The Back button returns. */
function go(patch, focusId = null) {
  Object.assign(state, { test: null, result: null, ...patch });
  writeHash({ push: true });
  render();
  // On a phone the filter form can fill two screens. Enter the selected results directly.
  const selected = state.view === 'explore' && window.matchMedia('(max-width: 62rem)').matches &&
    document.querySelector('#ex-summary .selection-notes');
  pendingTarget = focusId ?? targetOfState() ?? (selected ? 'ex-summary' : null);
  const target = pendingTarget ? document.getElementById(pendingTarget) : null;
  if (target) {
    focusOn(target);
  } else {
    window.scrollTo(0, 0);
    document.getElementById('view-h')?.focus({ preventScroll: true });
  }
  announce(`${VIEWS.find(([id]) => id === state.view)[2]}.`);
}

// A second request can finish before the first. Keep the original label
// for each button and accept feedback only from its most recent request.
const copyAttempts = new WeakMap();

async function copyLink(button) {
  const address = selectionAddress();
  const previous = copyAttempts.get(button);
  if (previous) {
    window.clearTimeout(previous.timer);
    button.textContent = previous.label;
  }
  const attempt = { label: button.textContent, timer: null };
  copyAttempts.set(button, attempt);
  const current = () => button.isConnected && copyAttempts.get(button) === attempt;
  try {
    await navigator.clipboard.writeText(address);
    if (!current()) return;
    announce('Link copied.');
    button.textContent = 'Link copied';
    attempt.timer = window.setTimeout(() => {
      if (!current()) return;
      button.textContent = attempt.label;
      copyAttempts.delete(button);
    }, 1600);
  } catch {
    if (!current()) return;
    copyAttempts.delete(button);
    const field = h('input', { type: 'text', class: 'link-field', readonly: true, value: address, 'aria-label': 'Link to this selection' });
    button.replaceWith(field);
    field.focus();
    field.select();
    announce('The link is selected. Copy it with the keyboard.');
  }
}

// ---------------------------------------------------------------------------
// The details of one prediction, in a sheet over the view
// ---------------------------------------------------------------------------

function openDetail(id, findingId = null) {
  if (!db.prediction[id]) return;
  const fresh = !sheet.open;
  if (fresh) { opener = document.activeElement; openerId = id; }
  state.test = id;
  state.result = findingId && db.finding[findingId]?.prediction.id === id ? findingId : null;
  // Opening is a step that Back undoes; walking on to another prediction is not.
  writeHash({ push: fresh, mark: { sheet: true } });
  if (fresh) sheetPushed = true;
  views.renderDetail(sheetBody);
  if (!sheet.open) sheet.showModal();
  showDetailTarget();
  announce(`Details: ${db.prediction[id].title}.`);
}

/** Inside the sheet: start at the top, or at the evidence record that was asked for. */
function showDetailTarget() {
  const marked = state.result ? document.getElementById(`finding-${state.result}`) : null;
  const heading = sheetBody.querySelector('.sheet-head');
  // A wrapped title or a late font can change the space occupied by the fixed part.
  // Leave the reader where they are once they have moved away from the initial jump.
  headingObserver?.disconnect();
  let landing;
  const allowForHeading = () => {
    const sticky = getComputedStyle(heading).position === 'sticky';
    const height = sticky ? Math.ceil(heading.getBoundingClientRect().height) : 0;
    sheet.style.scrollPaddingTop = `${height}px`;
    if (marked && (landing === undefined ||
        (document.activeElement === marked && Math.abs(sheet.scrollTop - landing) < 2))) {
      marked.scrollIntoView({ block: 'start', behavior: 'instant' });
      landing = sheet.scrollTop;
    }
  };
  allowForHeading();
  if ('ResizeObserver' in window) {
    headingObserver = new ResizeObserver(allowForHeading);
    headingObserver.observe(heading);
  }
  if (marked) {
    marked.focus({ preventScroll: true });
  } else {
    sheet.scrollTop = 0;
    document.getElementById('detail-h').focus({ preventScroll: true });
  }
}

function closeDetail() {
  if (sheet.open) sheet.close();
}

/** Back to where the reader came from; after walking on to another prediction, to that one's button. */
function returnFocus(id, resultId) {
  const origin = opener && document.contains(opener) ? opener : null;
  const back = (id === openerId ? origin : null)
    || document.querySelector(`#view button[data-test="${id}"]`)
    || (resultId ? document.querySelector(`#view [data-goto="${resultId}"]`) : null)
    || document.querySelector(`#view [data-goto="${id}"]`)
    || origin
    || document.getElementById('view-h');
  back?.focus({ preventScroll: true });
  opener = null;
}

/** After the sheet has closed. By the reader (button, Escape, a click beside it): forget the prediction and return the focus. */
function onSheetClosed() {
  headingObserver?.disconnect();
  headingObserver = null;
  replace(sheetBody);
  if (closedByCode) {                       // the state and the address were changed first; nothing is left to do
    closedByCode = false;
    sheetPushed = false;
    return;
  }
  const id = state.test;
  const resultId = state.result;
  state.test = null;
  state.result = null;
  if (sheetPushed) {                        // take back the step that opening added, so that Back does not open it again
    sheetPushed = false;
    window.history.back();
  } else {
    writeHash();
  }
  returnFocus(id, resultId);
  announce('Details closed.');
}

/**
 * Jump to a record from anywhere: a prediction or one of its evidence records
 * opens in the sheet; any other statement is shown in its place in the side-by-side view.
 */
function goTo(id) {
  if (db.prediction[id]) { openDetail(id); return; }
  if (db.finding[id]) { openDetail(db.finding[id].prediction.id, id); return; }
  const statement = db.statement[id];
  if (!statement) return;
  // Statements and notes are in the full view of the study, outside the filtered list.
  if (['E', 'N'].includes(statement.part)) state.evidenceFilter = 'any';
  Object.assign(state, { view: 'compare', part: statement.part === 'N' ? 'E' : statement.part, test: null, result: null });
  writeHash({ push: true });
  render();
  const target = document.getElementById(`statement-${id}`);
  if (!target) return;
  const fold = target.querySelector('details.fold');
  if (fold) fold.open = true;                                  // a note that is folded to its title opens
  const disclosure = target.querySelector('details.refs');
  if (disclosure) disclosure.open = true;
  target.classList.add('is-target');
  focusOn(target);
  announce(`Statement: ${statement.title}.`);
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

/** Tell the stylesheet how tall the bar at the top is, so that a jump never lands underneath it. */
function trackTopHeight() {
  const top = document.querySelector('.top');
  const update = () => document.documentElement.style.setProperty('--top-h', `${Math.ceil(top.getBoundingClientRect().height)}px`);
  if ('ResizeObserver' in window) new ResizeObserver(update).observe(top);
  window.addEventListener('resize', update);
  update();
}

/** On GitHub Pages the repository address follows from the page address, so no link has to be hard-coded. */
function showRepositoryLink() {
  const match = window.location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  const repo = window.location.pathname.split('/').filter(Boolean)[0];
  if (!match || !repo) return;
  document.getElementById('repo-link').href = `https://github.com/${match[1]}/${repo}`;
  document.getElementById('repo-line').hidden = false;
}

function showLoadError(app, error) {
  const local = window.location.protocol === 'file:';
  replace(app,
    h('div', { class: 'wrap' },
      h('div', { class: 'notice notice-error', role: 'alert' },
        h('h1', {}, 'The evidence file could not be loaded'),
        h('p', {}, local
          ? 'This page was opened directly from a folder. Browsers do not let a page read data files that way. Start a small local web server in the project folder (for example: python3 -m http.server 8000) and open http://localhost:8000/ instead.'
          : 'The file data/evidence.json is missing or cannot be read. Check that the folder ‘data’ was published together with this page, then reload.'),
        h('p', { class: 'small' }, `Technical detail: ${error.message}`))));
  app.removeAttribute('aria-busy');
}

/** Fetch the smaller files that some views need, once the page is idle, so that those views open without a wait. */
function warmUp() {
  const later = window.requestIdleCallback ?? ((task) => window.setTimeout(task, 400));
  later(() => {
    for (const [name, path] of [['conclusions', 'data/conclusions.json'], ['trace', 'data/trace.json'], ['hik', 'data/hi_knowledge_counts.json']]) {
      loadExtra(name, path).catch(() => { /* the view that needs the file says so itself */ });
    }
  });
}

async function start() {
  const app = document.getElementById('app');
  try {
    const response = await fetch('data/evidence.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`The server answered ${response.status} for data/evidence.json.`);
    index(await response.json());
  } catch (error) {
    showLoadError(app, error);
    return;
  }

  const actions = { setState, resetChoice, go, openDetail, closeDetail, goTo, focusOn, copyLink, afterLoad: settle };
  views.connect(actions);
  figures.connect(actions);
  reference.connect(actions);

  readHash();
  writeHash();                                 // the address now holds only what was understood
  buildFrame(app);
  render();
  trackTopHeight();
  showRepositoryLink();
  pendingTarget = targetOfState();
  if (state.test) showDetailTarget();          // opened from a link to one prediction or one evidence record
  else settle();
  warmUp();

  // Back and Forward, a link inside the page, or an address typed by hand
  const onAddress = () => {
    // Nothing to do if the address is the one of the state on screen: the page wrote it itself, or this is the second of the
    // two events that one step in the history sends.
    if (window.location.hash.replace(/^#/, '') === currentHash()) return;
    const before = { ...state };
    readHash();
    writeHash();
    sheetPushed = Boolean(state.test && window.history.state?.sheet);
    const viewChanged = Object.keys(state).some((name) => !['test', 'result'].includes(name) && state[name] !== before[name]);
    if (!viewChanged) {                         // only the sheet opens, changes or closes; the view stays as it is
      syncSheet(before);
      if (state.test) showDetailTarget();
      return;
    }
    render();
    // A link or a history step can change the selection without triggering a filter control.
    const showsSelection = state.view === 'explore' || state.view === 'overview';
    announce(showsSelection && !state.test ? selectionSummary() : '');
    pendingTarget = targetOfState();
    if (state.test) { showDetailTarget(); return; }
    if (pendingTarget && document.getElementById(pendingTarget)) settle();
    else if (state.view !== before.view) { window.scrollTo(0, 0); document.getElementById('view-h')?.focus({ preventScroll: true }); }
  };
  window.addEventListener('popstate', onAddress);
  window.addEventListener('hashchange', onAddress);

  // The skip link moves focus without touching the address, so a linked view stays as it is.
  document.querySelector('.skip-link')?.addEventListener('click', (event) => {
    event.preventDefault();
    focusOn(document.getElementById('main'));
  });
}

start();
