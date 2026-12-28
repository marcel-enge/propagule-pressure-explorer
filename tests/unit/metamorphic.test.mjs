/*
 * Metamorphic tests: the input is changed in a way whose consequence is known for scientific
 * reasons, and the results are compared with that consequence. docs/invariants.md gives, for each
 * of the twelve transformations, the expectation, the reason and the limits.
 *
 * Levels that are checked here (the page itself is checked in tests/specs/12-invariance.spec.mjs):
 *   structure        the transformed file passes the validator's conditions that look at the file alone
 *   calculations     numbers computed from the data (supply, rates, correlations, rank statistics, model quantities)
 *   classification   the outcome of every evidence record under every rule and reading
 *   filters          which results meet which requirements, for all 54 combinations
 *   interpretations  which texts the explorer would show, what holds under every setting, the smallest changes
 *
 * Every transformation also has incomplete versions (a conversion that forgets one part). Each of
 * them must be noticed by a named check; a version that slips through fails the test.
 *
 * Run:  node --test tests/unit/metamorphic.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as rules from '../../assets/js/rules.js';
import * as conclude from '../../assets/js/conclude.js';
import * as deeper from '../../assets/js/deeper.js';
import { poolCourses, poolCount, receivedBy } from '../../assets/js/charts.js';
import { MEASURES } from '../../assets/js/figures.js';
import * as T from '../metamorphic/transforms.mjs';
import { scoreDistribution, twoSidedTail, reduced, concordanceScores, numberOf, costThresholds, leastSquares } from '../metamorphic/exact.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const json = (name) => JSON.parse(readFileSync(`${root}${name}`, 'utf8'));
const base = Object.freeze({ evidence: json('data/evidence.json'), conclusions: json('data/conclusions.json'), deeper: json('data/deeper.json') });
const close = (a, b, tolerance = 1e-12) => assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b)), `${a} is not ${b}`);

// ---------------------------------------------------------------------------
// The harness
// ---------------------------------------------------------------------------

const scratch = mkdtempSync(join(tmpdir(), 'metamorphic-'));
let files = 0;

/** The problems that the validator reports for an evidence file, by the conditions that look at the file alone. `without`: conditions to leave out. */
function problems(evidence, without = []) {
  files += 1;
  const file = join(scratch, `evidence-${files}.json`);
  writeFileSync(file, JSON.stringify(evidence));
  const run = spawnSync('python3', ['-I', '-B', `${root}scripts/validate_data.py`, '--data', file], { encoding: 'utf8' });
  if (run.error) throw run.error;
  const lines = run.stdout.split('\n').filter((line) => line.startsWith('  - ')).map((line) => line.slice(4));
  if (run.status !== 0 && !lines.length) throw new Error(`the validator stopped: ${run.stderr.slice(-600)}`);
  return lines.filter((line) => !without.some((code) => line.startsWith(`${code} `)));
}
const codes = (list) => [...new Set(list.map((line) => line.split(' ')[0]))].sort();
const python = spawnSync('python3', ['--version']).status === 0;

const key = (choice) => `${choice.tested}.${choice.pressure}.${choice.identification}.${choice.success}.${choice.reporting}.${choice.rule}`;

/** Classification and filters: for every one of the 648 settings, for every result, whether it remains, which requirements it fails, and its outcome. */
function snapshot(evidence, name = (id) => id) {
  const rows = {};
  for (const choice of rules.allChoices(evidence)) {
    const result = rules.evaluate(evidence, choice);
    rows[key(choice)] = Object.fromEntries(result.findings.map((row) => [name(row.id), `${row.kept ? 'kept' : 'out'} ${row.outcome} ${[...row.failed].sort().join(',')}`]));
  }
  return rows;
}

/** Interpretations: the texts shown for every setting, the units that remain, and what holds across all settings. */
function interpretations(evidence, name = (id) => id) {
  const shown = {};
  for (const choice of rules.allChoices(evidence)) {
    const result = rules.evaluate(evidence, choice);
    shown[key(choice)] = { texts: rules.readingsShown(evidence, choice, result).map((reading) => reading.id).sort(), units: result.units, tally: result.tally,
      near: result.nearMisses.map(name).sort() };
  }
  const all = rules.acrossAllChoices(evidence);
  return { shown, all: { ...all, alwaysWhenAnythingRemains: all.alwaysWhenAnythingRemains.map(name).sort(),
    perPrediction: Object.fromEntries(Object.entries(all.perPrediction ?? {}).map(([id, count]) => [name(id), count])) } };
}

/** The same record of interpretations with every identifier in it replaced by its new name. */
function renamedInterpretations(record, name) {
  return { shown: Object.fromEntries(Object.entries(record.shown).map(([setting, row]) => [setting, { ...row, near: row.near.map(name).sort() }])),
    all: { ...record.all, alwaysWhenAnythingRemains: record.all.alwaysWhenAnythingRemains.map(name).sort(),
      perPrediction: Object.fromEntries(Object.entries(record.all.perPrediction ?? {}).map(([id, count]) => [name(id), count])) } };
}

/** The smallest changes for a spread of settings and targets, in a form that does not depend on the order of the records. */
function changes(evidence, name = (id) => id, unname = (id) => id) {
  const out = {};
  const cache = new Map();
  const targets = [{}, ...evidence.studies.map((study) => ({ study: study.id })), ...evidence.predictions.map((prediction) => ({ prediction: prediction.id }))];
  for (const choice of rules.allChoices(evidence).filter((entry) => entry.reporting === 'open' && entry.rule === 'two-tier')) {
    for (const target of targets) {
      const found = rules.smallestChanges(evidence, choice, target, cache);
      const label = `${key(choice)} ${target.study ?? (target.prediction ? name(target.prediction) : 'any')}`;
      out[label] = found.remains ? 'remains' : found.proposals.map((proposal) => `${proposal.changes.map((change) => `${change.requirement}:${change.to}`).sort().join('+')} -> ${proposal.units.finding} [${proposal.by.map(name).sort().join(',')}]`).sort();
    }
  }
  void unname;
  return out;
}

