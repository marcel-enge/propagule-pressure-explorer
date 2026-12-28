/*
 * Transformations of the evidence for the metamorphic tests.
 *
 * A metamorphic test does not ask 'is this output right?' but 'how must the output change when the
 * input is changed in a way whose consequence is known for scientific reasons?'. Each function here
 * changes a copy of the data in one such way. docs/invariants.md states, for every transformation,
 * what must stay the same or change, why, and where that reasoning ends.
 *
 * Every function takes a bundle { evidence, conclusions, deeper } (the three data files of the page)
 * and returns a changed deep copy; the files of the repository are never touched. Most functions take
 * a list `skip` of parts to leave out. With an empty list the transformation is complete. With a part
 * left out it is the kind of half-done conversion that happens in practice, and the tests check that
 * it is noticed.
 */

export const clone = (value) => structuredClone(value);

const findingsOf = (evidence) => evidence.predictions.flatMap((prediction) => prediction.findings.map((finding) => ({ prediction, finding })));
const byId = (list, id) => list.find((entry) => entry.id === id);

// exact fractions written as text ('40/7'), for the small models, which compute with whole numbers
const gcd = (a, b) => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
function parse(text) {
  const [n, d = '1'] = String(text).split('/');
  if (!/^-?\d+$/.test(n.trim()) || !/^\d+$/.test(d.trim())) throw new Error(`not a whole number or a fraction: ${text}`);
  return [BigInt(n.trim()), BigInt(d.trim())];
}
export function scaled(text, numerator, denominator = 1) {
  const [n, d] = parse(text);
  const top = n * BigInt(numerator);
  const bottom = d * BigInt(denominator);
  const divisor = gcd(top, bottom);
  return bottom / divisor === 1n ? String(top / divisor) : `${top / divisor}/${bottom / divisor}`;
}

// ---------------------------------------------------------------------------
// 1. The unit of time: days become weeks
// ---------------------------------------------------------------------------

export const TIME_PARTS = ['timeline', 'schedule', 'results', 'pools', 'flood', 'design', 'lastEvent', 'rateOfVariable', 'models', 'rates', 'interval'];

/** Every time in the machine-readable records is divided by seven and every rate multiplied by seven. Prose is left as written. */
export function toWeeks(bundle, skip = []) {
  const { evidence, conclusions, deeper } = clone(bundle);
  const on = (part) => !skip.includes(part);
  const week = (day) => day / 7;

  for (const study of evidence.studies) {
    if (study.timeline.unit !== 'day') continue;
    if (on('timeline')) {
      const line = study.timeline;
      Object.assign(line, { unit: 'week', start: week(line.start), end: week(line.end), ticks: line.ticks.map(week) });
      for (const lane of line.arrivals.lanes) {
        if (lane.at) lane.at = lane.at.map(week);
        if (lane.every) lane.every = week(lane.every);
      }
      if (line.readouts.at) line.readouts.at = line.readouts.at.map(week);
      line.readouts.final = week(line.readouts.final);
      for (const event of line.disturbances) event.at = week(event.at);
    }
    if (study.schedule.kind === 'events' && on('schedule')) {
      const schedule = study.schedule;
      schedule.unit = 'week';
      for (const group of Object.keys(schedule.groups)) schedule.groups[group] = schedule.groups[group].map(week);
      schedule.surveys = schedule.surveys.map(week);
      if (on('flood')) schedule.disturbance = week(schedule.disturbance);
    }
  }
  if (on('results')) for (const { finding } of findingsOf(evidence)) if (finding.schedule) finding.schedule.surveys = finding.schedule.surveys.map(week);

  const pools = evidence.figures.armstrongPools;
  if (on('pools')) {
    Object.assign(pools, { timeUnit: 'week', surveys: pools.surveys.map(week), introductions: pools.introductions.map(week) });
    if (on('flood')) pools.flood = week(pools.flood);
  }

  const design = evidence.figures.drakeDesign;
  if (on('design')) {
    Object.assign(design, { timeUnit: 'week', rateUnit: 'animals per week', everyDays: design.everyDays.map(week), finalCountDay: week(design.finalCountDay) });
    for (const cell of design.cells) { cell.every = week(cell.every); cell.rate = [cell.size, cell.every]; }
    for (const group of design.sameRate) { group.rate = scaled(group.rate, 7); group.cells = group.cells.map(([size, every]) => [size, week(every)]); }
    if (on('lastEvent')) design.lastEventDay = week(design.lastEventDay);
  }

  if (on('rateOfVariable')) for (const variable of evidence.variables) if (variable.transform?.per === 'day') variable.transform.per = 'week';

  // the small models that declare which of their names are times and which are rates
  if (on('models')) {
    for (const model of conclusions.models) {
      if (!model.units?.time) continue;
      for (const name of model.units.time) {
        if (name in (model.constants ?? {})) model.constants[name] = scaled(model.constants[name], 1, 7);
        const parameter = model.parameters.find((entry) => entry.id === name);
        if (parameter) Object.assign(parameter, { min: scaled(parameter.min, 1, 7), max: scaled(parameter.max, 1, 7), step: scaled(parameter.step ?? 1, 1, 7), default: scaled(parameter.default, 1, 7) });
      }
      for (const preset of model.presets ?? []) for (const name of Object.keys(preset.set)) if (model.units.time.includes(name)) preset.set[name] = scaled(preset.set[name], 1, 7);
    }
  }

  if (on('rates')) for (const rate of deeper.kendall.rates) rate.rate = scaled(rate.rate, 7);
  if (on('interval')) deeper.ranking.intervalDays = week(deeper.ranking.intervalDays);
  return { evidence, conclusions, deeper };
}

