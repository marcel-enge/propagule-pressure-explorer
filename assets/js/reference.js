/*
 * The views 'Compare' and 'Method'.
 *
 *   Compare   the four parts of the framework side by side (Hypothesis, Operationalization,
 *             Context, Evidence), the ten differences between the studies, and three questions
 *   Method    how the material was made, the units of evidence, the rules, the evidence base
 *             of the hypothesis, what each kind of source contributes, the files
 */

import { h, hidden, replace, scrollBox, focusOn } from './dom.js';
import { db, state, PARTS, loadExtra, repoFileUrl, hrefFor } from './store.js';
import { viewLink } from './views.js';
import { evaluate, valuesOf, judge } from './rules.js';
import { badge, studyName, studyCountWord, outcomeMark, findingMarks, basisTag, refDisclosure, statementBlock, foldedNote, choiceGroup, viewHeading, facts, tallyWords } from './parts.js';

let actions = {};
export function connect(appActions) { actions = appActions; }

let lensesModule = null;   // assets/js/lenses.js, once it has been loaded

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------------------
// Compare
// ---------------------------------------------------------------------------

const PART_LABEL = { X: 'Differences', Q: 'Three questions' };

// The question a paper poses need not be the outcome its analyses report.
// Count the distinct outcome variables of those analyses, once across models and species.
const OUTCOME_QUESTIONS = {
  'D-O4': 'How many water fleas were alive on day 41?',
  'D-O5': 'Was the population still alive on day 41?',
  'D-O6': 'When did the population die out, if it did?',
  'K-O4': 'Was the fish species caught in the pond?',
  'A-O3': 'Was the plant present in the pool?',
  'A-O4': 'How much of the surface did it cover?',
  'A-O5': 'How fast did cover change in absolute terms?',
  'A-O6': 'How fast did cover change relative to its initial level?',
};

const MEASURE_CONTEXT = {
  drake2005: {
    pressure: 'The researchers varied how many water fleas they added and how often they added them.',
    limit: 'Water fleas kept arriving. Survival to day 41 does not show whether a population could survive on its own.',
  },
  kizuka2014: {
    pressure: 'Releases were not counted. The team could not tell how many fish entered each pond or how often. People might stock ponds they could see from roads. Water from reservoirs could also carry fish into ponds.',
    limit: 'A catch shows the species was there on that visit. A missed catch does not prove it was absent.',
  },
  armstrong2027: {
    pressure: 'The researchers varied the number of plant fragments per addition and the number of additions.',
    limit: 'Only the third addition came after the flood. We cannot separate its timing from the number of additions.',
  },
};

function measureGroups(study, records) {
  const reported = new Set(db.data.analyses.filter((analysis) => analysis.study === study.id)
    .flatMap((analysis) => analysis.outcomes));
  const outcomes = [], pressure = [], other = [];
  for (const record of records) {
    const variable = db.variable[record.id];
    if (reported.has(record.id) && variable?.role === 'effect' && variable.study === study.id) outcomes.push(record);
    else if (record.role === 'pressure' || variable?.role === 'cause') pressure.push(record);
    else other.push(record);
  }
  return { outcomes, pressure, other };
}

function outcomeLink(record, study) {
  const label = OUTCOME_QUESTIONS[record.id] ?? record.title;
  const target = 'statement-' + record.id;
  return h('li', {}, h('button', { type: 'button', class: 'link-button to-outcome', id: 'to-' + record.id,
    'aria-controls': target, onclick: () => focusOn(document.getElementById(target)) },
    label, hidden(' — definition and sources for ' + study.label)));
}

function measureOverview(study, groups) {
  const context = MEASURE_CONTEXT[study.id];
  const count = groups.outcomes.length;
  return h('section', { class: 'measure-summary', dataset: { study: study.id }, 'aria-labelledby': 'measures-' + study.id },
    h('h3', { id: 'measures-' + study.id }, studyName(study.id), hidden(' — outcomes at a glance')),
    h('div', { class: 'outcome-overview' },
      h('h4', {}, 'Invasion success', h('span', { class: 'outcome-count' }, ' · ', plural(count, 'outcome'),
        study.id === 'kizuka2014' && count === 1 ? ' per species' : '')),
      h('ul', {}, groups.outcomes.map((item) => outcomeLink(item, study))),
      study.id === 'kizuka2014' && count === 1
        ? h('p', {}, 'The team recorded a separate yes or no for Bluegill and for Largemouth bass in each pond.') : null),
    h('div', {}, h('h4', {}, 'How the team assessed pressure'), h('p', {}, context?.pressure ?? study.cardPressure)),
    h('div', {}, h('h4', {}, 'Limit of the comparison'), h('p', {}, context?.limit ?? study.causal)));
}

// A summary applies to this set of outcomes, even if analyses are repeated or reordered.
const SUCCESS_MEASURES = {
  'D-O4,D-O5,D-O6': 'Population size and survival during repeated introductions.',
  'K-O4': 'Detection of each fish species in a single pond survey.',
  'A-O3,A-O4,A-O5,A-O6': 'Plant presence, surface cover and the rate of change in cover.',
};

function measureDetails(groups, study) {
  function group(label, entries, outcomes = false) {
    if (!entries.length) return null;
    const meaning = outcomes ? SUCCESS_MEASURES[entries.map((entry) => entry.id).sort().join(',')] : null;
    const heading = outcomes
      ? h('h4', {}, 'Invasion success', h('span', { class: 'outcome-count' }, ' · ', label))
      : h('h4', {}, label);
    return h('div', { class: 'measure-group' }, heading,
      meaning ? h('p', { class: 'success-meaning' }, meaning) : null, entries.map((entry) => {
      const block = statementBlock(entry, 'h5');
      if (outcomes) {
        const back = h('button', { type: 'button', class: 'link-button measure-back',
          onclick: () => focusOn(document.getElementById('to-' + entry.id), 'center') },
          'Back to outcomes', hidden(' for ' + study.label + ' — ' + entry.title));
        block.append(back);
      }
      return block;
    }));
  }
  return [
    group('Outcomes in the analyses', groups.outcomes, true),
    group('Measures of introduction pressure', groups.pressure),
    group('Other definitions and limits', groups.other),
  ];
}


// Keep our assessment separate from the authors’ statement and its source.
function comparisonStatement(statement) {
  const block = statementBlock(statement);
  if (statement.id !== 'A-H3') return block;
  const check = db.statement['A-N5'];
  if (!check || check.study !== statement.study || check.part !== 'E' || check.basis !== 'check') return block;
  return [block, h('div', { class: 'statement flood-check' },
    h('h4', { class: 'statement-title' }, 'Did the authors test the flood prediction?'),
    h('p', { class: 'statement-text' }, 'The authors counted how many populations disappeared during the flood. They did not report a statistical test of whether adding more hydrilla reduced that risk.'),
    h('div', { class: 'statement-foot' },
      h('button', { type: 'button', class: 'link-button', onclick: () => actions.goTo(check.id) },
        'See our separate analysis of the flood data')))];
}

