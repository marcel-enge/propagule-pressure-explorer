/*
 * The review mode: a way to add independent judgements. Loaded only when it is opened.
 *
 * A reviewer sees one evidence record at a time, with its place in the paper, and classifies it
 * BEFORE the explorer's own classification is shown. Ratings stay in this browser; they can be saved
 * as a file, loaded again and compared: with the explorer's annotation, or with another reviewer.
 *
 * Three kinds of ratings are kept strictly apart, in every file and on every screen:
 *   independent   a person's own judgement, made in this mode before seeing ours
 *   simulated     ratings made up to try something out
 *   technical     test data for the software
 * The explorer's own annotation is none of these: it was made with AI assistance and checked
 * against the sources, and it is not an independent human annotation.
 */

import { h, replace, hidden, announce, scrollBox, focusOn } from './dom.js';
import { db, loadExtra, repoFileUrl } from './store.js';
import { evaluate, allChoices, valuesOf, judge } from './rules.js';
import * as agreement from './agreement.js';
import { studyName, outcomeMark, refList, choiceGroup, facts, formatNumber, tallyWords } from './parts.js';

let actions = {};
export function connect(appActions) { actions = appActions; }

const STORE_KEY = 'propagule-pressure-explorer.review.v1';
export const SCHEMA = 'review/1.0';
export const PROPERTIES = ['target', 'test', 'observed', 'uncertainty', 'separability', 'conditioning', 'supply'];
/** Properties whose values have an order, from weakest to strongest; the others are unordered. */
export const ORDER = { target: ['differs', 'equivalent', 'same'], test: ['none', 'descriptive', 'model', 'test'], separability: ['no', 'partly', 'separable'] };
const KINDS = [
  { id: 'independent', label: 'my own independent judgement', plain: 'Made by a person in this mode, before seeing the explorer’s classification.' },
  { id: 'simulated', label: 'simulated ratings', plain: 'Made up to try something out. Not a judgement.' },
  { id: 'technical', label: 'technical test data', plain: 'For testing the software. Not a judgement.' },
];
const REFERENCE = { id: 'reference', label: 'The explorer’s annotation', kind: 'reference' };

let area = null;
let mine = { reviewer: '', kind: null, ratings: {} };
let imported = [];
let onDevice = false;
let temporary = null;
const emptyRatings = () => ({ reviewer: '', kind: null, ratings: {} });
let priorities = null;
let notice = '';

// ---------------------------------------------------------------------------
// Ratings: storing, saving as a file, loading
// ---------------------------------------------------------------------------

const categoriesOf = (name) => ORDER[name] ?? db.dimension[name].values.map((value) => value.id);
const referenceValue = (finding, name) => (name === 'observed' ? finding.observed.sign : finding.classification[name].value);


// Ratings describe a specific evidence release. A file name or an item ID alone
// cannot establish which properties or edition the reviewer saw.
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const evidenceVersion = () => ({ schema: db.data.schema, updated: db.data.updated });
const sameEvidence = (value) => record(value) && value.schema === db.data.schema && value.updated === db.data.updated;

function ratingProblem(rows, kind) {
  const seen = new Set();
  for (const row of rows) {
    if (!record(row) || typeof row.finding !== 'string' || !Object.hasOwn(db.finding, row.finding)) return 'an unknown result';
    if (seen.has(row.finding)) return 'more than one rating for the same result';
    seen.add(row.finding);
    if (!record(row.values) || Object.keys(row.values).length !== PROPERTIES.length ||
        !PROPERTIES.every((key) => Object.hasOwn(row.values, key) &&
          (row.values[key] === null || categoriesOf(key).includes(row.values[key])))) return 'missing or unknown rating values';
    if (typeof row.ratedBeforeReveal !== 'boolean' || typeof row.sawParaphrase !== 'boolean') return 'an incomplete record of what was shown before rating';
    if (kind === 'independent' && !row.ratedBeforeReveal) return 'an independent label on a rating made after the reference was shown';
    if (typeof row.note !== 'string' || row.note.length > 2000) return 'a malformed or overlong note';
  }
  return null;
}

function readSaved(stored) {
  if (!record(stored) || !record(stored.ratings)) throw new Error('Unreadable data');
  if (!sameEvidence(stored.evidence)) throw new Error('Different or unknown evidence release');
  if (stored.kind !== null && !KINDS.some((kind) => kind.id === stored.kind)) throw new Error('Unknown kind');
  const rows = Object.entries(stored.ratings).map(([finding, value]) => {
    if (!record(value) || Object.hasOwn(value, 'finding')) throw new Error('Unexpected result identifier');
    return { ...value, finding };
  });
  if (ratingProblem(rows, stored.kind)) throw new Error('Invalid rating');
  return { reviewer: '', kind: stored.kind, ratings: clean(rows).ratings };
}

