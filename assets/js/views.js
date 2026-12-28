/*
 * Overview, explorer, and the details of one prediction.
 *
 * Everything shown is computed from data/evidence.json by rules.js: which
 * evidence records meet the chosen requirements, what each of them counts
 * for, and which text explains the selection.
 */

import { h, hidden, replace, verbatim, scrollBox } from './dom.js';
import { db, findPredictions, state, DEFAULT_STATE, UNITS, choice, choiceNames, requirementNames, isDefaultChoice, hrefFor, pinnedChoice, choiceToText, requirementsToText, writeHash, loadExtra, repoFileUrl } from './store.js';
import { evaluate, compare, readingFor, readingsShown, valuesOf, judge, expectedSign, smallestChanges, idleRequirements, acrossAllChoices } from './rules.js';
import { badge, studyName, studyCountWord, outcomeIcon, outcomeMark, findingMarks, studyStrip, tallyWords, basisTag, refDisclosure, refsOfStatements, noteDisclosure, choiceGroup, viewHeading, facts } from './parts.js';
import { timelineFigure, forestPlot, poolCount, poolGroups } from './charts.js';

/** How the authors themselves read a result. 'against' occurs in none of the three studies; it is part of the vocabulary so that a study whose authors conclude against the hypothesis can be recorded. */
const AUTHORS_READ = { supports: 'Read as support', mixed: 'Reported in two ways', 'no effect': 'Reported as no effect', against: 'Read as evidence against', 'not stated': 'No conclusion stated' };

let actions = {};
export function connect(appActions) { actions = appActions; }

const predictionsOf = (studyId) => db.data.predictions.filter((prediction) => prediction.study === studyId);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const UNIT_WORD = { finding: ['evidence record', 'evidence records'], prediction: ['prediction', 'predictions'], hypothesis: ['study hypothesis', 'study hypotheses'], study: ['study', 'studies'] };
const unitTotal = () => ({ finding: Object.keys(db.finding).length, prediction: db.data.predictions.length, hypothesis: db.data.studyHypotheses.length, study: db.data.studies.length });

/** A link that changes the view without reloading; opens normally in a new tab. */
export function viewLink(patch, attributes, ...children) {
  return h('a', { href: hrefFor({ test: null, result: null, ...patch }), ...attributes,
    onclick: (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      actions.go(patch, attributes.focus ?? null);
    } }, children);
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

const contrastText = (id, studyId) => db.data.contrasts.find((contrast) => contrast.id === id).perStudy[studyId];

// Keep explanations open when the definition changes. This only affects the
// current page, never the counts, shared address or ratings on the device.
const explainedStudies = new Set();

function keepControlVisible({ currentTarget }) {
  if (currentTarget.matches(':focus-visible')) {
    currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }
}

function studyExplanation(study, wholeStudy, hasFinding) {
  const overview = explainedStudies.has(study.id);
  const panel = h('div', { class: 'study-evidence', id: `explanation-${study.letter}`, hidden: hasFinding && !overview },
    study.cardEvidence.split('\n').map((paragraph, index) =>
      h('p', {}, index === 0 && !wholeStudy ? h('strong', {}, 'Across the whole study. ') : null, paragraph)));
  const label = () => panel.hidden ? (wholeStudy ? 'Explain findings' : 'Whole study findings') : 'Hide explanation';
  const text = h('span', {}, label());
  const toggle = hasFinding ? h('button', {
    class: 'button study-toggle', type: 'button', 'aria-controls': panel.id, 'aria-expanded': String(!panel.hidden),
    onfocus: keepControlVisible,
    onclick: ({ currentTarget }) => {
      panel.hidden = !panel.hidden;
      currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
      text.textContent = label();
      if (panel.hidden) {
        explainedStudies.delete(study.id);
      } else {
        explainedStudies.add(study.id);
        // Keep the control and the beginning of a long explanation together.
        const top = currentTarget.getBoundingClientRect().top;
        const bar = document.querySelector('.top')?.getBoundingClientRect().bottom ?? 0;
        const excess = panel.getBoundingClientRect().bottom + 12 - window.innerHeight;
        if (excess > 0) window.scrollBy({ top: Math.min(excess, Math.max(0, top - bar - 12)), behavior: 'instant' });
      }
    },
  }, h('span', { class: 'study-sign', 'aria-hidden': 'true' }), text, hidden(` for ${study.label}`)) : null;
  const compare = viewLink({ view: 'compare', part: 'H' }, { class: 'study-more', onfocus: keepControlVisible },
    'Compare studies', hidden(` including ${study.label}`));
  return h('div', { class: 'study-detail' }, h('div', { class: 'study-tools' }, toggle, compare), panel);
}

function studyColumn(study, result) {
  const rows = result.findings.filter((row) => row.study === study.id);
  const kept = rows.filter((row) => row.kept).length;
  const wholeStudy = state.success === db.defaultChoice.success;
  const finding = study.cardFinding?.trim();
  return h('article', { class: 'study-col', dataset: { study: study.id }, 'aria-labelledby': `study-${study.letter}` },
    h('p', { class: 'study-kicker' }, study.kicker),
    h('h2', { id: `study-${study.letter}` }, studyName(study.id)),
    h('p', { class: 'study-system' }, study.systemShort),
    h('p', { class: 'study-count' }, studyStrip(study.id, result), ' ',
      h('span', { class: 'study-count-text' }, kept === rows.length ? `${plural(rows.length, 'evidence record')}` : `${kept} of ${plural(rows.length, 'evidence record')} remain`)),
    facts([
      ['Arrivals', study.cardPressure],
      ['Success', contrastText('X-M1', study.id)],
      wholeStudy && finding ? ['Finding', finding] : null,
    ], 'facts study-facts'),
    timelineFigure(study),
    studyExplanation(study, wholeStudy, Boolean(finding)));
}

/** After a choice, bring its consequence into the window if it lies outside: on a phone the options fill the screen. */
function reveal(element) {
  if (!element) return;
  const box = element.getBoundingClientRect();
  const bar = document.querySelector('.top')?.getBoundingClientRect().bottom ?? 0;
  if (box.top >= bar && box.bottom <= window.innerHeight) return;
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const shortcuts = element.querySelector('.record-links');
  const choice = document.querySelector('.ladder input:checked')?.closest('label');
  // On a very short screen show the selection and its meaning first. Further actions follow below.
  if (shortcuts && choice && box.bottom > window.innerHeight) {
    const room = choice.getBoundingClientRect().top - bar - 4;
    const distance = box.bottom - window.innerHeight + 20;
    if (room >= 0 && distance > room) {
      window.scrollBy({ top: Math.min(room, Math.max(0, box.bottom - window.innerHeight + 8)), behavior });
      return;
    }
  }
  element.scrollIntoView({ block: 'nearest', behavior });
}

function recordButton(row, label, style = 'button record-open') {
  return h('button', { type: 'button', class: style, dataset: { record: row.id }, 'aria-haspopup': 'dialog',
    onclick: (event) => {
      // A pointer click does not focus a button in every browser. Escape should return here.
      event.currentTarget.focus({ preventScroll: true });
      actions.openDetail(row.prediction, row.id);
    } }, label);
}

/** Preserve direct access to one or two records, even when no explanation applies. */
function recordLinks(result) {
  if (result.units.finding < 1 || result.units.finding > 2) return null;
  return h('div', { class: 'record-links', role: 'group', 'aria-label': 'Open the remaining evidence' },
    result.findings.filter((row) => row.kept).map((row) =>
      recordButton(row, ['Open ', row.id, ' · ', db.finding[row.id].finding.label])));
}

/** The description belongs to one survey. Recount the actual observations used by the Numbers view.
 * If the data or comparison changes, keep the full records available without a stale interpretation. */
function finalSurvey() {
  const reading = db.data.readings.find((r) => r.id === 'unsupplied');
  const context = reading?.overviewContext;
  const items = reading?.overviewItems;
  const figure = db.data.figures.armstrongPools;
  if (!context?.setup?.trim() || !context.title?.trim() || !items?.length || !figure || figure.study !== context.study ||
      figure.surveys.at(-1) !== 84 || figure.introductions.join(',') !== '0,28,56' || figure.flood !== 52 ||
      figure.pools.length !== 90 || items.length !== reading.expect?.by?.length ||
      !reading.expect.by.every((id) => items.some((item) => item.record === id))) return null;

  const entries = [];
  for (const item of items) {
    const source = db.finding[item.record];
    const finding = source?.finding;
    const guide = item.guide;
    if (!guide || ![guide.setup, guide.prediction, guide.column, guide.meaning, guide.limit, item.heading, item.message]
      .every((text) => text?.trim()) || !finding || source.prediction.study !== context.study || finding.term !== guide.term ||
        finding.schedule?.surveys?.join(',') !== '84' || finding.classification.test.value !== 'descriptive' ||
        finding.observed.sign !== 'positive' || !['fragments', 'assigned'].includes(guide.grouping)) return null;
    const rows = poolGroups(figure, guide.grouping).map((group) => ({
      level: group.level, ...poolCount(group.pools, figure.surveys.length - 1),
    }));
    if (rows.length !== guide.counts?.length || !rows.every(({ level, yes, n, missing }, index) => {
      const check = guide.counts[index];
      return !missing && check && check.level === level && check.present === yes && check.total === n;
    })) return null;
    entries.push({ ...item, rows });
  }
  return { context, entries, reading };
}

/** On the landing page identify the selection, leaving the interpretation to Explore. */
function overviewReading(result, reading) {
  const linkable = choiceNames().every((name) => name === 'success' || state[name] === db.defaultChoice[name]);
  let label = reading?.brief ?? reading?.text ?? '';
  if (reading?.id === 'unsupplied') {
    const survey = finalSurvey();
    const kept = result.findings.filter((row) => row.kept);
    const matches = survey && survey.entries.length === kept.length && kept.every((row) =>
      row.study === survey.context.study && survey.entries.some((item) => item.record === row.id) &&
      reading.expect.only_outcomes.includes(row.outcome));
    label = matches ? 'One plant experiment meets this definition. The researchers checked for the plant after they stopped adding pieces.'
      : tallyWords(result.tally);
    if (linkable && matches) {
      return [h('p', { class: 'ladder-reading' }, label),
        h('div', { class: 'record-links', role: 'group', 'aria-label': 'Open the remaining evidence' },
          survey.entries.map((item) => recordButton(result.finding[item.record],
            ['Open result · ', item.heading, hidden(' (' + item.record + ')')])))];
    }
  }
  return [h('p', { class: 'ladder-reading' }, label), linkable ? recordLinks(result) : null];
}

function selectedGuides(result) {
  if (result.units.finding < 1 || result.units.finding > 2) return null;
  const survey = finalSurvey();
  if (!survey) return null;
  const entries = survey.entries.filter((item) => result.finding[item.record]?.kept);
  if (entries.length !== result.units.finding || entries.some((item) =>
    result.finding[item.record].study !== survey.context.study)) return null;
  return { ...survey, entries };
}

function explainSelection(result, selected) {
  const { entries, context, reading } = selected;
  const both = entries.length === 2;
  const standard = entries.every((item) => reading.expect.only_outcomes.includes(result.finding[item.record].outcome));
  const lead = both ? reading.brief : 'This result fits the hypothesis. The paper reports no statistical test for this final count.';
  return h('section', { class: 'selection-explanation', dataset: { study: context.study }, 'aria-labelledby': 'selection-title' },
    h('div', { class: 'study-context', dataset: { study: context.study } },
      h('h2', { id: 'selection-title' }, both ? context.title : 'One comparison from the plant experiment'),
      h('p', {}, context.setup),
      h('p', { class: 'selection-question' }, both
        ? 'Was the plant more likely to remain if the team added more pieces at a time or added them more often?'
        : entries[0].guide.prediction)),
    h('ul', { class: 'selection-notes', 'aria-label': 'What the selected results mean' },
      entries.map((item) => h('li', { dataset: { explanation: item.record } },
        h('h3', {}, item.heading),
        h('p', {}, item.message),
        recordButton(result.finding[item.record], ['View counts and explanation', hidden(' for ' + item.heading + ' (' + item.record + ')')],
          'button is-primary record-open')))),
    h('p', { class: 'selection-conclusion' }, standard ? lead :
      'The paper reports no statistical test for these final counts. The assessment rule you chose determines how each result is labelled.'));
}

/** Describe this comparison in everyday language before showing the technical record. */
function explainFinding(entry, study) {
  const { guide, rows } = entry;
  const step = (number, title, content) => h('div', { class: 'guide-step' },
    h('h5', {}, h('span', { 'aria-hidden': 'true' }, String(number)), title), content);
  return h('div', { class: 'finding-guide', dataset: { study } },
    step(1, 'What did the researchers study?', h('p', {}, guide.setup)),
    step(2, 'What does the hypothesis predict?', h('p', {}, guide.prediction)),
    step(3, 'What did they find?',
      h('table', { class: 'guide-counts' },
        h('caption', { class: 'visually-hidden' }, 'Presence of hydrilla after 12 weeks, grouped by ' + guide.column.toLowerCase()),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, guide.column),
          h('th', { scope: 'col' }, 'Pools with the plant after 12 weeks'))),
        h('tbody', {}, rows.map(({ level, yes, n }) => h('tr', {},
          h('th', { scope: 'row' }, String(level)), h('td', {}, h('strong', {}, String(yes)), ' of ', String(n))))))),
    step(4, 'What does this mean for the hypothesis?', [
      h('p', {}, guide.meaning), h('p', { class: 'guide-limit' }, guide.limit),
    ]));
}

