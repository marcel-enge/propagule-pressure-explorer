/*
 * The decision rules of the explorer, in the browser.
 *
 * This is one of two implementations of the same rules; the other is
 * scripts/evidence_rules.py. Both read data/evidence.json and nothing else,
 * and a browser test compares them for every evidence record under every
 * setting (data/combinations.json).
 *
 * Vocabulary
 *   prediction  one cause, one outcome variable, one expected direction
 *   finding     one reported comparison or an explicit gap for a prediction
 *   choice      the settings: one option per requirement, how to read a result
 *               that a paper reports in two ways ('reporting'), and the rule
 *
 * Everything is decided per finding. A prediction remains under a choice only
 * if ONE of its findings meets ALL requirements at once.
 */

/**
 * How a reported direction relates to the expected one.
 * A prediction can expect a direction ('positive', 'negative'), name none ('none'),
 * or say that there is no effect ('zero'): then any reported direction goes against
 * it, and a reported 'no difference' is what it says ('asnull').
 */
export function agreement(expected, observed) {
  if (observed === 'mixed' || observed === 'unreported') return observed;
  if (expected === 'zero') return observed === 'none' ? 'asnull' : 'opposes';
  if (observed === 'none') return observed;
  if (expected === 'none') return 'undirected';
  return observed === expected ? 'agrees' : 'opposes';
}

/** The expected direction of the term that a finding tests. */
export function expectedSign(prediction, finding) {
  return prediction.relation.terms.find((term) => term.variable === finding.term).expected;
}

/** All classified properties of one finding as plain values, under one way of reading results reported in two ways. */
export function valuesOf(prediction, finding, reporting = 'open') {
  const values = {};
  for (const [name, entry] of Object.entries(prediction.classification)) values[name] = entry.value;
  for (const [name, entry] of Object.entries(finding.classification)) values[name] = entry.value;
  values.directionSource = prediction.direction.source;
  values.bearing = prediction.bearing;
  values.holds = finding.holds;
  values.successFacet = prediction.success;
  values.observed = finding.observed.sign;
  Object.assign(values, finding.alternatives?.[reporting] ?? {});
  values.expected = expectedSign(prediction, finding);
  values.agreement = agreement(values.expected, values.observed);
  return values;
}

const matches = (condition, values) => Object.entries(condition).every(([name, allowed]) => allowed.includes(values[name]));

export function ruleOf(data, ruleId = null) {
  return data.assessment.rules.find((rule) => (ruleId ? rule.id === ruleId : rule.default));
}

/** Outcome, number of the step that decided it (from 1) and the step's reason. */
export function judge(data, values, ruleId = null) {
  const steps = ruleOf(data, ruleId).steps;
  const index = steps.findIndex((step) => matches(step.if, values));
  return { outcome: steps[index].then, step: index + 1, because: steps[index].because };
}

/** The requirements that a finding does not meet under a choice. */
export function failedRequirements(data, values, choice) {
  return data.requirements
    .filter((requirement) => !matches(requirement.options.find((option) => option.id === choice[requirement.id]).keep, values))
    .map((requirement) => requirement.id);
}

export function defaultChoice(data) {
  const choice = Object.fromEntries(data.requirements.map((requirement) => [requirement.id, requirement.default]));
  choice.reporting = data.assessment.reporting.default;
  choice.rule = ruleOf(data).id;
  return choice;
}

/** Every combination of requirement options, readings and rules. */
export function allChoices(data) {
  let combinations = [{}];
  const settings = [
    ...data.requirements.map((requirement) => [requirement.id, requirement.options.map((option) => option.id)]),
    ['reporting', data.assessment.reporting.options.map((option) => option.id)],
    ['rule', data.assessment.rules.map((rule) => rule.id)],
  ];
  for (const [name, options] of settings) {
    combinations = combinations.flatMap((partial) => options.map((option) => ({ ...partial, [name]: option })));
  }
  return combinations;
}

const UNIT_KEY = { finding: 'id', prediction: 'prediction', hypothesis: 'hypothesis', study: 'study' };
const countDistinct = (rows, unit) => new Set(rows.map((row) => row[UNIT_KEY[unit]])).size;