// Accept the UTC timestamps used by the explorer. A timestamp is not proof of authorship.
function exportTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) return null;
  const time = new Date(value);
  return Number.isFinite(time.valueOf()) && time.toISOString() === value.replace(/(\d\d:\d\d:\d\d)Z$/, '$1.000Z')
    ? time.toISOString() : null;
}

function checkFile(file) {
  if (!Array.isArray(file.ratings) || file.ratings.length === 0) return 'holds no rating of a known result';
  if (typeof file.reviewer !== 'string' || file.reviewer.length > 60) return 'has a missing or invalid export label';
  if (!exportTime(file.created)) return 'has a missing or invalid UTC export time';
  if (!sameEvidence(file.evidence)) return 'does not match the evidence schema and date of this explorer';
  if (!Array.isArray(file.properties) || file.properties.length !== PROPERTIES.length ||
      !PROPERTIES.every((key) => file.properties.includes(key))) return 'does not list the same rating properties';
  if (file.kindMeans !== KINDS.find((kind) => kind.id === file.kind).plain) return 'has inconsistent rating labels';
  const problem = ratingProblem(file.ratings, file.kind);
  return problem ? 'has ' + problem : null;
}

// Agreement is descriptive. Two labels cannot show who made the judgements.
export function describePair(a, b) {
  if (a.kind !== 'independent' || b.kind !== 'independent') return 'Not agreement between independent reviewers. ';
  const left = Object.keys(a.ratings);
  const same = left.length > 0 && left.length === Object.keys(b.ratings).length &&
    left.every((id) => Object.hasOwn(b.ratings, id) && PROPERTIES.every((p) => a.ratings[id].values[p] === b.ratings[id].values[p]));
  return (same ? 'Identical ratings. Check for a duplicate or a copy of your own export. ' : '') +
    'Both sets are labelled independent. Check that two people rated them separately before interpreting agreement. ';
}

// Compare the exact bytes that this session last read or wrote. A missing
// value also matters: another window may have cleared the review.
let savedSnapshot = null;

function useMemory(message) {
  onDevice = false;
  savedSnapshot = null;
  // A pre-existing temporary review is a separate piece of work.
  if (!temporary || !Object.keys(temporary.ratings).length) temporary = mine;
  notice = message;
}

function recall() {
  savedSnapshot = null;
  if (!onDevice) return;
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw === null) return;
    mine = readSaved(JSON.parse(raw));
    savedSnapshot = raw;
  } catch {
    useMemory('Saved ratings could not be read. The data may be incomplete or from a different release. This review is temporary. The earlier data were left untouched. Save a file before leaving this review.');
  }
}

// Only operations explicitly requested in device mode enter this function.
// An exclusive lock covers the comparison and the change together. Never
// wait for a busy tab or silently revert to an unlocked write.
async function updateDevice(remove) {
  const session = mine;
  const panel = area;
  const conflict = 'The saved review changed elsewhere or is busy in another tab. This tab kept a temporary copy. Save it as a file before leaving. Reload to see the current saved review.';
  const storageFailure = () => {
    if (mine === session && area === panel) {
      useMemory(remove
        ? 'The browser could not remove the saved ratings. Check your site settings. This copy is temporary.'
        : 'The browser could not save the latest change. Save a file before leaving. Earlier device data may remain.');
    }
    return false;
  };
  try {
    if (!navigator.locks?.request) {
      useMemory('This browser cannot coordinate changes between tabs. Device storage is unchanged. This copy is temporary. Save it as a file before leaving.');
      return false;
    }
    return await navigator.locks.request(STORE_KEY, { mode: 'exclusive', ifAvailable: true }, lock => {
      if (mine !== session || area !== panel || !onDevice) return false;
      // Handle storage exceptions before returning control to the browser.
      try {
        if (!lock || window.localStorage.getItem(STORE_KEY) !== savedSnapshot) {
          useMemory(conflict);
          return false;
        }
        if (remove) {
          window.localStorage.removeItem(STORE_KEY);
          savedSnapshot = null;
        } else {
          // The optional export label is never needed for resuming a review.
          const raw = JSON.stringify({ evidence: evidenceVersion(), kind: mine.kind, ratings: mine.ratings });
          window.localStorage.setItem(STORE_KEY, raw);
          savedSnapshot = raw;
        }
        return true;
      } catch {
        return storageFailure();
      }
    });
  } catch {
    return storageFailure();
  }
}

async function remember() {
  if (onDevice) await updateDevice(false);
}

