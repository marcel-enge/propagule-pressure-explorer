/*
 * The optional deep-dives and the newer small models, checked against sources that the
 * application does not read at run time:
 *
 *   - the value files that the analysis scripts wrote (analysis/*_values.*),
 *   - the public pool table (data/armstrong_pools.csv),
 *   - second implementations written here (exact permutation distribution, Newcombe interval),
 *   - expectations set by hand.
 *
 * Run:  node --test tests/unit/*.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import * as deeper from '../../assets/js/deeper.js';
import * as conclude from '../../assets/js/conclude.js';
import { poolCourses } from '../../assets/js/charts.js';

const path = (name) => fileURLToPath(new URL(`../../${name}`, import.meta.url));
const json = (name) => JSON.parse(readFileSync(path(name), 'utf8'));
const csvValues = (name) => Object.fromEntries(readFileSync(path(name), 'utf8').trim().split('\n').slice(1)
  .map((line) => line.match(/^"([^"]*)","([^"]*)"$/).slice(1)).map(([key, value]) => [key, Number(value)]));

const data = json('data/deeper.json');
const evidence = json('data/evidence.json');
const conclusions = json('data/conclusions.json');
const model = (id) => conclusions.models.find((entry) => entry.id === id);
const close = (a, b, tolerance = 1e-12) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);

// ---------------------------------------------------------------------------
// The data file of the deep-dives is what the analyses wrote
// ---------------------------------------------------------------------------

test('data/deeper.json holds the values of the analysis outputs, not typed numbers', () => {
  const kendall = json('analysis/drake_kendall_values.json');
  for (const key of ['populations', 'extinct', 'step', 'denominatorSquared', 'compatibleSpreads', 'allSpreads']) assert.equal(data.kendall[key], kendall[key], key);
  assert.deepEqual(data.kendall.twoSidedTailByUnits, kendall.twoSidedTailByUnits);
  assert.deepEqual(data.kendall.compatible, kendall.compatible);
  assert.deepEqual(data.kendall.variants, kendall.variants);

  const ranking = csvValues('analysis/armstrong_rate_ranking_values.csv');
  assert.equal(data.ranking.pairs.reversed, ranking.pairs_reversed);
  assert.equal(data.ranking.pairs.bothRising + data.ranking.pairs.bothFalling, ranking.pairs_both_rising + ranking.pairs_both_falling);
  assert.equal(data.ranking.example.turn, ranking.example_critical);
  for (const row of data.ranking.reversedByConstant) assert.equal(row.reversed, ranking[`reversed_c${row.constant}`]);

  const additivity = csvValues('analysis/armstrong_additivity_values.csv');
  for (const source of ['figure', 'archive']) {
    for (const entry of data.additivity.gain[source]) {
      assert.equal(entry.difference, additivity[`rd_${source}_${entry.fragments}`]);
      assert.equal(entry.low, additivity[`rd_${source}_${entry.fragments}_low`]);
    }
  }

  const biomass = csvValues('analysis/armstrong_cover_biomass_values.csv');
  assert.equal(data.biomass.asArchived.r, biomass.r_archived);
  assert.equal(data.biomass.allPools.r, biomass.r_all);
  assert.equal(data.biomass.occupied.r, biomass.r_occupied);
  assert.deepEqual(data.kinds, conclusions.kinds);
});

// ---------------------------------------------------------------------------
// Kendall's tau: a second, exact computation of the permutation distribution
// ---------------------------------------------------------------------------

const choose = (n, k) => { let value = 1n; for (let i = 0n; i < BigInt(k); i += 1n) value = (value * (BigInt(n) - i)) / (i + 1n); return value; };

/** Number of ways to let 12 of the 112 populations die out, by the sum of scores. Exact, with whole numbers only. */
function scoreDistribution(block) {
  let states = new Map([['0|0', 1n]]);                     // 'placed|score' -> ways
  for (const rate of block.rates) {
    const next = new Map();
    for (const [key, ways] of states) {
      const [placed, score] = key.split('|').map(Number);
      for (let extinct = 0; extinct <= Math.min(rate.populations, block.extinct - placed); extinct += 1) {
        const to = `${placed + extinct}|${score + extinct * rate.score}`;
        next.set(to, (next.get(to) ?? 0n) + ways * choose(rate.populations, extinct));
      }
    }
    states = next;
  }
  const byScore = new Map();
  for (const [key, ways] of states) {
    const [placed, score] = key.split('|').map(Number);
    if (placed === block.extinct) byScore.set(score, (byScore.get(score) ?? 0n) + ways);
  }
  return byScore;
}