// ---------------------------------------------------------------------------
// 2. and 12. Cover in per cent becomes cover as a share
// ---------------------------------------------------------------------------

export const COVER_UNIT = 'share of pool surface';

/**
 * Cover is divided by 100 wherever it is stored as a number. The constant that is added before the
 * logarithm of the invasion rates is a cover as well, and is converted with it, unless 'constant' is
 * skipped: that is the incomplete conversion of test 12.
 */
export function toShares(bundle, skip = []) {
  const { evidence, conclusions, deeper } = clone(bundle);
  const on = (part) => !skip.includes(part);
  if (on('cover')) for (const pool of evidence.figures.armstrongPools.pools) pool.cover = pool.cover.map((value) => (value === null ? null : value / 100));
  const cover = byId(evidence.variables, 'A-O4');
  const from = cover.unit;
  if (on('unit')) cover.unit = COVER_UNIT;
  for (const variable of evidence.variables) {
    if (variable.transform?.of !== 'A-O4' || variable.transform.constantUnit !== from) continue;
    if (on('constant')) Object.assign(variable.transform, { constant: variable.transform.constant / 100, constantUnit: COVER_UNIT });
  }
  if (on('biomass')) {
    deeper.biomass.removed.cover /= 100;
    for (const name of ['median', 'min', 'max']) deeper.biomass.gramsPerPoint[name] *= 100;
  }
  return { evidence, conclusions, deeper };
}

// ---------------------------------------------------------------------------
// 3. The unit of an exposure variable: square metres become hectares
// ---------------------------------------------------------------------------

