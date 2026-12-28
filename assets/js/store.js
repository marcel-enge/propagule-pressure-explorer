/*
 * The evidence file, look-up tables built from it, and the state of the page.
 *
 * The state is mirrored in the address bar, so every view has its own link, for example
 *   #view=explore&tested=tested&success=unsupplied&pin=any.any.any.any.open.two-tier&test=A-E9
 * Default values are left out of the address.
 */

import { defaultChoice } from './rules.js';

/** The views: id, short name in the navigation, title of the browser tab. */
export const VIEWS = [
  ['overview', 'Overview', 'What counts as a successful invasion?'],
  ['explore', 'Explore', 'Explore the evidence'],
  ['compare', 'Compare', 'Compare side by side'],
  ['numbers', 'Numbers', 'The numbers behind the results'],
  ['method', 'Method', 'Method and sources'],
];
export const PARTS = ['H', 'O', 'C', 'E', 'X', 'Q'];      // the four parts of the framework, X for the differences, Q for the three questions
export const LENSES = ['conclude', 'constant', 'success'];
export const FIGURES = ['design', 'trees', 'pools', 'rates', 'cover'];
export const UNITS = ['finding', 'prediction', 'hypothesis', 'study'];
export const SECTIONS = ['made', 'units', 'rule', 'properties', 'base', 'sources', 'graph', 'dataset', 'review', 'files'];
/** Optional blocks that a link can open: what holds under every setting (explorer), the list of all questions, and the optional parts of the figures. */
export const MORE = ['all', 'questions', 'survival', 'kendall', 'figure3', 'chances', 'ranking', 'ranks', 'biomass'];
/** Courses of a rock pool over the six surveys that the pool chart can single out. */
export const COURSES = ['through', 'again', 'back-after-flood', 'gone-after-flood', 'lost', 'never'];

/** Everything loaded from the data files, plus look-up tables built from them. */
export const db = {
  data: null, conclusions: null, study: {}, doc: {}, statement: {}, prediction: {}, finding: {}, variable: {}, analysis: {}, hypothesis: {},
  outcome: {}, dimension: {}, facet: { pressure: {}, success: {} }, requirement: {}, model: {}, question: {}, extra: {}, defaultChoice: null,
};

const FIXED_DEFAULTS = Object.freeze({
  view: 'overview',
  unit: 'finding',        // what the explorer counts: evidence records, predictions, study hypotheses or studies
  by: 'success',          // 'success' | 'pressure': how the explorer arranges the predictions
  pin: null,              // a second choice of requirements to compare with, as 'a.b.c.d.reporting.rule'
  evidenceFilter: 'any',  // independent of the requirements chosen in Explore
  part: 'H',              // part shown side by side
  lens: 'conclude',       // which of the three questions is open
  model: null,            // id of the small model that is open in a lens, or null for the first
  with: null,             // state of the open model: 'x:22;assume:archive'
  figure: 'pools',        // which set of numbers is shown
  pools: 'number',        // 'number' | 'fragments': how the pool chart groups the pools
  poolSource: null,       // source explicitly chosen for the equal-total comparison
  pool: null,             // id of the pool that is followed through the surveys, or null
  course: null,           // a course of pools over the surveys that the chart singles out, or null
  more: null,             // id of the optional block that is open (see MORE), or null
  why: null,              // what the explorer is asked to let in again: 'any', a study or a prediction
  try: null,              // a change of the requirements that is being previewed, as 'a.b.c.d'

  section: null,          // section of the method view that is scrolled to
  test: null,             // id of the prediction whose details are open, or null
  result: null,           // id of the evidence record that is marked in the details, or null
});

export let DEFAULT_STATE = { ...FIXED_DEFAULTS };
export const state = { ...FIXED_DEFAULTS };