/** Everything the explorer shows for one choice. */
export function evaluate(data, choice) {
  const findings = [];
  const predictions = [];
  for (const prediction of data.predictions) {
    const rows = prediction.findings.map((finding) => {
      const values = valuesOf(prediction, finding, choice.reporting);
      const failed = failedRequirements(data, values, choice);
      return { id: finding.id, prediction: prediction.id, study: prediction.study, hypothesis: prediction.hypothesis, analysis: finding.analysis,
        ...judge(data, values, choice.rule), agreement: values.agreement, failed, kept: failed.length === 0 };
    });
    findings.push(...rows);
    const kept = rows.filter((row) => row.kept);
    predictions.push({ id: prediction.id, study: prediction.study, hypothesis: prediction.hypothesis, kept: kept.length > 0,
      by: kept.map((row) => row.id), outcomes: kept.map((row) => row.outcome),
      failed: kept.length ? [] : [...new Set(rows.flatMap((row) => row.failed))].sort() });
  }
  const keptFindings = findings.filter((row) => row.kept);
  const order = data.outcomes.map((outcome) => outcome.id);
  const tally = Object.fromEntries(order.map((outcome) => [outcome, keptFindings.filter((row) => row.outcome === outcome).length]));
  const units = Object.fromEntries(Object.keys(UNIT_KEY).map((unit) => [unit, countDistinct(keptFindings, unit)]));
  const unitsByOutcome = Object.fromEntries(order.map((outcome) => {
    const rows = keptFindings.filter((row) => row.outcome === outcome);
    return [outcome, Object.fromEntries(Object.keys(UNIT_KEY).map((unit) => [unit, countDistinct(rows, unit)]))];
  }));
  return { choice: { ...choice }, findings, predictions, tally, units, unitsByOutcome,
    nearMisses: findings.filter((row) => row.failed.length === 1).map((row) => row.id),
    finding: Object.fromEntries(findings.map((row) => [row.id, row])),
    prediction: Object.fromEntries(predictions.map((row) => [row.id, row])) };
}

/** What changes between two choices: results and predictions gained, lost and kept, and results judged differently. */
export function compare(data, before, after) {
  const a = evaluate(data, before);
  const b = evaluate(data, after);
  const keptA = new Set(a.findings.filter((row) => row.kept).map((row) => row.id));
  const keptB = new Set(b.findings.filter((row) => row.kept).map((row) => row.id));
  const predA = new Set(a.predictions.filter((row) => row.kept).map((row) => row.id));
  const predB = new Set(b.predictions.filter((row) => row.kept).map((row) => row.id));
  const order = a.findings.map((row) => row.id);
  const predOrder = a.predictions.map((row) => row.id);
  return {
    settingsChanged: Object.keys(before).filter((name) => before[name] !== after[name]),
    findings: {
      gained: order.filter((id) => keptB.has(id) && !keptA.has(id)),
      lost: order.filter((id) => keptA.has(id) && !keptB.has(id)),
      kept: order.filter((id) => keptA.has(id) && keptB.has(id)),
      rejudged: order.filter((id) => keptA.has(id) && keptB.has(id) && a.finding[id].outcome !== b.finding[id].outcome)
        .map((id) => ({ id, from: a.finding[id].outcome, to: b.finding[id].outcome })),
    },
    predictions: {
      gained: predOrder.filter((id) => predB.has(id) && !predA.has(id)),
      lost: predOrder.filter((id) => predA.has(id) && !predB.has(id)),
      kept: predOrder.filter((id) => predA.has(id) && predB.has(id)),
    },
    tally: { before: a.tally, after: b.tally },
    units: { before: a.units, after: b.units },
    sameCountDifferentContent: predA.size === predB.size && [...predA].some((id) => !predB.has(id)),
    before: a,
    after: b,
  };
}

// ---------------------------------------------------------------------------
// The smallest changes of the requirements under which something remains
// ---------------------------------------------------------------------------

/** 0 if the two options are the same, the number of steps if `to` is looser than `from`, null if it is stricter or of another kind. */
export function relaxSteps(requirement, from, to) {
  if (from === to) return 0;
  const at = (requirement.options.find((option) => option.id === from).relaxesTo ?? []).indexOf(to);
  return at === -1 ? null : at + 1;
}

/** Every combination of requirement options, with the reading and the rule of `choice`. */
export function requirementChoices(data, choice) {
  let combinations = [{}];
  for (const requirement of data.requirements) {
    combinations = combinations.flatMap((partial) => requirement.options.map((option) => ({ ...partial, [requirement.id]: option.id })));
  }
  return combinations.map((partial) => ({ ...choice, ...partial }));
}

/** Whether an evaluation keeps the target: one prediction, one study, or (no target) anything at all. */
export function keepsTarget(result, target = {}) {
  if (target.prediction) return result.prediction[target.prediction].kept;
  if (target.study) return result.findings.some((row) => row.kept && row.study === target.study);
  return result.units.finding > 0;
}

const targetFindings = (result, target) => result.findings.filter((row) => (target.prediction ? row.prediction === target.prediction : target.study ? row.study === target.study : true));