/** The first interaction of the page: one requirement, three options, and the counts that follow from it. */
function ladder(result, insight) {
  const requirement = db.requirement.success;
  const reading = readingFor(db.data, { ...DEFAULT_STATE, success: state.success }, 'lead') ?? readingFor(db.data, { ...DEFAULT_STATE, success: state.success }, 'exclusion');
  const total = unitTotal();
  const initial = state.success === db.defaultChoice.success;
  const explanation = overviewReading(result, reading);
  const twoResults = !initial && result.units.finding === 2 &&
    choiceNames().every((name) => name === 'success' || state[name] === db.defaultChoice[name]);
  const links = h('p', { class: 'ladder-go' },
    viewLink({ view: 'explore' }, { class: twoResults ? 'button is-primary' : 'button' },
      twoResults ? 'Explore both results' : 'Set further requirements'),
    viewLink({ view: 'compare', part: 'Q', lens: 'success' }, { class: twoResults ? 'button' : 'button is-primary' }, 'Compare definitions of success'));
  return h('section', { class: 'ladder', 'aria-labelledby': 'ladder-h' },
    h('div', { class: 'ladder-ask' },
      h('h2', { id: 'ladder-h' }, 'What must a study show before you call it success?'),
      choiceGroup({ name: 'success', label: 'Success means', options: requirement.options, current: state.success,
        onPick: (id) => { actions.setState({ success: id }); reveal(document.getElementById('ladder-result')); } })),
    h('div', { class: 'ladder-result', id: 'ladder-result' },
      h('p', { class: 'ladder-numbers' },
        UNITS.filter((unit) => unit !== 'hypothesis').map((unit) => h('span', { class: 'ladder-number', dataset: { unit } },
          h('strong', {}, String(result.units[unit])), ` of ${total[unit]} `, h('span', { class: 'unit-name' }, UNIT_WORD[unit][1])))),
      initial ? h('div', { class: 'overview-meaning' }, explanation, insight) : explanation,
      choiceNames().some((name) => name !== 'success' && state[name] !== db.defaultChoice[name])
        ? h('p', { class: 'ladder-reading small' }, 'Only success varies here. Explore keeps your other requirements.') : null,
      initial ? links : null),
    initial ? null : links);
}

/**
 * Where the columns of the studies stand below one another (narrow windows, phones), only the first is on the
 * first screen. This line names all of them there and leads to each. It is hidden where the columns stand side by side.
 */
function studyJumps(studies) {
  // On a narrow screen, leave space for the common conclusion and the choice of outcome.
  const shortQuestions = {
    drake2005: 'Did water fleas persist?',
    kizuka2014: 'Where were fish caught?',
    armstrong2027: 'Was the plant still there?',
  };
  const jump = (letter) => {
    const heading = document.getElementById(`study-${letter}`);
    heading.setAttribute('tabindex', '-1');
    heading.scrollIntoView({ block: 'start' });
    heading.focus({ preventScroll: true });
  };
  const questions = (narrow) => h('ul', { class: narrow ? 'hero-studies' : 'study-questions', 'aria-label': 'Examples of success in each study' },
    studies.map((study) => h('li', { dataset: { example: study.id } },
      narrow
        ? h('button', { type: 'button', class: 'link-button', dataset: { jump: study.id }, onclick: () => jump(study.letter) }, studyName(study.id))
        : h('span', {}, badge(study.id), hidden(study.label + '. ')),
      h('span', { class: 'opening-question' },
        (narrow && shortQuestions[study.id]) || study.openingQuestion || study.question))));
  return [questions(false), questions(true)];
}

// Only the meaning of success varies in this demonstration. Use the same selection for speech and print.
export function overviewChoice() {
  return { ...db.defaultChoice, success: state.success };
}