export function index(data) {
  db.data = data;
  for (const study of data.studies) db.study[study.id] = study;
  for (const doc of data.documents) db.doc[doc.id] = doc;
  for (const statement of data.statements) db.statement[statement.id] = statement;
  for (const variable of data.variables) db.variable[variable.id] = variable;
  for (const analysis of data.analyses) db.analysis[analysis.id] = analysis;
  for (const hypothesis of data.studyHypotheses) db.hypothesis[hypothesis.id] = hypothesis;
  for (const outcome of data.outcomes) db.outcome[outcome.id] = outcome;
  for (const question of data.questions ?? []) db.question[question.id] = question;
  for (const prediction of data.predictions) {
    db.prediction[prediction.id] = prediction;
    for (const finding of prediction.findings) db.finding[finding.id] = { finding, prediction };
  }
  for (const dimension of data.dimensions) {
    db.dimension[dimension.id] = { ...dimension, value: Object.fromEntries(dimension.values.map((value) => [value.id, value])) };
  }
  for (const kind of ['pressure', 'success']) for (const facet of data.facets[kind]) db.facet[kind][facet.id] = facet;
  for (const requirement of data.requirements) db.requirement[requirement.id] = requirement;
  db.requirement.reporting = { id: 'reporting', ...data.assessment.reporting };
  db.requirement.rule = { id: 'rule', label: 'Decision rule', options: data.assessment.rules, default: data.assessment.rules.find((rule) => rule.default).id };
  db.defaultChoice = defaultChoice(data);
  DEFAULT_STATE = Object.freeze({ ...FIXED_DEFAULTS, ...db.defaultChoice });
  Object.assign(state, DEFAULT_STATE);
}

// A direct link and the idle preload can need the same data at the same time.
// Keep successful values in db.extra and share work only while it is in progress.
const pending = new Map();

async function fetchExtra(name, path) {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`The server answered ${response.status} for ${path}.`);
  const data = await response.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`Expected a data object in ${path}.`);
  }
  if (name === 'conclusions') {
    // Build the index before exposing any of it to the page.
    if (!Array.isArray(data.models) || !data.models.length ||
        data.models.some((model) => typeof model?.id !== 'string' || !model.id.trim())) {
      throw new Error(`Missing model identifiers in ${path}.`);
    }
    const models = Object.fromEntries(data.models.map((model) => [model.id, model]));
    if (Object.keys(models).length !== data.models.length) {
      throw new Error(`Repeated model identifiers in ${path}.`);
    }
    db.model = models;
    db.conclusions = data;
  }
  db.extra[name] = data;
  return data;
}

/** Each dataset has one fixed name and path. A later visit can retry a failed load. */
export async function loadExtra(name, path) {
  if (Object.hasOwn(db.extra, name)) return db.extra[name];
  if (!pending.has(name)) {
    const loading = fetchExtra(name, path).finally(() => pending.delete(name));
    pending.set(name, loading);
  }
  return pending.get(name);
}

/** The names of the settings of the explorer: the requirements, the reading of inconsistent reports, the rule. */
export const choiceNames = () => [...db.data.requirements.map((requirement) => requirement.id), 'reporting', 'rule'];
export const requirementNames = () => db.data.requirements.map((requirement) => requirement.id);

/** The current choice, as rules.js expects it. */
export const choice = () => Object.fromEntries(choiceNames().map((name) => [name, state[name]]));
export const isDefaultChoice = () => choiceNames().every((name) => state[name] === DEFAULT_STATE[name]);

/** A choice as short text for the address bar, and back. */
export const choiceToText = (value) => choiceNames().map((name) => value[name]).join('.');
export function choiceFromText(text) {
  const parts = String(text ?? '').split('.');
  const names = choiceNames();
  if (parts.length !== names.length) return null;
  const value = Object.fromEntries(names.map((name, i) => [name, parts[i]]));
  return names.every((name) => db.requirement[name].options.some((option) => option.id === value[name])) ? value : null;
}
export const pinnedChoice = () => choiceFromText(state.pin);

/** The requirement options of a choice as short text ('tested.any.separable.any'), and back; null if the text names no valid options. */
export const requirementsToText = (value) => requirementNames().map((name) => value[name]).join('.');
export function requirementsFromText(text) {
  const parts = String(text ?? '').split('.');
  const names = requirementNames();
  if (parts.length !== names.length) return null;
  const value = Object.fromEntries(names.map((name, i) => [name, parts[i]]));
  return names.every((name) => db.requirement[name].options.some((option) => option.id === value[name])) ? value : null;
}

