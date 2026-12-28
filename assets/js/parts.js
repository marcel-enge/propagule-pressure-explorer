/*
 * Building blocks shared by the views: study badge, outcome mark, list of
 * source locations, a statement with its basis, the choice between options.
 */

import { h, s, hidden } from './dom.js';
import { db, repoFileUrl } from './store.js';

// ---------------------------------------------------------------------------
// Study, outcome, basis
// ---------------------------------------------------------------------------

/** Letter badge of a study: letter and colour together identify the study. */
export function badge(studyId) {
  return h('span', { class: 'badge', dataset: { study: studyId }, 'aria-hidden': 'true' }, db.study[studyId].letter);
}

export const studyName = (studyId) => [badge(studyId), ' ', db.study[studyId].label];

/** The number of studies in the evidence file, as a word: texts of the page count the studies, they do not assume three. */
export const studyCountWord = () => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][db.data.studies.length] ?? String(db.data.studies.length);

/*
 * Six outcomes, six shapes. Filled means that a reported test backs the result;
 * an outline means that the direction is reported without a test. Up is for
 * the hypothesis, down against it.
 */
const OUTCOME_SHAPE = {
  supports: ['path', { d: 'M8 2.2 14.6 13.6H1.4Z' }, 'solid'],
  inline: ['path', { d: 'M8 3.2 13.6 13H2.4Z' }, 'outline'],
  unclear: ['path', { d: 'M8 1.9 14.1 8 8 14.1 1.9 8Z' }, 'outline'],
  counter: ['path', { d: 'M8 12.8 2.4 3h11.2Z' }, 'outline'],
  contradicts: ['path', { d: 'M8 13.8 1.4 2.4h13.2Z' }, 'solid'],
  none: ['circle', { cx: 8, cy: 8, r: 4.6 }, 'outline'],
  out: ['circle', { cx: 8, cy: 8, r: 1.7 }, 'dim'],
};

/** Outcome mark: a shape, never a colour on its own. The word is added by the caller. */
export function outcomeIcon(outcome) {
  const [tag, attributes, style] = OUTCOME_SHAPE[outcome];
  return s('svg', { viewBox: '0 0 16 16', class: `outcome-icon is-${style} outcome-${outcome}`, 'aria-hidden': 'true', focusable: 'false' }, s(tag, attributes));
}

export function outcomeMark(outcome) {
  return h('span', { class: `outcome outcome-is-${outcome}` }, outcomeIcon(outcome), ' ', db.outcome[outcome].label);
}

/** '4 supports, 3 not clear' in words; outcomes that do not occur are left out. */
export function tallyWords(tally) {
  return db.data.outcomes.filter((outcome) => tally[outcome.id])
    .map((outcome) => `${tally[outcome.id]} ${outcome.label.toLowerCase()}`).join(', ');
}

/**
 * The evidence records of one prediction as a row of shapes: one shape per
 * result, in the order of the file. A result that does not meet the current
 * requirements is drawn as a small dot. `result` is what rules.evaluate() returned.
 */
export function findingMarks(prediction, result) {
  return h('span', { class: 'marks', 'aria-hidden': 'true' },
    prediction.findings.map((finding) => outcomeIcon(result.finding[finding.id].kept ? result.finding[finding.id].outcome : 'out')));
}

/** The predictions of one study as groups of shapes, one group per prediction. */
export function studyStrip(studyId, result) {
  const predictions = db.data.predictions.filter((prediction) => prediction.study === studyId);
  const rows = result.findings.filter((row) => row.study === studyId);
  const kept = rows.filter((row) => row.kept);
  const tally = Object.fromEntries(db.data.outcomes.map((outcome) => [outcome.id, kept.filter((row) => row.outcome === outcome.id).length]));
  const label = `${kept.length} of ${rows.length} evidence records remain${kept.length ? `: ${tallyWords(tally)}` : ''}`;
  return h('span', { class: 'strip', role: 'img', 'aria-label': label, dataset: { study: studyId } },
    predictions.map((prediction) => h('span', { class: 'strip-group' },
      prediction.findings.map((finding) => outcomeIcon(result.finding[finding.id].kept ? result.finding[finding.id].outcome : 'out')))));
}