export function renderOverview(container) {
  const data = db.data;
  const result = evaluate(data, overviewChoice());
  const insight = h('p', { class: 'insight' },
    'Success can mean survival, a fish caught in one survey or plant cover. None of the studies established that a population could sustain itself after introductions stopped.');
  const initial = state.success === db.defaultChoice.success;
  replace(container, h('div', { class: 'wrap' },
    h('header', { class: 'hero' },
      h('div', {},
        h('h1', { id: 'view-h', tabindex: '-1' }, 'What counts as a successful invasion?'),
        h('p', { class: 'first-step' }, 'Choose a definition below. ', h('strong', {}, 'Compare'), ' the studies, then ', h('strong', {}, 'Explore'), ' individual results. Or ',
          assessmentLink('assess a result yourself', 'assessment-link'), '.')),
      h('div', { class: 'hero-text' },
        h('p', { class: 'lead' }, h('strong', {}, 'The propagule pressure hypothesis. '), data.hypothesis.plain),
        studyJumps(data.studies))),
    ladder(result, initial ? insight : null),
    h('ul', { class: 'legend overview-legend' },
      h('li', { class: 'legend-lead' }, 'One shape per record'),
      data.outcomes.map((outcome) => h('li', {}, outcomeIcon(outcome.id), outcome.label)),
      h('li', {}, outcomeIcon('out'), 'excluded by this definition')),
    h('section', { class: 'trio', 'aria-label': `The ${studyCountWord()} studies` }, data.studies.map((study) => studyColumn(study, result))),
    initial ? null : insight,
    h('section', { class: 'highlights', 'aria-labelledby': 'highlights-h' },
      h('h2', { id: 'highlights-h' }, 'Three differences that decide what the evidence is worth'),
      h('div', { class: 'highlight-row' }, data.highlights.map((item) =>
        h('article', { class: 'highlight' },
          h('h3', {}, item.title),
          h('p', {}, item.text),
          viewLink(item.view, { class: 'link-button' }, item.action)))),
      h('p', { class: 'scope-note' }, h('strong', {}, `${data.hypothesis.scope.title}. `), data.hypothesis.scope.text, ' ',
        viewLink({ view: 'compare', part: 'Q', lens: 'conclude', model: 'simpson' }, {}, 'See an example')))));
}

// ---------------------------------------------------------------------------
// Explorer
// ---------------------------------------------------------------------------

/** Why an evidence record does not meet a requirement: the property that fails, its value and the recorded reason. */
export function reasonsFor(findingId, failed, someChoice = choice()) {
  const { finding, prediction } = db.finding[findingId];
  const reasons = [];
  for (const requirementId of failed) {
    const requirement = db.requirement[requirementId];
    const option = requirement.options.find((entry) => entry.id === someChoice[requirementId]);
    for (const [name, allowed] of Object.entries(option.keep)) {
      if (name === 'successFacet') {
        if (!allowed.includes(prediction.success)) {
          reasons.push({ requirement: requirement.label, text: `the outcome is ‘${db.facet.success[prediction.success].label.toLowerCase()}’ (${db.variable[prediction.relation.effect].name.toLowerCase()})` });
        }
        continue;
      }
      const entry = finding.classification[name] ?? prediction.classification[name];
      if (!allowed.includes(entry.value)) {
        reasons.push({ requirement: requirement.label, text: `${db.dimension[name].label.toLowerCase()}: ${db.dimension[name].value[entry.value].label}`, why: entry.why });
      }
    }
  }
  return reasons;
}

export function summarySentence(result) {
  const total = unitTotal();
  if (!result.units.finding) return 'No evidence record meets these requirements.';
  return `${result.units.prediction} of ${total.prediction} predictions remain, through ${result.units.finding} of ${total.finding} evidence records from ${plural(result.units.study, 'study', 'studies')}.`;
}

function requirementControl(name) {
  const requirement = db.requirement[name];
  return h('fieldset', { class: 'ways', dataset: { requirement: name } },
    h('legend', {}, requirement.label),
    requirement.options.map((option) =>
      h('label', { class: 'way' },
        h('input', { type: 'radio', name, value: option.id, checked: state[name] === option.id, onchange: () => actions.setState({ [name]: option.id }) }),
        h('span', { class: 'way-text' }, h('span', { class: 'way-label' }, option.label), option.plain ? h('span', { class: 'way-plain' }, option.plain) : null))));
}

function controls() {
  const advancedOpen = ['reporting', 'rule', 'unit', 'by'].some((name) => state[name] !== DEFAULT_STATE[name]);
  return h('aside', { class: 'ex-controls', 'aria-label': 'Requirements' },
    h('h2', { class: 'ex-controls-h' }, 'What do you require of evidence?'),
    requirementNames().map(requirementControl),
    h('details', { class: 'more ex-advanced', open: advancedOpen },
      h('summary', {}, 'Rule, reading and counting'),
      requirementControl('rule'),
      requirementControl('reporting'),
      choiceGroup({ name: 'unit', label: 'Count', options: db.data.units.levels, current: state.unit, onPick: (id) => actions.setState({ unit: id }) }),
      choiceGroup({ name: 'by', label: 'Arrange by', current: state.by, onPick: (id) => actions.setState({ by: id }),
        options: [{ id: 'success', label: 'what counted as success' }, { id: 'pressure', label: 'how arrivals were measured' }] })),
    h('div', { class: 'ex-buttons' },
      h('button', { type: 'button', class: 'button', id: 'reset', disabled: isDefaultChoice(), onclick: () => actions.resetChoice() }, 'Reset'),
      h('button', { type: 'button', class: 'button', id: 'pin', onclick: () => actions.setState({ pin: state.pin === choiceToText(choice()) ? null : choiceToText(choice()) }, 'Selection kept for comparison. Change a requirement to see what differs.') },
        state.pin ? 'Keep this selection instead' : 'Keep this selection to compare'),
      h('button', { type: 'button', class: 'button', id: 'copy-link', onclick: (event) => actions.copyLink(event.currentTarget) }, 'Copy a link to this selection')));
}

/** Search locally. A hidden result is still inspectable, and opening it never changes the selection. */
function predictionSearch(result) {
  const box = h('div', { class: 'lookup-results' });
  const note = h('span', { class: 'small', 'aria-live': 'polite' });
  const field = h('input', { type: 'search', id: 'prediction-search', placeholder: 'Study, topic or ID', maxlength: 120,
    autocomplete: 'off', spellcheck: 'false', autocorrect: 'off', 'aria-describedby': 'search-hint', oninput: () => { replace(box); replace(note); } });
  const normal = (text) => text.normalize('NFKC').toLowerCase().replace(/[‐‑‒–—−]/g, '-').trim();
  const search = (event) => {
    event.preventDefault();
    replace(box);
    const query = normal(field.value);
    const open = (id, finding = null) => { field.focus({ preventScroll: true }); actions.openDetail(id, finding); };
    const exact = query.replace(/\s+/g, '');
    const found = Object.keys(db.finding).find((key) => normal(key) === exact);
    if (found) return open(db.finding[found].prediction.id, found);
    const prediction = db.data.predictions.find((item) => normal(item.id) === exact);
    if (prediction) return open(prediction.id);
    if (!query) { replace(note, 'Enter a study, a topic or an ID.'); field.focus(); return; }
    // Show exact identifiers first. Otherwise, search across studies and records.
    const matches = findPredictions(query);
    if (!matches.length) {
      replace(note, 'No match. Try a species, author, day or DOI.'); return;
    }
    if (matches.length === 1) return open(matches[0].id);
    replace(note, `${matches.length} predictions. Choose one below.`);
    replace(box, h('ul', { class: 'bullet' }, matches.map((item) => {
      const excluded = !result.prediction[item.id].kept;
      return h('li', {}, h('button', { type: 'button', class: 'link-button', 'aria-haspopup': 'dialog',
        onclick: (event) => { event.currentTarget.focus(); actions.openDetail(item.id); } },
        `${item.id} · ${db.study[item.study].label} · ${item.short}${excluded ? ' (excluded)' : ''}`));
    })));
  };
  return h('form', { class: 'prediction-search', role: 'search', 'aria-label': 'Study predictions', onsubmit: search },
    h('label', { for: 'prediction-search' }, 'Find a prediction'),
    h('span', { id: 'search-hint', class: 'small' }, 'Includes excluded results. Try a species, author, day, DOI or ID.'),
    h('div', { class: 'lookup-field' }, field, h('button', { type: 'submit', class: 'button' }, 'Find')), note, box);
}

// A review has its own sequence. A shortcut must never open the selected finding or choose storage.
function assessmentLink(label, style) {
  return viewLink({ view: 'method', section: 'review' }, { class: style }, label);
}