/** Read the state from the address bar. Unknown or invalid values fall back to the defaults. */
export function readHash() {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const next = { ...DEFAULT_STATE };
  const pick = (name, allowed) => { if (allowed.includes(params.get(name))) next[name] = params.get(name); };

  pick('view', VIEWS.map(([id]) => id));
  pick('unit', UNITS);
  pick('by', ['success', 'pressure']);
  for (const name of choiceNames()) pick(name, db.requirement[name].options.map((option) => option.id));
  pick('part', PARTS);
  pick('evidenceFilter', ['any', 'tested']);
  pick('lens', LENSES);
  pick('figure', FIGURES);
  pick('pools', ['number', 'fragments']);
  pick('poolSource', ['archive', 'article']);
  pick('section', SECTIONS);
  pick('more', MORE);
  pick('course', COURSES);
  const why = params.get('why');
  if (why === 'any' || db.study[why] || db.prediction[why]) next.why = why;
  if (requirementsFromText(params.get('try'))) next.try = params.get('try');
  if (choiceFromText(params.get('pin'))) next.pin = params.get('pin');
  if (/^[A-Za-z]+$/.test(params.get('model') ?? '')) next.model = params.get('model');
  if (/^[A-Za-z0-9:;,./+-]*$/.test(params.get('with') ?? '') && params.get('with')) next.with = params.get('with');

  const pool = Number(params.get('pool'));
  if (db.data.figures.armstrongPools.pools.some((entry) => entry.id === pool)) next.pool = pool;
  if (db.prediction[params.get('test')]) next.test = params.get('test');
  const result = params.get('result');
  if (db.finding[result]) { next.result = result; next.test = db.finding[result].prediction.id; }

  Object.assign(state, next);
}

function hashOf(values) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== null && value !== DEFAULT_STATE[name]) params.set(name, String(value));
  }
  return params.toString().replaceAll('%3A', ':').replaceAll('%3B', ';').replaceAll('%2C', ',').replaceAll('%2F', '/');
}

/** The state as the address bar holds it, without the leading '#'. */
export const currentHash = () => hashOf(state);

// Some browsers limit history writes in a short interval. Reading a correct
// fragment needs no write. During a sustained burst (e.g. dragging a slider),
// update the view immediately and keep only the latest pending replacement.
const recentWrites = [];
let pendingAddress = null;

export function selectionAddress() {
  const hash = currentHash();
  return window.location.href.split('#')[0] + (hash ? `#${hash}` : '');
}

function replaceAddress(address) {
  window.history.replaceState(window.history.state, '', address);
  recentWrites.push(performance.now());
}

/** Default values stay out of the address. A change of view adds a Back step.
 * A mark distinguishes a detail sheet from a normal change of view. */
export function writeHash({ push = false, mark = null } = {}) {
  const address = selectionAddress();
  const here = window.location.href;
  if (pendingAddress) {
    window.clearTimeout(pendingAddress.timer);
    // Finish the old entry before leaving it, never after Back or a new fragment.
    if (push && pendingAddress.from === here) replaceAddress(pendingAddress.to);
    pendingAddress = null;
  }
  if (!push && here === address) return;

  const now = performance.now();
  while (recentWrites.length && recentWrites[0] <= now - 10000) recentWrites.shift();
  if (push) window.history.pushState(mark, '', address);
  else if (recentWrites.length < 50 || now - recentWrites.at(-1) >= 300) {
    replaceAddress(address);
    return;
  } else {
    const next = { from: here, to: address };
    next.timer = window.setTimeout(() => {
      if (pendingAddress !== next) return;
      pendingAddress = null;
      if (window.location.href === here && selectionAddress() === address) replaceAddress(address);
    }, 300 - (now - recentWrites.at(-1)));
    pendingAddress = next;
    return;
  }
  recentWrites.push(now);
}

/**
 * Address of a file of the repository, optionally of one line in it. Markdown and code are
 * served as plain text by the web host, so on GitHub Pages such a link leads to the rendered
 * file in the repository, whose address follows from the address of the page. Everywhere
 * else (a local server, another host) the link leads to the file itself.
 */