const original = { snapshot: snapshot(base.evidence), interpretations: interpretations(base.evidence), changes: changes(base.evidence) };
const findingsOf = (evidence) => evidence.predictions.flatMap((prediction) => prediction.findings.map((finding) => ({ prediction, finding })));
const model = (conclusions, id) => conclusions.models.find((entry) => entry.id === id);
const derivedOf = (card) => conclude.derive({ models: [card] })[card.id];

test('the untouched files pass, and the harness sees what it should', { skip: !python }, () => {
  assert.deepEqual(problems(base.evidence), []);
  assert.equal(Object.keys(original.snapshot).length, 648);
  assert.equal(Object.keys(original.snapshot[Object.keys(original.snapshot)[0]]).length, 48);
  // set by hand: the default setting leaves 8 results that a test backs in favour, 13 in line without a test, 26 not clear, none against, 1 without a comparison
  const standard = rules.evaluate(base.evidence, rules.defaultChoice(base.evidence));
  assert.deepEqual(standard.tally, { supports: 8, inline: 13, unclear: 26, counter: 0, contradicts: 0, none: 1 });
});

// ---------------------------------------------------------------------------
// 1. Days to weeks
// ---------------------------------------------------------------------------

test('1 the unit of time: days to weeks, with everything that depends on it', { skip: !python }, () => {
  const weeks = T.toWeeks(base);

  // structure
  assert.deepEqual(problems(weeks.evidence), []);

  // classification, filters, interpretations: nothing may change
  assert.deepEqual(snapshot(weeks.evidence), original.snapshot);
  assert.deepEqual(interpretations(weeks.evidence), original.interpretations);

  // calculations: whether the introductions were complete when a result was read depends only on the order of times
  const lastOf = (schedule) => Object.fromEntries(Object.entries(schedule.groups).map(([group, days]) => [group, Math.max(...days)]));
  for (const [bundle, unit] of [[base, 'day'], [weeks, 'week']]) {
    const schedule = bundle.evidence.studies.find((study) => study.id === 'armstrong2027').schedule;
    assert.equal(schedule.unit, unit);
    for (const { finding } of findingsOf(bundle.evidence).filter((entry) => entry.finding.schedule)) {
      const byHand = T.supplyBySchedule(finding.schedule.groups.map(String), finding.schedule.surveys, lastOf(schedule));
      assert.equal(finding.classification.supply.value, byHand, `${finding.id} in ${unit}s`);
      assert.equal(rules.supplyFromSchedule(schedule, finding.schedule), byHand, `${finding.id} in ${unit}s, by the page`);
    }
  }
  // the pools: introductions received before each survey, and the kind of course of every pool
  const [days, sevenths] = [base.evidence.figures.armstrongPools, weeks.evidence.figures.armstrongPools];
  assert.deepEqual(sevenths.surveys, [2, 4, 6, 8, 10, 12]);
  for (const pool of days.pools) {
    days.surveys.forEach((day, index) => assert.equal(receivedBy(pool.assigned, sevenths.surveys[index], sevenths.introductions), receivedBy(pool.assigned, day, days.introductions)));
  }
  const coursesIn = (figure) => Object.fromEntries(poolCourses(figure).map((course) => [course.id, figure.pools.filter(course.test).map((pool) => pool.id)]));
  assert.deepEqual(coursesIn(sevenths), coursesIn(days));
  assert.equal(poolCourses(sevenths).find((course) => course.id === 'back-after-flood').label, 'found on week 6, not on week 8, found again later');

  // a rate per week is seven times the rate per day; which pool is ahead, and the constant at which that turns, do not change
  const perDay = (start, end, constant) => deeper.rate(start, end, constant, base.deeper.ranking.intervalDays);
  const perWeek = (start, end, constant) => deeper.rate(start, end, constant, weeks.deeper.ranking.intervalDays);
  assert.equal(weeks.deeper.ranking.intervalDays, 2);
  for (const [start, end, constant] of [[1, 3, 1], [10, 15, 1], [0, 22.5, 0.5], [40, 3, 2]]) close(perWeek(start, end, constant), 7 * perDay(start, end, constant), 1e-14);
  assert.equal(Math.sign(perWeek(1, 3, 1) - perWeek(10, 15, 1)), Math.sign(perDay(1, 3, 1) - perDay(10, 15, 1)));

  // the rank correlation uses only the order of the rates: the scores, and with them the statistic, are the same
  const scoresOf = (block) => concordanceScores(block.rates.map((rate) => ({ value: numberOf(rate.rate), populations: rate.populations }))).map((score) => score / block.step);
  assert.deepEqual(scoresOf(weeks.deeper.kendall), base.deeper.kendall.rates.map((rate) => rate.score));
  weeks.deeper.kendall.rates.forEach((rate, index) => close(numberOf(rate.rate), 7 * numberOf(base.deeper.kendall.rates[index].rate)));
  // and the design: the same events, the same animals due, the same combinations sharing a rate
  const design = weeks.evidence.figures.drakeDesign;
  assert.deepEqual(design.cells.map((cell) => [cell.events, cell.animalsDue]), base.evidence.figures.drakeDesign.cells.map((cell) => [cell.events, cell.animalsDue]));
  assert.deepEqual(design.sameRate.map((group) => group.cells.length), base.evidence.figures.drakeDesign.sameRate.map((group) => group.cells.length));

  // the small model with times: the same possibilities and verdicts; the rate seven times as high; animals due and received unchanged
  const [before, after] = [derivedOf(model(base.conclusions, 'supply')), derivedOf(model(weeks.conclusions, 'supply'))];
  assert.deepEqual(after.worlds, before.worlds);
  assert.deepEqual(after.verdicts, before.verdicts);
  for (const name of ['due', 'receivedA', 'receivedB']) assert.deepEqual(after.ranges.none[name], before.ranges.none[name], name);
  assert.deepEqual(after.ranges.none.rate, before.ranges.none.rate.map((text) => T.scaled(text, 7)));
  assert.deepEqual(model(weeks.conclusions, 'supply').constants, { size: 4, every: '4/7', last: '40/7', day: '1/7' });

  // incomplete conversions: each one is noticed, and by the condition named here
  const noticed = (skip, code) => assert.ok(codes(problems(T.toWeeks(base, skip).evidence)).includes(code), `leaving out '${skip}' should be noticed by ${code}`);
  noticed(['results'], 'C7');            // the results still name days that the schedule no longer has
  noticed(['schedule'], 'C7');
  noticed(['flood'], 'C13');             // the flood no longer lies between two surveys
  noticed(['pools'], 'C13');
  noticed(['timeline'], 'C13');
  noticed(['design'], 'C13');
  noticed(['lastEvent'], 'C13');         // 40 'weeks' of events would give 141 events, not 21
  noticed(['rateOfVariable'], 'C21');    // a rate 'per day' in a study whose schedule is in weeks
  // the interval of the rate left at 14: the rate is no longer seven times the daily one
  const stale = T.toWeeks(base, ['interval']).deeper.ranking.intervalDays;
  assert.ok(Math.abs(deeper.rate(1, 3, 1, stale) - 7 * perDay(1, 3, 1)) > 1e-3);
});