function partSection(part) {
  const question = db.data.facets.partQuestions[part];
  const tested = part === 'E' ? evaluate(db.data, { ...db.defaultChoice, tested: 'tested' }) : null;
  const result = evaluate(db.data, db.defaultChoice);
  const measures = new Map();
  if (part === 'O') {
    for (const study of db.data.studies) {
      const entries = db.data.statements.filter((item) => item.study === study.id && item.part === 'O'
        && !item.note && item.basis !== 'check');
      measures.set(study.id, measureGroups(study, entries));
    }
  }
  return h('section', { class: 'part', 'aria-labelledby': 'part-h' },
    h('h2', { id: 'part-h', tabindex: '-1' }, question.name),
    h('p', { class: 'part-question' }, question.question),
    tested ? evidenceSwitch(tested) : null,
    part === 'O' ? [
      h('div', { class: 'measure-overview' }, db.data.studies.map((study) => measureOverview(study, measures.get(study.id)))),
      h('h2', { class: 'measure-definitions' }, 'Definitions and sources'),
    ] : null,
    h('div', { class: 'cols' }, db.data.studies.map((study) => {
      if (tested && state.evidenceFilter === 'tested') return testedColumn(study, tested);
      const statements = db.data.statements.filter((statement) => statement.study === study.id && (statement.part === part || (part === 'E' && statement.part === 'N')));
      const plain = statements.filter((statement) => !(statement.note || statement.part === 'N' || statement.basis === 'check'));
      const notes = statements.filter((statement) => statement.note || statement.part === 'N' || statement.basis === 'check');
      return h('section', { class: 'col', dataset: { study: study.id }, 'aria-label': part === 'O' ? study.label + ' — definitions and sources' : study.label },
        h('h3', {}, studyName(study.id)),
        part === 'H' ? h('p', { class: 'col-question' }, study.question) : null,
        part === 'O' ? measureDetails(measures.get(study.id), study) : plain.map(comparisonStatement),
        part === 'H' ? h('div', { class: 'statement' }, h('h4', { class: 'statement-title' }, 'What the results can be generalized to'),
          facts([['Unit', study.scope.unit], ['Pressure varies', study.scope.exposureVaries], ['Outcome read at', study.scope.outcomeLevel], ['Comparison', study.scope.comparison]]),
          h('p', { class: 'statement-text' }, study.scope.generalisation), h('div', { class: 'statement-foot' }, basisTag('reading'))) : null,
        part === 'E' ? h('div', { class: 'statement hierarchy' },
          h('h4', { class: 'statement-title' }, `${plural(result.findings.filter((row) => row.study === study.id).length, 'evidence record')} for ${plural(db.data.predictions.filter((prediction) => prediction.study === study.id).length, 'prediction')}`),
          db.data.studyHypotheses.filter((hypothesis) => hypothesis.study === study.id).map((hypothesis) => [
            h('p', { class: 'hierarchy-level' }, hypothesis.label),
            h('ul', { class: 'result-list' }, db.data.predictions.filter((prediction) => prediction.hypothesis === hypothesis.id).map((prediction) => h('li', {},
              findingMarks(prediction, result),
              h('span', {}, h('button', { type: 'button', class: 'link-button', 'aria-haspopup': 'dialog', dataset: { goto: prediction.id }, onclick: () => actions.openDetail(prediction.id) }, prediction.short),
                hidden(`: ${prediction.findings.map((finding) => db.outcome[result.finding[finding.id].outcome].label.toLowerCase()).join(', ')}`)))))])) : null,
        notes.length ? h('div', { class: 'col-notes' }, h('h4', { class: 'col-notes-h' }, 'Notes and own checks'), notes.map((statement) => foldedNote(statement))) : null);
    })),
    part === 'C' ? scaleSection() : null);
}

const SCALE_STATUS = {
  shown: { label: 'Shown in the numbers', plain: 'an effect of scale that the study’s own numbers, or our recalculation of them, show' },
  claimed: { label: 'Claimed, not tested here', plain: 'stated by the authors; the study itself did not vary the scale' },
  hypothetical: { label: 'Not varied: open', plain: 'what could differ at another scale; nothing of the kind was examined' },
};
const SCALE_BASIS = { measured: 'Measured', argued: 'Argued by the authors', assumed: 'Assumed', literature: 'From other studies' };

/** Context, continued: the unit, extent, window and horizon of each study, what is assumed about them, and which effects of scale are shown. */
function scaleSection() {
  const question = db.question.scale;
  const uniqueRefs = (items) => {
    const seen = new Set();
    return items.flatMap((item) => item.refs).filter((ref) => db.doc[ref.doc]).filter((ref) => { const key = `${ref.doc}|${ref.where}`; if (seen.has(key)) return false; seen.add(key); return true; });
  };
  return h('section', { class: 'scale', id: 'scale', 'aria-labelledby': 'scale-h' },
    h('h2', { id: 'scale-h', tabindex: '-1' }, question.ask),
    h('p', { class: 'in-short', id: 'scale-answer' }, h('strong', {}, 'In short: '), question.answer),
    h('ul', { class: 'legend scale-legend' }, Object.entries(SCALE_STATUS).map(([id, entry]) => h('li', {}, h('span', { class: `scale-tag is-${id}` }, entry.label), ` ${entry.plain}`))),
    h('div', { class: 'cols' }, db.data.studies.map((study) => {
      const record = db.data.scales.find((entry) => entry.study === study.id);
      return h('section', { class: 'col scale-col', dataset: { study: study.id }, 'aria-label': `${study.label}: scale` },
        h('h3', {}, studyName(study.id)),
        h('h4', { class: 'scale-h' }, 'Space'),
        facts(record.space.map((item) => [item.label, item.text]), 'facts scale-facts'),
        h('h4', { class: 'scale-h' }, 'Time'),
        facts(record.time.map((item) => [item.label, item.text]), 'facts scale-facts'),
        h('h4', { class: 'scale-h' }, 'What is assumed'),
        h('ul', { class: 'scale-list' }, record.assumptions.map((item) => h('li', { class: 'scale-item', dataset: { scale: item.id, basis: item.basis } },
          h('p', { class: 'scale-text' }, item.text, ' ', h('span', { class: `scale-tag is-basis is-${item.basis}` }, SCALE_BASIS[item.basis])),
          h('p', { class: 'small' }, h('strong', {}, 'Rests on: '), item.evidence),
          h('p', { class: 'small' }, h('strong', {}, 'Open: '), item.uncertainty)))),
        h('h4', { class: 'scale-h' }, 'Effects of scale'),
        h('ul', { class: 'scale-list' }, record.effects.map((item) => h('li', { class: 'scale-item', dataset: { scale: item.id, status: item.status } },
          h('p', { class: 'scale-text' }, h('span', { class: `scale-tag is-${item.status}` }, SCALE_STATUS[item.status].label), ' ', item.text)))),
        refDisclosure(uniqueRefs([...record.space, ...record.time, ...record.assumptions, ...record.effects])));
    })));
}

// Use an example from the studies only where its supporting statements are available.
function successExample(contrast) {
  if (!contrast || !['D-O5', 'D-C4', 'K-O4', 'K-O6'].every((id) => contrast.basis.includes(id))) return null;
  if (!contrast.perStudy.drake2005 || !contrast.perStudy.kizuka2014) return null;
  return h('div', { class: 'difference-example' },
    h('h3', {}, 'Different questions in the studies'),
    h('p', {}, h('strong', {}, 'Kizuka'), ' checked for fish once in each pond. ',
      h('strong', {}, 'Drake'), ' checked whether water flea populations were still alive on day 41 while new animals kept arriving.'),
    h('p', {}, 'A single catch shows presence that day. It cannot show survival over several weeks.'));
}

// An explanation may contain short paragraphs, each with a heading on its first line.
// Keep the complete text in the evidence file and use text nodes for every part of it.
function layerReason(why) {
  if (!why.includes('\n')) return h('span', { class: 'layer-why' }, ' ', why);
  return h('div', { class: 'layer-why' }, why.split('\n\n').map((paragraph, index) => {
    const [heading, ...lines] = paragraph.split('\n');
    return [index ? '\n\n' : '', h('p', {}, lines.length
      ? [h('strong', {}, heading), '\n', lines.join('\n')]
      : heading)];
  }));
}