/** Areas are divided by 10,000 and densities per area multiplied by 10,000, in the models that declare such names. Thresholds in counts stay. */
export function toHectares(bundle, skip = []) {
  const { evidence, conclusions, deeper } = clone(bundle);
  const on = (part) => !skip.includes(part);
  for (const model of conclusions.models) {
    if (!model.units?.area) continue;
    const scale = (names, numerator, denominator) => {
      for (const name of names) {
        if (name in (model.constants ?? {})) model.constants[name] = scaled(model.constants[name], numerator, denominator);
        const parameter = model.parameters.find((entry) => entry.id === name);
        if (parameter) Object.assign(parameter, { min: scaled(parameter.min, numerator, denominator), max: scaled(parameter.max, numerator, denominator), step: scaled(parameter.step ?? 1, numerator, denominator), default: scaled(parameter.default, numerator, denominator) });
        for (const assumption of model.assumptions ?? []) {
          assumption.constraint = (assumption.constraint ?? []).map((text) => {
            const match = text.match(/^(\w+) == (\S+)$/);
            return match && match[1] === name ? `${name} == ${scaled(match[2], numerator, denominator)}` : text;
          });
        }
      }
    };
    if (on('area')) scale(model.units.area, 1, 10000);
    if (on('density')) scale(model.units.perArea.filter((name) => model.parameters.some((entry) => entry.id === name) || name in (model.constants ?? {})), 10000, 1);
  }
  return { evidence, conclusions, deeper };
}

// ---------------------------------------------------------------------------
// 4. The reference group is reversed
// ---------------------------------------------------------------------------

const FLIP = { positive: 'negative', negative: 'positive' };
const flip = (sign) => FLIP[sign] ?? sign;

function negateEstimate(entry) {
  if (typeof entry.estimate === 'number') entry.estimate = -entry.estimate;
  const { low, high } = entry;
  if (typeof low === 'number' || typeof high === 'number') { entry.low = typeof high === 'number' ? -high : high; entry.high = typeof low === 'number' ? -low : low; }
}

/**
 * Every contrast is read the other way round ('less minus more' instead of 'more minus less'):
 * the sign that the hypothesis predicts, the sign that was observed, and every signed number.
 * `only` restricts the reversal to the predictions that it accepts (used by the recoding of an outcome).
 */
export function reverseReference(bundle, skip = [], only = () => true) {
  const { evidence, conclusions, deeper } = clone(bundle);
  const on = (part) => !skip.includes(part);
  for (const prediction of evidence.predictions) {
    if (!only(prediction)) continue;
    if (on('expected')) for (const term of prediction.relation.terms) term.expected = flip(term.expected);
    for (const finding of prediction.findings) {
      if (on('observed')) finding.observed.sign = flip(finding.observed.sign);
      if (on('alternatives')) for (const alternative of Object.values(finding.alternatives ?? {})) if (alternative.observed) alternative.observed = flip(alternative.observed);
      if (on('estimates')) {
        for (const estimate of finding.estimates) negateEstimate(estimate);
        for (const row of finding.robustness?.rows ?? []) negateEstimate(row);
      }
    }
  }
  return { evidence, conclusions, deeper };
}

// ---------------------------------------------------------------------------
// 5. A yes-or-no outcome is coded the other way round
// ---------------------------------------------------------------------------

/** One minus a weight written as a fraction: '8/45' becomes '37/45'. */
const complement = (text) => { const [n, d] = parse(text); return scaled(`${d - n}/${d}`, 1); };

/**
 * 'Died out' becomes 'persisted', 'caught' becomes 'not caught', 'present' becomes 'absent'. With the
 * coding change every count of yes, the four counts of every tree, the weights at which the cheapest
 * rule changes, and the sign of every effect on such an outcome together with the predicted sign.
 */