// ---------------------------------------------------------------------------
// 2. Per cent to shares; 12. the same without converting the constant under the logarithm
// ---------------------------------------------------------------------------

/** Every pair of consecutive surveys of every pool: cover at the start and at the end. */
function intervals(figure) {
  return figure.pools.flatMap((pool) => pool.cover.slice(1).map((end, index) => ({ start: pool.cover[index], end })).filter((entry) => entry.start !== null && entry.end !== null));
}

/** Pairs of intervals in which cover moved the same way and the rate ranks them differently from the change itself. */
function reversals(list, constant) {
  let count = 0;
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const [a, b] = [list[i], list[j]];
      const [da, db] = [a.end - a.start, b.end - b.start];
      // two changes, or two rates, that differ by less than a billionth of their size count as equal: a division by 100 must not create an order
      const differ = (x, y) => Math.abs(x - y) > 1e-9 * Math.max(Math.abs(x), Math.abs(y));
      if (da * db <= 0 || !differ(da, db)) continue;
      const [ra, rb] = [deeper.rate(a.start, a.end, constant), deeper.rate(b.start, b.end, constant)];
      if (differ(ra, rb) && Math.sign(da - db) !== Math.sign(ra - rb)) count += 1;
    }
  }
  return count;
}

test('2 per cent to shares, with the constant under the logarithm', { skip: !python }, () => {
  const shares = T.toShares(base);
  assert.deepEqual(problems(shares.evidence), []);
  assert.deepEqual(snapshot(shares.evidence), original.snapshot);
  assert.deepEqual(interpretations(shares.evidence), original.interpretations);

  const [percent, share] = [base.evidence.figures.armstrongPools, shares.evidence.figures.armstrongPools];
  const constantOf = (bundle) => bundle.evidence.variables.find((variable) => variable.id === 'A-O5').transform.constant;
  assert.deepEqual([constantOf(base), constantOf(shares)], [1, 0.01]);

  // a correlation does not depend on the unit; neither does which pools hold hydrilla
  const [setsBefore, setsAfter] = [deeper.biomassSets(percent, 331), deeper.biomassSets(share, 331)];
  for (const name of ['all', 'archived', 'occupied']) {
    assert.deepEqual(setsAfter[name].map((point) => point.id), setsBefore[name].map((point) => point.id));
    close(deeper.correlation(setsAfter[name].map((point) => point.cover), setsAfter[name].map((point) => point.mass)),
      deeper.correlation(setsBefore[name].map((point) => point.cover), setsBefore[name].map((point) => point.mass)), 1e-11);
  }
  // every rate of every pool between two surveys is the same number, because the constant was converted with the cover
  const [listBefore, listAfter] = [intervals(percent), intervals(share)];
  assert.equal(listBefore.length, listAfter.length);
  assert.ok(listBefore.length > 400);
  listBefore.forEach((entry, index) => close(deeper.rate(listAfter[index].start, listAfter[index].end, constantOf(shares)), deeper.rate(entry.start, entry.end, constantOf(base)), 1e-11));
  assert.equal(reversals(listAfter, constantOf(shares)), reversals(listBefore, constantOf(base)));
  // the constant at which the hypothetical pair turns is a cover too: 5 per cent, or 0.05 as a share
  close(deeper.turningConstant([0.01, 0.03], [0.10, 0.15]), deeper.turningConstant([1, 3], [10, 15]) / 100);
  // grams per percentage point become grams per unit share: a hundred times as many
  close(shares.deeper.biomass.gramsPerPoint.median, 100 * base.deeper.biomass.gramsPerPoint.median);

  // incomplete conversions
  const noticed = (skip, code) => assert.ok(codes(problems(T.toShares(base, skip).evidence)).includes(code), `leaving out '${skip}' should be noticed by ${code}`);
  noticed(['unit'], 'C21');              // values and constant converted, the unit of cover still says per cent
  noticed(['cover'], 'C13');             // the unit says share, the values are still per cent
});