function summaryBlock(result) {
  const total = unitTotal();
  const unit = state.unit;
  const guides = selectedGuides(result);
  return h('div', { class: 'ex-summary', id: 'ex-summary', tabindex: '-1' },
    h('div', { class: 'ex-actions' },
      h('p', { class: 'ex-count' },
        h('strong', { id: 'ex-number' }, String(result.units[unit])), ` of ${total[unit]} ${UNIT_WORD[unit][1]} remain`,
        unit === 'finding' ? null : h('span', { class: 'ex-count-sub' }, ` (${result.units.finding} of ${total.finding} evidence records)`)),
      assessmentLink('Assess a result yourself', 'button assessment-link')),
    h('p', { class: 'visually-hidden' }, summarySentence(result)),
    guides ? explainSelection(result, guides) : null,
    h('ul', { class: 'ex-tally', 'aria-label': `Outcomes, counted as ${UNIT_WORD[unit][1]}` }, db.data.outcomes.map((outcome) =>
      h('li', { class: result.unitsByOutcome[outcome.id][unit] ? null : 'is-zero', title: outcome.plain },
        outcomeIcon(outcome.id), h('strong', {}, String(result.unitsByOutcome[outcome.id][unit])), ' ', outcome.label)),
      isDefaultChoice() ? null : h('li', { class: 'ex-tally-out' }, outcomeIcon('out'), 'does not meet your requirements')),
    guides ? null : recordLinks(result),
    unit === 'finding' ? null : h('p', { class: 'small' }, db.data.units.levels.find((level) => level.id === unit).plain,
      unit === 'study' ? '' : ' One unit can appear under several outcomes.'));
}

function readingBlock(result) {
  return h('div', { class: 'ex-reading', id: 'ex-reading' },
    readingsShown(db.data, choice(), result).map((reading) => {
      const note = h('p', { dataset: { reading: reading.id } }, reading.text);
      return reading.overviewItems && selectedGuides(result)
        ? h('details', { class: 'more' }, h('summary', {}, 'Why do other results drop out?'), note)
        : note;
    }));
}

function chip(prediction, result) {
  const row = result.prediction[prediction.id];
  const outcomes = [...new Set(row.outcomes)];
  const label = row.kept
    ? `${plural(row.by.length, 'result')} of ${prediction.findings.length} remain: ${outcomes.map((id) => db.outcome[id].label.toLowerCase()).join(', ')}`
    : 'left out by your requirements';
  return h('button', { type: 'button', class: `chip${row.kept ? '' : ' is-out'}`, 'aria-haspopup': 'dialog', dataset: { test: prediction.id, study: prediction.study, kept: String(row.kept) },
    onclick: () => actions.openDetail(prediction.id) },
    h('span', { class: 'chip-text' }, prediction.short), findingMarks(prediction, result), hidden(`. ${label}. ${prediction.id}`));
}

/**
 * The predictions in a grid: one column per study, as everywhere on the page, and one row per meaning
 * of success (or per way of measuring arrivals). A row that no study fills says so across the grid.
 */
function matrixBlock(result) {
  const kind = state.by;
  const studies = db.data.studies;
  const cell = (study, facet) => predictionsOf(study.id).filter((prediction) => (kind === 'success' ? prediction.success === facet.id : prediction.pressure.includes(facet.id)));
  return h('table', { class: 'matrix', id: 'matrix', dataset: { by: kind } },
    h('caption', { class: 'visually-hidden' }, `Predictions by ${db.data.facets.lensQuestions[kind].label} and by study. Each shape is one evidence record.`),
    h('thead', {}, h('tr', {}, h('td', {}), studies.map((study) => h('th', { scope: 'col', dataset: { study: study.id } }, studyName(study.id))))),
    h('tbody', {}, db.data.facets[kind].map((facet) => {
      const cells = studies.map((study) => cell(study, facet));
      return h('tr', { dataset: { facet: facet.id } },
        h('th', { scope: 'row' }, facet.label, h('span', { class: 'matrix-plain' }, facet.plain)),
        cells.every((predictions) => !predictions.length)
          ? h('td', { colspan: studies.length, class: 'matrix-none' }, kind === 'success' && facet.id === 'established' ? `Not observed in any of the ${studyCountWord()} studies.` : `None of the ${studyCountWord()} studies has a prediction here.`)
          : cells.map((predictions, index) => h('td', { class: predictions.length ? null : 'is-empty', dataset: { study: studies[index].id } },
            h('span', { class: 'matrix-study' }, studyName(studies[index].id)),
            predictions.length ? h('div', { class: 'chips' }, predictions.map((prediction) => chip(prediction, result)))
              : h('span', { class: 'matrix-empty' }, hidden('no prediction'), h('span', { 'aria-hidden': 'true' }, '–')))));
    })));
}

/** The near misses: evidence records that fail exactly one requirement, with the reason. */
function nearBlock(result) {
  if (result.units.finding || !result.nearMisses.length) return null;
  // a long list would push the grid off the screen: it opens on request
  const long = result.nearMisses.length > 12;
  const list = h('ul', { class: 'near-list' }, result.nearMisses.map((id) => {
    const { finding, prediction } = db.finding[id];
    const reasons = reasonsFor(id, result.finding[id].failed);
    return h('li', { dataset: { study: prediction.study } },
      badge(prediction.study), ' ',
      h('button', { type: 'button', class: 'link-button', dataset: { goto: id }, onclick: () => actions.openDetail(prediction.id, id) }, `${prediction.short}: ${finding.label}`),
      h('span', { class: 'near-why' }, ` misses ‘${reasons[0]?.requirement}’: ${reasons.map((reason) => reason.text).join('; ')}.`));
  }));
  return h('section', { class: 'ex-near', id: 'ex-near', 'aria-labelledby': 'near-h' },
    h('h3', { id: 'near-h' }, `${plural(result.nearMisses.length, 'evidence record')} miss by one requirement`),
    h('p', { class: 'small' }, 'An empty list means that no evidence record qualifies. It does not mean that a result speaks against the hypothesis.'),
    long ? h('details', { class: 'more', id: 'near-all' }, h('summary', {}, `Each of the ${result.nearMisses.length}, with what it misses`), list) : list);
}

function leftOutBlock(result) {
  const out = result.predictions.filter((row) => !row.kept);
  if (!out.length || !result.units.finding) return null;
  return h('details', { class: 'more ex-out', id: 'ex-out', open: Boolean(db.prediction[state.why]) },
    h('summary', {}, `Why ${plural(out.length, 'prediction')} ${out.length === 1 ? 'is' : 'are'} left out`),
    h('ul', { class: 'out-list' }, out.map((row) => {
      const prediction = db.prediction[row.id];
      const best = prediction.findings.map((finding) => result.finding[finding.id]).sort((a, b) => a.failed.length - b.failed.length)[0];
      const reasons = reasonsFor(best.id, best.failed);
      return h('li', { dataset: { study: prediction.study } }, badge(prediction.study), ' ',
        h('button', { type: 'button', class: 'link-button', dataset: { goto: row.id }, onclick: () => actions.openDetail(row.id) }, prediction.short),
        `: ${prediction.findings.length === 1 ? 'its result' : 'its closest result'} fails ${reasons.map((reason) => `‘${reason.requirement}’ (${reason.text})`).join(' and ')}. `,
        h('button', { type: 'button', class: 'link-button ask-why', id: `ask-${row.id}`, onclick: () => askWhy(row.id) }, 'What would let it in?', hidden(` (${prediction.short})`)));
    })));
}

function tableBlock(result) {
  return h('details', { class: 'more ex-table', id: 'ex-table' },
    h('summary', {}, 'All evidence records as a table'),
    scrollBox(
      h('table', { class: 'plain-table' },
        h('caption', {}, 'Every evidence record, with its outcome under the chosen rule and whether it meets the requirements'),
        h('thead', {}, h('tr', {}, ['Result', 'Study', 'Prediction', 'Evidence record', 'Outcome', 'Requirements'].map((label) => h('th', { scope: 'col' }, label)))),
        h('tbody', {}, result.findings.map((row) => {
          const { finding, prediction } = db.finding[row.id];
          return h('tr', { class: row.kept ? null : 'is-out', dataset: { finding: row.id } },
            h('th', { scope: 'row' }, h('button', { type: 'button', class: 'link-button', onclick: () => actions.openDetail(prediction.id, row.id) }, row.id)),
            h('td', {}, db.study[row.study].label),
            h('td', {}, prediction.short),
            h('td', {}, finding.label),
            h('td', {}, outcomeMark(row.outcome)),
            h('td', {}, row.kept ? 'met' : `not met: ${row.failed.map((id) => db.requirement[id].label.toLowerCase()).join(', ')}`));
        })))));
}