export const BASIS_LABEL = { authors: 'stated by the authors', reading: 'our reading', workbook: 'Hi Knowledge workbook', check: 'our own check' };

export function basisTag(basis) {
  return h('span', { class: `basis basis-${basis}` }, BASIS_LABEL[basis]);
}

/** Where a number or statement comes from: the paper, our recalculation, mathematics, or an invented example. */
export function kindTag(kind, kinds) {
  return h('span', { class: `kind kind-${kind}` }, kinds.find((entry) => entry.id === kind).label);
}

// ---------------------------------------------------------------------------
// Source locations
// ---------------------------------------------------------------------------

/** Most precise link we have for a source location: the passage, else the document. */
export function refUrl(ref) {
  if (ref.url) return repoFileUrl(ref.url);
  if (ref.doc === 'repository') return repoFileUrl(ref.where.split(',')[0].split(' and ')[0].trim());
  const base = db.doc[ref.doc].url;
  return ref.anchor ? `${base}#${ref.anchor}` : base;
}

const REF_ACTION = {
  text: 'Open this passage', figure: 'Open this figure', table: 'Open this table', supplement: 'Open the supplementary section',
  dataset: 'Open the data record', workbook: 'Download the workbook (xlsx)', web: 'Open this page', repository: 'Open the file',
};

/** One source location: document, place inside it, page, and a link that goes there. */
function refItem(ref) {
  const doc = db.doc[ref.doc];
  const external = /^https?:/.test(refUrl(ref));
  return h('li', { class: 'ref' },
    h('span', { class: 'ref-doc' }, doc.short),
    h('span', { class: 'ref-where' }, ref.where, ref.page ? `, ${ref.page}` : ''),
    h('a', { class: 'ref-link', href: refUrl(ref), ...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {}) },
      REF_ACTION[ref.kind] || 'Open the source',
      hidden(`: ${doc.short}, ${ref.where}`),
      external ? hidden(' (opens in a new tab)') : null));
}

export function refList(refs) {
  return h('ul', { class: 'ref-list' }, refs.map(refItem));
}

/** Collapsed list of source locations, used next to every statement. */
export function refDisclosure(refs, label = 'Where is this reported?') {
  const list = h('details', { class: 'more refs' },
    h('summary', {}, label, h('span', { class: 'more-count' }, ` ${refs.length} ${refs.length === 1 ? 'place' : 'places'}`)),
    refList(refs));
  // Follow an activated summary without scrolling on every programmatic expansion.
  list.querySelector('summary').addEventListener('click', () => {
    const active = document.activeElement;
    requestAnimationFrame(() => {
      // Do not pull the reader back after they have already left this location.
      if (!list.open || !list.isConnected || document.activeElement !== active) return;
      const link = list.querySelector('a[href*="analysis/"]') || list.querySelector('a');
      link?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    });
  });
  return list;
}