test('12 an incomplete conversion under a logarithm is noticed, and changes the results', { skip: !python }, () => {
  const broken = T.toShares(base, ['constant']);
  // the file itself says so: the constant is still 'one per cent' while cover is a share
  const found = problems(broken.evidence);
  assert.deepEqual(codes(found), ['C21']);
  assert.match(found[0], /a constant under a logarithm must be converted with the quantity/);

  // what it does to the numbers: rates are no longer the same, and not even proportional
  const [percent, share] = [intervals(base.evidence.figures.armstrongPools), intervals(broken.evidence.figures.armstrongPools)];
  const ratios = percent.map((entry, index) => [deeper.rate(entry.start, entry.end, 1), deeper.rate(share[index].start, share[index].end, 1)])
    .filter(([before]) => Math.abs(before) > 1e-9).map(([before, after]) => after / before);
  assert.ok(Math.max(...ratios) / Math.min(...ratios) > 2, 'the rates would have to change by one common factor');
  // and to the conclusions: which pool is ahead changes for the hypothetical pair, and for many pairs of the data
  assert.ok(deeper.rate(1, 3, 1) > deeper.rate(10, 15, 1));
  assert.ok(deeper.rate(0.01, 0.03, 1) < deeper.rate(0.10, 0.15, 1));
  assert.notEqual(reversals(share, 1), reversals(percent, 1));
  // 'plus one' on shares is 'plus one hundred' on per cent
  percent.slice(0, 50).forEach((entry, index) => close(deeper.rate(share[index].start, share[index].end, 1), deeper.rate(entry.start, entry.end, 100), 1e-11));
  // the stored analysis of the archive shows the size of it: 1,310 pairs ranked differently with a constant of one, 57 with one hundred
  const stored = Object.fromEntries(base.deeper.ranking.reversedByConstant.map((row) => [row.constant, row.reversed]));
  assert.deepEqual([stored['1'], stored['100']], [1310, 57]);
});

// ---------------------------------------------------------------------------
// 3. The unit of an exposure variable
// ---------------------------------------------------------------------------

test('3 the unit of an exposure variable: square metres to hectares, with densities and thresholds', () => {
  const hectares = T.toHectares(base);
  const [before, after] = [model(base.conclusions, 'viewshed'), model(hectares.conclusions, 'viewshed')];
  assert.deepEqual(after.constants, { split: 42669, areaA: '4/5' });
  assert.deepEqual(after.parameters.map((parameter) => [parameter.id, parameter.min, parameter.max, parameter.step, parameter.default]),
    [['points', '10000', '100000', '10000', '50000'], ['area', '1/10', '2', '1/20', '9/10']]);
  const [derivedBefore, derivedAfter] = [derivedOf(before), derivedOf(after)];
  // the same possibilities and the same verdicts under every assumption
  assert.deepEqual(derivedAfter.worlds, derivedBefore.worlds);
  assert.deepEqual(derivedAfter.verdicts, derivedBefore.verdicts);
  for (const set of Object.keys(derivedBefore.ranges)) {
    // viewshed points are counts: they, and the split they are compared with, do not change
    assert.deepEqual(derivedAfter.ranges[set].valueA, derivedBefore.ranges[set].valueA);
    assert.deepEqual(derivedAfter.ranges[set].valueB, derivedBefore.ranges[set].valueB);
    // points needed per unit area: ten thousand times as many per hectare as per square metre
    assert.deepEqual(derivedAfter.ranges[set].needed, derivedBefore.ranges[set].needed.map((text) => T.scaled(text, 10000)));
  }
  // by hand: 8,000 m2 at 5 points per m2 is 0.8 ha at 50,000 per ha: 40,000 points, below the split of 42,669; 9,000 m2 gives 45,000, above it
  const at = (card, points, area) => conclude.namesIn(card, { points: conclude.parseFraction(points), area: conclude.parseFraction(area) });
  assert.equal(conclude.fractionText(at(after, '50000', '9/10').valueA), '40000');
  assert.equal(conclude.fractionText(at(after, '50000', '9/10').valueB), '45000');

  // incomplete: the area converted, the density not. The 'points' of a pond shrink ten-thousandfold and every pond falls below the split
  const half = derivedOf(model(T.toHectares(base, ['density']).conclusions, 'viewshed'));
  assert.notDeepEqual(half.ranges.none.valueA, derivedBefore.ranges.none.valueA);
  assert.notDeepEqual(half.verdicts, derivedBefore.verdicts);
});

// ---------------------------------------------------------------------------
// 4. The reference group reversed
// ---------------------------------------------------------------------------

test('4 the reference group reversed: effects and predicted directions change sign together', { skip: !python }, () => {
  const reversed = T.reverseReference(base);
  // structure: C8 compares the numbers with the wording of the papers, which a reversal does not rewrite
  assert.deepEqual(problems(reversed.evidence, ['C8']), []);
  assert.deepEqual(snapshot(reversed.evidence), original.snapshot);
  assert.deepEqual(interpretations(reversed.evidence), original.interpretations);
  assert.deepEqual(changes(reversed.evidence), original.changes);
  // every signed number changed sign, and an interval changed ends
  const pair = (bundle, id) => findingsOf(bundle.evidence).find((entry) => entry.finding.id === id);
  const [was, is] = [pair(base, 'A-E5.1').finding.estimates.find((entry) => entry.primary), pair(reversed, 'A-E5.1').finding.estimates.find((entry) => entry.primary)];
  assert.deepEqual([is.estimate, is.low, is.high], [-was.estimate, -was.high, -was.low]);
  assert.deepEqual([pair(reversed, 'A-E6.1').prediction.relation.terms[0].expected, pair(reversed, 'A-E6.1').finding.observed.sign], ['negative', 'positive']);
  // a prediction of 'no effect' has no side to change
  assert.equal(pair(reversed, 'A-E15.1').prediction.relation.terms[0].expected, 'zero');

  // incomplete reversals
  const onlyEffects = T.reverseReference(base, ['expected']);
  assert.notDeepEqual(snapshot(onlyEffects.evidence), original.snapshot);
  const tally = rules.evaluate(onlyEffects.evidence, rules.defaultChoice(onlyEffects.evidence)).tally;
  assert.equal(tally.supports, 0, 'every result that agreed now opposes');
  assert.ok(tally.contradicts + tally.counter >= 8);
  assert.ok(codes(problems(onlyEffects.evidence, ['C8'])).includes('C11'), 'the texts of the explorer no longer hold, and the validator says so');
  assert.ok(codes(problems(T.reverseReference(base, ['estimates']).evidence, ['C8'])).includes('C20'), 'a direction that contradicts its own estimate');
  assert.notDeepEqual(snapshot(T.reverseReference(base, ['alternatives']).evidence), original.snapshot);
});

// ---------------------------------------------------------------------------
// 5. A yes-or-no outcome coded the other way round
// ---------------------------------------------------------------------------