function differencesSection() {
  const layers = db.data.contrastLayers;
  const score = (contrast) => layers.layers.filter((layer) => contrast.layers[layer.id].value !== 'same').length;
  const label = (value) => layers.values.find((entry) => entry.id === value).label;
  const sorted = [...db.data.contrasts].sort((a, b) => score(b) - score(a));
  return h('section', { class: 'part', 'aria-labelledby': 'part-h' },
    h('h2', { id: 'part-h', tabindex: '-1' }, 'Ten differences between the studies'),
    successExample(sorted.find((contrast) => contrast.id === 'X-M1')),
    h('p', { class: 'part-question' }, layers.plain),
    h('p', { class: 'scroll-hint difference-hint' }, 'Scroll sideways for all four columns.'),
    scrollBox(h('table', { class: 'plain-table layer-table', id: 'layer-table' },
      h('caption', {}, 'What changes between studies?'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Difference'), layers.layers.map((layer) => h('th', { scope: 'col' }, layer.label)))),
      h('tbody', {}, sorted.map((contrast) => h('tr', { dataset: { contrast: contrast.id } },
        h('th', { scope: 'row' }, h('a', { href: `#contrast-${contrast.id}`, onclick: (event) => { event.preventDefault(); actions.focusOn(document.getElementById(`contrast-${contrast.id}`)); } }, contrast.title),
          ['X-M1', 'X-M2'].includes(contrast.id) ? h('span', { class: 'row-question' }, contrast.question) : null),
        layers.layers.map((layer) => h('td', { dataset: { value: contrast.layers[layer.id].value } },
          h('span', { class: `layer-cell is-${contrast.layers[layer.id].value}`, 'aria-hidden': 'true' }), ' ', label(contrast.layers[layer.id].value)))))))),
    h('div', { class: 'contrasts' }, sorted.map((contrast) =>
      h('article', { class: 'contrast', id: `contrast-${contrast.id}`, tabindex: '-1', dataset: { contrast: contrast.id, changed: String(score(contrast)) } },
        h('header', {},
          h('h3', {}, contrast.title),
          h('p', { class: 'contrast-question' }, contrast.question)),
        h('dl', { class: 'layers', 'aria-label': 'What the difference touches' }, layers.layers.map((layer) => {
          const entry = contrast.layers[layer.id];
          return h('div', { class: `layer is-${entry.value}`, dataset: { layer: layer.id, value: entry.value } },
            h('dt', {}, layer.label), h('dd', {}, h('strong', {}, label(entry.value)), layerReason(entry.why)));
        })),
        h('p', { class: 'contrast-summary' }, contrast.summary),
        h('div', { class: 'cols contrast-cols' }, db.data.studies.map((study) =>
          h('p', { dataset: { study: study.id } }, badge(study.id), ' ', contrast.perStudy[study.id]))),
        h('p', { class: 'small' }, h('strong', {}, 'The studies would be measuring the same thing only if: '), contrast.layers.equivalentIf.replace(/^Only if /, '').replace(/^Never as numbers\. /, 'never as numbers. ')),
        h('p', { class: 'small' }, 'Touches: ', contrast.layers.aspects.map((id) => layers.aspects.find((aspect) => aspect.id === id).label).join(', '), '. Based on: ',
          contrast.basis.map((id, index) => [index ? ', ' : '', h('button', { type: 'button', class: 'link-button', onclick: () => actions.goTo(id) }, id)]), '.')))));
}

export function renderCompare(container) {
  const part = state.part;
  const body = h('div', { class: 'part-body' });
  // One frame for all six parts: the heading, the parts to choose from, then the sentence that belongs to the chosen part.
  // The choice comes before everything that changes with it, so it keeps its place from one part to the next.
  replace(container, h('div', { class: part === 'O' ? 'wrap compare-view measure-view' : part === 'X' ? 'wrap compare-view difference-view' : 'wrap compare-view' },
    viewHeading('view-h', 'Compare side by side'),
    choiceGroup({ name: 'part', label: 'Show', current: part, onPick: (id) => actions.setState({ part: id, model: null, with: null }),
      options: PARTS.map((id) => ({ id, label: PART_LABEL[id] ?? db.data.facets.partQuestions[id].name })) }),
    h('p', { class: 'view-intro' },
      part === 'E' ? 'Compare all evidence records or focus on results with a statistical test or interval. This filter leaves your selection in Explore unchanged.' :
      part === 'X' ? 'Do the studies ask different questions, or do they measure the same thing in different ways?' :
      part === 'O' ? 'How did each study measure invasion success? Select an outcome for its definition and sources.' :
        'The same four questions put to each study: what it claims, how it measures the claim, under which conditions, and what it found. Then what separates the studies, and three questions that the differences raise.'),
    body));
  if (part === 'Q' && lensesModule && db.conclusions) {
    lensesModule.renderLenses(body);                         // already loaded: drawn at once, so that the focus can stay where it was
  } else if (part === 'Q') {
    replace(body, h('p', { class: 'small' }, 'Loading the examples…'));
    Promise.all([loadExtra('conclusions', 'data/conclusions.json'), import('./lenses.js')]).then(([, lenses]) => {
      lensesModule = lenses;
      lenses.connect(actions);
      if (state.view === 'compare' && state.part === 'Q') lenses.renderLenses(body);
      actions.afterLoad?.();
    }).catch((error) => replace(body, h('p', { class: 'notice' }, `The examples could not be loaded (${error.message}). The other parts of this view are not affected.`)));
  } else {
    replace(body, part === 'X' ? differencesSection() : partSection(part));
  }
}

// ---------------------------------------------------------------------------
// Method
// ---------------------------------------------------------------------------

const section = (id, title, ...children) => h('section', { class: 'method-section', id: `sec-${id}`, 'aria-labelledby': `sec-${id}-h` },
  h('h2', { id: `sec-${id}-h`, tabindex: '-1', 'data-instant-focus': id === 'review' }, title), children);

/** One evidence record of each study, traced from the source to the outcome. */
function tracedExamples() {
  const result = evaluate(db.data, db.defaultChoice);
  return h('div', { class: 'cols' }, ['D-E2.2', 'K-E2.1', 'A-E9.1'].map((id) => {
    const { finding, prediction } = db.finding[id];
    const row = result.finding[id];
    const value = (name) => db.dimension[name].value[finding.classification[name].value].label;
    return h('section', { class: 'col traced', dataset: { study: prediction.study } },
      h('h4', {}, studyName(prediction.study), `: ${id}`),
      h('ol', { class: 'chain' },
        h('li', {}, h('span', { class: 'chain-level' }, 'Source'), h('span', {}, finding.refs[0].where, refDisclosure(finding.refs, 'All places'))),
        h('li', {}, h('span', { class: 'chain-level' }, 'What it says'), h('span', {}, finding.result, ` (${finding.stats})`)),
        h('li', {}, h('span', { class: 'chain-level' }, 'Recorded as'), h('span', {}, `Outcome analysed: ${value('target')}. Backing: ${value('test')}. Uncertainty: ${value('uncertainty')}. Direction: ${db.dimension.observed.value[finding.observed.sign].label}.`)),
        h('li', {}, h('span', { class: 'chain-level' }, 'Decided by rule'), h('span', {}, outcomeMark(row.outcome), ` Step ${row.step}: ${row.because}`))),
      h('p', {}, h('button', { type: 'button', class: 'link-button', 'aria-haspopup': 'dialog', onclick: () => actions.openDetail(prediction.id, id) }, 'Open this result')));
  }));
}

function madeSection(data) {
  return section('made', 'How the material was made',
    h('ol', { class: 'steps' },
      h('li', {}, h('strong', {}, 'Read. '), 'The three papers were read in full. We checked the figures, tables, Armstrong supplement, research archive and Hi Knowledge workbook. The original Drake Lab data files were unavailable.'),
      h('li', {}, h('strong', {}, 'Extract. '), `Every claim, measure and condition was written down as a short paraphrase with its place in the source: ${data.statements.length} statements. The extraction was done with AI assistance. Check the summaries against the cited passages.`),
      h('li', {}, h('strong', {}, 'Cut into units. '), `Each prediction specifies a cause, an outcome and an expected direction. Records link a prediction to a reported comparison or flag a gap. The three studies yield ${data.studyHypotheses.length} study hypotheses, ${data.predictions.length} predictions, ${Object.keys(db.finding).length} evidence records.`),
      h('li', {}, h('strong', {}, 'Classify. '), 'Every result was classified property by property, each with a reason. The outcome is computed from these properties by a rule that is printed below, never typed in.'),
      h('li', {}, h('strong', {}, 'Check. '), 'Wherever data or counts allow, the reported numbers were recomputed. The recomputations are shown beside the results and never change an outcome.')),
    h('p', { class: 'small' }, 'What this is not: no second person annotated the papers independently, so there is no measure of agreement between annotators. ',
      h('a', { href: repoFileUrl('docs/testing.md') }, 'docs/testing.md'), ' says what is checked automatically, and the review mode below offers a way to add independent judgements.'),
    h('h3', {}, 'One result of each study, from the source to the outcome'),
    tracedExamples());
}

function unitsSection(data) {
  const levels = data.units.levels;
  const estimates = Object.values(db.finding).reduce((sum, { finding }) => sum + finding.estimates.length, 0);
  const counts = (studyId) => {
    const predictions = data.predictions.filter((prediction) => !studyId || prediction.study === studyId);
    return [data.studyHypotheses.filter((entry) => !studyId || entry.study === studyId).length, predictions.length,
      new Set(predictions.flatMap((prediction) => prediction.findings.map((finding) => finding.analysis))).size,
      predictions.reduce((sum, prediction) => sum + prediction.findings.length, 0),
      predictions.reduce((sum, prediction) => sum + prediction.findings.reduce((inner, finding) => inner + finding.estimates.length, 0), 0)];
  };
  const result = evaluate(data, db.defaultChoice);
  return section('units', 'What is counted: five levels of evidence',
    h('p', {}, data.units.plain),
    scrollBox(h('table', { class: 'plain-table is-narrow', id: 'units-table' },
      h('caption', {}, `One hypothesis, ${studyCountWord()} independent data sets, ${estimates} structured estimates`),
      h('thead', {}, h('tr', {}, ['Study', 'Study hypotheses', 'Predictions', 'Analyses', 'Evidence records', 'Estimates'].map((label, index) => h('th', { scope: 'col', class: index ? 'num' : null }, label)))),
      h('tbody', {}, data.studies.map((study) => h('tr', {}, h('th', { scope: 'row' }, studyName(study.id)), counts(study.id).map((n) => h('td', { class: 'num' }, String(n)))))),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'All'), counts(null).map((n) => h('td', { class: 'num' }, String(n))))))),
    h('h3', {}, 'The same evidence counted at four levels'),
    scrollBox(h('table', { class: 'plain-table is-narrow', id: 'unit-sensitivity' },
      h('caption', {}, 'How many units have at least one result with this outcome (all results, default rule). A unit can appear in several columns.'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Counted as'), data.outcomes.map((outcome) => h('th', { scope: 'col', class: 'num' }, outcome.label)), h('th', { scope: 'col', class: 'num' }, 'Units'))),
      h('tbody', {}, levels.map((level) => h('tr', {}, h('th', { scope: 'row' }, level.label),
        data.outcomes.map((outcome) => h('td', { class: 'num' }, String(result.unitsByOutcome[outcome.id][level.id]))), h('td', { class: 'num' }, String(result.units[level.id]))))))),
    h('p', { class: 'small', id: 'units-note' }, 'Finer units are not more evidence: all results of a study rest on the same populations, ponds or pools. '
      + `At the level of studies, ${result.unitsByOutcome.supports.study} of the ${result.units.study} ${result.unitsByOutcome.supports.study === 1 ? 'has' : 'have'} at least one result that a test supports, `
      + `and ${result.unitsByOutcome.unclear.study} ${result.unitsByOutcome.unclear.study === 1 ? 'has' : 'have'} at least one that is not clear.`),
    h('h3', {}, 'Rules for cutting a paper into these units'),
    h('ol', { class: 'steps' }, data.units.rules.map((rule) => h('li', {}, rule))));
}