test('Kendall: the tail probabilities equal an exact count written here', () => {
  const block = data.kendall;
  const distribution = scoreDistribution(block);
  const total = [...distribution.values()].reduce((sum, ways) => sum + ways, 0n);
  assert.equal(total, choose(block.populations, block.extinct));
  const gcd = (a, b) => (b === 0n ? a : gcd(b, a % b));
  for (const entry of block.compatible) {
    const units = entry.S / block.step;
    const tail = [...distribution].filter(([score]) => Math.abs(score) >= units).reduce((sum, [, ways]) => sum + ways, 0n);
    const divisor = gcd(tail, total);
    assert.equal(`${tail / divisor}/${total / divisor}`, entry.pTwoSidedExact, `S = ${entry.S}`);
    close(Number(tail) / Number(total), block.twoSidedTailByUnits[units], 1e-15);
    close(entry.pTwoSided, 2 * entry.pOneSided, 1e-15);    // the distribution is symmetric
  }
  // every index of the table
  block.twoSidedTailByUnits.forEach((value, units) => {
    const tail = [...distribution].filter(([score]) => Math.abs(score) >= units).reduce((sum, [, ways]) => sum + ways, 0n);
    close(Number(tail) / Number(total), value, 1e-14);
  });
});

test('Kendall: the four example spreads have twelve extinctions and print as the published coefficient', () => {
  const block = data.kendall;
  const root = Math.sqrt(block.denominatorSquared);
  // set by hand from the design: 16 combinations of 2, 4, 6, 8 animals every 2, 4, 6, 8 days, 7 populations each
  const byRate = new Map();
  for (const size of [2, 4, 6, 8]) for (const every of [2, 4, 6, 8]) byRate.set(size / every, (byRate.get(size / every) ?? 0) + 7);
  const expected = [...byRate].sort((a, b) => a[0] - b[0]);
  assert.deepEqual(block.rates.map((rate) => rate.populations), expected.map(([, populations]) => populations));
  block.rates.forEach((rate, index) => close(Function(`return ${rate.rate}`)(), expected[index][0]));
  // the scores are the concordance weights of the design: populations at lower rates minus populations at higher rates
  block.rates.forEach((rate, index) => {
    const lower = block.rates.slice(0, index).reduce((sum, entry) => sum + entry.populations, 0);
    const higher = block.rates.slice(index + 1).reduce((sum, entry) => sum + entry.populations, 0);
    assert.equal(rate.score * block.step, higher - lower, `score at ${rate.rate}`);
  });
  for (const example of block.examples) {
    assert.equal(example.extinct.reduce((sum, value) => sum + value, 0), block.extinct);
    example.extinct.forEach((value, index) => assert.ok(value <= block.rates[index].populations));
    const statistic = deeper.kendallStatistic(block, example.extinct);
    assert.equal(statistic, example.S);
    assert.equal((statistic / root).toFixed(2), block.published.tau);
  }
  // the tie-corrected denominator, from the definition: sqrt((n0 - n1)(n0 - n2))
  const pairs = (n) => (n * (n - 1)) / 2;
  const n0 = pairs(block.populations);
  const tiesRate = block.rates.reduce((sum, rate) => sum + pairs(rate.populations), 0);
  const tiesOutcome = pairs(block.extinct) + pairs(block.populations - block.extinct);
  assert.equal(block.denominatorSquared, (n0 - tiesRate) * (n0 - tiesOutcome));
  // none of the compatible values reaches the printed bound; the smallest value that does prints as 0.31
  for (const entry of block.compatible) assert.ok(entry.pTwoSided > Number(block.published.pBound));
  assert.equal(block.neededForBound.twoSided.tauB.toFixed(2), '0.31');
});

// ---------------------------------------------------------------------------
// The invasion rate
// ---------------------------------------------------------------------------

test('rate: the hypothetical pair turns at a constant of five, and only there', () => {
  const a = [1, 3];
  const b = [10, 15];
  assert.equal(deeper.turningConstant(a, b), 5);
  // by hand: (3 + 5)/(1 + 5) = 8/6 and (15 + 5)/(10 + 5) = 20/15 are both 4/3
  close(deeper.rate(1, 3, 5), deeper.rate(10, 15, 5), 1e-15);
  close(deeper.rate(1, 3, 5), Math.log(4 / 3) / 14, 1e-15);
  for (const constant of [0.01, 0.5, 1, 2, 4.99]) assert.ok(deeper.rate(...a, constant) > deeper.rate(...b, constant), `A ahead at ${constant}`);
  for (const constant of [5.01, 10, 100, 1000]) assert.ok(deeper.rate(...a, constant) < deeper.rate(...b, constant), `B ahead at ${constant}`);
  // the change in points ranks B higher throughout: 5 against 2
  assert.ok(b[1] - b[0] > a[1] - a[0]);
});

test('rate: a change of unit keeps every rate only if the constant is converted too', () => {
  for (const [start, end, constant] of [[1, 3, 1], [10, 15, 1], [0, 40, 0.5], [22.5, 3, 2]]) {
    close(deeper.rate(start / 100, end / 100, constant / 100), deeper.rate(start, end, constant), 1e-15);
    close(deeper.rate(start / 100, end / 100, constant), deeper.rate(start, end, constant * 100), 1e-15);
  }
  // with the constant left at one, cover as a share reverses the ranking of the hypothetical pair
  assert.ok(deeper.rate(1, 3, 1) > deeper.rate(10, 15, 1));
  assert.ok(deeper.rate(0.01, 0.03, 1) < deeper.rate(0.10, 0.15, 1));
  assert.equal(deeper.turningConstant([0.01, 0.03], [0.10, 0.15]).toFixed(12), '0.050000000000');
});