test('5 a yes-or-no outcome coded the other way round, with everything that depends on it', { skip: !python }, () => {
  const recoded = T.reverseOutcome(base);
  assert.deepEqual(problems(recoded.evidence, ['C8']), []);
  assert.deepEqual(snapshot(recoded.evidence), original.snapshot);
  assert.deepEqual(interpretations(recoded.evidence), original.interpretations);

  // rank correlation: 'persisted' instead of 'died out'. The coefficient changes sign; its size and the exact p do not
  const [died, lived] = [base.deeper.kendall, recoded.deeper.kendall];
  assert.deepEqual([died.extinct, lived.extinct], [12, 100]);
  lived.examples.forEach((example, index) => {
    assert.equal(deeper.kendallStatistic(lived, example.extinct), -deeper.kendallStatistic(died, died.examples[index].extinct));
    assert.equal(example.extinct.reduce((sum, count) => sum + count, 0), 100);
  });
  const [dist12, dist100] = [scoreDistribution(died.rates, 12), scoreDistribution(died.rates, 100)];
  for (const entry of died.compatible) assert.equal(reduced(twoSidedTail(dist100, entry.S / died.step)), reduced(twoSidedTail(dist12, entry.S / died.step)));
  // the denominator of the coefficient is symmetric in the two codes
  const pairs = (n) => (n * (n - 1)) / 2;
  assert.equal(pairs(12) + pairs(100), pairs(100) + pairs(12));

  // the trees: accuracy and balanced accuracy stay, sensitivity and specificity change places, as do the two predictive values
  const measure = Object.fromEntries(MEASURES.map((entry) => [entry.id, entry.of]));
  const [treesBefore, treesAfter] = [base.evidence.figures.kizukaTrees, recoded.evidence.figures.kizukaTrees];
  treesBefore.confusion.trees.forEach((tree, index) => {
    const [a, b] = [tree.cells, treesAfter.confusion.trees[index].cells];
    close(measure.accuracy(b), measure.accuracy(a));
    close(measure.balanced(b), measure.balanced(a));
    close(measure.sensitivity(b), measure.specificity(a));
    close(measure.specificity(b), measure.sensitivity(a));
    close(measure.ppv(b), measure.npv(a));
    close(measure.npv(b), measure.ppv(a));
  });
  assert.deepEqual(treesAfter.species.map((species) => species.caught), treesBefore.species.map((species) => treesBefore.ponds - species.caught));
  // the weights at which the cheapest rule changes: recomputed here from the four counts, for both codings
  const trivial = (caught, ponds) => ({ 'always absent': { missed: caught, falseAlarm: 0 }, 'always present': { missed: 0, falseAlarm: ponds - caught } });
  for (const trees of [treesBefore, treesAfter]) {
    const cells = (species) => Object.fromEntries(trees.confusion.trees.filter((tree) => tree.species === species).map((tree) => [tree.id, tree.cells]));
    const caught = Object.fromEntries(trees.species.map((species) => [species.id, species.caught]));
    assert.deepEqual(trees.confusion.thresholds.bluegillFive, costThresholds({ ...cells('bluegill'), ...trivial(caught.bluegill, trees.ponds) }));
    assert.deepEqual(trees.confusion.thresholds.bluegillTrees, costThresholds(cells('bluegill')));
    assert.deepEqual(trees.confusion.thresholds.bass, costThresholds({ ...cells('bass'), ...trivial(caught.bass, trees.ponds) }));
  }
  // by hand for one of them: the visibility tree was cheapest for weights between 8/45 and 16/19; recoded, between 3/19 and 37/45
  assert.deepEqual(treesBefore.confusion.thresholds.bluegillFive.map((step) => step.upTo), ['8/45', '16/19', '1']);
  assert.deepEqual(treesAfter.confusion.thresholds.bluegillFive, [{ upTo: '3/19', best: 'always absent' }, { upTo: '37/45', best: 'A' }, { upTo: '1', best: 'always present' }]);

  // the pools: counts of 'yes' become counts of 'no'; a pool 'never found' is now a pool 'found at every survey'.
  // The evidence file fixes what the marks mean, and other fields rest on it: a pool table with the marks exchanged is noticed
  const exchanged = T.recodePools(base);
  const exchangedProblems = problems(exchanged.evidence);
  // Inverting all marks also invalidates both plain-language tables. Keep the independent figure check.
  assert.deepEqual(codes(exchangedProblems), ['C11', 'C13']);
  assert.deepEqual(exchangedProblems.filter((line) => line.startsWith('C11 ')).sort(),
    ['A-E2.3', 'A-E9.1'].map((id) => `C11 ${id}: check the plain-language table against the final survey`));
  const [present, absent] = [base.evidence.figures.armstrongPools, exchanged.evidence.figures.armstrongPools];
  present.surveys.forEach((day, index) => {
    const [a, b] = [poolCount(present.pools, index), poolCount(absent.pools, index)];
    assert.deepEqual([b.yes, b.n], [a.n - a.yes, a.n]);
  });
  const ids = (figure, id) => figure.pools.filter(poolCourses(figure).find((course) => course.id === id).test).map((pool) => pool.id).sort();
  assert.deepEqual(ids(absent, 'never'), ids(present, 'through'));
  assert.deepEqual(ids(absent, 'through'), ids(present, 'never'));

  // incomplete recodings
  assert.ok(codes(problems(T.reverseOutcome(base, ['caught']).evidence, ['C8'])).includes('C13'), 'four counts that no longer add up to the ponds with the fish');
  assert.ok(codes(problems(T.reverseOutcome(base, ['weights']).evidence, ['C8'])).includes('C13'), 'weights that no longer follow from the counts');
  // the outcome recoded, the predicted and reported directions not: the record says 'positive', the statistic is negative
  const signOfRecord = (bundle) => ({ positive: 1, negative: -1 }[findingsOf(bundle.evidence).find((entry) => entry.finding.id === 'D-E4.1').finding.observed.sign]);
  const signOfStatistic = (bundle) => Math.sign(deeper.kendallStatistic(bundle.deeper.kendall, bundle.deeper.kendall.examples[0].extinct));
  assert.equal(signOfRecord(base), signOfStatistic(base));
  assert.equal(signOfRecord(recoded), signOfStatistic(recoded));
  const half = T.reverseOutcome(base, ['signs']);
  assert.notEqual(signOfRecord(half), signOfStatistic(half));
});