const STEP_NAME = { agreement: 'Agreement', expected: 'What the prediction says' };
const EXPECTED_WORD = { zero: 'there is no effect', positive: 'more brings more', negative: 'more brings less', none: 'no direction' };

// Both records address the same prediction. Read their labels from the default
// rule and keep the reader's own choice in Explore when opening a source.
function coverExample(data) {
  const pair = ['A-E3.1', 'A-E3.2'].map((id) => db.finding[id]);
  if (pair.some((entry) => entry?.prediction.id !== 'A-E3')) return null;
  const labels = pair.map(({ prediction, finding }) =>
    judge(data, valuesOf(prediction, finding, data.assessment.reporting.default)).outcome);
  if (labels[0] !== 'supports' || labels[1] !== 'inline') return null;
  const example = (index, explanation, action) => {
    const { prediction, finding } = pair[index];
    return h('div', {}, h('dt', {}, outcomeMark(labels[index])), h('dd', {},
      h('p', {}, explanation),
      h('button', { type: 'button', class: 'link-button', 'aria-haspopup': 'dialog',
        dataset: { goto: finding.id }, onclick: () => actions.openDetail(prediction.id, finding.id) }, action)));
  };
  return h('details', { class: 'more support-example' },
    h('summary', {}, 'Why two findings on plant cover get different labels'),
    h('p', {}, 'Armstrong et al. predicted that adding hydrilla more often would increase plant cover. Both findings point in that direction.'),
    h('dl', { class: 'support-pair' },
      example(0, 'In pools with hydrilla, the model linked more introductions to greater cover. The statistical test ruled out a zero effect.', 'Open the model result'),
      example(1, 'Before the flood, average cover was higher after two introductions than after one. The paper gave no test or interval for that comparison.', 'Open the comparison of averages')),
    state.rule !== db.defaultChoice.rule ? h('p', { class: 'small' }, 'These examples use the default rule. The details use the rule selected in Explore.') : null);
}

function supportGuide(data) {
  const item = (label, explanation) => h('div', {}, h('dt', {}, label), h('dd', {}, explanation));
  return h('div', { class: 'support-guide' },
    h('p', { class: 'support-intro' }, outcomeMark('supports'), ' under the default rule'),
    h('p', {}, 'The study must report a clear result for the comparison in question. What counts as support depends on what was predicted.'),
    h('dl', { class: 'support-pair' },
      item('An increase or decrease was predicted',
        'The result must go in the predicted direction. A statistical test or confidence interval must also rule out a zero effect.'),
      item('No effect was predicted',
        'The study must rule out effects large enough to matter. A non-significant result alone is not enough.')),
    coverExample(data));
}

function ruleSection(data) {
  const rules = data.assessment.rules;
  const reporting = data.assessment.reporting;
  const outcomesBy = (rule, option) => evaluate(data, { ...db.defaultChoice, rule: rule.id, reporting: option });
  const differing = Object.values(db.finding).map(({ finding, prediction }) => ({ id: finding.id,
    outcomes: rules.map((rule) => judge(data, valuesOf(prediction, finding, reporting.default), rule.id).outcome) })).filter((entry) => new Set(entry.outcomes).size > 1);
  const condition = (step) => (Object.keys(step.if).length
    ? Object.entries(step.if).map(([name, allowed]) => `${(db.dimension[name]?.label ?? STEP_NAME[name] ?? name).toLowerCase()} is ${allowed.map((value) => `‘${db.dimension[name]?.value[value]?.label ?? (name === 'expected' ? EXPECTED_WORD[value] : null) ?? data.agreement.values.find((entry) => entry.id === value)?.label ?? value}’`).join(' or ')}`).join(', and ')
    : 'otherwise');
  const showGuide = rules.find((rule) => rule.default)?.id === 'two-tier';
  return section('rule', showGuide ? 'When does a finding count as support?' : 'How findings are rated',
    showGuide ? supportGuide(data) : null,
    h('h3', {}, 'Full decision rules'),
    h('p', {}, 'The first matching step decides the label for each finding. All four rules are stored in the data file.'),
    rules.map((rule) => h('details', { class: 'more rule', dataset: { rule: rule.id } },
      h('summary', {}, rule.label, rule.default ? ' (default)' : '', ' · ', plural(rule.steps.length, 'step')),
      h('p', {}, rule.plain),
      h('ol', { class: 'steps rule-steps' }, rule.steps.map((step) => h('li', {}, h('span', { class: 'rule-if' }, `If ${condition(step)}: `.replace('If otherwise: ', 'Otherwise: ')), outcomeMark(step.then), h('span', { class: 'small' }, ` ${step.because}`)))))),
    h('h3', {}, 'How much depends on the rule'),
    scrollBox(h('table', { class: 'plain-table is-narrow', id: 'rule-sensitivity' },
      h('caption', {}, `Evidence records by outcome under each rule (all ${Object.keys(db.finding).length} results; results reported in two ways left open)`),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Rule'), data.outcomes.map((outcome) => h('th', { scope: 'col', class: 'num' }, outcome.label)))),
      h('tbody', {}, rules.map((rule) => { const result = outcomesBy(rule, reporting.default); return h('tr', {}, h('th', { scope: 'row' }, rule.label), data.outcomes.map((outcome) => h('td', { class: 'num' }, String(result.tally[outcome.id])))); })))),
    h('p', { class: 'small' }, `${Object.keys(db.finding).length - differing.length} of ${Object.keys(db.finding).length} results have the same outcome under all four rules. The others: `,
      differing.map((entry, index) => [index ? ', ' : '', h('button', { type: 'button', class: 'link-button', onclick: () => actions.openDetail(db.finding[entry.id].prediction.id, entry.id) }, entry.id)]), '.'),
    h('p', { class: 'small' }, reporting.plain, ' ', reporting.options.map((option) => `${option.label}: ${option.plain}`).join(' '),
      ` Mapped to the three values of the framework: ${data.outcomes.map((outcome) => `${outcome.label} → ${outcome.hoce}`).join('; ')}.`));
}

