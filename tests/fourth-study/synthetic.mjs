/*
 * A synthetic fourth study, for testing how the repository takes a study that it was not written for.
 *
 * EVERYTHING IN THIS FILE IS INVENTED TEST MATERIAL. There is no such publication, no such lake
 * district and no such data. The record is built to differ from the three real studies wherever the
 * data model allows a value that none of them uses:
 *
 *   introduction pressure   counted by wardens, not set by anyone ('measured')
 *   allocation              one prediction rests on a randomized allocation ('randomised')
 *   what is held constant   the same total in one release or in several ('sameTotal')
 *   meaning of success      a population that reproduces five years after the last release ('established')
 *   authors' reading        one result that the authors themselves read as evidence against ('against')
 *   outcomes                a tested result against the prediction ('contradicts'), an untested one against it
 *                           ('counter'), and a predicted absence of an effect that is shown ('excluded')
 *   time                    months, not days; no survey while releases were going on
 *
 * The application that is published shows the three real studies only. This file is used by
 * tests/unit/fourth-study.test.mjs and tests/specs/14-fourth-study.spec.mjs, which give the extended
 * data to the validator, the two rule engines and the page.
 */
export const SYNTHETIC = 'synthetic-test';
const DOC = 'synthetic-test';
const clone = (value) => structuredClone(value);
const ref = (where, part = 'results', kind = 'text') => ({ doc: DOC, where, kind, part });
const why = (value, reason, see) => (see ? { value, why: reason, see } : { value, why: reason });

const document = {
  id: DOC, type: 'study', short: 'Synthetic test study',
  citation: 'SYNTHETIC TEST MATERIAL, not a publication. Invented for tests/fourth-study/.',
  doi: null, url: 'tests/fourth-study/synthetic.mjs', urlLabel: 'The file that defines this test material',
  licence: null, read: 'Nothing to read: every statement of this record is invented.',
};

const study = {
  id: SYNTHETIC, letter: 'S', label: 'Synthetic test study', kicker: 'Invented test material',
  system: 'A fish released into 40 lakes by anglers, with every release counted by wardens (invented)',
  systemShort: '40 lakes, 72 months (invented)',
  designType: 'Observation with counted releases, and one randomized experiment in 20 ponds (invented)',
  causal: 'Releases into the lakes were counted, not set. In the pond experiment the allocation was randomized.',
  question: 'Do lakes that received more fish hold a reproducing population five years after the last release?',
  questionRefs: ['S-H1'],
  cardPressure: 'Counted by wardens: 0 to 400 fish per lake over twelve months. Nobody decided which lake received how many.',
  cardSuccess: 'Juveniles found five years after the last release: a population that reproduces without further arrivals.',
  cardEvidence: 'Invented results of every kind: one tested in favour, one tested against, one untested against, one shown absence of an effect.',
  cardRefs: ['S-O1', 'S-O3'],
  conclusion: 'S-A1',
  networkMapping: 'Not in the workbook: invented.',
  networkRefs: [],
  timeline: {
    unit: 'month', start: 0, end: 72, ticks: [0, 12, 72],
    arrivals: { kind: 'events', label: 'Fish released (counted)', lanes: [{ label: 'releases, months 0 to 12', at: [0, 4, 8, 12] }], note: 'Invented: releases ended in month 12.' },
    readouts: { kind: 'surveys', label: 'surveyed for juveniles', at: [72], final: 72, finalLabel: 'month 72: juveniles found?' },
    disturbances: [], summary: 'Arrivals end; the lakes are read five years later.', refs: ['S-O1', 'S-C1'],
  },
  schedule: { kind: 'events', unit: 'month', groups: { 1: [0, 4, 8, 12] }, surveys: [72], plain: 'Every release was made by month 12; the one survey followed in month 72.' },
  scope: {
    species: 'one species (invented)', unit: 'a lake (40); in the experiment a pond (20)',
    exposureVaries: 'between lakes, counted; between ponds, allocated at random',
    outcomeLevel: 'the lake or pond', comparison: 'within one species',
    generalisation: 'None: the study does not exist.',
  },
};