// ---------------------------------------------------------------------------
// 6. Order
// ---------------------------------------------------------------------------

test('6 the order of studies, predictions, results and data sets', { skip: !python }, () => {
  const sortedDeep = (value) => (Array.isArray(value) ? value.map(sortedDeep) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((name) => [name, sortedDeep(value[name])])) : value);
  for (const seed of [1, 2, 3]) {
    const mixed = T.reorder(base, seed);
    assert.notDeepEqual(mixed.evidence.predictions.map((prediction) => prediction.id), base.evidence.predictions.map((prediction) => prediction.id));
    if (seed === 1) assert.deepEqual(problems(mixed.evidence), []);
    assert.deepEqual(snapshot(mixed.evidence), original.snapshot);
    assert.deepEqual(interpretations(mixed.evidence), original.interpretations);
    if (seed === 1) assert.deepEqual(changes(mixed.evidence), original.changes);
    // the small models, whatever their order
    assert.deepEqual(sortedDeep(conclude.derive(mixed.conclusions)), sortedDeep(conclude.derive(base.conclusions)));
    // sums over pools in another order
    const [a, b] = [deeper.biomassSets(base.evidence.figures.armstrongPools, 331), deeper.biomassSets(mixed.evidence.figures.armstrongPools, 331)];
    close(deeper.correlation(b.all.map((point) => point.cover), b.all.map((point) => point.mass)), deeper.correlation(a.all.map((point) => point.cover), a.all.map((point) => point.mass)), 1e-11);
    const count = (figure) => poolCourses(figure).map((course) => figure.pools.filter(course.test).length);
    assert.deepEqual(count(mixed.evidence.figures.armstrongPools), count(base.evidence.figures.armstrongPools));
    // the rank statistic, with the rates and their counts in another order
    mixed.deeper.kendall.examples.forEach((example) => assert.equal(deeper.kendallStatistic(mixed.deeper.kendall, example.extinct), 721));
  }
  // incomplete: the rates in a new order, the counts of extinctions in the old one
  const broken = T.reorder(base, 1, ['counts']);
  assert.ok(broken.deeper.kendall.examples.some((example) => deeper.kendallStatistic(broken.deeper.kendall, example.extinct) !== 721));
  // a limit, stated on purpose: the steps of a rule are an ordered list, the first that applies decides. Reversing them changes outcomes
  assert.notDeepEqual(snapshot(T.reorder(base, 1, ['steps']).evidence), original.snapshot);
});

// ---------------------------------------------------------------------------
// 7. Renaming
// ---------------------------------------------------------------------------