test('rate: no turning point where there cannot be one', () => {
  assert.equal(deeper.turningConstant([1, 3], [10, 12]), null);       // the same rise: the lower start is ahead for every constant
  assert.equal(deeper.turningConstant([1, 3], [2, 6]), null);         // the same ratio: equal only at zero
  assert.equal(deeper.turningConstant([1, 3], [1, 3]), null);
  assert.equal(deeper.turningConstant([2, 3], [10, 20]), null);       // more in points and in ratio: ahead for every constant
});

// ---------------------------------------------------------------------------
// Cover and dry mass: recomputed from the public table
// ---------------------------------------------------------------------------

test('cover and dry mass: the three correlations follow from data/armstrong_pools.csv', () => {
  const lines = readFileSync(path('data/armstrong_pools.csv'), 'utf8').trim().split('\n');
  const head = lines[0].split(',');
  const rows = lines.slice(1).map((line) => Object.fromEntries(line.split(',').map((value, index) => [head[index], value])));
  assert.equal(rows.length, 90);
  const coverColumn = 'cover_percent_day_84';
  assert.ok(head.includes(coverColumn) && head.includes('final_dry_mass_g') && head.includes('pool_id'));
  const pick = (keep) => rows.filter(keep).map((row) => [Number(row[coverColumn]), Number(row.final_dry_mass_g)]);
  const r = (pairs) => deeper.correlation(pairs.map((pair) => pair[0]), pairs.map((pair) => pair[1]));
  const removed = String(data.biomass.removed.pool);
  close(r(pick(() => true)), data.biomass.allPools.r, 1e-12);
  close(r(pick((row) => row.pool_id !== removed)), data.biomass.asArchived.r, 1e-12);
  close(r(pick((row) => row.pool_id !== removed && Number(row[coverColumn]) > 0)), data.biomass.occupied.r, 1e-12);
  assert.equal(data.biomass.asArchived.r.toFixed(2), data.biomass.reported.r);
  assert.notEqual(data.biomass.allPools.r.toFixed(2), data.biomass.reported.r);

  // the same sets, as the page builds them from the evidence file
  const sets = deeper.biomassSets(evidence.figures.armstrongPools, data.biomass.removed.pool);
  assert.deepEqual([sets.all.length, sets.archived.length, sets.occupied.length], [90, data.biomass.asArchived.pools, data.biomass.occupied.pools]);
  for (const [name, stored] of [['all', data.biomass.allPools], ['archived', data.biomass.asArchived], ['occupied', data.biomass.occupied]]) {
    close(deeper.correlation(sets[name].map((point) => point.cover), sets[name].map((point) => point.mass)), stored.r, 1e-12);
  }
  assert.equal(sets.archived.filter((point) => point.cover === 0 && point.mass === 0).length, data.biomass.emptyPools);
  const heaviest = [...sets.all].sort((a, b) => b.mass - a.mass);
  assert.equal(heaviest[0].id, data.biomass.removed.pool);
  close(heaviest[1].mass, data.biomass.removed.nextDryMass, 1e-9);
});

// ---------------------------------------------------------------------------
// The courses of the pools
// ---------------------------------------------------------------------------

test('courses: the counts of the page equal those of the analysis', () => {
  const figure = evidence.figures.armstrongPools;
  const values = csvValues('analysis/armstrong_trajectories_values.csv');
  const courses = Object.fromEntries(poolCourses(figure).map((course) => [course.id, course]));
  const word = { 3: 'three', 2: 'two', 1: 'one' };
  for (const [id, key] of [['through', 'found_throughout'], ['never', 'never_found'], ['again', 'found_again'], ['lost', 'no_longer_found']]) {
    assert.equal(figure.pools.filter(courses[id].test).length, values[`kind_${key}_all`], id);
    for (const assigned of [1, 2, 3]) {
      assert.equal(figure.pools.filter((pool) => pool.assigned === assigned && courses[id].test(pool)).length, values[`kind_${key}_${word[assigned]}`], `${id}, ${assigned}`);
    }
  }
  // set by hand from the transition table of the analysis (day 42 -> day 56: found -> not found 51)
  const lostAtFlood = figure.pools.filter((pool) => pool.present[2] === '1' && pool.present[3] === '0');
  assert.equal(lostAtFlood.length, values.step_42_56_10);
  assert.equal(lostAtFlood.length, 51);
  const back = lostAtFlood.filter(courses['back-after-flood'].test);
  assert.deepEqual([back.length, back.filter((pool) => pool.assigned === 3).length, lostAtFlood.filter((pool) => pool.assigned === 3).length], [22, 17, 19]);
  assert.equal(figure.pools.filter(courses['gone-after-flood'].test).length, 51 - 22);
  // every pool that is 'gone after the flood' is also 'not found at the end', and none of them is 'found again after the flood'
  for (const pool of figure.pools.filter(courses['gone-after-flood'].test)) {
    assert.ok(courses.lost.test(pool));
    assert.ok(!courses['back-after-flood'].test(pool));
  }
  // hand-made sequences
  const make = (present) => ({ present });
  assert.ok(courses.through.test(make('-11111')));
  assert.ok(!courses.through.test(make('------')));
  assert.ok(courses.again.test(make('1-0011')));
  assert.ok(!courses.again.test(make('011100')));
  assert.ok(courses.never.test(make('-00000')));
  assert.ok(courses['back-after-flood'].test(make('001001')));
  assert.ok(!courses['back-after-flood'].test(make('001100')));
});