/** What differs between the kept selection and the current one. */
function compareBlock() {
  const pinned = pinnedChoice();
  if (!pinned) return null;
  const current = choice();
  const difference = compare(db.data, pinned, current);
  const label = (value) => choiceNames().filter((name) => value[name] !== DEFAULT_STATE[name])
    .map((name) => db.requirement[name].options.find((option) => option.id === value[name]).label).join(' + ') || 'no requirement';
  const links = (ids, lookup) => ids.map((id, index) => [index ? ', ' : '',
    h('button', { type: 'button', class: 'link-button', onclick: () => (lookup === 'finding' ? actions.openDetail(db.finding[id].prediction.id, id) : actions.openDetail(id)) }, id)]);
  // a long list is folded to its length, so that the numbers above it stay in view
  const list = (ids, lookup) => (!ids.length ? 'none' : ids.length <= 8 ? links(ids, lookup)
    : h('details', { class: 'more compare-list' }, h('summary', {}, `${ids.length} ${lookup === 'finding' ? 'results' : 'predictions'}`), h('p', {}, links(ids, lookup))));
  const same = !difference.settingsChanged.length;
  const responsible = difference.findings.lost.map((id) => {
    const failed = difference.after.finding[id].failed.filter((name) => difference.settingsChanged.includes(name));
    return { id, reasons: reasonsFor(id, failed, current) };
  });
  return h('section', { class: 'ex-compare', id: 'ex-compare', 'aria-labelledby': 'compare-h' },
    h('h3', { id: 'compare-h' }, 'Compared with the selection you kept'),
    h('p', { class: 'small' }, h('strong', {}, 'Kept: '), label(pinned), '. ', h('strong', {}, 'Now: '), label(current), '. ',
      h('button', { type: 'button', class: 'link-button', id: 'unpin', onclick: () => actions.setState({ pin: null }, 'Comparison ended.') }, 'End the comparison'),
      same ? null : [' · ', h('button', { type: 'button', class: 'link-button', id: 'restore', onclick: () => {
        actions.setState({ ...pinned, pin: null, why: null, try: null }, 'Back at the selection you kept.');
        actions.focusOn(document.getElementById('ex-summary'));
      } }, 'Return to the selection you kept')]),
    same ? h('p', {}, 'The two selections are the same. Change a requirement to see what differs.') : [
      facts([
        ['Predictions', `${difference.units.before.prediction} then, ${difference.units.after.prediction} now`],
        ['Evidence records', `${difference.units.before.finding} then, ${difference.units.after.finding} now`],
        ['No longer remaining', list(difference.predictions.lost, 'prediction')],
        ['Newly remaining', list(difference.predictions.gained, 'prediction')],
        ['Results dropped', list(difference.findings.lost, 'finding')],
        ['Results added', list(difference.findings.gained, 'finding')],
        difference.findings.rejudged.length ? ['Judged differently', difference.findings.rejudged.map((item, index) => [index ? '; ' : '', `${item.id}: ${db.outcome[item.from].label} → ${db.outcome[item.to].label}`])] : null,
        ['Outcomes then', tallyWords(difference.tally.before) || 'none'],
        ['Outcomes now', tallyWords(difference.tally.after) || 'none'],
      ], 'facts compare-facts'),
      difference.sameCountDifferentContent ? h('p', { class: 'compare-flag' }, 'The number of remaining predictions is the same, but they are not the same predictions.') : null,
      responsible.length ? h('details', { class: 'more' },
        h('summary', {}, 'Which requirement removes which result'),
        h('ul', { class: 'out-list' }, responsible.map((item) => h('li', {}, h('strong', {}, item.id), ': ',
          item.reasons.map((reason) => `‘${reason.requirement}’ (${reason.text})`).join(' and ') || 'the changed settings')))) : null,
    ]);
}

// ---------------------------------------------------------------------------
// The smallest changes of the requirements that would let something in again
// ---------------------------------------------------------------------------

const optionOf = (requirementId, optionId) => db.requirement[requirementId].options.find((option) => option.id === optionId);
const targetOf = (why) => (why === 'any' ? {} : db.study[why] ? { study: why } : { prediction: why });
const targetName = (why) => (why === 'any' ? 'any evidence record' : db.study[why] ? `the results of ${db.study[why].label}` : `‘${db.prediction[why].short}’`);

/** Ask what would let a study, a prediction or anything at all in again, and move to the answer. */
function askWhy(why) {
  actions.setState({ why, try: null }, `Smallest changes that would let ${targetName(why)} in.`);
  actions.focusOn(document.getElementById('why-h'));
}

function changeWords(change) {
  const requirement = db.requirement[change.requirement];
  const from = optionOf(change.requirement, change.from);
  const to = optionOf(change.requirement, change.to);
  return change.steps === null
    ? `replace ‘${from.label}’ by ‘${to.label}’ under ‘${requirement.label}’ (a different requirement, not a looser one)`
    : `relax ‘${requirement.label}’ from ‘${from.label}’ to ‘${to.label}’${change.steps > 1 ? ` (${change.steps} steps)` : ''}`;
}

/** What a change gives up, in the words of the evidence file: every option that is passed on the way, the nearest first. */
function givenUp(change) {
  const from = optionOf(change.requirement, change.from);
  if (change.steps === null) return [`‘${from.label}’ would no longer be required. In its place you would require this: ${optionOf(change.requirement, change.to).plain}`];
  return [from, ...(from.relaxesTo ?? []).slice(0, change.steps - 1).map((id) => optionOf(change.requirement, id))].map((option) => option.givesUp);
}

/** The explorer's answer to 'what would let this in?': every smallest change, what would then remain, and what is given up. */
function changesBlock(result) {
  const why = state.why ?? (result.units.finding ? null : 'any');
  if (!why) return null;
  const found = smallestChanges(db.data, choice(), targetOf(why));
  const close = state.why ? h('button', { type: 'button', class: 'button', id: 'why-close', onclick: () => {
    const back = state.why;
    actions.setState({ why: null, try: null }, 'Closed.');
    actions.focusOn(document.getElementById(`ask-${back}`) ?? document.getElementById('ex-summary'));
  } }, 'Close') : null;
  const head = h('h3', { id: 'why-h', tabindex: '-1' }, why === 'any' ? 'What would make a result qualify again?' : `What would let ${targetName(why)} in?`);
  if (found.remains) {
    return h('section', { class: 'ex-why', id: 'ex-why', 'aria-labelledby': 'why-h', dataset: { why } }, head,
      h('p', {}, `${why === 'any' ? 'Something' : targetName(why).replace(/^./, (letter) => letter.toUpperCase())} remains under your requirements. Nothing needs to change.`), close);
  }
  const proposals = found.proposals;
  if (state.try && !proposals.some((proposal) => requirementsToText(proposal.choice) === state.try)) { state.try = null; writeHash(); }
  const sizes = new Set(proposals.map((proposal) => proposal.changes.length));
  const total = unitTotal();
  const blocked = found.blockedBy.map((id) => `‘${db.requirement[id].label}: ${optionOf(id, state[id]).label}’`);
  const item = (proposal, index) => {
    const text = requirementsToText(proposal.choice);
    const open = state.try === text;
    const patch = Object.fromEntries(proposal.changes.map((change) => [change.requirement, change.to]));
    const words = proposal.changes.map(changeWords).join(', and ');
    const givesUp = proposal.changes.flatMap(givenUp).join(' ');
    const kept = evaluate(db.data, proposal.choice).findings.filter((row) => row.kept);
    return h('li', { class: 'why-item', dataset: { try: text, fewest: String(proposal.fewest), mildest: String(proposal.mildest) } },
      h('p', { class: 'why-change' }, h('strong', {}, words.replace(/^./, (letter) => letter.toUpperCase()), '.'),
        proposal.changes.length > 1 ? h('span', { class: 'why-tag' }, proposal.changes.length > 2 ? ' All of these are needed together.' : ' Both are needed; neither is enough alone.') : null,
        sizes.size > 1 && proposal.fewest ? h('span', { class: 'why-tag' }, ' Changes the fewest requirements.') : null,
        sizes.size > 1 && proposal.mildest && !proposal.fewest ? h('span', { class: 'why-tag' }, ' Relaxes the least in total.') : null),
      h('p', { class: 'why-then' }, h('strong', {}, 'Then: '),
        `${proposal.units.finding} of ${total.finding} evidence records would remain, for ${plural(proposal.units.prediction, 'prediction')} from ${plural(proposal.units.study, 'study', 'studies')}`,
        db.prediction[why] ? `; this prediction through ${proposal.by.join(', ')}` : db.study[why] ? `; ${proposal.by.length} of them from this study` : '', '.'),
      h('p', { class: 'why-cost' }, h('strong', {}, 'What you would give up: '), givesUp),
      h('p', { class: 'why-buttons' },
        h('button', { type: 'button', class: 'button', id: `try-${index}`, 'aria-expanded': String(open), 'aria-controls': `preview-${index}`,
          onclick: () => actions.setState({ try: open ? null : text }, open ? 'Preview closed.' : `Preview: ${proposal.units.finding} evidence records would remain. Nothing has been changed.`) },
        open ? 'Close the preview' : 'Preview'),
        h('button', { type: 'button', class: 'button is-primary', id: `apply-${index}`, onclick: () => {
          actions.setState({ ...patch, pin: choiceToText(choice()), why: null, try: null }, 'Requirements changed. The selection you had is kept for comparison and can be restored.');
          actions.focusOn(document.getElementById('ex-summary'));
        } }, 'Apply, and keep the current selection for comparison')),
      open ? h('div', { class: 'why-preview', id: `preview-${index}`, dataset: { preview: text } },
        h('p', { class: 'small' }, h('strong', {}, 'Preview. '), 'Nothing has been changed yet. Outcomes of the results that would remain: ', tallyWords(proposal.tally) || 'none', '.'),
        kept.length <= 12
          ? h('ul', { class: 'result-list' }, kept.map((row) => h('li', {}, outcomeIcon(row.outcome),
            h('span', {}, h('button', { type: 'button', class: 'link-button', 'aria-haspopup': 'dialog', onclick: () => actions.openDetail(row.prediction, row.id) },
              `${db.prediction[row.prediction].short}: ${db.finding[row.id].finding.label}`), hidden(` (${db.outcome[row.outcome].label})`)))))
          : h('p', { class: 'small' }, `${kept.length} results; apply the change to see them in the grid below.`)) : null);
  };
  return h('section', { class: 'ex-why', id: 'ex-why', 'aria-labelledby': 'why-h', dataset: { why } },
    head,
    h('p', { class: 'small' }, 'Every combination of the requirements was tried. Listed are the changes that are smallest: no other change that would do touches fewer of the same requirements or relaxes them less. ',
      'Requirements are never tightened, nothing changes until you apply a change, and no change is preferred because more results would then support the hypothesis.'),
    blocked.length ? h('p', { class: 'small', id: 'why-blocked' }, blocked.length === 1 ? `${blocked[0]} alone excludes ` : `Each of ${blocked.join(' and ')} alone excludes `,
      why === 'any' ? 'every evidence record.' : db.study[why] ? 'every result of this study.' : 'every record for this prediction.') : null,
    proposals.length
      ? h('ol', { class: 'why-list' }, proposals.map(item))
      : h('p', {}, 'No combination of these requirements lets it in.'),
    close);
}

