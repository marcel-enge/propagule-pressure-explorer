/*
 * The two rule engines of the browser, checked without a browser.
 *
 *   node --test tests/unit/*.test.mjs
 *
 * 1. assets/js/rules.js gives, for every evidence record and every one of the
 *    648 combinations of settings, exactly what scripts/evidence_rules.py gave
 *    (stored in data/combinations.json).
 * 2. assets/js/conclude.js derives the same verdicts and the same exact ranges
 *    as scripts/conclusion_rules.py (stored in data/conclusions_derived.json).
 * 3. Both engines meet the expectations that were set by hand from the papers
 *    (tests/domain/hand_cases.json), which are not generated from the data files.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import * as rules from '../../assets/js/rules.js';
import * as conclude from '../../assets/js/conclude.js';

const read = (path) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8'));
const data = read('data/evidence.json');
const stored = read('data/combinations.json');
const conclusions = read('data/conclusions.json');
const derived = read('data/conclusions_derived.json');
const hand = read('tests/domain/hand_cases.json');

test('rules: every combination of settings gives what the Python implementation gave', () => {
  const choices = rules.allChoices(data);
  assert.equal(choices.length, stored.count.all);
  for (const choice of choices) {
    const result = rules.evaluate(data, choice);
    assert.deepEqual(result.findings.map((row) => row.id), stored.findings);
    assert.deepEqual(result.findings.map((row) => row.outcome), stored.outcomes[choice.rule][choice.reporting], JSON.stringify(choice));
    const key = stored.requirements.map((name) => choice[name]).join('|');
    assert.equal(result.findings.map((row) => (row.kept ? '1' : '0')).join(''), stored.meets[key], key);
  }
});

test('rules: a prediction remains only through one result that meets every requirement', () => {
  for (const choice of rules.allChoices(data)) {
    const result = rules.evaluate(data, choice);
    for (const prediction of result.predictions) {
      assert.equal(prediction.kept, prediction.by.length > 0);
      for (const id of prediction.by) assert.deepEqual(result.finding[id].failed, []);
    }
  }
});

test('rules: hand-set combinations', () => {
  for (const item of hand.combinations.cases) {
    const result = rules.evaluate(data, { ...rules.defaultChoice(data), ...item.choice });
    const kept = result.predictions.filter((row) => row.kept).map((row) => row.id);
    if (item.keeps) assert.deepEqual([...kept].sort(), [...item.keeps].sort(), item.name);
    for (const id of item.mustKeep ?? []) assert.ok(kept.includes(id), `${item.name}: ${id} should remain`);
    for (const id of item.mustNotKeep ?? []) assert.ok(!kept.includes(id), `${item.name}: ${id} should not remain`);
    for (const [id, by] of Object.entries(item.by ?? {})) if (kept.includes(id)) assert.deepEqual(result.prediction[id].by, by, item.name);
    for (const [id, outcome] of Object.entries(item.outcomes ?? {})) assert.equal(result.finding[id].outcome, outcome, item.name);
    if (item.nearMisses) {
      assert.deepEqual(Object.fromEntries(result.findings.filter((row) => row.failed.length === 1).map((row) => [row.id, row.failed[0]])), item.nearMisses, item.name);
      assert.deepEqual([...result.nearMisses].sort(), Object.keys(item.nearMisses).sort(), item.name);
    }
  }
});

test('rules: hand-set symmetry and spread cases', () => {
  const standard = rules.ruleOf(data).id;
  for (const item of hand.symmetry.pairs) {
    for (const direction of ['agrees', 'opposes']) {
      assert.equal(rules.judge(data, { ...item.values, agreement: direction }, standard).outcome, item[direction], `${item.name}, ${direction}`);
    }
  }
  for (const item of hand.symmetry.singles) assert.equal(rules.judge(data, item.values, standard).outcome, item.outcome, item.name);
  for (const item of hand.spread.cases) {
    const choice = { ...rules.defaultChoice(data), ...item.choice };
    const kept = item.findings.some((finding) => rules.failedRequirements(data,
      { successFacet: item.prediction.success, pressureSource: item.prediction.pressureSource, assignment: item.prediction.assignment, ...finding }, choice).length === 0);
    assert.equal(kept, item.kept, item.name);
  }
});

test('rules: supply follows from the schedule of introductions', () => {
  const schedule = data.studies.find((study) => study.id === 'armstrong2027').schedule;
  assert.equal(rules.supplyFromSchedule(schedule, { surveys: [84], groups: [1, 2, 3] }), 'ended');
  assert.equal(rules.supplyFromSchedule(schedule, { surveys: [56], groups: [1, 2, 3] }), 'partly');
  assert.equal(rules.supplyFromSchedule(schedule, { surveys: [56], groups: [3] }), 'continuing');
  assert.equal(rules.supplyFromSchedule(schedule, { surveys: [14, 28, 42, 56, 70, 84], groups: [1, 2, 3] }), 'partly');
  for (const prediction of data.predictions.filter((entry) => entry.study === 'armstrong2027')) {
    for (const finding of prediction.findings) {
      assert.equal(rules.supplyFromSchedule(schedule, finding.schedule), finding.classification.supply.value, finding.id);
    }
  }
});

test('conclude: exact arithmetic', () => {
  const value = (text, names = {}) => conclude.fractionText(conclude.evaluate(text, names));
  assert.equal(value('1/3 + 1/6'), '1/2');
  assert.equal(value('6 * 0 - 3 / 8 * 1'), '-3/8');
  assert.equal(value('floor(-7 / 2)'), '-4');
  assert.equal(value('floor(min(12, 40) / 4) + 1'), '4');
  assert.equal(value('0.25 * 4'), '1');
  assert.equal(value('abs(-5/10)'), '1/2');
  assert.equal(conclude.evaluate('1/10 + 2/10 == 3/10'), true);          // false in floating point
  assert.equal(conclude.evaluate('2 < 1 or 3 >= 3 and 1 != 2'), true);
  assert.throws(() => conclude.evaluate('1 / 0'));
  assert.throws(() => conclude.evaluate('nothing + 1'));
});

test('conclude: verdicts and ranges equal those of the Python implementation', () => {
  assert.deepEqual(conclude.derive(conclusions), derived.models);
});

test('conclude: hand-set values, ranges and verdicts', () => {
  const models = Object.fromEntries(conclusions.models.map((model) => [model.id, model]));
  for (const item of hand.conclusions.cases) {
    const model = models[item.model];
    const active = item.assume ?? [];
    const label = `${item.model} ${JSON.stringify(item.at ?? active)}`;
    const allowed = conclude.worlds(model, active);
    if (item.worlds) assert.equal(allowed.length, item.worlds, label);
    for (const [name, [low, high]] of Object.entries(item.range ?? {})) {
      const values = allowed.map((names) => names[name]).sort((a, b) => conclude.fractionNumber(a) - conclude.fractionNumber(b));
      assert.deepEqual([conclude.fractionText(values[0]), conclude.fractionText(values.at(-1))], [low, high], `${label}: ${name}`);
    }
    for (const [id, expected] of Object.entries(item.verdict ?? {})) {
      assert.equal(conclude.verdict(model, model.statements.find((statement) => statement.id === id), active).verdict, expected, `${label}: ${id}`);
    }
    let names = null;
    if (item.at) names = conclude.namesIn(model, Object.fromEntries(Object.entries(item.at).map(([name, value]) => [name, conclude.parseFraction(value)])));
    else if (item.quantity_at_only_world) names = allowed[0];
    for (const [name, expected] of Object.entries({ ...item.quantity, ...item.quantity_at_only_world })) assert.equal(conclude.fractionText(names[name]), expected, `${label}: ${name}`);
    for (const claim of item.claimTrue ?? []) assert.equal(conclude.evaluate(claim, names), true, `${label}: ${claim}`);
    for (const claim of item.claimFalse ?? []) assert.equal(conclude.evaluate(claim, names), false, `${label}: ${claim}`);
  }
});

test('conclude: presets and defaults are possible worlds', () => {
  for (const model of conclusions.models) {
    const start = Object.fromEntries(model.parameters.map((parameter) => [parameter.id, conclude.parseFraction(parameter.default)]));
    for (const preset of [{ set: {} }, ...(model.presets ?? [])]) {
      const values = { ...start, ...Object.fromEntries(Object.entries(preset.set).map(([name, value]) => [name, conclude.parseFraction(value)])) };
      const names = conclude.namesIn(model, values);
      for (const text of model.constraints ?? []) assert.equal(conclude.evaluate(text, names), true, `${model.id}: ${text}`);
    }
  }
});

test('rules: the near misses are exactly the results that fail one requirement, under every choice', () => {
  for (const choice of rules.allChoices(data)) {
    const result = rules.evaluate(data, choice);
    const one = result.findings.filter((row) => row.failed.length === 1).map((row) => row.id);
    assert.deepEqual([...result.nearMisses].sort(), one.sort());
  }
});