const statements = [
  { id: 'S-H1', study: SYNTHETIC, basis: 'authors', part: 'H', title: 'More released fish, more established populations (invented)', text: 'Invented: the study expects lakes that received more fish to hold a reproducing population more often.', refs: [ref('Introduction', 'introduction')] },
  { id: 'S-O1', study: SYNTHETIC, basis: 'authors', part: 'O', title: 'Fish released: counted, not set (invented)', text: 'Invented: wardens recorded every release into the lakes, with the number of fish, for twelve months.', refs: [ref('Methods', 'methods')] },
  { id: 'S-O2', study: SYNTHETIC, basis: 'authors', part: 'O', title: 'One release or four, at the same total (invented)', text: 'Invented: in the pond experiment the same number of fish was released at once or in four parts.', refs: [ref('Methods', 'methods')] },
  { id: 'S-O3', study: SYNTHETIC, basis: 'authors', part: 'O', title: 'Success is reproduction after the releases ended (invented)', text: 'Invented: a lake or pond counts as occupied if juveniles are found five years after the last release.', refs: [ref('Methods', 'methods')] },
  { id: 'S-O4', study: SYNTHETIC, basis: 'authors', part: 'O', title: 'Number of releases into a lake: counted (invented)', text: 'Invented: wardens also recorded over how many releases the fish of a lake arrived.', refs: [ref('Methods', 'methods')] },
  { id: 'S-C1', study: SYNTHETIC, basis: 'authors', part: 'C', title: 'Forty lakes of one district (invented)', text: 'Invented: lakes of 1 to 50 hectares without inflow from each other.', refs: [ref('Methods', 'methods')] },
  { id: 'S-A1', study: SYNTHETIC, basis: 'authors', part: 'E', title: 'Authors\' conclusion (invented)', text: 'Invented: more released fish went with more established populations; splitting a release did not help.', refs: [ref('Discussion', 'discussion')] },
];

const variables = [
  { id: 'S-O1', study: SYNTHETIC, role: 'cause', construct: 'pressure/combined', name: 'Fish released, total (invented)', unit: 'individuals per lake', levels: '0 to 400', direct: true, source: 'measured', mapsTo: { categories: ['total number released'], why: 'Invented.', basis: 'reading' } },
  { id: 'S-O2', study: SYNTHETIC, role: 'cause', construct: 'pressure/events', name: 'Number of releases at a fixed total (invented)', unit: 'events per pond', levels: '1 or 4', direct: true, source: 'controlled', mapsTo: { categories: ['propagule frequency'], why: 'Invented.', basis: 'reading' } },
  { id: 'S-O4', study: SYNTHETIC, role: 'cause', construct: 'pressure/events', name: 'Number of releases into a lake (invented)', unit: 'events per lake', levels: '1 to 9', direct: true, source: 'measured', mapsTo: { categories: ['propagule frequency'], why: 'Invented.', basis: 'reading' } },
  { id: 'S-O3', study: SYNTHETIC, role: 'effect', construct: 'success/established', name: 'Juveniles five years after the last release (invented)', unit: 'found or not found, per lake', levels: '14 of 40 lakes', direct: true, mapsTo: { categories: ['establishment'], why: 'Invented.', basis: 'reading' } },
];
// a variable carries the id of the statement that describes it (S-O1 to S-O4), as in the real records

const hypotheses = [
  { id: 'S-SH1', study: SYNTHETIC, kind: 'hypothesis', label: 'More fish, more established populations (invented)', text: 'Invented: establishment rises with the number of fish released and does not depend on how a total is split.', refs: [ref('Introduction', 'introduction')] },
];

const analyses = [
  { id: 'S-M1', study: SYNTHETIC, kind: 'model', label: 'Logistic regression of establishment on fish released (invented)', units: '40 lakes', dataBasis: 'synthetic-40', outcomes: ['S-O3'] },
  { id: 'S-M2', study: SYNTHETIC, kind: 'test', label: 'Randomized pond experiment: one release against four (invented)', units: '20 ponds', dataBasis: 'synthetic-20', outcomes: ['S-O3'] },
];