test('courses: the table of the success lens is what the pool records give', () => {
  const figure = evidence.figures.armstrongPools;
  const table = conclusions.tables.presence;
  const label = { 'three introductions': 3, 'two introductions': 2, 'one introduction': 1 };
  for (const row of table.rows) {
    const pools = figure.pools.filter((pool) => pool.assigned === label[row.label]);
    const atEnd = pools.filter((pool) => pool.present[5] === '1');
    const through = atEnd.filter((pool) => pool.present[3] === '1' && pool.present[4] === '1');
    assert.deepEqual([row.pools, row.end, row.through, row.again], [pools.length, atEnd.length, through.length, atEnd.length - through.length], row.label);
  }
});

// ---------------------------------------------------------------------------
// Day 42: a second implementation of the interval, and the counts by hand
// ---------------------------------------------------------------------------

/** Wilson's interval for a share, and Newcombe's interval for a difference of two shares (his method 10). */
function newcombe(yes1, n1, yes2, n2, z = 1.959963984540054) {
  const wilson = (yes, n) => {
    const p = yes / n;
    const centre = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
    const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
    return [centre - half, centre + half];
  };
  const [l1, u1] = wilson(yes1, n1);
  const [l2, u2] = wilson(yes2, n2);
  const d = yes1 / n1 - yes2 / n2;
  return [d - Math.sqrt((yes1 / n1 - l1) ** 2 + (u2 - yes2 / n2) ** 2), d + Math.sqrt((u1 - yes1 / n1) ** 2 + (yes2 / n2 - l2) ** 2)];
}

test('day 42: the changes and their intervals', () => {
  const block = data.additivity;
  // set by hand from Figure 3 of the article and from the archive (counts of pools with hydrilla on day 42)
  assert.deepEqual(block.presence.figure, { one: [4, 6, 9], two: [14, 13, 16] });
  assert.deepEqual(block.presence.archive, { one: [4, 6, 7], two: [14, 13, 16] });
  const byHand = { figure: [0.30, 0.05, -0.10], archive: [0.30, 0.05, 0.10] };
  for (const source of ['figure', 'archive']) {
    block.gain[source].forEach((entry, index) => {
      close(entry.difference, byHand[source][index], 1e-12);
      const [low, high] = newcombe(block.presence[source].two[index], block.pools.two, block.presence[source].one[index], block.pools.one);
      close(entry.low, low, 1e-9);
      close(entry.high, high, 1e-9);
      assert.ok(entry.low < 0 && entry.high > 0, 'every interval includes zero');
    });
    close(block.contrast[source].difference, byHand[source][2] - byHand[source][0], 1e-12);
    assert.ok(block.contrast[source].low < 0 && block.contrast[source].high > 0);
  }
  // the archive, counted from the pool records of the evidence file
  const figure = evidence.figures.armstrongPools;
  const day42 = figure.surveys.indexOf(42);
  const counted = (assigned, fragments) => figure.pools.filter((pool) => assigned.includes(pool.assigned) && pool.fragments === fragments && pool.present[day42] === '1').length;
  assert.deepEqual(block.fragments.map((fragments) => counted([1], fragments)), block.presence.archive.one);
  assert.deepEqual(block.fragments.map((fragments) => counted([2, 3], fragments)), block.presence.archive.two);
  // the model card uses the same counts
  const card = model('additivity');
  assert.deepEqual([card.constants.one4, card.constants.one8, card.constants.two4, card.constants.two8, card.constants.two16], [4, 6, 14, 13, 16]);
});

// ---------------------------------------------------------------------------
// The newer small models against the outputs of the analysis scripts
// ---------------------------------------------------------------------------

const fractionRange = (worlds, name) => {
  const values = worlds.map((names) => conclude.fractionNumber(names[name]));
  return [Math.min(...values), Math.max(...values)];
};