/**
 * The smallest changes of the requirements under which the target remains.
 *
 * Every combination of requirement options is tried (the reading and the rule stay as they are), so the list
 * is complete. A change is listed if no other change that lets the target in is smaller in every respect:
 * one that touches only some of the same requirements and relaxes none of them further. Requirements are never
 * tightened, and nothing is chosen by how many results would then support the hypothesis.
 *
 * Each proposal: the changed requirements with the number of steps (null when an option is replaced by one of
 * another kind and not by a looser one), flags for 'fewest requirements changed' and 'mildest in total', and
 * the evaluation under the changed choice.
 *
 * `cache` may be a Map that is reused between calls for the same data: evaluations are kept in it.
 */
export function smallestChanges(data, choice, target = {}, cache = new Map()) {
  const evaluated = (value) => {
    const key = JSON.stringify(Object.keys(value).sort().map((name) => [name, value[name]]));
    if (!cache.has(key)) cache.set(key, evaluate(data, value));
    return cache.get(key);
  };
  const now = evaluated(choice);
  const rows = targetFindings(now, target);
  const blockedBy = data.requirements.map((requirement) => requirement.id).filter((id) => rows.length && rows.every((row) => row.failed.includes(id)));
  if (keepsTarget(now, target)) return { remains: true, blockedBy: [], proposals: [] };
  const admitted = [];
  for (const candidate of requirementChoices(data, choice)) {
    const changes = data.requirements.filter((requirement) => candidate[requirement.id] !== choice[requirement.id]).map((requirement) => (
      { requirement: requirement.id, from: choice[requirement.id], to: candidate[requirement.id], steps: relaxSteps(requirement, choice[requirement.id], candidate[requirement.id]) }));
    if (!changes.length) continue;
    const result = evaluated(candidate);
    if (keepsTarget(result, target)) admitted.push({ choice: candidate, changes, result });
  }
  // a is within b: a touches only requirements that b touches, and goes no further on any of them
  const within = (a, b) => a.changes.every((x) => {
    const y = b.changes.find((entry) => entry.requirement === x.requirement);
    return Boolean(y) && (y.to === x.to || (x.steps !== null && y.steps !== null && x.steps <= y.steps));
  });
  const minimal = admitted.filter((a) => !admitted.some((b) => b !== a && within(b, a)));
  const size = (entry) => entry.changes.length;
  const weight = (entry) => entry.changes.reduce((sum, change) => sum + (change.steps ?? 1), 0);
  const order = data.requirements.map((requirement) => requirement.id);
  const key = (entry) => entry.changes.map((change) => `${order.indexOf(change.requirement)}${data.requirements[order.indexOf(change.requirement)].options.findIndex((option) => option.id === change.to)}`).join(' ');
  minimal.sort((a, b) => size(a) - size(b) || weight(a) - weight(b) || (key(a) < key(b) ? -1 : 1));
  const fewest = Math.min(...minimal.map(size));
  const mildest = Math.min(...minimal.map(weight));
  return {
    remains: false,
    blockedBy,
    proposals: minimal.map((entry) => ({
      choice: entry.choice,
      changes: entry.changes,
      relaxesOnly: entry.changes.every((change) => change.steps !== null),
      fewest: size(entry) === fewest,
      mildest: weight(entry) === mildest,
      by: targetFindings(entry.result, target).filter((row) => row.kept).map((row) => row.id),
      units: entry.result.units,
      tally: entry.result.tally,
    })),
  };
}

/**
 * Requirements that do nothing under the current choice: setting them to a looser option leaves exactly the
 * same results. Returns, per such requirement, the loosest option with that property.
 */
export function idleRequirements(data, choice) {
  const kept = (value) => evaluate(data, value).findings.filter((row) => row.kept).map((row) => row.id).join(' ');
  const now = kept(choice);
  const idle = [];
  for (const requirement of data.requirements) {
    const looser = requirement.options.find((option) => option.id === choice[requirement.id]).relaxesTo ?? [];
    const same = looser.filter((id) => kept({ ...choice, [requirement.id]: id }) === now);
    if (same.length) idle.push({ requirement: requirement.id, from: choice[requirement.id], to: same[same.length - 1], whole: same.length === looser.length });
  }
  return idle;
}

/**
 * What holds under every setting: computed over every combination of requirement options, readings and rules.
 * Nothing here is stored; the explorer shows these numbers when asked.
 */