test('7 identifiers renamed one-to-one', { skip: !python }, () => {
  const renamed = T.rename(base);
  const name = (id) => T.renamed(id);
  const all = findingsOf(base.evidence).map((entry) => entry.finding.id);
  assert.equal(new Set(all.map(name)).size, all.length, 'the renaming is one-to-one');
  assert.ok(all.every((id) => name(id) !== id));
  assert.deepEqual([name('A-E9'), name('A-E9.1'), name('K-M1b'), name('D-N5'), name('A-SH1'), name('armstrong2027')], ['A-E491', 'A-E491.8', 'K-M499b', 'D-N495', 'A-SH499', 'armstrong2027']);

  assert.deepEqual(problems(renamed.evidence), []);
  // the same results under the new names
  const mapped = Object.fromEntries(Object.entries(original.snapshot).map(([setting, rows]) => [setting, Object.fromEntries(Object.entries(rows).map(([id, row]) => [name(id), row]))]));
  assert.deepEqual(snapshot(renamed.evidence), mapped);
  assert.deepEqual(interpretations(renamed.evidence), renamedInterpretations(original.interpretations, name));
  const strict = { ...rules.defaultChoice(base.evidence), identification: 'separable', success: 'unsupplied' };
  const [before, after] = [rules.smallestChanges(base.evidence, strict, { prediction: 'A-E9' }), rules.smallestChanges(renamed.evidence, strict, { prediction: name('A-E9') })];
  assert.deepEqual(after.proposals.map((proposal) => [proposal.changes, proposal.by]), before.proposals.map((proposal) => [proposal.changes, proposal.by.map(name)]));

  // incomplete: the texts of the explorer still expect the old names
  const stale = T.rename(base, undefined, (path) => path.includes('.expect'));
  assert.ok(codes(problems(stale.evidence)).includes('C11'));
  // incomplete: the figures still point to the old names
  assert.ok(codes(problems(T.rename(base, undefined, (path) => path.startsWith('evidence.figures')).evidence)).some((code) => ['C13', 'C1'].includes(code)));

  // identifiers that are written into the code of the page exist in the evidence file (the views of single figures name their notes)
  const known = new Set([...base.evidence.statements.map((entry) => entry.id), ...base.evidence.variables.map((entry) => entry.id), ...base.evidence.predictions.map((entry) => entry.id), ...all,
    ...base.evidence.analyses.map((entry) => entry.id), ...base.evidence.studyHypotheses.map((entry) => entry.id)]);
  for (const file of ['views.js', 'figures.js', 'lenses.js', 'reference.js', 'charts.js', 'parts.js', 'review.js', 'app.js', 'store.js', 'rules.js', 'deeper.js']) {
    const code = readFileSync(`${root}assets/js/${file}`, 'utf8');
    for (const [, id] of code.matchAll(/['"`]([DKA]-(?:E\d+(?:\.\d+)?|[HOCAWN]\d+|M\d+[a-z]?|S[HQ]\d+))['"`]/g)) assert.ok(known.has(id), `${file} names ${id}, which the evidence file does not have`);
  }
});

// ---------------------------------------------------------------------------
// 8. The same evidence twice
// ---------------------------------------------------------------------------

test('8 the same result entered again under another source location adds no independent evidence', { skip: !python }, () => {
  for (const id of ['A-E1.1', 'D-E4.1', 'K-E1.1']) {
    const doubled = T.duplicate(base, id);
    // the file is refused: the record cannot enter unnoticed
    const found = problems(doubled.evidence);
    assert.ok(codes(found).includes('C19'), id);
    // besides the double entry itself, at most texts of the explorer whose counts it would falsify
    assert.deepEqual(codes(found).filter((code) => !['C19', 'C11'].includes(code)), [], id);
    assert.ok(found.some((line) => line.startsWith(`C19 ${doubled.added}: the same result as ${id} `)), found.join('\n'));
    // and if it did: predictions, study hypotheses and studies count what they counted before, under every setting
    const now = interpretations(doubled.evidence);
    for (const [setting, row] of Object.entries(original.interpretations.shown)) {
      const other = now.shown[setting];
      for (const unit of ['prediction', 'hypothesis', 'study']) assert.equal(other.units[unit], row.units[unit], `${id} ${setting} ${unit}`);
      // the count of evidence records rises by one exactly where the original qualifies: this unit is not robust against a double entry
      const qualifies = original.snapshot[setting][id].startsWith('kept');
      assert.equal(other.units.finding, row.units.finding + (qualifies ? 1 : 0));
    }
    assert.deepEqual(now.all.perStudy, original.interpretations.all.perStudy);
    assert.equal(now.all.empty, original.interpretations.all.empty);
    for (const rule of Object.keys(now.all.byRule)) {
      assert.equal(now.all.byRule[rule].withSupport, original.interpretations.all.byRule[rule].withSupport);
      assert.equal(now.all.byRule[rule].against, original.interpretations.all.byRule[rule].against);
    }
    // the copy has the classification, and so the outcome, of the original
    const snap = snapshot(doubled.evidence);
    for (const setting of Object.keys(snap)) assert.equal(snap[setting][doubled.added], snap[setting][id]);
  }
});

// ---------------------------------------------------------------------------
// 9. Final stock replaced by change in stock
// ---------------------------------------------------------------------------

test('9 final stock replaced by change in stock: the reported tests are re-classified, not carried over', { skip: !python }, () => {
  // the identity behind it, on technical test data (not data of any study): growth = final - initial
  let seed = 20261224;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const rows = Array.from({ length: 60 }, () => [2 + 2 * Math.floor(random() * 4), 2 + 2 * Math.floor(random() * 4)]);       // initial number, a second factor
  const final = rows.map(([initial, other]) => 5 + 0.4 * initial + 1.5 * other + (random() - 0.5) * 6);
  const growth = final.map((value, index) => value - rows[index][0]);
  const [forFinal, forGrowth] = [leastSquares(rows, final), leastSquares(rows, growth)];
  close(forGrowth.coefficients[1], forFinal.coefficients[1] - 1, 1e-9);        // the initial number: exactly one less
  close(forGrowth.coefficients[0], forFinal.coefficients[0], 1e-9);            // intercept: the same
  close(forGrowth.coefficients[2], forFinal.coefficients[2], 1e-9);            // every other term: the same
  forFinal.residuals.forEach((value, index) => close(forGrowth.residuals[index], value, 1e-9));
  // so a positive coefficient for final size below one is a negative one for growth: the direction cannot be carried over
  assert.ok(forFinal.coefficients[1] > 0 && forGrowth.coefficients[1] < 0);
  // the small model on the page states the same identity
  const card = model(base.conclusions, 'growth');
  for (const world of conclude.worlds(card, [])) assert.equal(conclude.fractionNumber(world.slopeGrowth), conclude.fractionNumber(world.slopeFinal) - 1);

  // the evidence file. Incomplete: the outcome variable is swapped and every result still claims to be about 'the same' quantity
  const stale = T.stockToChange(base, ['target']);
  assert.ok(stale.touched.length >= 3);
  const found = problems(stale.evidence);
  assert.deepEqual(codes(found), ['C18']);
  assert.deepEqual(found.map((line) => line.split(':')[0].replace('C18 ', '')).sort(), [...stale.touched].sort());

  // complete: re-classified by the identity
  const done = T.stockToChange(base);
  assert.deepEqual(codes(problems(done.evidence)).filter((code) => code !== 'C11'), []);
  const snap = snapshot(done.evidence);
  const initial = findingsOf(done.evidence).filter((entry) => done.touched.includes(entry.finding.id) && entry.finding.term === 'D-O1').map((entry) => entry.finding.id);
  assert.ok(initial.length >= 1, 'at least one touched result is about the animals per event');
  for (const [setting, rowsOf] of Object.entries(original.snapshot)) {
    for (const [id, row] of Object.entries(rowsOf)) {
      const [kept, outcome, failed] = row.split(' ');
      const [keptNow, outcomeNow, failedNow] = snap[setting][id].split(' ');
      assert.deepEqual([keptNow, failedNow], [kept, failed], `${id} ${setting}: which results remain does not depend on the target`);
      if (!initial.includes(id)) assert.equal(outcomeNow, outcome, `${id} ${setting}`);
      // a test of another question is 'not clear' under every rule that looks at the target, unless nothing was compared at all
      else if (!setting.endsWith('direction')) assert.ok(['unclear', 'none'].includes(outcomeNow), `${id} ${setting}: ${outcomeNow}`);
    }
  }
});

// ---------------------------------------------------------------------------
// 10. A cause that was set, replaced by a stand-in
// ---------------------------------------------------------------------------

test('10 a directly set exposure replaced by an indirect indicator: the classification must follow', { skip: !python }, () => {
  const id = 'A-E4';
  const own = base.evidence.predictions.find((prediction) => prediction.id === id).findings.map((finding) => finding.id);
  // incomplete: only the variable is swapped. Pressure 'set by the experimenters' with a cause that nobody set
  const stale = T.toStandIn(base, id, ['classification']);
  const found = codes(problems(stale.evidence));
  assert.ok(found.includes('C2') && found.includes('C4'), found.join(' '));

  // complete: the claims that rested on the cause having been set are withdrawn
  const done = T.toStandIn(base, id);
  // what is left to complain about are texts of the explorer that named this prediction among the experimental ones
  assert.deepEqual(codes(problems(done.evidence)).filter((code) => code !== 'C11'), []);
  const snap = snapshot(done.evidence);
  for (const choice of rules.allChoices(base.evidence)) {
    const setting = key(choice);
    for (const [fid, row] of Object.entries(original.snapshot[setting])) {
      const [kept, outcome, failed] = row.split(' ');
      const [keptNow, outcomeNow, failedNow] = snap[setting][fid].split(' ');
      if (!own.includes(fid)) { assert.equal(snap[setting][fid], row); continue; }
      // set by hand: a stand-in meets 'any measure' only, and nothing that was not assigned meets 'assigned' or 'separable'
      const lost = [choice.pressure !== 'any' ? 'pressure' : null, choice.identification !== 'any' ? 'identification' : null].filter(Boolean);
      const expectedFailed = [...new Set([...(failed ? failed.split(',') : []), ...lost])].sort().join(',');
      assert.equal(failedNow, expectedFailed, `${fid} ${setting}`);
      assert.equal(keptNow, expectedFailed ? 'out' : 'kept');
      assert.equal(kept === 'kept' && !lost.length, keptNow === 'kept');
      // what the result shows is the same; what it may be taken for has changed
      assert.equal(outcomeNow, outcome);
    }
  }
  // the prediction no longer remains under 'controlled only', where it did
  const controlled = { ...rules.defaultChoice(base.evidence), pressure: 'controlled' };
  assert.equal(rules.evaluate(base.evidence, controlled).prediction[id].kept, true);
  assert.equal(rules.evaluate(done.evidence, controlled).prediction[id].kept, false);
});

// ---------------------------------------------------------------------------
// 11. The time of observation relative to the last introduction
// ---------------------------------------------------------------------------

test('11 a result read at another time relative to the last introduction', { skip: !python }, () => {
  // set by hand from the schedule (introductions on days 0, 28, 56; a survey precedes the introduction of the same day)
  const HAND = {
    1: { 14: 'ended', 28: 'ended', 42: 'ended', 56: 'ended', 70: 'ended', 84: 'ended' },
    2: { 14: 'continuing', 28: 'continuing', 42: 'ended', 56: 'ended', 70: 'ended', 84: 'ended' },
    3: { 14: 'continuing', 28: 'continuing', 42: 'continuing', 56: 'continuing', 70: 'ended', 84: 'ended' },
  };
  const schedule = base.evidence.studies.find((study) => study.id === 'armstrong2027').schedule;
  for (const [group, bySurvey] of Object.entries(HAND)) {
    for (const [day, expected] of Object.entries(bySurvey)) assert.equal(rules.supplyFromSchedule(schedule, { groups: [Number(group)], surveys: [Number(day)] }), expected, `group ${group}, day ${day}`);
  }
  assert.equal(rules.supplyFromSchedule(schedule, { groups: [1, 2, 3], surveys: [42] }), 'partly');
  assert.equal(rules.supplyFromSchedule(schedule, { groups: [2, 3], surveys: [14, 28] }), 'continuing');
  assert.equal(rules.supplyFromSchedule(schedule, { groups: [1, 2, 3], surveys: [70, 84] }), 'ended');

  // the count of day 84 by fragments per event, moved to day 42: the pools assigned three introductions had not received them all
  const id = 'A-E2.3';
  const stale = T.moveSurveys(base, id, [42], ['supply']);
  assert.equal(stale.supply, 'partly');
  const found = problems(stale.evidence);
  // Moving the result invalidates the final-survey explanation as well as the supply code.
  assert.deepEqual(codes(found), ['C11', 'C7']);
  assert.deepEqual(found.filter((line) => line.startsWith('C11 ')), ['C11 A-E2.3: wrong comparison, survey or test for this explanation']);
  assert.match(found[0], /A-E2\.3: supply is recorded as 'ended', the schedule gives 'partly'/);

  const done = T.moveSurveys(base, id, [42]);
  const after = problems(done.evidence);
  // the texts that spoke of this result as present after the introductions had ended are no longer true, and are named
  assert.deepEqual(codes(after), ['C11']);
  assert.ok(after.some((line) => line.includes("'separable-unsupplied'")), after.join('\n'));
  const snap = snapshot(done.evidence);
  for (const choice of rules.allChoices(base.evidence)) {
    const setting = key(choice);
    for (const [fid, row] of Object.entries(original.snapshot[setting])) {
      if (fid !== id) { assert.equal(snap[setting][fid], row); continue; }
      const [, outcome, failed] = row.split(' ');
      const [keptNow, outcomeNow, failedNow] = snap[setting][fid].split(' ');
      // set by hand: 'still there after introductions ended' is no longer met; nothing else changes
      const expectedFailed = [...new Set([...(failed ? failed.split(',') : []), ...(choice.success === 'unsupplied' ? ['success'] : [])])].sort().join(',');
      assert.equal(failedNow, expectedFailed, setting);
      assert.equal(keptNow, expectedFailed ? 'out' : 'kept');
      assert.equal(outcomeNow, outcome);
    }
  }
  // by hand: under 'assigned and separable' with 'still there after introductions ended' this was the one result that remained
  const strict = { ...rules.defaultChoice(base.evidence), identification: 'separable', success: 'unsupplied' };
  assert.deepEqual(rules.evaluate(base.evidence, strict).findings.filter((row) => row.kept).map((row) => row.id), [id]);
  assert.equal(rules.evaluate(done.evidence, strict).units.finding, 0);
  assert.equal(rules.smallestChanges(done.evidence, strict).remains, false);
  // moved the other way: a result of day 14 for pools with two introductions, read on day 42 instead, is read after their last introduction
  assert.equal(T.supplyBySchedule(['2'], [14], { 2: 28 }), 'continuing');
  assert.equal(T.supplyBySchedule(['2'], [42], { 2: 28 }), 'ended');
});
