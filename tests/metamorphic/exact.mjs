/*
 * Second implementations for the tests, written from the definitions and sharing no code with the page.
 * Everything here computes with whole numbers (BigInt) or from first principles.
 */

export const choose = (n, k) => {
  let value = 1n;
  for (let i = 0n; i < BigInt(k); i += 1n) value = (value * (BigInt(n) - i)) / (i + 1n);
  return value;
};

/**
 * Kendall's statistic for a yes-or-no outcome against groups with scores: the number of ways to
 * let `events` of the units have the outcome, by the sum of the scores of those units.
 * rates: [{ populations, score }]. Returns Map(score sum -> number of ways), exact.
 */
export function scoreDistribution(rates, events) {
  let states = new Map([['0|0', 1n]]);                       // 'placed|score' -> ways
  for (const rate of rates) {
    const next = new Map();
    for (const [key, ways] of states) {
      const [placed, score] = key.split('|').map(Number);
      for (let count = 0; count <= Math.min(rate.populations, events - placed); count += 1) {
        const to = `${placed + count}|${score + count * rate.score}`;
        next.set(to, (next.get(to) ?? 0n) + ways * choose(rate.populations, count));
      }
    }
    states = next;
  }
  const byScore = new Map();
  for (const [key, ways] of states) {
    const [placed, score] = key.split('|').map(Number);
    if (placed === events) byScore.set(score, (byScore.get(score) ?? 0n) + ways);
  }
  return byScore;
}

/** The share of all ways whose score sum is at least `units` in size, as [numerator, denominator]. */
export function twoSidedTail(distribution, units) {
  let tail = 0n;
  let total = 0n;
  for (const [score, ways] of distribution) { total += ways; if (Math.abs(score) >= units) tail += ways; }
  return [tail, total];
}

const gcd = (a, b) => (b === 0n ? a : gcd(b, a % b));
export const reduced = ([n, d]) => { const g = gcd(n, d); return `${n / g}/${d / g}`; };

/** The scores of groups ordered by a number: units in groups with a higher number minus units in groups with a lower one. */
export function concordanceScores(groups) {
  return groups.map((group) => groups.filter((other) => other.value > group.value).reduce((sum, other) => sum + other.populations, 0)
    - groups.filter((other) => other.value < group.value).reduce((sum, other) => sum + other.populations, 0));
}

/** A fraction written as text ('7/4') as a number. */
export const numberOf = (text) => { const [n, d = '1'] = String(text).split('/'); return Number(n) / Number(d); };

/**
 * The weights at which the cheapest rule changes, from the four counts of each rule. Cost at weight w:
 * w * missed + (1 - w) * falseAlarm. Returns [{ upTo: 'a/b', best }], with exact fractions.
 */
export function costThresholds(strategies) {
  const names = Object.keys(strategies);
  const frac = (n, d) => { const sign = d < 0n ? -1n : 1n; const g = gcd(n < 0n ? -n : n, d < 0n ? -d : d) || 1n; return [(sign * n) / g, (sign * d) / g]; };
  const less = (a, b) => a[0] * b[1] < b[0] * a[1];
  const same = (a, b) => a[0] * b[1] === b[0] * a[1];
  const points = [[0n, 1n], [1n, 1n]];
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      const a = strategies[names[i]];
      const b = strategies[names[j]];
      const slopeA = BigInt(a.missed - a.falseAlarm);
      const slopeB = BigInt(b.missed - b.falseAlarm);
      if (slopeA === slopeB) continue;
      const point = frac(BigInt(b.falseAlarm - a.falseAlarm), slopeA - slopeB);
      if (!less(point, [0n, 1n]) && !less([1n, 1n], point) && !points.some((other) => same(other, point))) points.push(point);
    }
  }
  points.sort((a, b) => (less(a, b) ? -1 : 1));
  const costAt = (cells, w) => [w[0] * BigInt(cells.missed) + (w[1] - w[0]) * BigInt(cells.falseAlarm), w[1]];     // as a fraction over w's denominator
  const steps = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const middle = frac(points[i][0] * points[i + 1][1] + points[i + 1][0] * points[i][1], 2n * points[i][1] * points[i + 1][1]);
    let winner = names[0];
    for (const name of names) if (less(costAt(strategies[name], middle), costAt(strategies[winner], middle))) winner = name;
    const upTo = points[i + 1][1] === 1n ? String(points[i + 1][0]) : `${points[i + 1][0]}/${points[i + 1][1]}`;
    if (steps.length && steps[steps.length - 1].best === winner) steps[steps.length - 1].upTo = upTo;
    else steps.push({ upTo, best: winner });
  }
  return steps;
}

/** Ordinary least squares by the normal equations: coefficients (intercept first) and residuals. For small technical test data. */
export function leastSquares(rows, y) {
  const X = rows.map((row) => [1, ...row]);
  const k = X[0].length;
  const A = Array.from({ length: k }, (_, i) => Array.from({ length: k + 1 }, (_, j) => (j < k ? X.reduce((sum, row) => sum + row[i] * row[j], 0) : X.reduce((sum, row, at) => sum + row[i] * y[at], 0))));
  for (let column = 0; column < k; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < k; row += 1) if (Math.abs(A[row][column]) > Math.abs(A[pivot][column])) pivot = row;
    [A[column], A[pivot]] = [A[pivot], A[column]];
    for (let row = 0; row < k; row += 1) {
      if (row === column) continue;
      const factor = A[row][column] / A[column][column];
      for (let j = column; j <= k; j += 1) A[row][j] -= factor * A[column][j];
    }
  }
  const coefficients = A.map((row, i) => row[k] / row[i]);
  const residuals = X.map((row, at) => y[at] - row.reduce((sum, value, i) => sum + value * coefficients[i], 0));
  return { coefficients, residuals };
}