export function reverseOutcome(bundle, skip = []) {
  const on = (part) => !skip.includes(part);
  const yesOrNo = (prediction) => ['persist', 'detected'].includes(prediction.success);
  const { evidence, conclusions, deeper } = on('signs') ? reverseReference(bundle, skip, yesOrNo) : clone(bundle);

  // the laboratory experiment: twelve died out; a hundred persisted
  const block = deeper.kendall;
  if (on('kendall')) {
    for (const example of block.examples) { example.extinct = example.extinct.map((count, index) => block.rates[index].populations - count); example.S = -example.S; }
    block.extinct = block.populations - block.extinct;
  }

  // the trees: the four counts change places
  const trees = evidence.figures.kizukaTrees;
  if (on('cells')) {
    for (const tree of trees.confusion.trees) {
      const { found, falseAlarm, missed, correctAbsent } = tree.cells;
      tree.cells = { found: correctAbsent, falseAlarm: missed, missed: falseAlarm, correctAbsent: found };
      for (const leaf of tree.leaves ?? []) leaf.yes = leaf.n - leaf.yes;
    }
  }
  if (on('caught')) {
    for (const species of trees.species) {
      species.caught = trees.ponds - species.caught;
      for (const leaf of species.leaves) leaf.yes = leaf.n - leaf.yes;
    }
  }
  if (on('weights')) {
    const other = { 'always absent': 'always present', 'always present': 'always absent' };
    for (const [name, steps] of Object.entries(trees.confusion.thresholds)) {
      // the rule that was cheapest up to weight t is now cheapest from 1 - t on
      const mirrored = [];
      for (let index = steps.length - 1; index >= 0; index -= 1) {
        mirrored.push({ upTo: index === 0 ? '1' : complement(steps[index - 1].upTo), best: other[steps[index].best] ?? steps[index].best });
      }
      trees.confusion.thresholds[name] = mirrored;
    }
  }
  if (on('performance')) for (const row of trees.performance) [row.sensitivity, row.specificity] = [row.specificity, row.sensitivity];

  return { evidence, conclusions, deeper };
}

/**
 * The records of the pools with 'found' and 'not found' exchanged. This is NOT part of the complete
 * recoding above: the evidence file fixes the meaning of the marks ('1' is 'hydrilla found'), and
 * other fields rest on it (turions at the end presuppose hydrilla at the end). The tests use it to
 * check the arithmetic of complements, and to show that the validator notices such a table.
 */
export function recodePools(bundle) {
  const { evidence, conclusions, deeper } = clone(bundle);
  for (const pool of evidence.figures.armstrongPools.pools) pool.present = [...pool.present].map((mark) => (mark === '1' ? '0' : mark === '0' ? '1' : mark)).join('');
  return { evidence, conclusions, deeper };
}

// ---------------------------------------------------------------------------
// 6. Order
// ---------------------------------------------------------------------------

/** A small seeded generator, so that a shuffle can be repeated. */
function generator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Every list whose order carries no meaning is shuffled: studies, documents, statements, variables,
 * analyses, hypotheses, predictions, the results of a prediction, the texts of the explorer, the
 * differences, the pools, the cells of the design, the small models, and the rates of the rank
 * correlation together with the counts that belong to them.
 * Not shuffled, because their order means something: the steps of a rule (the first that applies decides),
 * the options of a requirement (from loose to strict), the outcomes and the surveys.
 */
export function reorder(bundle, seed = 1, skip = []) {
  const { evidence, conclusions, deeper } = clone(bundle);
  const on = (part) => !skip.includes(part);
  const random = generator(seed);
  for (const name of ['studies', 'documents', 'statements', 'variables', 'analyses', 'studyHypotheses', 'predictions', 'readings', 'contrasts']) evidence[name] = shuffled(evidence[name], random);
  for (const prediction of evidence.predictions) prediction.findings = shuffled(prediction.findings, random);
  evidence.figures.armstrongPools.pools = shuffled(evidence.figures.armstrongPools.pools, random);
  evidence.figures.drakeDesign.cells = shuffled(evidence.figures.drakeDesign.cells, random);
  conclusions.models = shuffled(conclusions.models, random);
  const order = shuffled(deeper.kendall.rates.map((rate, index) => index), random);
  deeper.kendall.rates = order.map((index) => deeper.kendall.rates[index]);
  if (on('counts')) for (const example of deeper.kendall.examples) example.extinct = order.map((index) => example.extinct[index]);
  if (!on('steps')) for (const rule of evidence.assessment.rules) rule.steps = [...rule.steps].reverse();   // NOT an invariance: used to show that the order of the steps matters
  return { evidence, conclusions, deeper };
}