test('through the flood: the possibilities and the bounds are those of the analysis script', () => {
  const values = json('analysis/armstrong_selection_bounds_values.json');
  const card = model('strata');
  const all = conclude.worlds(card, []);
  assert.equal(all.length, values.bounds.combinations);
  const [low, high] = fractionRange(all, 'effect');
  close(low, values.bounds.none[2]);
  close(high, values.bounds.none[3]);
  const monotone = conclude.worlds(card, ['monotone']);
  const [lowM, highM] = fractionRange(monotone, 'effect');
  close(lowM, values.bounds.monotone[2]);
  close(highM, values.bounds.monotone[3]);
  // by hand: -8/17, 5/17, -4/17, -3/34
  close(low, -8 / 17); close(high, 5 / 17); close(lowM, -4 / 17); close(highM, -3 / 34);
  // the two scenarios of the counterexample, as presets
  const effectAt = (set) => conclude.fractionNumber(conclude.namesIn(card, Object.fromEntries(Object.entries(set).map(([name, value]) => [name, conclude.parseFraction(String(value))]))).effect);
  assert.deepEqual(card.presets.map((preset) => effectAt({ either: 24, ...preset.set })), [values.counterexample.scenarios.A.effect, values.counterexample.scenarios.B.effect]);
  assert.deepEqual([values.counterexample.scenarios.A.effect, values.counterexample.scenarios.B.effect], [-0.125, 0.125]);
  // the observed counts, scaled to 60 pools per group: 17 of 30 and 43 of 60, 4 of 30 and 5 of 60
  assert.deepEqual([card.constants.before1, card.constants.before2, card.constants.both1, card.constants.both2], [34, 43, 8, 5]);
  assert.deepEqual([values.arms['1'].foundBefore, values.arms['1'].foundBoth, values.arms['2'].foundBefore, values.arms['2'].foundBoth], [17, 4, 43, 5]);
});

test('the trees: the ponds with different answers, from the counts alone and with Figure 2A', () => {
  const values = json('analysis/kizuka_tree_switches_values.json');
  const card = model('switches');
  const differ = (active) => [...new Set(conclude.worlds(card, active).map((names) => conclude.fractionNumber(names.differ)))].sort((a, b) => a - b);
  assert.deepEqual(differ([]), values.pairs['A-B'].countsOnly.differ);
  assert.deepEqual(differ(['figure2a']), values.pairs['A-B'].withFigure2A.differ);
  assert.deepEqual([differ([])[0], differ([]).at(-1), differ(['figure2a']).at(-1)], [7, 27, 23]);
  assert.deepEqual(values.pairs['A-C'].countsOnly.differ, [12]);
  // in every possibility the visibility tree is right for five more ponds
  for (const names of conclude.worlds(card, [])) {
    assert.equal(conclude.fractionNumber(names.onlyVisibility) - conclude.fractionNumber(names.onlyRoad), 5);
    assert.equal(conclude.fractionNumber(names.bothRight) + conclude.fractionNumber(names.onlyVisibility) + conclude.fractionNumber(names.onlyRoad) + conclude.fractionNumber(names.bothWrong), values.ponds);
  }
  // the errors of the three trees, by hand from the node counts of Figure 3: 3 + 2 + 6, 2 + 14, 13 + 6
  assert.deepEqual([values.trees.A.wrong, values.trees.B.wrong, values.trees.C.wrong], [11, 16, 19]);
  // the smallest p of an exact paired test with a net difference of five: 6 against 1 gives 2 * (1 + 7) / 2^7
  close(values.pairs['A-B'].countsOnly.pMin, (2 * (1 + 7)) / 2 ** 7);
  close(conclude.fractionNumber(conclude.parseFraction(String(card.constants.smallestP))), 1 / 16);
});

test('visibility: area times mean points, and what the split asks of a pond', () => {
  const card = model('viewshed');
  const at = (points, area) => conclude.namesIn(card, { points: conclude.parseFraction(String(points)), area: conclude.parseFraction(String(area)) });
  const example = at(5, 9000);
  assert.equal(conclude.fractionNumber(example.valueA), 40000);
  assert.equal(conclude.fractionNumber(example.valueB), 45000);
  assert.ok(conclude.fractionNumber(example.valueA) < card.constants.split && card.constants.split <= conclude.fractionNumber(example.valueB));
  assert.equal(conclude.fractionText(example.needed), '4741/1000');
});

// ---------------------------------------------------------------------------
// Small things
// ---------------------------------------------------------------------------

test('small probabilities are written as decimals with two significant digits', () => {
  assert.equal(deeper.decimal(0.0003728549901858858), '0.00037');
  assert.equal(deeper.decimal(4.398183107957083e-06), '0.0000044');
  assert.equal(deeper.decimal(9.666972322448714e-05), '0.000097');
  assert.equal(deeper.decimal(0.11520069814303345), '0.12');
  assert.equal(deeper.decimal(0.057), '0.057');
  assert.equal(deeper.decimal(0), '0');
  assert.equal(deeper.decimal(0.1174, 1), '0.1');
});