/** Requirements that change nothing at the moment, and studies that are left out entirely. */
function idleBlock(result) {
  if (!result.units.finding) return null;
  const idle = idleRequirements(db.data, choice());
  const gone = db.data.studies.filter((study) => !result.findings.some((row) => row.kept && row.study === study.id));
  if (!idle.length && !gone.length) return null;
  return h('div', { class: 'ex-idle', id: 'ex-idle' },
    idle.length ? h('p', { class: 'small', id: 'idle-note' }, h('strong', {}, 'Changes nothing at the moment: '),
      idle.map((entry, index) => [index ? '; ' : '', `‘${db.requirement[entry.requirement].label}: ${optionOf(entry.requirement, entry.from).label}’ (the same results remain with ‘${optionOf(entry.requirement, entry.to).label}’)`]), '. ',
      idle.length > 1 ? 'Each on its own: relaxing several at once can still change the list. ' : '',
      'A requirement can be idle because another one already excludes the same results.') : null,
    gone.length ? h('p', { class: 'small', id: 'gone-note' }, h('strong', {}, 'Left out entirely: '),
      gone.map((study, index) => [index ? '; ' : '', study.label, ' (',
        h('button', { type: 'button', class: 'link-button ask-why', id: `ask-${study.id}`, onclick: () => askWhy(study.id) }, 'what would let it in?', hidden(` (${study.label})`)), ')']), '.') : null);
}

/** What holds under every setting, computed when the block is opened. */
function allBlock() {
  const body = h('div', { class: 'all-body' });
  const fill = () => {
    if (body.childNodes.length) return;
    const all = acrossAllChoices(db.data);
    const nonEmpty = all.requirementCombinations - all.empty;
    const rule = (id) => db.data.assessment.rules.find((entry) => entry.id === id).label;
    const now = all.byRule[all.defaultRule];
    replace(body,
      h('p', { class: 'small' }, `Computed here from every combination: ${all.requirementCombinations} combinations of the requirements, ${all.readings} ways of reading results reported in two ways and ${all.rules} rules, ${all.settings} settings in all.`),
      h('ul', { class: 'bullet', id: 'all-list' },
        h('li', { dataset: { fact: 'empty' } }, `${all.empty} of the ${all.requirementCombinations} combinations of requirements leave no evidence record. An empty list is missing evidence, not evidence against the hypothesis.`),
        h('li', { dataset: { fact: 'studies' } }, 'Results remain ', db.data.studies.map((study, index) => [index ? ', ' : '', `for ${study.label} under ${all.perStudy[study.id]}`]), ` of the ${all.requirementCombinations} combinations.`,
          all.perStudy[db.data.studies.find((study) => all.perStudy[study.id] === Math.min(...Object.values(all.perStudy))).id] === 1 ? ' One study remains only when nothing is required.' : ''),
        h('li', { dataset: { fact: 'against' } }, now.against === 0
          ? `Under the default rule no setting contains a result that counts or points against the hypothesis (0 of ${now.settings} combinations of requirements and readings).`
          : `Under the default rule ${now.against} of ${now.settings} combinations of requirements and readings contain a result that counts or points against the hypothesis.`,
          ' ', Object.entries(all.byRule).filter(([id]) => id !== all.defaultRule).map(([id, entry]) => `‘${rule(id)}’: ${entry.against} of ${entry.settings}.`).join(' ')),
        h('li', { dataset: { fact: 'support' } }, `Under the default rule, ${now.withSupport} of the ${now.nonEmpty} settings that leave anything contain at least one result that a test backs in favour of the hypothesis; in the other ${now.nonEmpty - now.withSupport}, everything that remains is untested or not clear.`),
        h('li', { dataset: { fact: 'stable' } }, `Under the default rule, ${all.sameOutcomeUnderDefaultRule} of the ${all.findings} evidence records get the same outcome whichever way results reported in two ways are read; ${all.sameOutcomeEverywhere} get the same outcome under every rule and reading.`),
        h('li', { dataset: { fact: 'kept' } }, all.keptDependsOnReadingOrRule
          ? 'Which results remain depends on the rule or the reading for at least one setting.'
          : 'Which results remain never depends on the rule or the reading: requirements decide what is admitted, and the rule decides only what an admitted result counts for.'),
        h('li', { dataset: { fact: 'always' } }, all.alwaysWhenAnythingRemains.length
          ? `Remaining in all ${nonEmpty} combinations that leave anything: ${all.alwaysWhenAnythingRemains.join(', ')}.`
          : `No prediction remains in all ${nonEmpty} combinations that leave anything: what the evidence is depends on what is asked of it.`)));
  };
  const details = h('details', { class: 'more ex-all', id: 'ex-all', open: state.more === 'all',
    ontoggle: (event) => { if (event.target.open) fill(); state.more = event.target.open ? 'all' : (state.more === 'all' ? null : state.more); writeHash(); } },
    h('summary', {}, 'What holds under every setting'), body);
  if (state.more === 'all') fill();
  return details;
}

export function renderExplore(container) {
  const result = evaluate(db.data, choice());
  replace(container, h('div', { class: 'wrap' },
    viewHeading('view-h', 'Explore the evidence',
      selectedGuides(result) ? 'Open a result to see the experiment, the counts and what they mean for the hypothesis.'
        : 'Each shape marks a comparison or a gap. Choose the evidence you need, then open a prediction to check its source.'),
    // narrow screens only: the count stays in view while the requirements, which come first there, are being set
    h('p', { class: 'ex-bar', id: 'ex-bar' }, h('a', { href: '#ex-summary', onclick: (event) => { event.preventDefault(); actions.focusOn(document.getElementById('ex-summary')); } },
      h('strong', {}, String(result.units[state.unit])), ` of ${unitTotal()[state.unit]} ${UNIT_WORD[state.unit][1]} remain`, h('span', { class: 'ex-bar-go' }, 'Show them'))),
    h('div', { class: 'ex' },
      controls(),
      h('div', { class: 'ex-main' },
        summaryBlock(result),
        readingBlock(result),
        predictionSearch(result),
        idleBlock(result),
        compareBlock(),
        changesBlock(result),
        nearBlock(result),
        matrixBlock(result),
        leftOutBlock(result),
        tableBlock(result),
        allBlock()))));
}

// ---------------------------------------------------------------------------
// Details of one prediction
// ---------------------------------------------------------------------------

const DIRECTION_WORD = { positive: 'more of it, more of the outcome', negative: 'more of it, less of the outcome', none: 'no direction named', zero: 'no effect of its own: the two components add up' };