// ---------------------------------------------------------------------------
// 7. Identifiers are renamed
// ---------------------------------------------------------------------------

const ID_KINDS = {
  prediction: /^[DKA]-E\d+$/,
  finding: /^[DKA]-E\d+\.\d+$/,
  statement: /^[DKA]-[HOCAWN]\d+$/,          // statements and variables share the form X-O1, and are renamed together
  analysis: /^[DKA]-M\d+[a-z]?$/,
  hypothesis: /^[DKA]-S[HQ]\d+$/,
};

/** The new name of an identifier: every number is raised by a fixed amount, which keeps the form that the schema asks for and changes the sorted order. */
export function renamed(id, kinds = Object.keys(ID_KINDS)) {
  if (typeof id !== 'string') return id;
  const kind = Object.keys(ID_KINDS).find((name) => ID_KINDS[name].test(id));
  if (!kind || !kinds.includes(kind)) return id;
  if (kind === 'finding') { const [head, tail] = id.split('.'); return `${renamed(head, ['prediction'])}.${9 - Number(tail)}`; }
  return id.replace(/\d+/, (number) => String(500 - Number(number)));
}

/**
 * Every identifier of the chosen kinds is replaced by its new name, wherever it stands as a whole
 * value or as a key. Prose that mentions an identifier is left alone. With `leave` (a function of the
 * path of a value, such as 'evidence.readings[3].expect.by[0]') some places are left out: an
 * incomplete renaming.
 */
export function rename(bundle, kinds = Object.keys(ID_KINDS), leave = () => false) {
  const walk = (value, path) => {
    if (leave(path)) return value;
    if (typeof value === 'string') return renamed(value, kinds);          // only a value that is an identifier as a whole; prose never is
    if (Array.isArray(value)) return value.map((entry, index) => walk(entry, `${path}[${index}]`));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [renamed(key, kinds), walk(entry, `${path}.${key}`)]));
    return value;
  };
  const { evidence, conclusions, deeper } = clone(bundle);
  return { evidence: walk(evidence, 'evidence'), conclusions, deeper };
}

// ---------------------------------------------------------------------------
// 8. The same result is entered a second time under another source location
// ---------------------------------------------------------------------------

export function duplicate(bundle, findingId, { suffix = 9, refs = (list) => list.slice(-1) } = {}) {
  const { evidence, conclusions, deeper } = clone(bundle);
  const { prediction, finding } = findingsOf(evidence).find((entry) => entry.finding.id === findingId);
  const copy = clone(finding);
  copy.id = `${prediction.id}.${suffix}`;
  copy.label = `${finding.label} (entered again)`;
  copy.refs = refs(finding.refs);
  copy.estimates = copy.estimates.map((estimate) => ({ ...estimate, ref: Math.min(estimate.ref, copy.refs.length - 1) }));
  prediction.findings.push(copy);
  return { evidence, conclusions, deeper, added: copy.id };
}

// ---------------------------------------------------------------------------
// 9. The outcome 'final stock' is replaced by 'change in stock'
// ---------------------------------------------------------------------------

/**
 * The predictions about the final population size become predictions about growth (final minus
 * initial number). The reported results stay what they are: analyses of the final size.
 * Complete: every such result is re-classified. The initial number is the animals per event, so a
 * coefficient of that variable is lower by exactly one and its test asks another question
 * ('differs'); the coefficients of all other terms are the same ('equivalent').
 * With 'target' skipped the results still claim to be about 'the same' quantity.
 */