// ---------------------------------------------------------------------------
// Supplement 11: survival, the article's figure, chances, ranks
// ---------------------------------------------------------------------------

const poolRows = () => {
  const [head, ...lines] = readFileSync(path('data/armstrong_pools.csv'), 'utf8').trim().split('\n');
  const names = head.split(',');
  return lines.map((line) => Object.fromEntries(line.split(',').map((value, index) => [names[index], value])));
};

test('survival: the data file holds what the analysis wrote', () => {
  const values = json('analysis/drake_survival_time_values.json');
  assert.deepEqual(data.survival.aliveByDay, values.alive_every_day);
  assert.deepEqual(data.survival.sumOfTimesUpToDay, values.sum_of_times_up_to_day);
  assert.deepEqual(data.survival.published, values.published);
  assert.deepEqual([data.survival.sets.histogram, data.survival.sets.mean, data.survival.sets.meanAndSd], [values.sets_fitting_histogram, values.sets_fitting_mean, values.sets_fitting_mean_and_sd]);
});

test('survival: a second enumeration of the twelve times, written here, gives the same bounds', () => {
  // every multiset of six whole days in 6..10 and two in 11..15, with 5, 5, 41, 41
  const multisets = (low, high, size) => {
    const out = [];
    const walk = (start, chosen) => {
      if (chosen.length === size) { out.push(chosen); return; }
      for (let value = start; value <= high; value += 1) walk(value, [...chosen, value]);
    };
    walk(low, []);
    return out;
  };
  const published = data.survival.published;
  const rounds = (value, target) => value >= target - 0.05 - 1e-12 && value <= target + 0.05 + 1e-12;
  const all = [];
  for (const six of multisets(6, 10, 6)) for (const two of multisets(11, 15, 2)) all.push([5, 5, 41, 41, ...six, ...two]);
  assert.equal(all.length, data.survival.sets.histogram);
  const fitting = all.filter((times) => {
    const mean = times.reduce((a, b) => a + b, 0) / 12;
    const sd = Math.sqrt(times.reduce((sum, t) => sum + (t - mean) ** 2, 0) / 11);
    return rounds(mean, published.mean) && rounds(sd, published.sd);
  });
  assert.equal(fitting.length, data.survival.sets.meanAndSd);
  for (let day = 0; day <= published.lastDay; day += 1) {
    const alive = fitting.map((times) => published.populations - times.filter((t) => t <= day).length);
    assert.deepEqual([Math.min(...alive), Math.max(...alive)], data.survival.aliveByDay[day], `alive on day ${day}`);
    const sums = fitting.map((times) => times.reduce((sum, t) => sum + Math.min(t, day), 0));
    assert.deepEqual([Math.min(...sums), Math.max(...sums)], data.survival.sumOfTimesUpToDay[day], `sum up to day ${day}`);
  }
  // with the divisor 12 no set reaches the published standard deviation
  assert.equal(all.filter((times) => { const mean = times.reduce((a, b) => a + b, 0) / 12; return rounds(Math.sqrt(times.reduce((sum, t) => sum + (t - mean) ** 2, 0) / 12), published.sd); }).length, 0);
});

test('survival: values set by hand', () => {
  const block = data.survival;
  assert.deepEqual(deeper.aliveOn(block, 4), [112, 112]);
  assert.deepEqual(deeper.aliveOn(block, 5), [110, 110]);        // the two populations of the first class died on day 5
  assert.deepEqual(deeper.aliveOn(block, 10), [104, 104]);
  assert.deepEqual(deeper.aliveOn(block, 40), [102, 102]);       // one day before the end
  assert.deepEqual(deeper.aliveOn(block, 41), [100, 100]);
  const end = deeper.meanTimeAlive(block, 41);
  close(end.low, (158 + 100 * 41) / 112);                        // sum of the twelve times 158: a mean of 13.17, printed as 13.2
  close(end.high, (159 + 100 * 41) / 112);
  assert.equal(end.determined, true);
  const later = deeper.meanTimeAlive(block, 60);
  close(later.low, (158 + 100 * 41) / 112);                      // all survivors die right after the last count
  close(later.high, (159 + 100 * 41) / 112 + (100 / 112) * 19);  // all survivors live on
  assert.equal(later.determined, false);
  close(block.bothOnLastDay, 1 / 26 ** 2);                       // days 16 to 41
});