export function repoFileUrl(path, line = null) {
  const match = window.location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  const repo = window.location.pathname.split('/').filter(Boolean)[0];
  if (match && repo && (line || /\.(md|py|R|mjs|yml|ttl)$/.test(path))) return `https://github.com/${match[1]}/${repo}/blob/HEAD/${path}${line ? `#L${line}` : ''}`;
  return path;
}

/** Address of a state that differs from the current one by a patch (for ordinary links). */
/** The address at which a question of the index (data.questions) is examined. */
export function questionHref(question) {
  if (question.view === 'numbers') return `#view=numbers&figure=${question.figure}&more=${question.more}`;
  if (question.part === 'Q') return `#view=compare&part=Q&lens=${question.lens}&model=${question.state ?? question.model}`;
  return `#view=compare&part=${question.part}`;
}

export function hrefFor(patch) {
  const hash = hashOf({ ...state, ...patch });
  return hash ? `#${hash}` : '#view=overview';
}


// Search what the user sees, without writing the query to the URL or to storage.
// A study can cover several species. Its title alone is not evidence that every
// prediction concerns all of them. Use a scientific name only when the common
// name associated with it in the study description is named in this prediction.
function searchTerms(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function organismNames(study, prediction) {
  const system = study.system ?? '';
  const italic = Array.from(system.matchAll(/\*([^*]+)\*/gu));
  if (italic.length <= 1) return system;
  const names = [];
  for (const [, part, latin] of system.matchAll(/(?:^|,\s*|\band\s+)([^,()*]+)\s+\(\*([^*]+)\*\)/gu)) {
    const common = part.trim().toLowerCase();
    if (prediction.toLowerCase().includes(common)) names.push(common, latin);
  }
  return names.join(' ');
}

/** The local index is built from the current data on demand, including any extra study. */
export function findPredictions(query) {
  const input = String(query ?? '').normalize('NFKC').trim().toLowerCase();
  const doi = input.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi\s*:\s*)/u, '').replace(/[.,;]+$/u, '');
  const isDoi = /^10\.\d{4,9}\//u.test(doi);
  // A study's duration does not make every outcome a measurement on its last day.
  // All requested times and panels must occur in the same record, in any order.
  const days = Array.from(input.matchAll(/\bday\s+(\d+)\b/gu), (m) => m[1]);
  const figures = Array.from(input.matchAll(/\bfigure\s+(\d+[a-z]?)\b/gu), (m) => m[1]);
  const words = searchTerms(input.replace(/\b(?:day\s+\d+|figure\s+\d+[a-z]?)\b/gu, ' '));
  if (!words.length && !days.length && !figures.length) return [];
  const matches = (word, terms) => terms.some((term) =>
    /\p{N}/u.test(word) || word.length < 3 ? term === word : term.includes(word));
  return db.data.predictions.filter((item) => {
    const study = db.study[item.study];
    const doc = db.doc[item.study];
    if (isDoi) return doc?.doi?.toLowerCase() === doi;
    const topic = [item.short, item.title, item.prediction].join(' ');
    const authors = doc?.citation?.split(/\(\d{4}\)/u, 1)[0];
    const shared = searchTerms([item.id, study.label, study.kicker, study.systemShort, authors, topic,
      organismNames(study, topic)].join(' '));
    const remaining = words.filter((word) => !matches(word, shared));
    if (!days.length && !figures.length && !remaining.length) return true;
    // Do not compose a match from unrelated labels and times on different records.
    return item.findings.some((finding) => {
      if (days.length) {
        const times = Array.from(String(finding.time).matchAll(/\bday\s+(\d+)\b/giu), (m) => m[1]);
        if (!days.every((day) => times.includes(day))) return false;
      }
      if (figures.length) {
        const groups = String(finding.label).toLowerCase().matchAll(/\bfigures?\s+(\d+[a-z]?(?:(?:\s+and\s+|,\s*)\d+[a-z]?)*)\b/gu);
        const panels = Array.from(groups, (m) => m[1].match(/\d+[a-z]?/gu)).flat();
        if (!figures.every((id) => panels.some((p) => p === id || p.replace(/[a-z]$/u, '') === id))) return false;
      }
      const row = searchTerms([finding.id, finding.label, finding.time].join(' '));
      return remaining.every((word) => matches(word, row));
    });
  });
}