function classificationTable(record, level) {
  const dims = db.data.dimensions.filter((dimension) => dimension.level === level && record.classification[dimension.id]);
  return h('details', { class: 'more' },
    h('summary', {}, level === 'finding' ? 'How this result is classified' : 'How this prediction is classified',
      h('span', { class: 'more-count' }, ` ${dims.length} properties`)),
    h('dl', { class: 'classified' }, dims.map((dimension) => {
      const entry = record.classification[dimension.id];
      const refs = refsOfStatements(entry.see);
      return h('div', { dataset: { dimension: dimension.id, value: entry.value } },
        h('dt', {}, dimension.label),
        h('dd', {}, h('strong', {}, db.dimension[dimension.id].value[entry.value].label), h('span', { class: 'classified-why' }, ` ${entry.why}`),
          (entry.see ?? []).length ? h('span', { class: 'classified-see' }, ' See ', entry.see.map((pointer, index) => [index ? ', ' : '',
            h('button', { type: 'button', class: 'link-button', onclick: () => actions.goTo(pointer) }, db.statement[pointer].title)]), '.') : null,
          refs.length && !(entry.see ?? []).length ? refDisclosure(refs, 'Where to check') : null));
    })));
}

function findingBlock(prediction, finding, result) {
  const row = result.finding[finding.id];
  const values = valuesOf(prediction, finding, result.choice.reporting);
  const expected = expectedSign(prediction, finding);
  const agreementLabel = db.data.agreement.values.find((value) => value.id === values.agreement).label;
  const reasons = row.kept ? [] : reasonsFor(finding.id, row.failed, result.choice);
  const analysis = db.analysis[finding.analysis];
  const guide = finding.schedule?.surveys?.length === 1 && finding.schedule.surveys[0] === 84
    ? finalSurvey()?.entries.find((entry) => entry.record === finding.id) : null;
  const assessment = [
    h('p', { class: 'finding-because' }, row.because),
    h('p', { class: 'finding-result' }, finding.result),
    facts([
      ['As reported', finding.stats],
      ['Compared', `${finding.comparison}; ${finding.time}`],
      finding.condition ? ['Condition', finding.condition] : null,
      ['Analysis', `${analysis.label} (${analysis.units})`],
      ['Expected', `${db.variable[finding.term].name}: ${DIRECTION_WORD[expected]}`],
      ['Reported', `${db.dimension.observed.value[finding.observed.sign].label}. ${finding.observed.why}`],
      ['Agreement', agreementLabel],
      finding.observed.convention ? ['Convention', finding.observed.convention] : null,
    ], 'facts finding-facts'),
  ];
  return h('article', { class: `finding${row.kept ? '' : ' is-out'}${state.result === finding.id ? ' is-target' : ''}`, id: `finding-${finding.id}`, tabindex: '-1', dataset: { finding: finding.id, outcome: row.outcome, kept: String(row.kept) } },
    // On narrow screens the sheet heading scrolls away when the URL selects a record.
    state.result === finding.id ? h('p', { class: 'record-disclosure' }, 'AI-generated text and analyses') : null,
    h('header', { class: 'finding-head' },
      h('h4', {}, h('span', { class: 'finding-id' }, finding.id), ' ', finding.label),
      outcomeMark(row.outcome)),
    guide ? explainFinding(guide, prediction.study) : null,
    guide ? h('p', { class: 'guide-source archive-credit small' },
      'Counts grouped from ', h('a', { href: 'https://doi.org/10.5281/zenodo.21266684' }, 'Joshua9280 (2026), Zenodo, version Publish'),
      ' · ', h('a', { href: 'https://creativecommons.org/licenses/by/4.0/' }, 'CC BY 4.0')) : null,
    guide ? h('details', { class: 'more technical-reading' }, h('summary', {}, 'Reported figures and assessment'), assessment) : assessment,
    h('p', { class: `finding-meets${row.kept ? '' : ' is-not'}` }, row.kept
      ? (choiceNames().every((key) => result.choice[key] === DEFAULT_STATE[key]) ? null : 'Meets your requirements.')
      : ['Does not meet your requirements: ', reasons.map((reason) => `‘${reason.requirement}’ (${reason.text})`).join(' and '), '.']),
    finding.ownCheck ? h('div', { class: 'own-check' },
      h('p', {}, basisTag('check'), ' ', finding.ownCheck.text),
      h('p', { class: 'small' }, h('a', { href: repoFileUrl(finding.ownCheck.output) }, `Output, section ${finding.ownCheck.section}`), ' · ',
        h('a', { href: repoFileUrl(finding.ownCheck.script) }, 'script'))) : null,
    finding.robustness ? h('details', { class: 'more', open: state.result === finding.id },
      h('summary', {}, 'The same data analysed in eight ways'),
      forestPlot(finding.robustness, prediction.study),
      h('p', { class: 'small' }, finding.robustness.note)) : null,
    classificationTable(finding, 'finding'),
    refDisclosure(finding.refs));
}

function chainBlock(prediction) {
  const hypothesis = db.hypothesis[prediction.hypothesis];
  const terms = prediction.relation.terms;
  return h('section', { class: 'sheet-section', 'aria-labelledby': 'chain-h' },
    h('h3', { id: 'chain-h' }, 'From the hypothesis to this prediction'),
    h('ol', { class: 'chain' },
      h('li', {}, h('span', { class: 'chain-level' }, 'Hypothesis'), h('span', {}, db.data.hypothesis.plain)),
      h('li', {}, h('span', { class: 'chain-level' }, hypothesis.label), h('span', {}, hypothesis.text, refDisclosure(hypothesis.refs, 'Where is this stated?'))),
      h('li', {}, h('span', { class: 'chain-level' }, 'Prediction'), h('span', {}, prediction.prediction)),
      h('li', {}, h('span', { class: 'chain-level' }, plural(prediction.findings.length, 'evidence record')), h('span', {}, prediction.findings.map((finding) => finding.label).join('; '), '.'))),
    facts([
      [terms.length > 1 ? 'Causes' : 'Cause', terms.map((term, index) => [index ? '; ' : '', db.variable[term.variable].name, ` (${DIRECTION_WORD[term.expected]})`])],
      prediction.relation.given.length ? ['Held fixed', prediction.relation.given.map((id) => db.variable[id].name).join(', ')] : null,
      ['Outcome', `${db.variable[prediction.relation.effect].name} (${db.variable[prediction.relation.effect].unit})`],
      ['Direction from', [h('strong', {}, db.dimension.directionSource.value[prediction.direction.source].label), `. ${prediction.direction.why}`]],
      ['Bears on it', db.dimension.bearing.value[prediction.bearing].plain],
      prediction.relation.note ? ['Note', prediction.relation.note] : null,
    ], 'facts chain-facts'),
    refDisclosure(prediction.direction.refs, 'Where does the direction come from?'),
    h('details', { class: 'more' },
      h('summary', {}, 'Measures and conditions'),
      h('ul', { class: 'pointer-list' }, [...terms.map((term) => term.variable), ...prediction.relation.given, prediction.relation.effect, ...prediction.relation.conditions].map((id) =>
        h('li', {}, h('button', { type: 'button', class: 'link-button', onclick: () => actions.goTo(id) }, db.statement[id].title), h('span', { class: 'small' }, ` ${db.statement[id].text}`))))),
    classificationTable(prediction, 'prediction'));
}

/** Four ways of judging one prediction: the workbook's experts, the authors, our rule, our own checks. */
function judgementsBlock(prediction, result) {
  const rules = db.data.assessment.rules;
  const expert = prediction.expert;
  const coverage = db.data.hypothesis.workbook.coverage.find((entry) => entry.study === prediction.study);
  const recheck = (finding) => db.dimension.recheck.value[finding.classification.recheck.value].label;
  return h('section', { class: 'sheet-section', 'aria-labelledby': 'judge-h' },
    h('h3', { id: 'judge-h' }, 'Four ways of judging it'),
    h('dl', { class: 'judgements' },
      h('div', {}, h('dt', {}, 'Hi Knowledge workbook'),
        h('dd', {}, expert
          ? [h('strong', {}, expert.code), ` (rows ${expert.rows.join(', ')}; measure ‘${expert.pressure}’, success ‘${expert.success}’). `, h('span', { class: 'small' }, expert.note)]
          : coverage.inWorkbook ? 'The study is in the workbook, but no row corresponds to this prediction.'
            : 'No expert coding exists: the study is not in the workbook, and none is invented here.')),
      h('div', {}, h('dt', {}, 'The authors'),
        h('dd', {}, h('strong', {}, AUTHORS_READ[prediction.authors.position] ?? prediction.authors.position),
          `. ${prediction.authors.text}`, refDisclosure(prediction.authors.refs, 'Where do they say so?'))),
      h('div', {}, h('dt', {}, 'Our rule'),
        h('dd', {},
          scrollBox(h('table', { class: 'plain-table is-narrow rule-table' },
            h('caption', { class: 'visually-hidden' }, `How each evidence record of ${prediction.id} counts under each of the four rules`),
            h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Result'), rules.map((rule) => h('th', { scope: 'col' }, rule.label, rule.id === result.choice.rule ? hidden(' (chosen)') : null)))),
            h('tbody', {}, prediction.findings.map((finding) => h('tr', {}, h('th', { scope: 'row' }, finding.id),
              rules.map((rule) => {
                const outcome = judge(db.data, valuesOf(prediction, finding, result.choice.reporting), rule.id).outcome;
                return h('td', { class: rule.id === result.choice.rule ? 'is-chosen' : null }, outcomeIcon(outcome), ' ', db.outcome[outcome].label);
              })))))))),
      h('div', {}, h('dt', {}, 'Our own checks'),
        h('dd', {}, h('ul', { class: 'pointer-list' }, prediction.findings.map((finding) =>
          h('li', {}, h('strong', {}, `${finding.id}: ${recheck(finding)}. `), finding.classification.recheck.why)))))),
    h('p', { class: 'small' }, 'Our checks never change an outcome. They are shown so that a reader can see how much weight an evidence record will bear.'));
}