export function acrossAllChoices(data) {
  const base = defaultChoice(data);
  const readings = data.assessment.reporting.options.map((option) => option.id);
  const rules = data.assessment.rules.map((rule) => rule.id);
  const combos = requirementChoices(data, base);
  const keptIds = (result) => result.findings.filter((row) => row.kept).map((row) => row.id);
  // which results remain depends on the requirements alone; checked here, not assumed
  let keptDependsOnReadingOrRule = false;
  const perCombo = combos.map((combo) => {
    const first = evaluate(data, combo);
    const ids = keptIds(first).join(' ');
    for (const reporting of readings) for (const rule of rules) {
      if (keptIds(evaluate(data, { ...combo, reporting, rule })).join(' ') !== ids) keptDependsOnReadingOrRule = true;
    }
    return { combo, result: first };
  });
  const empty = perCombo.filter((entry) => entry.result.units.finding === 0).length;
  const perStudy = Object.fromEntries(data.studies.map((study) => [study.id, perCombo.filter((entry) => entry.result.findings.some((row) => row.kept && row.study === study.id)).length]));
  const perPrediction = Object.fromEntries(data.predictions.map((prediction) => [prediction.id, perCombo.filter((entry) => entry.result.prediction[prediction.id].kept).length]));
  const byRule = Object.fromEntries(rules.map((rule) => {
    let against = 0; let nonEmpty = 0; let withSupport = 0; let settings = 0;
    for (const { combo } of perCombo) for (const reporting of readings) {
      const result = evaluate(data, { ...combo, reporting, rule });
      settings += 1;
      if (result.tally.contradicts + result.tally.counter > 0) against += 1;
      if (result.units.finding > 0) { nonEmpty += 1; if (result.tally.supports > 0) withSupport += 1; }
    }
    return [rule, { settings, against, nonEmpty, withSupport }];
  }));
  const outcomes = {};
  for (const reporting of readings) for (const rule of rules) {
    for (const row of evaluate(data, { ...base, reporting, rule }).findings) (outcomes[row.id] ??= new Set()).add(row.outcome);
  }
  const defaultRule = base.rule;
  const outcomesDefault = {};
  for (const reporting of readings) for (const row of evaluate(data, { ...base, reporting }).findings) (outcomesDefault[row.id] ??= new Set()).add(row.outcome);
  return {
    requirementCombinations: combos.length, readings: readings.length, rules: rules.length, settings: combos.length * readings.length * rules.length,
    keptDependsOnReadingOrRule, empty, perStudy, perPrediction, byRule, defaultRule,
    sameOutcomeEverywhere: Object.values(outcomes).filter((set) => set.size === 1).length,
    sameOutcomeUnderDefaultRule: Object.values(outcomesDefault).filter((set) => set.size === 1).length,
    findings: Object.keys(outcomes).length,
    alwaysWhenAnythingRemains: data.predictions.map((prediction) => prediction.id).filter((id) => perPrediction[id] === combos.length - empty),
  };
}

/**
 * Whether the introductions of all compared units were complete when the outcome was read.
 * A survey precedes an introduction made on the same day.
 */
export function supplyFromSchedule(schedule, findingSchedule) {
  const complete = findingSchedule.groups.flatMap((group) => findingSchedule.surveys.map((day) => day > Math.max(...schedule.groups[String(group)])));
  if (complete.every(Boolean)) return 'ended';
  return complete.some(Boolean) ? 'partly' : 'continuing';
}

/**
 * The texts that the explorer shows for a choice, in their order: one lead text or, without one, the text of every
 * requirement that excludes something; then the notes on the reading of results reported in two ways and on the rule,
 * where those differ from the default and a result they speak about remains.
 */
export function readingsShown(data, choice, result) {
  const standard = defaultChoice(data);
  const lead = readingFor(data, choice, 'lead');
  const exclusions = lead ? [] : data.readings.filter((reading) => reading.role === 'exclusion'
    && Object.entries(reading.when).every(([name, allowed]) => allowed.includes(choice[name])));
  const extras = ['reporting', 'rule'].filter((name) => choice[name] !== standard[name]).map((name) => readingFor(data, choice, name)).filter(Boolean)
    .filter((reading) => !reading.needs || reading.needs.some((id) => result.finding[id].kept));
  return [lead, ...exclusions, ...extras].filter(Boolean);
}

/** The reading of a role that fits a choice best: the one that names the most settings and fits all of them. */
export function readingFor(data, choice, role) {
  const fits = data.readings.filter((reading) => reading.role === role
    && Object.entries(reading.when).every(([name, allowed]) => allowed.includes(choice[name])));
  const weight = (reading) => Object.entries(reading.when).filter(([name, allowed]) => !allowed.includes(defaultChoice(data)[name])).length * 10
    + Object.keys(reading.when).length;
  return fits.sort((x, y) => weight(y) - weight(x))[0] ?? null;
}