/** One finding; `over` replaces what differs. */
function finding(id, over) {
  const base = {
    id, label: 'Invented result', analysis: 'S-M1', term: 'S-O1', holds: 'combined', comparison: '40 lakes (invented)', time: 'month 72 (invented)',
    schedule: { surveys: [72], groups: [1] },
    observed: { sign: 'positive', basis: 'estimate', why: 'Invented estimate.' },
    classification: {
      target: why('same', 'Invented: the model is about the predicted outcome.'),
      test: why('test', 'Invented: a significance test is reported.'),
      uncertainty: why('clear', 'Invented: the interval excludes zero.'),
      consistency: why('consistent', 'Invented.'),
      separability: why('no', 'Invented: nobody assigned the releases, so lakes that received more can differ otherwise.'),
      conditioning: why('none', 'Invented: all lakes enter.'),
      supply: why('ended', 'Releases ended in month 12; the survey followed in month 72.'),
      recheck: why('impossible', 'Invented: there are no data.'),
    },
    result: 'Invented result.', stats: 'Invented', estimates: [], refs: [ref('Results')],
    abstract: { value: 'silent', why: 'Invented: there is no abstract.' }, recheckFrom: [],
  };
  const out = { ...base, ...over };
  out.classification = { ...base.classification, ...(over.classification ?? {}) };
  return out;
}

function prediction(id, over, findings) {
  const base = {
    id, study: SYNTHETIC, hypothesis: 'S-SH1', title: 'Invented prediction', short: 'invented', prediction: 'Invented.',
    relation: { terms: [{ variable: 'S-O1', expected: 'positive' }], termsAre: 'single', effect: 'S-O3', given: [], conditions: ['S-C1'] },
    direction: { source: 'explicit', why: 'Invented: stated as a hypothesis.', refs: [ref('Introduction', 'introduction')] },
    pressure: ['combined'], success: 'established', bearing: 'direct',
    classification: {
      formulation: why('hypothesis', 'Invented.'), inquiry: why('planned', 'Invented.'),
      pressureSource: why('measured', 'Invented: every release was counted by wardens; nobody set the numbers.', ['S-O1']),
      design: why('observation', 'Invented: the lakes were observed as they were.'),
      assignment: why('observed', 'Invented: no lake was assigned a number of fish.'),
      allocation: why('none', 'Invented: nothing was allocated.'),
    },
    authors: { position: 'supports', text: 'Invented.', refs: [ref('Discussion', 'discussion')] },
    shows: 'Invented.', doesNotShow: 'Invented.', findings,
  };
  const out = { ...base, ...over };
  out.classification = { ...base.classification, ...(over.classification ?? {}) };
  return out;
}

const predictions = [
  // counted pressure, established populations, tested in favour: no real study has such a result
  prediction('S-E1', { title: 'Fish released → reproducing population (invented)', short: 'more fish → established', prediction: 'Invented: lakes that received more fish more often hold juveniles five years after the last release.' },
    [finding('S-E1.1', { label: 'Model term for fish released (invented)', estimates: [{ what: 'Fish released, per 100 (invented)', ref: 0, scale: 'logit', estimate: 0.9, se: 0.3, p: { op: '=', value: 0.003 }, primary: true }], stats: 'Invented: 0.9 ± 0.3, p = 0.003' })]),
  // a randomized experiment at the same total, tested against the prediction: 'contradicts'
  prediction('S-E2', {
    title: 'Four releases instead of one, same total → reproducing population (invented)', short: 'same total, more events → established',
    prediction: 'Invented: at the same total, ponds that receive it in four releases more often hold juveniles.',
    relation: { terms: [{ variable: 'S-O2', expected: 'positive' }], termsAre: 'single', effect: 'S-O3', given: [], conditions: ['S-C1'] },
    pressure: ['events'],
    classification: {
      pressureSource: why('controlled', 'Invented: the experimenters set the releases.'),
      design: why('experiment', 'Invented: a pond experiment.'),
      assignment: why('assigned', 'Invented: ponds were assigned one release or four.'),
      allocation: why('randomised', 'Invented: the allocation was drawn at random.'),
    },
    authors: { position: 'against', text: 'Invented: the authors read this result as evidence against the prediction.', refs: [ref('Discussion', 'discussion')] },
  }, [finding('S-E2.1', {
    label: 'One release against four at the same total (invented)', analysis: 'S-M2', term: 'S-O2', holds: 'sameTotal', comparison: '10 ponds against 10 (invented)',
    observed: { sign: 'negative', basis: 'estimate', why: 'Invented: fewer ponds with juveniles after four releases.' },
    classification: { separability: why('separable', 'Invented: randomized, and the total is the same in both arms.') },
    estimates: [{ what: 'Four releases minus one, share of ponds (invented)', ref: 0, scale: 'difference of shares', estimate: -0.5, se: 0.18, p: { op: '=', value: 0.006 }, primary: true }], stats: 'Invented: −0.5 ± 0.18, p = 0.006',
  })]),
  // an untested direction against the prediction: 'counter'
  prediction('S-E3', { title: 'Fish released → reproducing population, by lake size (invented)', short: 'more fish → established, small lakes', prediction: 'Invented: the same holds among the small lakes.' },
    [finding('S-E3.1', {
      label: 'Counts among the small lakes (invented)', comparison: '12 small lakes (invented)',
      observed: { sign: 'negative', basis: 'counts', why: 'Invented: 2 of 6 against 3 of 6.' },
      classification: { test: why('descriptive', 'Invented: counts only.'), uncertainty: why('unquantified', 'Invented: no test.') },
      stats: 'Invented: 2 of 6 against 3 of 6; no test',
    })]),
  // a predicted absence of an effect, shown by an equivalence test: 'supports' through the step for 'excluded'
  prediction('S-E4', {
    title: 'How a total is split → no difference (invented)', short: 'split of a total → no effect',
    prediction: 'Invented: among the lakes, how a given total was split over releases makes no difference.',
    relation: { terms: [{ variable: 'S-O4', expected: 'zero' }], termsAre: 'single', effect: 'S-O3', given: [], conditions: ['S-C1'] },
    pressure: ['events'], bearing: 'joint',
  }, [finding('S-E4.1', {
    label: 'Equivalence test for the number of releases (invented)', term: 'S-O4', holds: 'sameTotal',
    observed: { sign: 'none', basis: 'estimate', why: 'Invented: the interval lies within the stated margin.' },
    classification: { uncertainty: why('excluded', 'Invented: an effect larger than the stated margin is ruled out.') },
    estimates: [{ what: 'Releases, at a given total (invented)', ref: 0, scale: 'logit', estimate: 0.02, se: 0.05, p: { op: '=', value: 0.69 }, primary: true }], stats: 'Invented: 0.02 ± 0.05, p = 0.69; equivalence shown',
  })]),
];