export function stockToChange(bundle, skip = [], { stock = 'D-O4', change = 'D-O7', initial = 'D-O1' } = {}) {
  const { evidence, conclusions, deeper } = clone(bundle);
  const on = (part) => !skip.includes(part);
  const touched = [];
  for (const prediction of evidence.predictions) {
    if (prediction.relation.effect !== stock) continue;
    prediction.relation.effect = change;
    for (const finding of prediction.findings) {
      touched.push(finding.id);
      if (!on('target')) continue;
      finding.classification.target = finding.term === initial
        ? { value: 'differs', why: 'The initial number is the animals per event: its coefficient for growth is the coefficient for final size minus one, so the reported test asks another question.' }
        : { value: 'equivalent', why: 'Growth is final size minus the animals per event. For every other term the coefficient is the same, provided the animals per event enter the comparison.' };
    }
  }
  return { evidence, conclusions, deeper, touched };
}

// ---------------------------------------------------------------------------
// 10. A cause that was set by the experimenters is replaced by a stand-in
// ---------------------------------------------------------------------------

/**
 * The cause of one prediction becomes an indirect indicator (a variable that was read off, not set).
 * Complete: everything that rested on the cause having been set is withdrawn: the pressure is a
 * stand-in, nothing was assigned, the design counts as an observation, nothing is separable.
 * With 'classification' skipped only the variable is swapped.
 */
export function toStandIn(bundle, predictionId, skip = []) {
  const { evidence, conclusions, deeper } = clone(bundle);
  const on = (part) => !skip.includes(part);
  const prediction = byId(evidence.predictions, predictionId);
  const letter = predictionId[0];
  const standIn = { id: `${letter}-O90`, study: prediction.study, role: 'cause', construct: 'pressure/proxy', name: 'A feature of the surroundings (test data)', unit: 'score',
    levels: null, direct: false, source: 'proxy', mapsTo: { categories: ['other proxies'], why: 'Technical test data: a stand-in in place of the number that was set.', basis: 'reading' } };
  evidence.variables.push(standIn);
  const replaced = prediction.relation.terms.map((term) => term.variable);
  prediction.relation.terms = [{ variable: standIn.id, expected: prediction.relation.terms[0].expected }];
  prediction.relation.termsAre = 'single';
  for (const finding of prediction.findings) finding.term = standIn.id;
  if (on('classification')) {
    const why = 'Technical test data: the cause is a stand-in that nobody set.';
    prediction.pressure = ['proxy'];
    Object.assign(prediction.classification, {
      pressureSource: { value: 'proxy', why }, assignment: { value: 'observed', why }, design: { value: 'observation', why }, allocation: { value: 'none', why } });
    for (const finding of prediction.findings) {
      finding.holds = 'proxy';
      finding.classification.separability = { value: 'no', why };
    }
  }
  return { evidence, conclusions, deeper, replaced, standIn: standIn.id };
}

// ---------------------------------------------------------------------------
// 11. A result is read at another time relative to the last introduction
// ---------------------------------------------------------------------------

/** Whether the introductions of all compared groups were complete at all compared surveys: written out here, independently of the page. */
export function supplyBySchedule(groups, surveys, lastIntroduction) {
  const complete = groups.flatMap((group) => surveys.map((survey) => survey > lastIntroduction[group]));
  return complete.every(Boolean) ? 'ended' : complete.some(Boolean) ? 'partly' : 'continuing';
}

/** One result is moved to other surveys. Complete: 'supply' is set to what the schedule gives. With 'supply' skipped it keeps its old value. */
export function moveSurveys(bundle, findingId, surveys, skip = []) {
  const { evidence, conclusions, deeper } = clone(bundle);
  const on = (part) => !skip.includes(part);
  const { prediction, finding } = findingsOf(evidence).find((entry) => entry.finding.id === findingId);
  const schedule = byId(evidence.studies, prediction.study).schedule;
  finding.schedule.surveys = surveys;
  const last = Object.fromEntries(Object.entries(schedule.groups).map(([group, days]) => [group, Math.max(...days)]));
  const supply = supplyBySchedule(finding.schedule.groups.map(String), surveys, last);
  if (on('supply')) finding.classification.supply = { value: supply, why: 'Technical test data: recomputed from the schedule for the moved surveys.' };
  return { evidence, conclusions, deeper, supply };
}