async function forget() {
  if (onDevice && !await updateDevice(true)) return;
  const clearingTemporary = mine === temporary;
  mine = emptyRatings();
  if (clearingTemporary) temporary = mine;
  notice = onDevice ? 'Your ratings were deleted from this browser.' : 'The temporary ratings were cleared. Device storage was not changed.';
}

/** Keep only ratings of known results with known values; report what was dropped. */
export function clean(ratings) {
  const kept = {};
  const dropped = [];
  const list = Array.isArray(ratings) ? ratings : Object.entries(ratings ?? {}).map(([finding, rating]) => ({ finding, ...rating }));
  for (const rating of list) {
    if (!rating || !db.finding[rating.finding]) { dropped.push(`unknown result ‘${String(rating?.finding).slice(0, 40)}’`); continue; }
    const values = {};
    for (const name of PROPERTIES) {
      const value = rating.values?.[name] ?? null;
      if (value === null || categoriesOf(name).includes(value)) values[name] = value;
      else { values[name] = null; dropped.push(`${rating.finding}: unknown value for ‘${name}’`); }
    }
    kept[rating.finding] = { values, note: String(rating.note ?? '').slice(0, 2000), sawParaphrase: Boolean(rating.sawParaphrase), ratedBeforeReveal: rating.ratedBeforeReveal === true };
  }
  return { ratings: kept, dropped };
}

/** The ratings of this browser as the text of a file. */
export function toFile(set) {
  if (!KINDS.some((kind) => kind.id === set.kind)) throw new Error('Choose a rating type before export.');
  return `${JSON.stringify({
    schema: SCHEMA,
    kind: set.kind,
    kindMeans: KINDS.find((kind) => kind.id === set.kind).plain,
    reviewer: set.reviewer || 'not named',
    created: new Date().toISOString(),
    evidence: { schema: db.data.schema, updated: db.data.updated },
    properties: PROPERTIES,
    ratings: Object.entries(set.ratings).map(([finding, rating]) => ({ finding, ...rating })),
  }, null, 1)}\n`;
}

/** Read a ratings file. Returns { set } or { error }. Nothing from the file is ever used as markup. */
export function fromFile(text, name) {
  let file;
  try { file = JSON.parse(text); } catch { return { error: `${name} is not a JSON file.` }; }
  if (file?.schema !== SCHEMA) return { error: `${name} is not a ratings file of this explorer (expected schema ‘${SCHEMA}’).` };
  if (!KINDS.some((kind) => kind.id === file.kind)) return { error: `${name} does not say what kind of ratings it holds (independent, simulated or technical).` };
  const problem = checkFile(file);
  if (problem) return { error: `${name} ${problem}. No ratings were imported.` };
  const { ratings, dropped } = clean(file.ratings);
  if (!Object.keys(ratings).length) return { error: `${name} holds no rating of a known result.` };
  // Compare only supported fields. A new file name, key order or unused fields do not make a new review.
  const signature = JSON.stringify([file.kind, file.reviewer, exportTime(file.created),
    Object.keys(ratings).sort().map((id) => [id, ratings[id]])]);
  return { signature, set: { id: `file-${imported.length + 1}`, label: `${String(file.reviewer ?? 'not named').slice(0, 60)} (${name.slice(0, 60)})`, kind: file.kind, ratings }, dropped };
}

