/*
 * The review mode and the table of sources, checked without a browser.
 *
 *   node --test tests/unit/review.test.mjs
 *
 * 1. A ratings file written by the page is read back unchanged; inconsistent files are refused before the lower-level cleanup step.
 * 2. What a set of ratings would do to the conclusions (assets/js/review.js) equals what the Python
 *    script scripts/review_priorities.py computed for the same single change (data/review_priorities.json).
 * 3. What a reader can reach from which sources (assets/js/reference.js) meets expectations set by hand.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { index, db } from '../../assets/js/store.js';
import * as review from '../../assets/js/review.js';
import { reach, SOURCE_KINDS } from '../../assets/js/reference.js';

const read = (path) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8'));
const data = read('data/evidence.json');
const priorities = read('data/review_priorities.json');
const fixture = read('tests/fixtures/ratings_technical.json');
index(data);

const referenceValue = (finding, name) => (name === 'observed' ? finding.observed.sign : finding.classification[name].value);

test('a ratings file is read back as it was written', () => {
  const ratings = { 'A-E9.1': { values: { target: 'same', test: 'descriptive', observed: 'positive', uncertainty: null, separability: 'partly', conditioning: 'none', supply: 'ended' },
    note: 'counts in Figure 3', sawParaphrase: false, ratedBeforeReveal: true } };
  const text = review.toFile({ kind: 'technical', reviewer: 'unit test', ratings });
  const file = JSON.parse(text);
  assert.equal(file.schema, review.SCHEMA);
  assert.equal(file.kind, 'technical');
  assert.equal(file.evidence.schema, data.schema);
  const back = review.fromFile(text, 'unit.json');
  assert.equal(back.error, undefined);
  assert.equal(back.set.kind, 'technical');
  assert.deepEqual(back.set.ratings, ratings);
  assert.deepEqual(back.dropped, []);
});

test('a file that is not a ratings file, or does not say what kind of ratings it holds, is refused', () => {
  assert.match(review.fromFile('not json', 'x.json').error, /not a JSON file/);
  assert.match(review.fromFile('{"schema":"something/1.0"}', 'x.json').error, /not a ratings file/);
  assert.match(review.fromFile(JSON.stringify({ schema: review.SCHEMA, ratings: [] }), 'x.json').error, /what kind of ratings/);
  assert.match(review.fromFile(JSON.stringify({ schema: review.SCHEMA, kind: 'technical', ratings: [] }), 'x.json').error, /no rating of a known result/);
});

test('unknown results and unknown values are dropped, never guessed', () => {
  const { ratings, dropped } = review.clean([
    { finding: 'A-E9.1', values: { test: 'descriptive', target: 'made up' } },
    { finding: 'Z-E1.1', values: { test: 'test' } },
    { finding: '<img src=x onerror=alert(1)>', values: {} },
  ]);
  assert.deepEqual(Object.keys(ratings), ['A-E9.1']);
  assert.equal(ratings['A-E9.1'].values.test, 'descriptive');
  assert.equal(ratings['A-E9.1'].values.target, null);
  assert.equal(ratings['A-E9.1'].values.supply, null);
  assert.equal(dropped.length, 3);
});

test('the technical fixture is marked as technical test data and covers known results only', () => {
  assert.equal(fixture.schema, review.SCHEMA);
  assert.equal(fixture.kind, 'technical');
  for (const rating of fixture.ratings) assert.ok(db.finding[rating.finding], rating.finding);
});

test('ratings equal to the explorer’s annotation change nothing', () => {
  const ratings = Object.fromEntries(Object.values(db.finding).map(({ finding }) => [finding.id,
    { values: Object.fromEntries(review.PROPERTIES.map((name) => [name, referenceValue(finding, name)])) }]));
  // a reviewer who settles the direction also settles the two readings, so compare under the reading the page uses by default
  const effect = review.impact(Object.fromEntries(Object.entries(ratings).filter(([id]) => !db.finding[id].finding.alternatives)));
  assert.deepEqual(effect.outcomes, []);
  assert.equal(effect.different, 0);
  assert.equal(effect.lost, 0);
  assert.equal(effect.gained, 0);
  assert.deepEqual(effect.before, effect.after);
});

test('a single changed annotation has the consequences that the Python script computed', () => {
  const items = priorities.items.filter((item) => item.level === 'finding');
  const sample = [...items.slice(0, 40), ...items.filter((_, position) => position >= 40 && position % 12 === 0)];
  let compared = 0;
  for (const item of sample) {
    for (const alternative of item.alternatives) {
      const effect = review.impact({ [item.id]: { values: { [item.property]: alternative.value } } });
      const label = `${item.id} ${item.property} -> ${alternative.value}`;
      assert.equal(effect.combinations, priorities.combinationsTried, label);
      assert.equal(effect.different, alternative.combinations, `${label}: settings in which something changes`);
      assert.equal(effect.lost, alternative.supportLost, `${label}: settings that lose all support`);
      assert.equal(effect.gained, alternative.supportGained, `${label}: settings that gain support`);
      assert.equal(effect.outcomes.find((row) => row.id === item.id)?.to, alternative.to, `${label}: outcome`);
      compared += 1;
    }
  }
  assert.ok(compared > 60, `only ${compared} alternatives compared`);
});

test('the three annotations that could create support where there is none are about the supply', () => {
  const creating = priorities.items.filter((item) => item.worst.supportGained > 0).map((item) => `${item.id} ${item.property}`);
  assert.deepEqual(creating.sort(), ['A-E1.1 supply', 'D-E4.1 supply', 'D-E6.1 supply']);
  assert.equal(priorities.items.filter((item) => item.worst.supportLost > 0).length, 0);
});

test('what can be reached from which sources', () => {
  const all = new Set(SOURCE_KINDS.map((kind) => kind.id));
  const only = (...kinds) => new Set(kinds);
  const finding = (id) => db.finding[id].finding;

  // Abstract alone: a result can be mentioned, never checked
  for (const { finding: entry } of Object.values(db.finding)) assert.equal(reach(entry, only('abstract')).found, false, entry.id);
  // A-E9.1: the abstract speaks of significantly greater re-establishment, the Results give counts without a test
  assert.equal(reach(finding('A-E9.1'), only('abstract')).misled, true);
  assert.equal(reach(finding('A-E9.1'), only('abstract', 'text')).corrects, true);
  // the node counts of the trees stand in the figures: without figures nothing of the pond survey is recomputed
  assert.equal(reach(finding('K-E2.1'), only('abstract', 'text', 'table')).recomputed, false);
  assert.equal(reach(finding('K-E2.1'), only('abstract', 'text', 'table', 'figure')).recomputed, true);
  // the rock pools need the archive
  assert.equal(reach(finding('A-E5.1'), only('abstract', 'text', 'table', 'figure', 'supplement')).recomputed, false);
  assert.equal(reach(finding('A-E5.1'), all).recomputed, true);
  assert.equal(reach(finding('A-E5.1'), all).qualified, true);
  // the laboratory study publishes nothing to recompute from
  for (const { finding: entry, prediction } of Object.values(db.finding)) {
    if (prediction.study === 'drake2005') assert.equal(reach(entry, all).recomputed, false, entry.id);
    assert.equal(reach(entry, all).found, true, entry.id);
  }
  // a result whose test stands only in a table is found in the text but not with its estimate
  assert.equal(reach(finding('A-E6.1'), only('text')).backed, false);
  assert.equal(reach(finding('A-E6.1'), only('text', 'table')).backed, true);
});


function example(change) {
  const copy = structuredClone(fixture);
  change(copy);
  return review.fromFile(JSON.stringify(copy), 'example.json');
}

for (const [label, change, reason] of [
  ['different evidence date', (v) => { v.evidence.updated = '2001-01-01'; }, /schema and date/],
  ['different evidence schema', (v) => { v.evidence.schema = 'different'; }, /schema and date/],
  ['no evidence metadata', (v) => { delete v.evidence; }, /schema and date/],
  ['repeated result with conflicting values', (v) => v.ratings.push({ ...v.ratings[0], values: v.ratings[1].values }), /more than one/],
  ['missing timing information', (v) => { delete v.ratings[0].ratedBeforeReveal; }, /incomplete record/],
  ['non-Boolean timing', (v) => { v.ratings[0].ratedBeforeReveal = 'false'; }, /incomplete record/],
  ['missing record of paraphrase', (v) => { delete v.ratings[0].sawParaphrase; }, /incomplete record/],
  ['missing property', (v) => v.properties.pop(), /same rating properties/],
  ['twice named property', (v) => { v.properties[1] = v.properties[0]; }, /same rating properties/],
  ['changed rating type only', (v) => { v.kind = 'independent'; }, /inconsistent rating labels/],
  ['missing values', (v) => { delete v.ratings[0].values; }, /missing or unknown/],
  ['partial values', (v) => { delete v.ratings[0].values.supply; }, /missing or unknown/],
  ['unknown category', (v) => { v.ratings[0].values.target = 'different'; }, /missing or unknown/],
  ['invalid result ID', (v) => { v.ratings[1].finding = 'unknown'; }, /unknown result/],
  ['note longer than allowed', (v) => { v.ratings[0].note = 'a'.repeat(2001); }, /overlong/],
]) {
  test('ratings import refuses ' + label + ' without retaining partial rows', () => {
    const result = example(change);
    assert.match(result.error, reason);
    assert.equal(result.set, undefined);
  });
}
test('missing pair counts are retained when the value is explicitly null', () => {
  const result = example((v) => { v.ratings[0].values.target = null; });
  assert.equal(result.set.ratings[fixture.ratings[0].finding].values.target, null);
  assert.equal(Object.keys(result.set.ratings).length, fixture.ratings.length);
});
test('independent labels cannot supply evidence of independence', () => {
  const a = example(() => {}).set;
  const b = structuredClone(a);
  assert.match(review.describePair(a, b), /Not agreement/);
  a.kind = b.kind = 'independent';
  assert.match(review.describePair(a, b), /duplicate/);
  b.ratings[fixture.ratings[0].finding].values.test = null;
  assert.doesNotMatch(review.describePair(a, b), /Identical/);
  assert.match(review.describePair(a, b), /labelled independent/);
});
test('a late rating is incompatible with a declared independent first judgement', () => {
  const set = example(() => {}).set;
  const text = review.toFile({ ...set, kind: 'independent' });
  const a = JSON.parse(text);
  assert.equal(review.fromFile(text, 'control.json').error, undefined);
  a.ratings[0].ratedBeforeReveal = false;
  assert.match(review.fromFile(JSON.stringify(a), 'late.json').error, /after the reference/);
});
test('an unclassified set cannot silently become an independent file', () => {
  assert.throws(() => review.toFile({ ...example(() => {}).set, kind: null }), /rating type/);
});


for (const [label, change, reason] of [
  ['an object as a label', (v) => { v.reviewer = { toString: 'invalid' }; }, /export label/],
  ['an oversized label', (v) => { v.reviewer = 'a'.repeat(61); }, /export label/],
  ['an absent export time', (v) => { delete v.created; }, /UTC export time/],
  ['an impossible date', (v) => { v.created = '2026-02-31T12:00:00Z'; }, /UTC export time/],
  ['a clock time without a zone', (v) => { v.created = '2026-12-24T00:00:00'; }, /UTC export time/],
]) {
  test('ratings import explains ' + label, () => {
    const result = example(change);
    assert.match(result.error, reason);
    assert.equal(result.set, undefined);
  });
}
test('key order, row order and added metadata do not create another export', () => {
  const base = example(() => {});
  assert.ok(base.signature);
  const copy = example((v) => {
    v.ratings.reverse();
    v.ratings[0].values = Object.fromEntries(Object.entries(v.ratings[0].values).reverse());
    v.created = v.created.replace('.000Z', 'Z');
    v.extra = 'unsupported field';
  });
  assert.equal(base.signature, copy.signature);
  assert.notEqual(base.signature, example((v) => { v.ratings[2].note = 'an edited note'; }).signature);
});
test('equal ratings can fix alternative readings without changing the default conclusions', () => {
  const values = Object.fromEntries(Object.entries(db.finding).map(([id, { finding }]) =>
    [id, { values: Object.fromEntries(fixture.properties.map((p) => [p, referenceValue(finding, p)])) }]));
  const snapshot = structuredClone(data);
  const ids = Object.keys(values).filter((id) => db.finding[id].finding.alternatives);
  assert.deepEqual(ids.sort(), ['A-E5.1', 'A-E7.1']);
  for (const fixed of [[], [ids[0]], [ids[1]], ids]) {
    const set = structuredClone(values);
    for (const id of ids) if (!fixed.includes(id)) set[id].values.observed = null;
    const effect = review.impact(set);
    assert.deepEqual(effect.after, effect.before);
    assert.deepEqual(effect.outcomes, []);
    assert.deepEqual([effect.different, effect.combinations, effect.lost, effect.gained], [fixed.length ? 12 : 0, 162, 0, 0]);
  }
  assert.deepEqual(data, snapshot);
});