test('the article’s figure: bounds set by hand, and their sharpness by counting every table', () => {
  assert.deepEqual(deeper.overlapBounds(62, 41, 90), [13, 41]);
  assert.deepEqual(deeper.overlapBounds(9, 4, 10), [3, 4]);
  assert.deepEqual(deeper.overlapBounds(4, 3, 10), [0, 3]);
  assert.deepEqual(data.figure3.levels.map(deeper.levelBounds), [[13, 41], [15, 41], [18, 41]]);
  for (const level of data.figure3.levels) {
    for (const group of level.groups) {
      const possible = [];
      for (let both = 0; both <= group.pools; both += 1) {
        const [onlyBefore, onlyEnd] = [group.before - both, group.end - both];
        if (onlyBefore >= 0 && onlyEnd >= 0 && both + onlyBefore + onlyEnd <= group.pools) possible.push(both);
      }
      const [low, high] = deeper.overlapBounds(group.before, group.end, group.pools);
      assert.deepEqual(possible, Array.from({ length: high - low + 1 }, (_, index) => low + index), group.name);
    }
  }
  // the counts of the last level are those of Figure 3 as the evidence file stores them
  const stored = evidence.figures.armstrongPools.figure3;
  const last = data.figure3.levels[2].groups;
  assert.deepEqual(last.slice(0, 3).map((group) => [group.before, group.end]), [0, 1, 2].map((i) => [stored.before.one.counts[i], stored.after.one.counts[i]]));
  assert.deepEqual(last.slice(3).map((group) => [group.before, group.end]), [0, 1, 2].map((i) => [stored.before.two.counts[i], stored.after.two.counts[i] + stored.after.three.counts[i]]));
});

test('the article’s figure: the archive’s numbers follow from the public pool table', () => {
  const rows = poolRows();
  const both = rows.filter((row) => row.present_day_42 === '1' && row.present_day_84 === '1');
  assert.equal(both.length, 30);                                                                              // set by hand from the stored output
  assert.equal(both.length, data.figure3.archive.both);
  assert.equal(rows.filter((row) => row.present_day_42 === '1').length, data.figure3.archive.before);
  const through = both.filter((row) => row.present_day_56 === '1' && row.present_day_70 === '1');
  const gap = both.filter((row) => row.present_day_56 !== '1' || row.present_day_70 !== '1');
  assert.deepEqual([through.length, gap.length], [data.figure3.meanings.everySurvey, data.figure3.meanings.gap]);
  assert.deepEqual([gap.filter((row) => row.introductions_assigned === '3').length, gap.filter((row) => row.introductions_assigned !== '3').length],
    [data.figure3.meanings.gapWithThird, data.figure3.meanings.gapWithoutThird]);
  assert.deepEqual([through.length, data.figure3.meanings.gapWithThird, data.figure3.meanings.gapWithoutThird], [8, 17, 5]);
  for (const cell of data.figure3.archive.cells) {
    const [assigned, fragments] = cell.group.split('x');
    const group = rows.filter((row) => row.introductions_assigned === assigned && row.fragments_per_event === fragments);
    assert.deepEqual([group.length, group.filter((row) => row.present_day_42 === '1').length, group.filter((row) => row.present_day_84 === '1').length,
      group.filter((row) => row.present_day_42 === '1' && row.present_day_84 === '1').length], [cell.pools, cell.before, cell.end, cell.both], cell.group);
  }
});

test('chances: the curve, the fit and the interval', () => {
  // calibrated at 4 of 10 for four fragments: 64% and 87.04% for eight and sixteen (the comparison values of the task)
  const p = 1 - 0.6 ** 0.25;
  close(deeper.atLeastOne(p, 4), 0.4, 1e-12);
  close(deeper.atLeastOne(p, 8), 0.64, 1e-12);
  close(deeper.atLeastOne(p, 16), 0.8704, 1e-12);
  for (const set of data.chances.datasets) {
    const best = deeper.bestChance(set.groups);
    close(best, set.p, 2e-6);
    close(deeper.deviance(set.groups, set.groups.map(([size]) => deeper.atLeastOne(best, size))), set.deviance, 1e-6);
    const share = set.groups.reduce((sum, [, found]) => sum + found, 0) / set.groups.reduce((sum, [, , pools]) => sum + pools, 0);
    close(deeper.deviance(set.groups, set.groups.map(() => share)), set.flatDeviance, 1e-9);
  }
  // exact interval: closed forms at the two ends, and a value from tables for 4 of 10
  close(deeper.exactInterval(0, 10)[1], 1 - 0.025 ** 0.1, 1e-9);
  close(deeper.exactInterval(10, 10)[0], 0.025 ** 0.1, 1e-9);
  const [low, high] = deeper.exactInterval(4, 10);
  close(low, 0.1216, 5e-4);
  close(high, 0.7376, 5e-4);
});