/** The source locations of the statements that a classification points to, without repeats. */
export function refsOfStatements(pointers) {
  const seen = new Set();
  return (pointers ?? []).flatMap((pointer) => db.statement[pointer].refs).filter((ref) => {
    const key = `${ref.doc}|${ref.where}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

const SOURCE_LABEL = { controlled: 'set by the experimenters', measured: 'counted, not set', proxy: 'stand-in for arrivals nobody observed' };

/** Unit and values of a measure, each only if the source reports it. */
export function measureFacts(statement) {
  const facts = [];
  if (statement.unit) facts.push(['Unit', statement.unit]);
  if (statement.values) facts.push(['Values', statement.values]);
  facts.push(['Kind', statement.role === 'pressure' ? SOURCE_LABEL[statement.source] : statement.direct ? 'recorded directly' : 'stand-in for something not observed']);
  if (statement.authorsTerm) facts.push(['Authors’ term', statement.authorsTerm]);
  return h('dl', { class: 'facts' }, facts.map(([term, value]) => h('div', {}, h('dt', {}, term), h('dd', {}, value))));
}

/** A statement with its basis (authors, our reading, workbook, our check) and its sources. */
export function statementBlock(statement, heading = 'h4') {
  return h('div', { class: 'statement', id: `statement-${statement.id}`, tabindex: '-1', dataset: { statement: statement.id } },
    h(heading, { class: 'statement-title' }, statement.title),
    h('p', { class: 'statement-text' }, statement.text),
    statement.role ? measureFacts(statement) : null,
    h('div', { class: 'statement-foot' }, basisTag(statement.basis), refDisclosure(statement.refs)));
}

/** A short finding stays visible. In a structured note the following paragraphs
 *  give the disclosure label and its sections, each with a heading on line one.
 *  Incomplete sections fall back to the full text so nothing can disappear. */
function noteBody(note, attributes) {
  const [intro, label, ...sections] = note.text.split('\n\n');
  if (!label || !sections.length || sections.some((section) => !section.includes('\n'))) {
    return h('p', attributes, note.text);
  }
  const [finding, ...limits] = intro.split('\n');
  return [
    h('p', attributes, h('strong', {}, finding)),
    h('div', { class: 'note-limits' }, limits.map((line) => h('p', {}, line))),
    h('details', { class: 'more note-counts' }, h('summary', {}, label),
      sections.map((section) => {
        const [heading, ...lines] = section.split('\n');
        return h('div', {}, h('p', {}, h('strong', {}, heading)), lines.map((line) => h('p', {}, line)));
      })),
  ];
}

/** A note or own check, folded to its title. The block keeps the id that links from other views jump to. */
export function foldedNote(statement) {
  return h('div', { class: 'statement is-folded', id: `statement-${statement.id}`, tabindex: '-1', dataset: { statement: statement.id } },
    h('details', { class: 'more note fold' },
      h('summary', {}, h('span', { class: 'statement-title' }, statement.title)),
      noteBody(statement, { class: 'statement-text' }),
      h('div', { class: 'statement-foot' }, basisTag(statement.basis), refDisclosure(statement.refs))));
}

/** A note or own check inside the details of a prediction, collapsed to its title. */
export function noteDisclosure(noteId) {
  const note = db.statement[noteId];
  return h('details', { class: 'more note', dataset: { note: noteId } },
    h('summary', {}, note.title),
    noteBody(note, {}),
    h('div', { class: 'statement-foot' }, basisTag(note.basis), refDisclosure(note.refs)));
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

/**
 * A choice between a few options, as radio buttons that look like one control.
 * options: [{ id, label, plain? }]; onPick(id, label) is called when the choice changes.
 * `plain` says what an option means; it is attached to the option as its description.
 */
export function choiceGroup({ name, label, options, current, onPick, stacked = false }) {
  const labelId = `${name}-label`;
  const aboutId = (option) => `${name}-${option.id}-about`;
  return h('div', { class: `choice choice-${name}${stacked ? ' is-stacked' : ''}`, role: 'radiogroup', 'aria-labelledby': labelId },
    h('span', { class: 'choice-label', id: labelId }, label),
    h('span', { class: 'choice-options' }, options.map((option) => [
      h('label', { class: 'option', title: option.plain || null },
        h('input', { type: 'radio', name, value: option.id, checked: current === option.id, 'aria-describedby': option.plain ? aboutId(option) : null,
          onchange: () => onPick(option.id, option.label) }),
        h('span', {}, option.label)),
      option.plain ? h('span', { class: 'visually-hidden', id: aboutId(option) }, option.plain) : null,
    ])));
}

export function viewHeading(id, title, intro) {
  return h('header', { class: 'view-head' },
    h('h1', { id, tabindex: '-1' }, title),
    intro ? h('p', { class: 'view-intro' }, intro) : null);
}

/** A term with its value: used for the small fact lists. */
export function facts(pairs, className = 'facts') {
  return h('dl', { class: className }, pairs.filter(Boolean).map(([term, value]) => h('div', {}, h('dt', {}, term), h('dd', {}, value))));
}

/** A number as text: up to `digits` significant digits, with a real minus sign. */
export function formatNumber(value, digits = 3) {
  if (!Number.isFinite(value)) return '';
  const text = Math.abs(value) >= 100 || Number.isInteger(value) ? String(Math.round(value * 1000) / 1000) : Number(value.toPrecision(digits)).toString();
  return text.replace('-', '−');
}