function propertiesSection(data) {
  const list = (level) => h('dl', { class: 'meanings' }, data.dimensions.filter((dimension) => dimension.level === level).map((dimension) =>
    h('div', {}, h('dt', {}, dimension.label), h('dd', {}, h('span', { class: 'meaning-question' }, dimension.question),
      h('span', { class: 'small' }, dimension.values.map((value) => (value.plain ? `${value.label} (${value.plain.replace(/\.$/, '')})` : value.label)).join('; '), '.', dimension.note ? ` ${dimension.note}` : '')))));
  return section('properties', 'The properties that are classified, and the requirements built on them',
    h('h3', {}, 'Once per prediction'), list('prediction'),
    h('h3', {}, 'For every evidence record'), list('finding'),
    h('h3', {}, 'Requirements'),
    h('p', {}, 'A requirement keeps an evidence record only if the listed properties have the listed values. A prediction remains only if one of its results meets every chosen requirement at once; properties of different results are never combined. Example: the cover on day 84 is tested, the count of pools with hydrilla on day 84 is not. ‘Tested’ together with ‘still there after introductions ended’ therefore keeps neither, although each property occurs somewhere among the results on the third introduction.'),
    h('dl', { class: 'meanings' }, data.requirements.flatMap((requirement) => requirement.options.slice(1).map((option) =>
      h('div', {}, h('dt', {}, `${requirement.label}: ${option.label}`), h('dd', {}, option.plain, ' ',
        h('span', { class: 'small' }, 'In the data: ', Object.entries(option.keep).map(([name, allowed]) => (name === 'successFacet'
          ? `meaning of success is ${allowed.map((value) => `‘${db.facet.success[value].label.toLowerCase()}’`).join(' or ')}`
          : `${db.dimension[name].label.toLowerCase()} is ${allowed.map((value) => `‘${db.dimension[name].value[value].label}’`).join(' or ')}`)).join('; '), '.')))))));
}

// --- the evidence base of the hypothesis --------------------------------------------------------------------------

function baseSection(data) {
  const slot = h('div', { class: 'base', id: 'base' }, h('p', { class: 'small' }, 'Loading the counts…'));
  const settings = { unit: 'publications', habitat: 'all' };
  const draw = (counts) => {
    const codes = counts.codes;
    const total = counts.habitats[settings.habitat];
    const split = (entry) => `${entry[`${settings.unit}_by_code`].map((n, index) => `${n} ${codes[index].toLowerCase()}`).join(', ')}`;
    const matrix = counts.matrix[settings.habitat];
    // where the workbook itself codes one of the three studies, and where we would place their predictions
    const groupOfEntry = (entry) => counts.successGroups.find((group) => group.entries.some((item) => item.entry === entry))?.id;
    const coded = (measure, group) => data.predictions.filter((prediction) => prediction.expert
      && prediction.expert.pressure.toLowerCase() === measure && groupOfEntry(prediction.expert.success) === group);
    const ours = (measure, group) => data.predictions.filter((prediction) =>
      prediction.relation.terms.some((term) => db.variable[term.variable].mapsTo.categories.includes(measure))
      && db.variable[prediction.relation.effect].mapsTo.categories.includes(group));
    const cellSum = counts.pressure.reduce((sum, row) => sum + counts.successGroups.reduce((inner, group) => inner + matrix[row.id][group.id][settings.unit], 0), 0);
    replace(slot,
      choiceGroup({ name: 'base-unit', label: 'Count', current: settings.unit, onPick: (id) => { settings.unit = id; draw(counts); },
        options: [{ id: 'publications', label: 'publications' }, { id: 'tests', label: 'tests (rows of the workbook)' }] }),
      choiceGroup({ name: 'base-habitat', label: 'Habitat', current: settings.habitat, onPick: (id) => { settings.habitat = id; draw(counts); },
        options: Object.entries(counts.habitatLabels).map(([id, label]) => ({ id, label })) }),
      h('p', { class: 'base-total', id: 'base-total' }, h('strong', {}, `${total[settings.unit]} ${settings.unit}`), `: ${split(total)}.`),
      scrollBox(h('table', { class: 'plain-table base-matrix', id: 'base-matrix' },
        h('caption', {}, `Measure of propagule pressure by measure of success: ${settings.unit}, ${counts.habitatLabels[settings.habitat].toLowerCase()}. In each cell: number, then supported / undecided / questioned.`),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Pressure measured as'), counts.successGroups.map((group) => h('th', { scope: 'col' }, group.label)))),
        h('tbody', {}, counts.pressure.map((row) => h('tr', {}, h('th', { scope: 'row' }, row.label),
          counts.successGroups.map((group) => {
            const cell = matrix[row.id][group.id];
            const mine = ours(row.id, group.id);
            const theirs = coded(row.id, group.id);
            return h('td', { dataset: { measure: row.id, group: group.id } },
              h('strong', {}, String(cell[settings.unit])), cell[settings.unit] ? h('span', { class: 'small' }, ` ${cell[`${settings.unit}_by_code`].join(' / ')}`) : null,
              theirs.length ? h('span', { class: 'base-coded' }, badge(theirs[0].study), h('span', { class: 'small' }, ` coded here by the workbook (${theirs.map((prediction) => prediction.id).join(', ')})`)) : null,
              mine.length ? h('span', { class: 'base-ours' }, [...new Set(mine.map((prediction) => prediction.study))].map((id) => badge(id)),
                h('span', { class: 'small' }, ` our placing: ${mine.map((prediction) => prediction.id).join(', ')}`)) : null);
          })))))),
      h('p', { class: 'small' }, `The cells add up to ${cellSum}, more than the ${total[settings.unit]} ${settings.unit}: one entry can fall into several cells. `,
        '‘Coded here by the workbook’ marks the two rows that the workbook has for Drake et al.; ‘our placing’ marks where the predictions of the three studies would stand by what they measure, which is our assignment and not an expert coding. A prediction with two causes, or a measure that fits two categories, stands in more than one cell. ',
        'We mapped the 15 workbook labels to four outcomes. For 28 of 119 rows, including both Drake entries, another mapping is plausible.'),
      h('details', { class: 'more', id: 'base-check' },
        h('summary', {}, 'How closely does the workbook reproduce the published hierarchy?'),
        h('p', {}, 'All 20 cells and the three judgement counts in each match Figure 16.1 on p. 150 of ',
          h('a', { href: 'https://doi.org/10.1079/9781780647647.0147' }, 'Jeschke and Starzer (2018)'),
          ' when counting publications across all habitats. Settlement and genetic fitness fall under other measures. Moving them to establishment and individual performance changes three cells. This checks the counts, without uniquely recovering the original coding.'),
        h('p', {}, 'The size branch has 44 publications in the figure and 45 if we ignore capitalisation. Retaining the lower-case entry in row 68 is necessary for our match to the cells. Subtotals overlap.'),
        h('p', {}, 'Figure 16.2 gives 15 freshwater publications, excluding seven that also cover other habitats. Our recount gives 31 experiments and 61 observational publications, 42 papers through 2008 and 50 thereafter. Six geographical counts on p. 150 differ by one.'),
        viewLink({ view: 'compare', part: 'O' }, {}, 'Compare the measures in the three studies'), ' · ',
        viewLink({ view: 'explore' }, {}, 'Inspect the predictions'), ' · ',
        h('a', { href: repoFileUrl('docs/statistical-audit.md') }, 'Methods and discrepancies')),
      h('h3', {}, 'When the evidence base was assembled'),
      scrollBox(h('table', { class: 'plain-table is-narrow', id: 'base-periods' },
        h('caption', { class: 'visually-hidden' }, 'Publications and tests in the workbook by period of publication'),
        h('thead', {}, h('tr', {}, ['Published', 'Publications', 'Supported', 'Undecided', 'Questioned', 'Tests'].map((label, index) => h('th', { scope: 'col', class: index ? 'num' : null }, label)))),
        h('tbody', {}, Object.entries(counts.periods).map(([period, entry]) => h('tr', {}, h('th', { scope: 'row' }, period.replace('-', ' to ')),
          h('td', { class: 'num' }, String(entry.publications)), entry.publications_by_code.map((n) => h('td', { class: 'num' }, String(n))), h('td', { class: 'num' }, String(entry.tests))))))),
      h('ul', { class: 'bullet' },
        h('li', {}, `The newest entries of the workbook are from ${counts.years[1]}; the file was last saved on 31 October 2017, and the network view is its 2020 version.`),
        h('li', {}, 'The main search on 27 April 2014 found 81 eligible papers. Searches of references and citing papers added 11 (p. 148). Kizuka et al. appeared on 12 June 2014, after the main search. The later searches are undated, so the reason for its absence is uncertain.'),
        h('li', {}, 'Armstrong et al. appeared online on 14 December 2026, long after the workbook was closed.'),
        h('li', {}, 'After trimming spaces and preserving case, the five branch totals match. For all 92 publications we count conflicting codes as undecided. This reproduces the overall split of 74, 7 and 11.')),
      h('h3', {}, 'Three ways of judging evidence'),
      scrollBox(h('table', { class: 'plain-table', id: 'frameworks' },
        h('caption', { class: 'visually-hidden' }, 'Three ways of judging evidence, compared'),
        h('thead', {}, h('tr', {}, h('td', {}), ['Hi Knowledge workbook', 'The authors of a paper', 'This explorer'].map((label) => h('th', { scope: 'col' }, label)))),
        h('tbody', {},
          h('tr', {}, h('th', { scope: 'row' }, 'Levels'), h('td', {}, 'Supported, undecided, questioned'), h('td', {}, 'Free text'), h('td', {}, data.outcomes.map((outcome) => outcome.label).join(', '))),
          h('tr', {}, h('th', { scope: 'row' }, 'Unit judged'), h('td', {}, 'A row: one measure of pressure and one of success in a publication'), h('td', {}, 'Usually the paper as a whole'), h('td', {}, 'One evidence record of one prediction')),
          h('tr', {}, h('th', { scope: 'row' }, 'Direction and test'), h('td', {}, 'Not recorded separately'), h('td', {}, 'As the authors choose'), h('td', {}, 'Recorded separately; a direction without a test is ‘in line’ or ‘against’')),
          h('tr', {}, h('th', { scope: 'row' }, 'No significant difference'), h('td', {}, 'Effect sizes matter. The chapter places no effect under questioning but gives no automatic rule for a large p-value (p. 149).'), h('td', {}, 'Check what the authors inferred in each case'), h('td', {}, 'Not clear; evidence against needs a test in the other direction or a shown absence of an effect')),
          h('tr', {}, h('th', { scope: 'row' }, 'Mixed results in one paper'), h('td', {}, 'Mixed evidence can be undecided. Rows can differ.'), h('td', {}, 'Summarized'), h('td', {}, 'Kept apart, result by result')),
          h('tr', {}, h('th', { scope: 'row' }, 'For these three studies'), h('td', {}, 'Drake et al.: two rows, both supported. The other two are not coded, and no coding is invented here.'), h('td', {}, 'See each prediction'), h('td', {}, tallyWords(evaluate(data, db.defaultChoice).tally)))))),
      h('p', { class: 'small' }, 'On p. 149, effects in the predicted direction support the hypothesis. Opposite effects or an absence of effect question it. Mixed evidence can be undecided. A wide interval can leave important effects possible in either direction. A claim of negligible effect needs a justified margin. Missing evidence supplies no verdict.'),
      h('p', { class: 'small' }, 'The details of every prediction set the four judgements side by side: workbook, authors, our rule, our own checks. ',
        h('a', { href: repoFileUrl('analysis/hi_knowledge_workbook_check_output.txt') }, 'The recount of the workbook'), ' is reproducible with scripts/check_hi_knowledge_workbook.py; the workbook itself is not redistributed.'));
  };
  if (db.extra.hik) draw(db.extra.hik);
  else {
    loadExtra('hik', 'data/hi_knowledge_counts.json').then((counts) => { draw(counts); actions.afterLoad?.(); })
      .catch((error) => replace(slot, h('p', { class: 'notice' }, `The counts could not be loaded (${error.message}). The other sections are not affected.`)));
  }
  const network = data.hypothesis.network;
  return section('base', 'The evidence base of the hypothesis',
    h('p', {}, `Hi Knowledge lists ${network.publications} publications for the propagule pressure hypothesis: ${network.supporting} supporting, ${network.undecided} undecided, ${network.questioning} questioning. `,
      'How large that base looks depends on what is counted and which habitats are included.'),
    slot);
}