function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = h('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------------------
// What a set of ratings would mean for the conclusions
// ---------------------------------------------------------------------------

/** A copy of the evidence in which the rated properties carry the reviewer's values. */
export function withRatings(ratings) {
  const data = structuredClone(db.data);
  for (const prediction of data.predictions) {
    for (const finding of prediction.findings) {
      const rating = ratings[finding.id];
      if (!rating) continue;
      for (const name of PROPERTIES) {
        const value = rating.values[name];
        if (value === null || value === undefined) continue;
        if (name === 'observed') { finding.observed.sign = value; delete finding.alternatives; } else finding.classification[name].value = value;
      }
    }
  }
  return data;
}

export function impact(ratings) {
  const changedData = withRatings(ratings);
  const base = evaluate(db.data, db.defaultChoice);
  const now = evaluate(changedData, db.defaultChoice);
  const outcomes = base.findings.filter((row) => ratings[row.id] && now.finding[row.id].outcome !== row.outcome)
    .map((row) => ({ id: row.id, from: row.outcome, to: now.finding[row.id].outcome }));
  let lost = 0;
  let gained = 0;
  let different = 0;
  const choices = allChoices(db.data).filter((choice) => choice.rule === db.defaultChoice.rule);
  for (const choice of choices) {
    const a = evaluate(db.data, choice);
    const b = evaluate(changedData, choice);
    if (a.tally.supports > 0 && b.tally.supports === 0) lost += 1;
    if (a.tally.supports === 0 && b.tally.supports > 0) gained += 1;
    if (a.findings.some((row) => row.kept !== b.finding[row.id].kept || (row.kept && row.outcome !== b.finding[row.id].outcome))) different += 1;
  }
  return { outcomes, before: base.tally, after: now.tally, combinations: choices.length, lost, gained, different };
}

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

const ratedCount = () => Object.keys(mine.ratings).length;
const total = () => Object.keys(db.finding).length;
const order = () => (priorities?.order?.length === total() ? priorities.order : Object.keys(db.finding));
const nextUnrated = () => order().find((id) => !mine.ratings[id]) ?? null;
const kindLabel = (kind) => (kind === null ? 'rating type not selected' : kind === 'reference' ? 'made with AI assistance, not an independent human annotation' : kind === 'independent' ? 'labelled as an independent judgement' : KINDS.find((entry) => entry.id === kind).label);

// Keep the control above the panel clear of the sticky navigation bar.
// The new heading receives focus without scrolling that control out of view.
function focusReviewHeading() {
  const toggle = document.getElementById('review-start');
  toggle.scrollIntoView({ block: 'start', behavior: 'instant' });
  document.getElementById('review-item-h').focus({ preventScroll: true });
}

function show(...children) {
  replace(area, h('div', { class: 'review', id: 'review' }, notice ? h('p', { class: 'notice', role: 'status' }, notice) : null, children));
  notice = '';
}

function priorityTable() {
  if (!priorities) return h('p', { class: 'small' }, 'The list of the most consequential annotations (data/review_priorities.json) could not be loaded; results are shown in the order of the data file.');
  const top = priorities.items.filter((item) => item.level === 'finding').slice(0, 8);
  const effectOf = (item) => {
    const alternative = [...item.alternatives].sort((x, y) => (y.supportGained + y.supportLost) - (x.supportGained + x.supportLost) || y.combinations - x.combinations)[0];
    const to = db.dimension[item.property].value[alternative.value].label;
    if (alternative.supportGained) return `rated ‘${to}’, a supported result would appear in ${alternative.supportGained} of ${priorities.combinationsTried} settings that have none now`;
    if (alternative.supportLost) return `rated ‘${to}’, no supported result would remain in ${alternative.supportLost} of ${priorities.combinationsTried} settings`;
    return `rated ‘${to}’, it would count as ‘${db.outcome[alternative.to]?.label.toLowerCase() ?? 'unchanged'}’; ${alternative.combinations} of ${priorities.combinationsTried} settings change`;
  };
  const s = priorities.summary;
  return [
    h('h3', {}, 'Where a second opinion matters most'),
    h('p', { class: 'small' }, h('span', { class: 'kind kind-hypothetical' }, 'simulated'), ' Each classified property of each result was changed to each of its other values, one at a time, and the consequences were counted. ',
      `Of ${s.annotations} annotations, ${s.canChangeAnOutcome} can change how a result counts, ${s.canCreateSupport} can make a supported result appear where no result is supported now, none can remove all supported results, and ${s.withoutAnyEffect} change nothing. `,
      'This says where a wrong annotation would cost most, not where an annotation is wrong.'),
    scrollBox(h('table', { class: 'plain-table', id: 'priority-table' },
      h('caption', { class: 'visually-hidden' }, 'The annotations whose change would have the largest consequences'),
      h('thead', {}, h('tr', {}, ['Result', 'Property', 'Classified as', 'If it were different'].map((label) => h('th', { scope: 'col' }, label)))),
      h('tbody', {}, top.map((item) => h('tr', { dataset: { finding: item.id, property: item.property } },
        h('th', { scope: 'row' }, h('button', { type: 'button', class: 'link-button', onclick: () => actions.openDetail(db.finding[item.id].prediction.id, item.id) }, item.id)),
        h('td', {}, db.dimension[item.property].label), h('td', {}, db.dimension[item.property].value[item.current].label), h('td', {}, effectOf(item))))))),
    h('p', { class: 'small' }, `Two results would become supported in settings that have no supported result now if a reader took them as clear, tested results: ${priorities.joint.results.filter((row) => row.supportGained).map((row) => row.id).join(' and ')}. `,
      'The full list is in ', h('a', { href: 'data/review_priorities.json' }, 'data/review_priorities.json'), '; ', h('a', { href: repoFileUrl('scripts/review_priorities.py') }, 'scripts/review_priorities.py'), ' computes it.'),
  ];
}

function home() {
  const done = ratedCount();
  const fileInput = h('input', { type: 'file', id: 'review-file', accept: 'application/json,.json', multiple: true, hidden: true, 'aria-label': 'Ratings files to load', onchange: (event) => loadFiles(event.target.files) });
  let confirmDelete = false;
  const deleteButton = h('button', { type: 'button', class: 'button', id: 'review-forget', onclick: async () => {
    if (!confirmDelete) { confirmDelete = true; deleteButton.textContent = 'Really delete? Press again'; return; }
    deleteButton.disabled = true;
    await forget();
    if (deleteButton.isConnected) home();
  } }, onDevice ? 'Delete my ratings from this browser' : 'Clear temporary ratings');
  show(
    h('p', { class: 'small', id: 'storage-mode' }, onDevice ? 'Device storage selected. You can delete saved ratings below.' : 'Temporary review. Save a file before reloading to keep your ratings.'),
    h('p', {}, done ? `${done} of ${total()} results are rated in this browser.` : `Nothing is rated yet. There are ${total()} evidence records; you can save a file after your first rating.`),
    h('p', { class: 'review-actions' },
      nextUnrated() ? h('button', { type: 'button', class: 'button is-primary', id: 'review-next', onclick: () => item(nextUnrated()) }, done ? 'Continue' : 'Rate the first result') : null,
      done ? h('button', { type: 'button', class: 'button', id: 'review-save', onclick: () => saveScreen() }, 'Save my ratings as a file') : null,
      h('button', { type: 'button', class: 'button', id: 'review-load', onclick: () => fileInput.click() }, 'Load ratings from a file'), fileInput,
      done || imported.length ? h('button', { type: 'button', class: 'button', id: 'review-compare', onclick: () => comparison() }, 'Compare') : null,
      done ? deleteButton : null),
    imported.length ? h('ul', { class: 'bullet', id: 'review-imported' }, imported.map((set) => h('li', {}, `Loaded: ${set.label}, ${Object.keys(set.ratings).length} results, `, h('strong', {}, kindLabel(set.kind)), '.'))) : null,
    h('p', { class: 'small' }, 'Ratings stay in this browser and in the files you save. The explorer does not upload them. The explorer’s own annotation was made with AI assistance and checked against the sources. It is not an independent human annotation, and agreement with it is not agreement between independent reviewers.'),
    // The top priority can be the very next result. Keep its assigned values out of the initial view.
    priorities ? h('details', { class: 'more', id: 'review-priorities' },
      h('summary', {}, 'Show how ratings affect the conclusions (reveals our classifications)'),
      priorityTable()) : priorityTable());
  if (!area.hasAttribute('aria-busy')) focusOn(document.getElementById('review-start'));
}

async function loadFiles(files) {
  const messages = [];
  for (const file of files) {
    let source;
    try { source = await file.text(); }
    catch { messages.push(`${file.name} could not be read. No ratings were imported.`); continue; }
    const { set, error, dropped, signature } = fromFile(source, file.name);
    if (error) { messages.push(error); continue; }
    if (imported.some((entry) => entry.signature === signature)) {
      messages.push(`${file.name} is already loaded. No duplicate was added.`);
      continue;
    }
    imported.push({ ...set, signature });
    messages.push(`Loaded ${Object.keys(set.ratings).length} results from ${file.name} (${kindLabel(set.kind)})${dropped.length ? `; ${dropped.length} entries were left out` : ''}.`);
  }
  notice = messages.join(' ');
  announce(notice);
  home();
}

/** One evidence record, shown without the explorer's classification. */
function item(id) {
  const { finding, prediction } = db.finding[id];
  const values = Object.fromEntries(PROPERTIES.map((name) => [name, undefined]));
  let sawParaphrase = false;
  const note = h('textarea', { id: 'review-note', rows: 3, maxlength: 2000, autocomplete: 'off', spellcheck: 'false', autocorrect: 'off' });
  const save = h('button', { type: 'button', class: 'button is-primary', id: 'review-rate', disabled: true, onclick: async () => {
    save.disabled = true;
    mine.ratings[id] = { values: Object.fromEntries(PROPERTIES.map((name) => [name, values[name] === 'unsure' ? null : values[name]])), note: note.value.trim(), sawParaphrase, ratedBeforeReveal: true };
    await remember();
    if (save.isConnected) reveal(id);
  } }, onDevice ? 'Save my rating and show the explorer’s' : 'Compare my temporary rating with the explorer’s');
  const pick = (name) => (value) => { values[name] = value; save.disabled = PROPERTIES.some((property) => values[property] === undefined); };
  const position = order().indexOf(id) + 1;
  show(
    h('p', { class: 'small' }, `Result ${position} of ${total()} in order of consequence. ${ratedCount()} rated so far.`),
    h('article', { class: 'review-item', dataset: { finding: id, study: prediction.study } },
      h('h3', { id: 'review-item-h', tabindex: '-1' }, studyName(prediction.study), ` ${id}`),
      facts([
        ['Prediction', prediction.prediction],
        ['Cause', db.variable[finding.term].name],
        ['Outcome', `${db.variable[prediction.relation.effect].name} (${db.variable[prediction.relation.effect].unit})`],
        ['Evidence record', finding.label],
        ['Compared', `${finding.comparison}; ${finding.time}`],
      ], 'facts review-facts'),
      h('p', { class: 'small' }, 'Read it in the paper:'), refList(finding.refs),
      h('details', { class: 'more', ontoggle: (event) => { if (event.target.open) sawParaphrase = true; } },
        h('summary', {}, 'Show the explorer’s summary of this result (recorded with your rating)'),
        h('p', {}, finding.result), h('p', { class: 'small' }, finding.stats)),
      h('div', { class: 'review-form' }, PROPERTIES.map((name) => {
        const dimension = db.dimension[name];
        return h('div', { class: 'review-property', dataset: { property: name } },
          h('p', { class: 'review-question' }, dimension.question),
          choiceGroup({ name: `rv-${name}`, label: dimension.label, current: null, stacked: true, onPick: pick(name),
            options: [...categoriesOf(name).map((value) => ({ id: value, label: dimension.value[value].label, plain: dimension.value[value].plain })), { id: 'unsure', label: 'cannot tell' }] }));
      })),
      h('p', {}, h('label', { for: 'review-note', class: 'p-label' }, 'Your reasons, or a reading we may have missed (optional)'), note),
      h('p', { class: 'review-actions' }, save,
        h('button', { type: 'button', class: 'button', onclick: () => home() }, 'Back to the start of the review mode'))));
  focusReviewHeading();
}

/** After a rating is saved: the reviewer's values beside the explorer's, and what each would count as. */
function reveal(id) {
  const { finding, prediction } = db.finding[id];
  const rating = mine.ratings[id];
  const ours = judge(db.data, valuesOf(prediction, finding, db.defaultChoice.reporting));
  const changed = withRatings({ [id]: rating });
  const theirPrediction = changed.predictions.find((entry) => entry.id === prediction.id);
  const theirs = judge(changed, valuesOf(theirPrediction, theirPrediction.findings.find((entry) => entry.id === id), db.defaultChoice.reporting));
  const next = nextUnrated();
  show(
    h('article', { class: 'review-item is-revealed', dataset: { finding: id, study: prediction.study } },
      h('h3', { id: 'review-item-h', tabindex: '-1' }, studyName(prediction.study), ` ${id}: your rating and the explorer’s`),
      scrollBox(h('table', { class: 'plain-table', id: 'review-reveal' },
        h('thead', {}, h('tr', {}, ['Property', 'You', 'The explorer', 'The explorer’s reason'].map((label) => h('th', { scope: 'col' }, label)))),
        h('tbody', {}, PROPERTIES.map((name) => {
          const yours = rating.values[name];
          const reference = referenceValue(finding, name);
          return h('tr', { class: yours !== null && yours !== reference ? 'is-different' : null, dataset: { property: name, same: String(yours === reference) } },
            h('th', { scope: 'row' }, db.dimension[name].label),
            h('td', {}, yours === null ? 'cannot tell' : db.dimension[name].value[yours].label, yours !== null && yours !== reference ? hidden(' (differs)') : null),
            h('td', {}, db.dimension[name].value[reference].label),
            h('td', { class: 'small' }, name === 'observed' ? finding.observed.why : finding.classification[name].why));
        })))),
      facts([
        ['With your values', [outcomeMark(theirs.outcome), ` ${theirs.because}`]],
        ['With the explorer’s', [outcomeMark(ours.outcome), ` ${ours.because}`]],
      ], 'facts review-facts'),
      h('p', { class: 'small' }, 'Your rating is shown as you made it. Where the two differ, neither is thereby right; the difference is what a second reader is for.'),
      h('p', { class: 'review-actions' },
        next ? h('button', { type: 'button', class: 'button is-primary', id: 'review-next', onclick: () => item(next) }, 'Next result') : null,
        h('button', { type: 'button', class: 'button', onclick: () => actions.openDetail(prediction.id, id) }, 'Open the full record'),
        h('button', { type: 'button', class: 'button', onclick: () => home() }, 'Back to the start of the review mode'))));
  focusReviewHeading();
  announce(`${onDevice ? 'Saved on this device.' : 'Temporary rating only. Export before reloading.'} With your values: ${db.outcome[theirs.outcome].label}. With the explorer’s: ${db.outcome[ours.outcome].label}.`);
}

function saveScreen() {
  const name = h('input', { type: 'text', id: 'review-name', value: mine.reviewer, maxlength: 60, autocomplete: 'off', spellcheck: 'false', autocorrect: 'off' });
  show(
    h('h3', { id: 'review-item-h', tabindex: '-1' }, 'Save my ratings as a file'),
    h('p', {}, h('label', { for: 'review-name', class: 'p-label' }, 'Optional non-personal label for this export (included in the file and its name)'), name),
    choiceGroup({ name: 'review-kind', label: 'These ratings are', current: mine.kind, stacked: true, onPick: async (id) => {
        const button = document.getElementById('review-download');
        button.disabled = true;
        mine.kind = id;
        await remember();
        if (!button.isConnected || mine.kind !== id) return;
        button.disabled = false;
        if (notice) {
          document.getElementById('export-status').textContent = notice;
          notice = '';
        }
      },
      options: KINDS }),
    h('p', { class: 'small' }, 'Choose the type of rating before downloading. The file records your choice. Choose independent only if you assessed every result in the file before seeing our classifications, including those in the priority table. A label alone cannot verify who rated the results or how.'),
    h('p', { class: 'review-actions' },
      h('span', { id: 'export-status', role: 'status' }),
      h('button', { type: 'button', class: 'button is-primary', id: 'review-download', disabled: mine.kind === null, onclick: () => {
        mine.reviewer = name.value.trim();
        download(toFile(mine), `ratings-${(mine.reviewer || 'reviewer').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'reviewer'}.json`);
        announce('File download requested. Check your downloads.');
      } }, `Save ${ratedCount()} ratings`),
      h('button', { type: 'button', class: 'button', onclick: () => home() }, 'Back')));
  focusReviewHeading();
}

/** Agreement between two sets of ratings, property by property, and what the difference would mean. */
function comparison(first = null, second = 'reference') {
  const sets = [...(ratedCount() ? [{ id: 'mine', label: `This browser${mine.reviewer ? ` (${mine.reviewer})` : ''}`, kind: mine.kind, ratings: mine.ratings }] : []), ...imported, REFERENCE];
  const a = sets.find((set) => set.id === first) ?? sets[0];
  const b = sets.find((set) => set.id === second && set.id !== a.id) ?? sets.find((set) => set.id !== a.id);
  if (!b) { notice = 'There is nothing to compare yet: rate some results or load a file.'; home(); return; }
  const valueOf = (set, id, name) => (set.id === 'reference' ? referenceValue(db.finding[id].finding, name) : set.ratings[id]?.values[name] ?? null);
  const ids = Object.keys(db.finding).filter((id) => (a.id === 'reference' || a.ratings[id]) && (b.id === 'reference' || b.ratings[id]));
  const rows = PROPERTIES.map((name) => ({ name, ...agreement.summary(ids.map((id) => [valueOf(a, id, name), valueOf(b, id, name)]), categoriesOf(name), ORDER[name] ? 'ordinal' : 'nominal') }));
  const number = (value) => (value === null ? 'not defined' : formatNumber(value, 2));
  const reviewer = [a, b].find((set) => set.id !== 'reference');
  const effect = reviewer ? impact(reviewer.ratings) : null;
  const fixed = reviewer ? Object.keys(reviewer.ratings).filter((id) =>
    db.finding[id].finding.alternatives && reviewer.ratings[id].values.observed !== null) : [];
  // Show the sensitivity to retaining the paper's alternative readings, holding every other rating fixed.
  let withReadings = null;
  if (fixed.length) {
    const open = structuredClone(reviewer.ratings);
    for (const id of fixed) open[id].values.observed = null;
    withReadings = impact(open);
  }
  const picker = (current, other, onPick, id) => h('select', { id, onchange: (event) => onPick(event.target.value) },
    sets.filter((set) => set.id !== other.id).map((set) => h('option', { value: set.id, selected: set.id === current.id }, set.label)));
  show(
    h('h3', { id: 'review-item-h', tabindex: '-1' }, 'Compare two sets of ratings'),
    h('p', { class: 'review-pick' },
      h('label', { for: 'review-a' }, 'First '), picker(a, b, (id) => comparison(id, b.id), 'review-a'),
      h('label', { for: 'review-b' }, ' Second '), picker(b, a, (id) => comparison(a.id, id), 'review-b')),
    h('p', { class: 'notice notice-plain', id: 'review-kinds' },
      h('strong', {}, describePair(a, b)),
      `${a.label}: ${kindLabel(a.kind)}. ${b.label}: ${kindLabel(b.kind)}.`),
    ids.length ? [
      scrollBox(h('table', { class: 'plain-table', id: 'review-agreement' },
        h('caption', {}, `${ids.length} ${ids.length === 1 ? 'result' : 'results'} rated in both sets`),
        h('thead', {}, h('tr', {}, ['Property', 'Rated by both', 'Rated alike', 'Cohen’s κ', 'Gwet’s AC1', 'Krippendorff’s α (95% interval)', 'Scale'].map((label, index) => h('th', { scope: 'col', class: index && index < 6 ? 'num' : null }, label)))),
        h('tbody', {}, rows.map((row) => h('tr', { dataset: { property: row.name } },
          h('th', { scope: 'row' }, db.dimension[row.name].label),
          h('td', { class: 'num' }, String(row.rated)),
          h('td', { class: 'num' }, row.share === null ? '' : `${Math.round(row.share * 100)}%`),
          h('td', { class: 'num' }, number(row.kappa)), h('td', { class: 'num' }, number(row.ac1)),
          h('td', { class: 'num' }, number(row.alpha), row.alphaInterval ? ` (${formatNumber(row.alphaInterval[0], 2)} to ${formatNumber(row.alphaInterval[1], 2)})` : ''),
          h('td', {}, row.metric === 'ordinal' ? 'ordered' : 'unordered')))))),
      h('ul', { class: 'bullet small' },
        h('li', {}, 'A common category can yield high raw agreement. κ, α and AC1 use different corrections for chance. Empty cells indicate estimates that could not be calculated.'),
        h('li', {}, 'For ordered properties α counts a disagreement between neighbouring categories less than one between distant categories.'),
        h('li', {}, `The two sets overlap on ${ids.length} ${ids.length === 1 ? 'result' : 'results'}. Each property uses only pairs rated by both. The interval for α resamples those pairs 2,000 times.`),
        h('li', {}, 'Results can share study data. Resampling pairs ignores that dependence and can understate uncertainty. Read these figures as descriptive. An interval is omitted for fewer than two pairs or if more than 10% of resamples give no estimate.')),
      effect ? [
        h('h4', {}, `What changes if we apply the ratings from ${reviewer.label}?`),
        h('p', { class: 'small', id: 'impact-scope' },
          'This calculation compares all available ratings in that set with the explorer. Unrated properties keep their original values. ',
          a.id !== 'reference' && b.id !== 'reference'
            ? 'Only the agreement table compares the two selected sets with each other.' : ''),
        withReadings ? h('p', { class: 'small', id: 'impact-readings' },
          `For ${fixed.join(' and ')}, rating the direction replaces the alternative readings of the table and abstract, even if the rating matches the displayed value. `,
          `Results change in ${effect.different} of ${effect.combinations} settings when the rated direction is used and in ${withReadings.different} of ${withReadings.combinations} when the alternative readings are retained.`) : null,
        facts([
          ['Results judged differently', effect.outcomes.length ? effect.outcomes.map((row, index) => [index ? '; ' : '',
            h('button', { type: 'button', class: 'link-button', onclick: () => actions.openDetail(db.finding[row.id].prediction.id, row.id) }, row.id), `: ${db.outcome[row.from].label} → ${db.outcome[row.to].label}`]) : 'none'],
          ['Outcomes with the explorer’s values', tallyWords(effect.before)],
          ['Outcomes with these ratings', tallyWords(effect.after)],
          ['Settings in which something changes', `${effect.different} of ${effect.combinations}`],
          ['Settings that lose every supported result', String(effect.lost)],
          ['Settings that gain a supported result where there was none', String(effect.gained)],
        ], 'facts review-facts'),
        h('p', { class: 'small' }, `Settings: the ${effect.combinations / 3} combinations of requirements, each under the three ways of reading results that a paper reports in two ways, with the default rule.`)] : null,
    ] : h('p', {}, 'No result is rated in both sets.'),
    h('p', { class: 'review-actions' }, h('button', { type: 'button', class: 'button', onclick: () => home() }, 'Back to the start of the review mode')));
  focusReviewHeading();
}

export async function renderReview(container, useDevice = false) {
  let loaded;
  try { loaded = await loadExtra('priorities', 'data/review_priorities.json'); } catch { loaded = null; }
  if (!container.isConnected) return;
  area = container;
  priorities = loaded;
  onDevice = useDevice === true;
  imported = [];
  mine = onDevice ? emptyRatings() : (temporary ?? emptyRatings());
  if (!onDevice) temporary = mine;
  recall();
  home();
}