test('chances: the counts follow from the public pool table', () => {
  const rows = poolRows();
  const counts = (column, keep = () => true) => [4, 8, 16].map((size) => {
    const group = rows.filter((row) => row.fragments_per_event === String(size) && row[column] !== '' && keep(row));
    return [size, group.filter((row) => row[column] === '1').length, group.length];
  });
  const set = (id) => data.chances.datasets.find((entry) => entry.id === id).groups;
  assert.deepEqual(set('archive14'), counts('present_day_14'));
  assert.deepEqual(set('archive28'), counts('present_day_28'));
  assert.deepEqual(set('archive42'), counts('present_day_42', (row) => row.introductions_assigned === '1'));
  assert.deepEqual(set('archive14'), [[4, 18, 29], [8, 18, 30], [16, 19, 29]]);                               // set by hand from the stored output
  // the article's counts are those of Figure 3 in the evidence file
  assert.deepEqual(set('article42').map(([, found]) => found), evidence.figures.armstrongPools.figure3.before.one.counts);
  // the second introduction into pools in which nothing had been found
  const never = rows.filter((row) => row.present_day_14 === '0' && row.present_day_28 === '0');
  const second = never.filter((row) => row.introductions_assigned !== '1');
  const control = never.filter((row) => row.introductions_assigned === '1');
  assert.deepEqual([second.filter((row) => row.present_day_42 === '1').length, second.length], data.chances.secondEvent.neverFound);
  assert.deepEqual([control.filter((row) => row.present_day_42 === '1').length, control.length], data.chances.secondEvent.control);
  assert.deepEqual([data.chances.secondEvent.neverFound, data.chances.secondEvent.control], [[13, 22], [0, 7]]);
  close(data.chances.eventChance, 55 / 88);
});

test('ranks: every pair counted here from the public pool table', () => {
  const rows = poolRows();
  const cover = (keep) => rows.filter(keep).map((row) => Number(row.cover_percent_day_84));
  const [withThird, without] = [cover((row) => row.introductions_assigned === '3'), cover((row) => row.introductions_assigned !== '3')];
  assert.deepEqual([withThird.length, without.length], [30, 60]);
  let wins = 0; let ties = 0; let losses = 0; let bothOccupied = 0; let bothOccupiedWins = 0; let bothEmpty = 0;
  for (const a of withThird) {
    for (const b of without) {
      if (a > b) wins += 1; else if (a === b) ties += 1; else losses += 1;
      if (a > 0 && b > 0) { bothOccupied += 1; if (a > b) bothOccupiedWins += 1; }
      if (a === 0 && b === 0) bothEmpty += 1;
    }
  }
  const p = data.ranks.pairs;
  assert.deepEqual([wins, ties, losses, bothOccupied, bothOccupiedWins, bothEmpty], [p.withMore, p.tied, p.withoutMore, p.bothOccupied, p.bothOccupiedWithMore, p.bothEmpty]);
  assert.equal(losses + ties / 2, 156);                                                                       // the W of the article
  assert.equal(data.ranks.W.archived, 156);
  close(data.ranks.theta, (wins + ties / 2) / 1800);
  const parts = deeper.rankParts(withThird.filter((v) => v > 0).length / 30, without.filter((v) => v > 0).length / 60, bothOccupiedWins / bothOccupied);
  close(parts.theta, data.ranks.theta, 1e-12);
  close(parts.presence, data.ranks.presencePart, 1e-12);
  close(parts.cover, data.ranks.coverPart, 1e-12);
  close(parts.share, data.ranks.presenceShare, 1e-12);
  // the comparison values of the task: 91.33%, 77.20%, 35.83 and 5.50 points, about 86.7%
  assert.deepEqual([parts.theta, bothOccupiedWins / bothOccupied, parts.presence, parts.cover, parts.share].map((value) => Math.round(value * 1e4) / 1e4), [0.9133, 0.772, 0.3583, 0.055, 0.8669]);
});

test('ranks: the split equals a count of pairs for constructed groups', () => {
  // groups with zeros and distinct positive values; theta counted pair by pair
  const cases = [
    { a: [0, 0, 3, 5, 9], b: [0, 0, 0, 1, 4, 6] },
    { a: [2, 2.5, 8], b: [0, 7] },
    { a: [0, 0, 0], b: [0, 1] },
    { a: [1, 2, 3], b: [4, 5, 6] },
  ];
  for (const { a, b } of cases) {
    let score = 0; let positivePairs = 0; let positiveScore = 0;
    for (const x of a) for (const y of b) {
      const value = x > y ? 1 : x === y ? 0.5 : 0;
      score += value;
      if (x > 0 && y > 0) { positivePairs += 1; positiveScore += value; }
    }
    const parts = deeper.rankParts(a.filter((v) => v > 0).length / a.length, b.filter((v) => v > 0).length / b.length, positivePairs ? positiveScore / positivePairs : 0.5);
    close(parts.theta, score / (a.length * b.length), 1e-12);
  }
});

test('every question has its own wording, and the list covers all examples and all optional parts', () => {
  const questions = evidence.questions;
  assert.equal(new Set(questions.map((question) => question.ask)).size, questions.length);
  assert.equal(new Set(questions.map((question) => question.answer)).size, questions.length);
  assert.deepEqual(questions.filter((question) => question.part === 'Q').map((question) => question.id).sort(), conclusions.models.map((entry) => entry.id).sort());
  assert.deepEqual(questions.filter((question) => question.view === 'numbers').map((question) => question.more).sort(), ['biomass', 'chances', 'figure3', 'kendall', 'ranking', 'ranks', 'survival']);
});