const scale = {
  study: SYNTHETIC,
  space: [{ label: 'Unit observed', text: 'Invented: a lake.', refs: [ref('Methods', 'methods')] }, { label: 'Extent', text: 'Invented: one lake district.', refs: [ref('Methods', 'methods')] }],
  time: [{ label: 'Resolution', text: 'Invented: one survey in month 72.', refs: [ref('Methods', 'methods')] }, { label: 'Horizon', text: 'Invented: five years after the last release.', refs: [ref('Methods', 'methods')] }],
  assumptions: [{ id: 'S-S1', about: 'time', text: 'Invented: five years are long enough to tell reproduction from survival of the released fish.', basis: 'argued', evidence: 'Invented.', uncertainty: 'Invented.', refs: [ref('Methods', 'methods')] }],
  effects: [{ id: 'S-X1', status: 'hypothetical', about: 'space', text: 'Invented: nobody varied the size of the lakes.', refs: [ref('Discussion', 'discussion')] }],
};

/** What the test expects of the four invented results under the default rule; set by hand from the comments above. */
export const EXPECTED = { 'S-E1.1': 'supports', 'S-E2.1': 'contradicts', 'S-E3.1': 'counter', 'S-E4.1': 'supports' };

/** The data with the synthetic study added. The real records are not changed. */
export function addSyntheticStudy(bundle, { withDifferences = true } = {}) {
  const out = clone(bundle);
  const e = out.evidence;
  e.documents.push(clone(document));
  e.studies.push(clone(study));
  e.statements.push(...clone(statements));
  e.variables.push(...clone(variables));
  e.studyHypotheses.push(...clone(hypotheses));
  e.analyses.push(...clone(analyses));
  e.predictions.push(...clone(predictions));
  e.scales.push(clone(scale));
  e.hypothesis.workbook.coverage.push({ study: SYNTHETIC, inWorkbook: false, rows: [], searched: 'Invented: not searched.', coding: null });
  if (withDifferences) for (const contrast of e.contrasts) contrast.perStudy[SYNTHETIC] = contrastEntry(contrast);
  return out;
}

/** An entry of the synthetic study under a difference between the studies: the shape of the first real entry, invented text. */
function contrastEntry(contrast) {
  const model = clone(Object.values(contrast.perStudy)[0]);
  const invent = (value) => {
    if (typeof value === 'string') return 'Invented.';
    if (Array.isArray(value)) return [];
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, invent(inner)]));
    return value;
  };
  return invent(model);
}