/** From an evidence record to the code: where it is stored, which rule step decides it, what shows it, what tests it. */
function recordBlock(prediction) {
  const slot = h('div', { class: 'trace', id: 'trace' }, h('p', { class: 'small' }, 'Loading the list of scripts and tests…'));
  loadExtra('trace', 'data/trace.json').then((trace) => {
    const entries = prediction.findings.map((finding) => [finding.id, trace.findings[finding.id]]).filter(([, entry]) => entry);
    const fileLink = (path) => h('a', { href: repoFileUrl(path) }, path.split('/').pop());
    const places = (roles) => roles.flatMap((role) => trace.functions[role]).map((place, index) => [index ? ', ' : '',
      h('a', { href: repoFileUrl(place.file, place.line) }, place.name), h('span', { class: 'small' }, ` (${place.file}, line ${place.line})`)]);
    const figures = [...new Set(entries.flatMap(([, entry]) => entry.shownBy.filter((role) => !['explorer', 'details'].includes(role))))];
    replace(slot,
      scrollBox(h('table', { class: 'plain-table', id: 'trace-table' },
        h('caption', {}, 'Where each result is stored, decided, recomputed and tested'),
        h('thead', {}, h('tr', {}, ['Result', 'Stored at', 'Decided by', 'Recomputed by', 'Mentioned in tests'].map((label) => h('th', { scope: 'col' }, label)))),
        h('tbody', {}, entries.map(([id, entry]) => h('tr', { dataset: { finding: id } },
          h('th', { scope: 'row' }, id),
          h('td', {}, h('code', {}, entry.pointer), ' · ', fileLink('scripts/build_trace.py')),
          h('td', {}, places(['judge']), ' · ', `step ${entry.rule.step} of the rule ‘${entry.rule.id}’: ${db.outcome[entry.rule.outcome].label.toLowerCase()}`),
          h('td', {}, entry.checks.length ? entry.checks.map((check, index) => [index ? ', ' : '', fileLink(check.script), ' → ', fileLink(check.output)]) : 'nothing to recompute from'),
          h('td', {}, entry.tests.map((path, index) => [index ? ', ' : '', fileLink(path)]))))))),
      facts([
        ['Turned into values by', places(['values'])],
        ['Judged by', places(['judge'])],
        ['Requirements by', places(['requirements'])],
        ['Shown by', places(['explorer', 'details', ...figures])],
        ['Also shown in', figures.length ? figures.map((figure, index) => [index ? ', ' : '', h('a', { href: `#view=numbers&figure=${figure}` }, `Numbers, figure ‘${figure}’`)]) : 'no figure'],
        ['Reproduce', [h('code', {}, 'python3 scripts/verify.py quick'), ' checks the classification and the rule; ',
          entries.some(([, entry]) => entry.reproduce.numbers) ? [h('code', {}, 'python3 scripts/verify.py science'), ' reruns the recalculations. '] : '',
          h('a', { href: repoFileUrl('docs/reproduce.md') }, 'How to reproduce')]],
      ], 'facts trace-facts'));
  }).catch(() => replace(slot, h('p', { class: 'small' }, 'The list of scripts and tests (data/trace.json) could not be loaded. Everything else on this page works without it.')));
  return h('section', { class: 'sheet-section', 'aria-labelledby': 'record-h' },
    h('h3', { id: 'record-h' }, 'Record, code and tests'),
    h('p', { class: 'small' }, 'This prediction is the entry ', h('code', {}, `predictions[id=${prediction.id}]`), ' of ',
      h('a', { href: 'data/evidence.json' }, 'data/evidence.json'), '; its results are rows of ', h('a', { href: 'data/findings.csv' }, 'data/findings.csv'),
      '. The table below is generated by ', h('a', { href: repoFileUrl('scripts/build_trace.py') }, 'scripts/build_trace.py'), ' and checked on every validation.'),
    slot,
    h('details', { class: 'more' },
      h('summary', {}, 'Show the record'),
      h('pre', { class: 'record', tabindex: '0' }, verbatim(JSON.stringify({ ...prediction, findings: prediction.findings.map((finding) => ({ ...finding, robustness: finding.robustness ? '(table of eight analyses; see the data file)' : undefined })) }, null, 1)))));
}

export function renderDetail(container) {
  const prediction = db.prediction[state.test];
  // A record opened in Compare follows the visible comparison, without mutating Explore.
  const local = state.view === 'compare' && state.part === 'E';
  const result = evaluate(db.data, local ? { ...db.defaultChoice, tested: state.evidenceFilter } : choice());
  const all = db.data.predictions;
  const position = all.indexOf(prediction);
  const neighbour = (step) => all[(position + step + all.length) % all.length];
  const kept = result.prediction[prediction.id];
  replace(container,
    h('header', { class: 'sheet-head', dataset: { study: prediction.study, test: prediction.id } },
      h('p', { class: 'sheet-kicker' }, studyName(prediction.study), ' · ', db.hypothesis[prediction.hypothesis].label, ' · ', prediction.id, ' · AI-generated analysis'),
      h('h2', { id: 'detail-h', tabindex: '-1' }, prediction.title),
      h('p', { class: 'sheet-prediction' }, prediction.prediction),
      h('p', { class: 'sheet-status' }, findingMarks(prediction, result), ' ',
        kept.kept ? `${kept.by.length} of ${plural(prediction.findings.length, 'evidence record')} ${choiceNames().every((key) => result.choice[key] === DEFAULT_STATE[key]) ? 'shown' : kept.by.length === 1 ? 'meets your requirements' : 'meet your requirements'}`
          : 'No evidence record meets your requirements'),
      h('button', { type: 'button', class: 'button sheet-close', id: 'detail-close', onclick: () => actions.closeDetail() }, 'Close')),
    waterFleaConditions(prediction),
    h('section', { class: 'sheet-section', 'aria-labelledby': 'results-h' },
      h('h3', { id: 'results-h' }, prediction.findings.length === 1 ? 'What the paper reports' : `What the paper reports: ${prediction.findings.length} results`),
      prediction.findings.map((finding) => findingBlock(prediction, finding, result))),
    h('section', { class: 'sheet-section shows', 'aria-labelledby': 'shows-h' },
      h('h3', { id: 'shows-h' }, 'What this shows, and what it does not'),
      h('div', { class: 'shows-pair' },
        h('div', {}, h('h4', {}, 'Shows'), h('p', {}, prediction.shows)),
        h('div', {}, h('h4', {}, 'Does not show'), h('p', {}, prediction.doesNotShow))),
      prediction.note ? h('p', { class: 'small' }, prediction.note) : null,
      [...new Set(prediction.findings.flatMap((finding) => Object.values(finding.classification).flatMap((entry) => entry.see ?? [])).filter((id) => db.statement[id].part === 'N' || db.statement[id].basis === 'check'))]
        .map((id) => noteDisclosure(id))),
    chainBlock(prediction),
    judgementsBlock(prediction, result),
    recordBlock(prediction),
    h('nav', { class: 'sheet-nav', 'aria-label': 'Other predictions' },
      h('button', { type: 'button', class: 'button', id: 'detail-prev', onclick: () => actions.openDetail(neighbour(-1).id) }, 'Previous', hidden(`: ${neighbour(-1).title}`)),
      h('span', { class: 'small' }, `${position + 1} of ${all.length}`),
      h('button', { type: 'button', class: 'button', id: 'detail-next', onclick: () => actions.openDetail(neighbour(1).id) }, 'Next', hidden(`: ${neighbour(1).title}`))));
}

/** These conditions applied to every treatment. The design varied introductions. */
function waterFleaConditions(prediction) {
  const conditions = db.statement['D-C2'];
  if (prediction.study !== 'drake2005' || conditions?.study !== prediction.study ||
      !prediction.relation.conditions.includes(conditions.id)) return null;
  const methods = conditions.refs.filter((ref) => ref.doc === prediction.study && ref.anchor === 'sec3');
  if (!methods.length) return null;
  return h('div', { class: 'rearing-note' },
    h('strong', {}, 'How the water fleas were kept'),
    h('p', {}, 'The water fleas had an unlimited supply of cultured algae. All were females that could reproduce without mating.'),
    refDisclosure(methods, 'Source for these conditions'));
}
