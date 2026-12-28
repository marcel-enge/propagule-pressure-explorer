/*
 * The agreement measures of the review mode, checked against values worked out by hand.
 *
 *   node --test tests/unit/agreement.test.mjs
 *
 * Every expected number below is derived in the comment above it, so that the test does not
 * merely repeat the code.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as agreement from '../../assets/js/agreement.js';

const close = (actual, expected, digits = 6) => assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} is not ${expected}`);
/** n pairs (a, b) for each entry [a, b, n]. */
const pairs = (...groups) => groups.flatMap(([a, b, n]) => Array.from({ length: n }, () => [a, b]));

test('two categories, 50 items: share, kappa, AC1 and alpha', () => {
  // cross table  yes/yes 20, yes/no 5, no/yes 10, no/no 15
  const rated = pairs(['yes', 'yes', 20], ['yes', 'no', 5], ['no', 'yes', 10], ['no', 'no', 15]);
  const categories = ['yes', 'no'];
  assert.deepEqual(agreement.crossTable(rated, categories), [[20, 5], [10, 15]]);
  // observed agreement 35/50 = 0.7
  close(agreement.share(rated, categories), 0.7);
  // kappa: chance 0.5 * 0.6 + 0.5 * 0.4 = 0.5, so (0.7 - 0.5) / 0.5 = 0.4
  close(agreement.kappa(rated, categories), 0.4);
  // AC1: mean share of 'yes' (0.5 + 0.6) / 2 = 0.55; chance 2 * 0.55 * 0.45 / (2 - 1) = 0.495; (0.7 - 0.495) / 0.505
  close(agreement.ac1(rated, categories), 0.205 / 0.505);
  // alpha: 100 ratings, 55 'yes', 45 'no', 30 of them in unequal pairs; 1 - 99 * 15 / (55 * 45) = 0.4
  close(agreement.alpha(rated, categories, 'nominal'), 0.4);
});

test('Krippendorff’s published example for two observers and binary data', () => {
  // ten units; the pairs (0,1) x3, (1,1) x1, (0,0) x5, (1,0) x1 give 14 zeros and 6 ones among 20 ratings
  // and 4 mismatched pairs: alpha = 1 - 19 * 4 / (14 * 6) = 0.0952
  const first = [0, 1, 0, 0, 0, 0, 0, 0, 1, 0];
  const second = [1, 1, 1, 0, 0, 1, 0, 0, 0, 0];
  close(agreement.alpha(first.map((value, index) => [value, second[index]]), [0, 1]), 1 - (19 * 4) / (14 * 6));
});

test('three ordered categories: neighbouring disagreements count less', () => {
  // pairs (1,1), (2,3), (3,3), (1,2): totals n1 = 3, n2 = 2, n3 = 3 of 8 ratings
  const rated = [['low', 'low'], ['mid', 'high'], ['high', 'high'], ['low', 'mid']];
  const categories = ['low', 'mid', 'high'];
  // nominal: 2 mismatched pairs; 1 - 7 * 2 / (3*2 + 2*3 + 3*3) = 1 - 14/21
  close(agreement.alpha(rated, categories, 'nominal'), 1 - 14 / 21);
  // ordinal distances: low-mid (3 + 2 - 2.5)^2 = 6.25, mid-high 6.25, low-high (8 - 3)^2 = 25
  // 1 - 7 * (6.25 + 6.25) / (6 * 6.25 + 6 * 6.25 + 9 * 25) = 1 - 87.5 / 300
  close(agreement.alpha(rated, categories, 'ordinal'), 1 - 87.5 / 300);
});

test('one dominant category: kappa collapses, AC1 does not', () => {
  // 100 items: 96 yes/yes, 2 yes/no, 2 no/yes. Agreement 0.96.
  const rated = pairs(['yes', 'yes', 96], ['yes', 'no', 2], ['no', 'yes', 2]);
  const categories = ['yes', 'no'];
  // kappa: both use 'yes' 98 times: chance 0.98^2 + 0.02^2 = 0.9608; (0.96 - 0.9608) / 0.0392 = -0.0204
  close(agreement.kappa(rated, categories), (0.96 - 0.9608) / 0.0392);
  // AC1: chance 2 * 0.98 * 0.02 = 0.0392; (0.96 - 0.0392) / 0.9608 = 0.9584
  close(agreement.ac1(rated, categories), (0.96 - 0.0392) / 0.9608);
});

test('missing ratings are left out and counted; undefined cases return null', () => {
  const categories = ['a', 'b'];
  const rated = [['a', 'a'], ['a', null], [null, 'b'], ['b', 'b'], ['a', 'unknown value']];
  const summary = agreement.summary(rated, categories);
  assert.equal(summary.items, 5);
  assert.equal(summary.rated, 2);
  assert.equal(summary.missing, 3);
  close(summary.share, 1);
  close(summary.alpha, 1);
  // everybody uses one category: chance agreement is certain, kappa and alpha are not defined
  assert.equal(agreement.kappa([['a', 'a'], ['a', 'a']], categories), null);
  assert.equal(agreement.alpha([['a', 'a'], ['a', 'a']], categories), null);
  assert.equal(agreement.share([], categories), null);
});

test('the resampling interval is reproducible and contains the estimate', () => {
  const rated = pairs(['yes', 'yes', 20], ['yes', 'no', 5], ['no', 'yes', 10], ['no', 'no', 15]);
  const categories = ['yes', 'no'];
  const statistic = (sample, list) => agreement.alpha(sample, list);
  const first = agreement.interval(rated, categories, statistic);
  const second = agreement.interval(rated, categories, statistic);
  assert.deepEqual(first, second);
  assert.ok(first[0] < 0.4 && first[1] > 0.4);
  assert.ok(first[0] > -0.2 && first[1] < 0.9);
  assert.notDeepEqual(first, agreement.interval(rated, categories, statistic, { seed: 7 }));
});
