/*
 * Agreement between two sets of ratings of the same items. No dependencies; used by the review mode.
 *
 * A rating is a category id, or null where a reviewer gave none. Items that lack one of the two
 * ratings are left out and counted, never filled in.
 *
 *   share      the share of items rated alike. Easy to read, but high by chance alone when one
 *              category dominates.
 *   kappa      Cohen's kappa: agreement beyond what the two reviewers' own category frequencies
 *              would produce by chance. Not defined when both use a single category.
 *   ac1        Gwet's AC1: the same idea with a chance term that stays stable when one category
 *              dominates, where kappa can come out near zero despite high agreement.
 *   alpha      Krippendorff's alpha. For ordered categories ('ordinal') a disagreement between
 *              neighbouring categories counts less than one between distant categories.
 *
 * With few items all of these are uncertain. interval() gives a percentile interval from
 * resampling the items; it is reproducible because the random numbers are seeded.
 */

/** Pairs in which both ratings are present and known categories. */
export function complete(pairs, categories) {
  return pairs.filter(([a, b]) => categories.includes(a) && categories.includes(b));
}

/** Cross table: counts[i][j] = items that the first reviewer put in category i and the second in category j. */
export function crossTable(pairs, categories) {
  const counts = categories.map(() => categories.map(() => 0));
  for (const [a, b] of complete(pairs, categories)) counts[categories.indexOf(a)][categories.indexOf(b)] += 1;
  return counts;
}

export function share(pairs, categories) {
  const rated = complete(pairs, categories);
  return rated.length ? rated.filter(([a, b]) => a === b).length / rated.length : null;
}

export function kappa(pairs, categories) {
  const rated = complete(pairs, categories);
  const n = rated.length;
  if (!n) return null;
  const table = crossTable(rated, categories);
  const observed = categories.reduce((sum, _, i) => sum + table[i][i], 0) / n;
  const expected = categories.reduce((sum, _, i) => {
    const row = table[i].reduce((x, y) => x + y, 0) / n;
    const column = table.reduce((x, line) => x + line[i], 0) / n;
    return sum + row * column;
  }, 0);
  return expected === 1 ? null : (observed - expected) / (1 - expected);
}

export function ac1(pairs, categories) {
  const rated = complete(pairs, categories);
  const n = rated.length;
  const q = categories.length;
  if (!n || q < 2) return null;
  const table = crossTable(rated, categories);
  const observed = categories.reduce((sum, _, i) => sum + table[i][i], 0) / n;
  const expected = categories.reduce((sum, _, i) => {
    const row = table[i].reduce((x, y) => x + y, 0) / n;
    const column = table.reduce((x, line) => x + line[i], 0) / n;
    const mean = (row + column) / 2;
    return sum + mean * (1 - mean);
  }, 0) / (q - 1);
  return expected === 1 ? null : (observed - expected) / (1 - expected);
}

/**
 * Krippendorff's alpha for two reviewers. metric 'nominal': every disagreement counts the same.
 * metric 'ordinal': the categories are taken in the order given, and a disagreement counts by how
 * many ratings lie between the two categories.
 */
export function alpha(pairs, categories, metric = 'nominal') {
  const rated = complete(pairs, categories);
  const q = categories.length;
  if (!rated.length) return null;
  const coincidence = categories.map(() => categories.map(() => 0));
  for (const [a, b] of rated) {
    const i = categories.indexOf(a);
    const j = categories.indexOf(b);
    coincidence[i][j] += 1;
    coincidence[j][i] += 1;
  }
  const totals = coincidence.map((row) => row.reduce((x, y) => x + y, 0));
  const n = totals.reduce((x, y) => x + y, 0);
  const distance = (i, j) => {
    if (i === j) return 0;
    if (metric === 'nominal') return 1;
    const [low, high] = i < j ? [i, j] : [j, i];
    let between = 0;
    for (let g = low; g <= high; g += 1) between += totals[g];
    return (between - (totals[low] + totals[high]) / 2) ** 2;
  };
  let observed = 0;
  let expected = 0;
  for (let i = 0; i < q; i += 1) {
    for (let j = i + 1; j < q; j += 1) {
      observed += coincidence[i][j] * distance(i, j);
      expected += totals[i] * totals[j] * distance(i, j);
    }
  }
  return expected === 0 ? null : 1 - ((n - 1) * observed) / expected;
}

/** A small seeded random number generator (mulberry32), so that an interval is the same on every run. */
export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Percentile interval of a statistic from resampling the items with replacement.
 * Returns null when the statistic is undefined in more than a tenth of the resamples.
 */
export function interval(pairs, categories, statistic, { resamples = 2000, seed = 20260101, level = 0.95 } = {}) {
  const rated = complete(pairs, categories);
  if (rated.length < 2) return null;
  const random = seeded(seed);
  const values = [];
  for (let r = 0; r < resamples; r += 1) {
    const sample = rated.map(() => rated[Math.floor(random() * rated.length)]);
    const value = statistic(sample, categories);
    if (value !== null && Number.isFinite(value)) values.push(value);
  }
  if (values.length < resamples * 0.9) return null;
  values.sort((x, y) => x - y);
  const at = (p) => values[Math.min(values.length - 1, Math.max(0, Math.round(p * (values.length - 1))))];
  return [at((1 - level) / 2), at(1 - (1 - level) / 2)];
}

/** Everything the comparison of two reviewers shows for one property. */
export function summary(pairs, categories, metric = 'nominal') {
  const rated = complete(pairs, categories);
  const statistic = (sample, list) => alpha(sample, list, metric);
  return {
    items: pairs.length,
    rated: rated.length,
    missing: pairs.length - rated.length,
    share: share(rated, categories),
    kappa: kappa(rated, categories),
    ac1: ac1(rated, categories),
    alpha: alpha(rated, categories, metric),
    alphaInterval: interval(rated, categories, statistic),
    metric,
    table: crossTable(rated, categories),
    // how the ratings spread over the categories: with one dominant category, chance-corrected measures are unstable
    largestCategoryShare: rated.length ? Math.max(...categories.map((category) => rated.flat().filter((value) => value === category).length)) / (2 * rated.length) : null,
  };
}