// --- what each kind of source contributes ----------------------------------------------------------------------------

export const SOURCE_KINDS = [
  { id: 'abstract', label: 'Abstract' }, { id: 'text', label: 'Full text' }, { id: 'table', label: 'Tables' },
  { id: 'figure', label: 'Figures' }, { id: 'supplement', label: 'Supplements' }, { id: 'data', label: 'Archived data and code' },
];

/**
 * What a reader can do with one evidence record when only some kinds of source are read.
 * Computed from the places recorded for the result (`refs`, with their kind and the part of the paper),
 * the place of its test or estimate (`estimates[].ref`), what the abstract says about it (`abstract`)
 * and what our own recomputation needed (`recheckFrom`). `on` is a set of ids from SOURCE_KINDS.
 */
export function reach(finding, on) {
  const kindOf = (ref) => (ref.kind === 'text' && ref.part === 'abstract' ? 'abstract' : ref.kind);
  const body = finding.refs.filter((ref) => kindOf(ref) !== 'abstract');
  const inReach = body.filter((ref) => on.has(kindOf(ref)));
  const backing = finding.estimates.map((estimate) => finding.refs[estimate.ref]).filter(Boolean);
  const fromAbstract = on.has('abstract') ? finding.abstract.value : 'silent';
  const found = inReach.length > 0;
  const recomputed = found && finding.recheckFrom.length > 0 && finding.recheckFrom.every((kind) => on.has(kind));
  return {
    found,                                                                    // reported somewhere in what is read
    paths: new Set(inReach.map(kindOf)).size,                                 // kinds of source that each lead to it
    abstractOnly: !found && fromAbstract !== 'silent',                        // known from the abstract, not checkable
    misled: !found && fromAbstract === 'differs',                             // ... and the abstract says something else than the body
    backed: found && (backing.length === 0 || backing.some((ref) => on.has(kindOf(ref)))),   // its test or estimate is in reach (or it has none)
    corrects: found && fromAbstract === 'differs',                            // the body corrects what the abstract says
    contradictory: found && finding.classification.consistency.value === 'inconsistent',   // the paper itself reports it in two ways
    recomputed,                                                               // we could recompute it from this material
    qualified: recomputed && (finding.classification.recheck.value === 'fragile' || ['qualifies', 'differs'].includes(finding.ownCheck?.effect)),
    notSeparable: found && finding.classification.separability.value === 'no', // no source can separate the cause from what goes with it
  };
}

const REACH_COLUMNS = [
  ['found', 'Found', 'The result is reported in what is read.'],
  ['abstractOnly', 'Abstract only', 'Mentioned in the abstract; nothing to check it against.'],
  ['backed', 'With its test or estimate', 'The place that holds the test, estimate or counts is read.'],
  ['corrects', 'Corrects the abstract', 'The body of the paper reports something else than the abstract.'],
  ['contradictory', 'Stays contradictory', 'The paper reports the result in two ways; more reading does not resolve it.'],
  ['recomputed', 'Recomputed', 'We could recompute it from this material.'],
  ['qualified', 'Qualified by that', 'The recomputation narrows or changes what the result shows.'],
  ['notSeparable', 'Not separable', 'No source can separate the cause from what goes with it.'],
];

function sourcesSection(data) {
  const all = Object.values(db.finding);
  const tally = (list, on) => {
    const rows = list.map(({ finding }) => reach(finding, on));
    return Object.fromEntries(REACH_COLUMNS.map(([key]) => [key, rows.filter((row) => row[key]).length]));
  };
  const head = (first) => h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, first),
    REACH_COLUMNS.map(([, label, plain]) => h('th', { scope: 'col', class: 'num', title: plain }, label))));
  const cells = (counts) => REACH_COLUMNS.map(([key]) => h('td', { class: 'num', dataset: { column: key } }, String(counts[key])));

  const cumulative = SOURCE_KINDS.map((kind, index) => ({ kind, on: new Set(SOURCE_KINDS.slice(0, index + 1).map((entry) => entry.id)) }));
  const on = new Set(SOURCE_KINDS.map((kind) => kind.id));
  const out = h('div', { class: 'reach-out', id: 'reach-out', 'aria-live': 'polite' });
  const draw = () => {
    const single = all.filter(({ finding }) => { const row = reach(finding, on); return row.found && row.paths === 1; });
    const lost = all.filter(({ finding }) => !reach(finding, on).found && reach(finding, new Set(SOURCE_KINDS.map((kind) => kind.id))).found);
    replace(out,
      scrollBox(h('table', { class: 'plain-table reach-table', id: 'reach-table' },
        h('caption', {}, `With the sources ticked above: ${[...on].length ? SOURCE_KINDS.filter((kind) => on.has(kind.id)).map((kind) => kind.label.toLowerCase()).join(', ') : 'none'}`),
        head('Study'),
        h('tbody', {}, data.studies.map((study) => h('tr', { dataset: { study: study.id } }, h('th', { scope: 'row' }, studyName(study.id)),
          cells(tally(all.filter(({ prediction }) => prediction.study === study.id), on))))),
        h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, `All ${all.length} results`), cells(tally(all, on)))))),
      h('p', { class: 'small', id: 'reach-lost' }, lost.length
        ? [`${lost.length} ${lost.length === 1 ? 'result is' : 'results are'} no longer found: `, lost.map(({ finding, prediction }, index) => [index ? ', ' : '',
          h('button', { type: 'button', class: 'link-button', onclick: () => actions.openDetail(prediction.id, finding.id) }, finding.id)]), '. ']
        : 'Every result is still found. ',
      `${single.length} of the results found rest on one kind of source alone; the others can be reached through two or three kinds, so that losing one of them does not lose the result.`));
  };
  draw();
  const differs = all.filter(({ finding }) => finding.abstract.value === 'differs');
  const supplements = data.statements.filter((statement) => statement.refs.some((ref) => ref.kind === 'supplement'));
  const archive = data.statements.filter((statement) => statement.refs.some((ref) => ref.kind === 'dataset'));
  return section('sources', 'Sources, and what each kind of source contributes',
    h('p', {}, `The ${all.length} records distinguish the source for a comparison or gap, the location of any test or estimate, coverage in the abstract and the inputs for our checks. `,
      'From that the tables are computed. They describe where information is available; they do not measure what a language model would extract from it.'),
    h('h3', {}, 'Reading more, step by step'),
    scrollBox(h('table', { class: 'plain-table reach-table', id: 'reach-steps' },
      h('caption', {}, `Number of the ${all.length} evidence records, with each kind of source added to the ones above it`),
      head('Read'),
      h('tbody', {}, cumulative.map(({ kind, on: set }, index) => h('tr', { dataset: { upto: kind.id } },
        h('th', { scope: 'row' }, index ? `+ ${kind.label.toLowerCase()}` : `${kind.label} only`), cells(tally(all, set))))))),
    h('dl', { class: 'meanings reach-meanings' }, REACH_COLUMNS.map(([, label, plain]) => h('div', {}, h('dt', {}, label), h('dd', {}, plain)))),
    h('ul', { class: 'bullet' },
      h('li', {}, 'An abstract alone finds no result in a form that can be checked, and for ', String(differs.length), ' results it says something that the body of the paper does not bear out: ',
        differs.map(({ finding, prediction }, index) => [index ? ', ' : '', h('button', { type: 'button', class: 'link-button', onclick: () => actions.openDetail(prediction.id, finding.id) }, finding.id)]), '.'),
      h('li', {}, 'Supplements add no evidence record here. They carry design facts and one set of intervals: ', supplements.map((statement, index) => [index ? ', ' : '',
        h('button', { type: 'button', class: 'link-button', onclick: () => actions.goTo(statement.id) }, statement.title)]), '.'),
      h('li', {}, `Recomputation needs the printed node counts of the trees (ponds) or the archived data and code (rock pools). For the laboratory study nothing is published from which a result could be recomputed. ${archive.length} of our notes rest on the archive.`),
      h('li', {}, 'What no source settles: whether the stand-ins for arrivals in the pond survey track arrivals, and every result that the paper itself reports in two ways.')),
    h('h3', {}, 'Leave a source out'),
    h('fieldset', { class: 'reach-controls' }, h('legend', {}, 'Sources that are read'),
      SOURCE_KINDS.map((kind) => h('label', { class: 'assumption' },
        h('input', { type: 'checkbox', name: 'reach', value: kind.id, checked: true, onchange: (event) => { if (event.target.checked) on.add(kind.id); else on.delete(kind.id); draw(); } }),
        h('span', {}, kind.label)))),
    out,
    h('p', { class: 'small' }, 'Testing what a system actually extracts is a separate matter; the repository has a clearly labelled test bench for it (',
      h('a', { href: repoFileUrl('evaluation/README.md') }, 'evaluation/README.md'), ').'),
    h('h3', {}, 'The sources'),
    scrollBox(h('table', { class: 'plain-table', id: 'sources-table' },
      h('caption', { class: 'visually-hidden' }, 'The sources, what was read of each, and their terms of use'),
      h('thead', {}, h('tr', {}, ['Source', 'What was read', 'Terms of use'].map((label) => h('th', { scope: 'col' }, label)))),
      h('tbody', {}, data.documents.map((doc) => h('tr', { dataset: { doc: doc.id } },
        h('th', { scope: 'row' }, doc.citation, ' ', h('a', { href: repoFileUrl(doc.url), ...(/^https?:/.test(doc.url) ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, doc.urlLabel, /^https?:/.test(doc.url) ? hidden(' (opens in a new tab)') : null)),
        h('td', {}, doc.read), h('td', {}, doc.licence ?? '')))))));
}

function filesSection() {
  const file = (path, text) => h('li', {}, h('a', { href: repoFileUrl(path) }, path), ` ${text}`);
  return [
    section('graph', 'As a knowledge graph',
      h('p', {}, 'The predictions and their results are also written in the vocabulary of the Open Research Knowledge Graph, using the templates that Hi Knowledge and the ORKG developed for invasion biology. Nothing is published to the ORKG from here.'),
      h('ul', { class: 'bullet' },
        file('exports/orkg/README.md', 'the mapping, what it loses, and proposed extensions, each marked as ours'),
        file('exports/orkg/evidence.ttl', 'the export in Turtle'),
        file('exports/orkg/mapping.json', 'which field goes to which template property'))),
    section('dataset', 'As a test bench for extraction',
      h('p', {}, 'The same material is packaged as tasks for testing how well a system extracts structured evidence from the three papers: from single numbers to linked statements, conflicts between parts of a paper, and questions that cannot be answered. The reference answers were produced with AI assistance and checked against the sources; they are not an independent human gold standard.'),
      h('ul', { class: 'bullet' },
        file('evaluation/README.md', 'tasks, scoring and what has and has not been validated'),
        file('evaluation/tasks.json', 'the tasks with reference answers, sources and typical errors'),
        file('extraction/README.md', 'a pipeline for running and scoring extraction procedures, and the runs made so far'))),
    section('review', 'Assess a result yourself',
      h('p', {}, 'Read the source, answer seven questions about the result, then compare your answers with ours. You can choose “cannot tell”. The review covers all results, regardless of your filters in Explore.'),
      h('p', { class: 'small', id: 'review-scope' },
        'A temporary review ends when you reload the page. The device option reads previous ratings and stores ratings, notes and their type in this browser until you clear them. Anyone using this profile may see them. Both options let you save and compare files. The explorer does not upload ratings or notes. Avoid personal or confidential information. ',
        h('a', { id: 'review-privacy', href: document.getElementById('legal-notice').href,
          target: '_blank', rel: 'noreferrer noopener' }, 'Privacy and legal notice (opens in a new tab)')),
      h('p', { class: 'review-actions' },
        h('button', { type: 'button', class: 'button', id: 'review-memory', 'aria-controls': 'review-area', 'aria-describedby': 'review-scope', onclick: () => startReview(false) }, 'Start a temporary review'),
        h('button', { type: 'button', class: 'button', id: 'review-start', 'aria-controls': 'review-area', 'aria-expanded': 'false', 'aria-describedby': 'review-scope', onclick: () => startReview(true) }, 'Review with saved ratings on this device')),
      h('div', { id: 'review-area', hidden: true })),
    section('files', 'Files, checks and how to reproduce them',
      h('ul', { class: 'bullet' },
        file('data/evidence.json', 'everything this page shows'),
        file('data/evidence.schema.json', 'its schema'),
        file('data/findings.csv', 'one row per evidence record'),
        file('data/predictions.csv', 'one row per prediction'),
        file('data/conclusions.json', 'the small models behind the three questions'),
        file('data/trace.json', 'for every result: its record, sources, recomputations and tests'),
        file('docs/data-model.md', 'the data model and the consistency conditions'),
        file('docs/statistical-audit.md', 'every recomputation, with its limits'),
        file('docs/reproduce.md', 'one command per level: quick, full, scientific'),
        file('docs/testing.md', 'what the automated tests cover')),
      h('p', { class: 'small' }, 'The page has no dependencies and no build step. It loads no script, font or data from another server.')),
  ];
}

async function startReview(useDevice) {
  const area = document.getElementById('review-area');
  const toggle = document.getElementById('review-start');
  if (area.hasAttribute('aria-busy')) return;
  if (area.querySelector('#review')) {
    area.hidden = !area.hidden;
    toggle.setAttribute('aria-expanded', String(!area.hidden));
    toggle.textContent = area.hidden ? 'Resume the review mode' : 'Close the review mode';
    actions.focusOn(toggle);
    return;
  }
  area.hidden = false;
  area.setAttribute('aria-busy', 'true');
  toggle.setAttribute('aria-expanded', 'true');
  try {
    const review = await import('./review.js');
    if (!area.isConnected) return;
    review.connect(actions);
    await review.renderReview(area, useDevice);
    if (!area.isConnected) return;
    document.getElementById('review-memory').remove();
    toggle.textContent = 'Close the review mode';
    actions.focusOn(toggle);
  } catch (error) {
    toggle.textContent = 'Review with saved ratings on this device';
    toggle.setAttribute('aria-expanded', 'false');
    replace(area, h('p', { class: 'notice' }, `The review mode could not be loaded (${error.message}). The rest of the page is not affected.`));
  } finally {
    area.removeAttribute('aria-busy');
  }
}

export function renderMethod(container) {
  const data = db.data;
  const sections = [['made', 'How it was made'], ['units', 'Units'], ['rule', 'Rule'], ['properties', 'Properties'], ['base', 'Evidence base'], ['sources', 'Sources'], ['graph', 'Knowledge graph'], ['dataset', 'Test bench'], ['review', 'Assess a result yourself'], ['files', 'Files']];
  replace(container, h('div', { class: 'wrap' },
    viewHeading('view-h', 'Method and sources',
      'How the statements were made, what is counted, how an outcome is decided, what the hypothesis rests on elsewhere, and where every file is.'),
    h('nav', { class: 'toc', 'aria-label': 'Sections of this view' }, h('ul', {}, sections.map(([id, label]) =>
      h('li', {}, h('a', { href: hrefFor({ view: 'method', section: id }), onclick: (event) => { event.preventDefault(); actions.setState({ section: id }); actions.focusOn(document.getElementById(`sec-${id}-h`)); } }, label))))),
    madeSection(data), unitsSection(data), ruleSection(data), propertiesSection(data), baseSection(data), sourcesSection(data), filesSection()));
}

/** One comparison, using the same evidence requirement as Explore, with its own local selection. */
function evidenceSwitch(tested) {
  const count = tested.units.finding;
  const total = tested.findings.length;
  const label = db.requirement.tested.options.find((item) => item.id === 'tested').label;
  return h('div', { class: 'evidence-switch' },
    choiceGroup({
      name: 'evidenceFilter', label: 'Compare', current: state.evidenceFilter,
      options: [{ id: 'any', label: `All evidence records (${total})` }, { id: 'tested', label: `${label} (${count})` }],
      onPick: (id) => actions.setState({ evidenceFilter: id }, id === 'tested'
        ? `${count} of ${total} evidence records meet this filter. ${total - count} excluded.`
        : `Showing all ${total} evidence records.`),
    }),
    h('p', { class: 'small' }, 'A result counts as tested if the paper reports a significance test or an interval for it. The result can be non-significant.'));
}

/** Show individual records because one prediction can have both included and excluded results. */
function testedColumn(study, result) {
  const rows = result.findings.filter((row) => row.study === study.id);
  const kept = rows.filter((row) => row.kept);
  const out = rows.filter((row) => !row.kept);
  const count = kept.length;
  const total = rows.length;
  const excludedLabel = out.length === 1 ? 'Show the excluded record' : `Show the ${out.length} excluded records`;
  function entries(subset) {
    const groups = new Map();
    for (const row of subset) {
      if (!groups.has(row.prediction)) groups.set(row.prediction, []);
      groups.get(row.prediction).push(row);
    }
    return Array.from(groups, ([id, items]) => {
      const prediction = db.prediction[id];
      const guide = study.id === 'kizuka2014' ? pondComparisons[id] : null;
      const title = guide?.question ?? prediction.short;
      const tag = items[0].kept ? 'h5' : 'h4';
      return h('div', { class: 'test-group', dataset: { prediction: id } },
        h(tag, {}, title),
        guide?.intro ? h('p', { class: 'test-intro' }, guide.intro) : null,
        h('ul', { class: 'test-records' }, items.map((row) => {
          const { finding } = db.finding[row.id];
          const test = finding.classification.test ?? prediction.classification.test;
          const guideRow = guide?.records[row.id];
          return h('li', { dataset: { record: row.id } },
            h('button', { type: 'button', class: 'link-button', 'aria-haspopup': 'dialog',
              dataset: { goto: row.id }, onclick: () => actions.openDetail(prediction.id, row.id) },
              guideRow?.[0] ?? finding.label, hidden(` · ${title}`)),
            guideRow ? h('span', { class: 'test-record-label' }, guideRow[1]) : null,
            row.kept ? outcomeMark(row.outcome) : h('span', { class: 'test-reason' }, db.dimension.test.value[test.value].label));
        })));
    });
  }
  const empty = study.id === 'kizuka2014' && total > 0 && !count
    && rows.every((row) => db.finding[row.id].finding.classification.test?.value === 'model');
  return h('section', { class: 'col tested-column', dataset: { study: study.id }, 'aria-label': study.label },
    h('h3', {}, studyName(study.id)),
    h('p', { class: 'test-count' }, h('strong', {}, count
      ? `${count} of ${total} records meet this filter`
      : total ? `None of the ${total} records meets this filter` : 'No evidence records')),
    empty ? [
      h('p', {}, 'The researchers found patterns. For example, they caught bluegill more often in ponds that received reservoir water.'),
      h('p', {}, `The filter leaves out all ${total === 9 ? 'nine' : total} results because the paper reports no separate significance test or interval for any of them.`),
    ] : null,
    out.length ? h('details', { class: 'more test-omitted' },
      h('summary', {}, excludedLabel, hidden(` · ${study.label}`)), entries(out)) : null,
    count ? h('div', { class: 'test-kept' }, h('h4', {}, 'Statistically tested'), entries(kept)) : null);
}

/** Kizuka et al. (2014), Figures 3 and 4. A question can have different answers in the same ponds. */
const pondComparisons = {
  'K-E1': {
    question: 'Did the models use reservoir water to predict where bluegill were caught?',
    intro: 'The researchers analysed the same 64 ponds three times. Each model considered a different clue to where people might introduce fish.',
    records: {
      'K-E1.1': ['Two models used the reservoir connection (Figures 3A and 3C)', 'One model considered pond visibility, the other the share of urban land. Both first divided the ponds by whether they received reservoir water.'],
      'K-E1.2': ['One model used road density alone (Figure 3B)', 'This model made no distinction between ponds with and without reservoir water.'],
    },
  },
  'K-E2': {
    question: 'Which clues did the models use to predict where bluegill were caught?',
    records: {
      'K-E2.1': ['Pond visibility (Figure 3A)', 'Among ponds without reservoir water, the model grouped ponds by how visible they were from roads.'],
      'K-E2.2': ['Road density (Figure 3B)', 'The model grouped all 64 ponds by road density.'],
      'K-E2.3': ['Urban land (Figure 3C)', 'The model used only the reservoir connection. The share of urban land played no part in that grouping.'],
    },
  },
  'K-E3': {
    question: 'Did the same clues help the models predict where largemouth bass were caught?',
    intro: 'All three models grouped the ponds by chlorophyll a concentration alone.',
    records: {
      'K-E3.1': ['Pond visibility (Figure 4)', 'The model did not use visibility from roads.'],
      'K-E3.2': ['Road density (Figure 4)', 'The model did not use road density.'],
      'K-E3.3': ['Urban land (Figure 4)', 'The model did not use the share of urban land.'],
    },
  },
  'K-E4': {
    question: 'Did the models use reservoir water to predict where largemouth bass were caught?',
    records: {
      'K-E4.1': ['All three models (Figure 4)', 'None used the reservoir connection to divide the ponds.'],
    },
  },
};
