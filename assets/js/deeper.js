/*
 * Optional deep-dives. This module is loaded only when one of them is opened.
 *
 *   kendall     Laboratory experiment: twelve extinctions over eleven rates. Which spreads print as
 *               a rank correlation of 0.28, and which p-values go with them?
 *   ranking     Rock pools: which of two pools has the higher 'absolute invasion rate' depends on
 *               the constant that is added before the logarithm is taken.
 *   biomass     Rock pools: final cover against final dry mass, with and without the pool that the
 *               archived script removes.
 *   additivity  Rock pools: pools with hydrilla on day 42 by fragments and number of introductions,
 *               against what 'the two effects add up' would look like.
 *   survival    Laboratory experiment: the share alive day by day and the mean time alive up to a
 *               chosen day, with bounds where the published numbers leave a value open.
 *   figure3     Rock pools: how many of the final populations sat in pools that held hydrilla before
 *               the flood, as far as the article's figure decides it, and in the archive.
 *   chances     Rock pools: the share of occupied pools against 'every fragment has the same,
 *               independent chance', and against 'one chance per event'.
 *   ranks       Rock pools: the reported Mann-Whitney statistic split into 'more occupied pools'
 *               and 'more cover among occupied pools'.
 *
 * Numbers that do not follow from what the reader sets come from data/deeper.json, which a build
 * step copies from the stored outputs of the analysis scripts (analysis/). Every block carries a
 * tag that says what kind of statement it makes: reported in the paper, our recalculation, a
 * mathematical identity, or a hypothetical example.
 */

import { h, s, replace, hidden, scrollBox } from './dom.js';
import { db, repoFileUrl } from './store.js';
import { choiceGroup, facts, formatNumber } from './parts.js';
import { dotArray } from './charts.js';

const tag = (data, id) => h('span', { class: `kind kind-${id}` }, data.kinds.find((entry) => entry.id === id).label);
const tagged = (data, id, ...children) => h('p', { class: 'deep-tagged' }, tag(data, id), ' ', children);

/** A small number as a decimal with two significant digits: 0.00037, never 3.7e-4. */
export function decimal(value, significant = 2) {
  if (!Number.isFinite(value)) return '';
  if (value === 0) return '0';
  const digits = Math.max(0, significant - 1 - Math.floor(Math.log10(Math.abs(value))));
  return value.toFixed(Math.min(digits, 14)).replace('-', '−');
}

const count = (value) => value.toLocaleString('en-GB');
const signed = (value, digits = 3) => `${value > 0 ? '+' : ''}${formatNumber(value, digits)}`;
const sources = (data, block) => h('p', { class: 'small deep-source' }, 'Every step, with the numbers: ',
  h('a', { href: repoFileUrl(block.source) }, block.source.split('/').pop()), ' (stored output) and ',
  h('a', { href: repoFileUrl(block.script) }, block.script.split('/').pop()), ' (script).');

// ---------------------------------------------------------------------------
// 1. Kendall's tau for the laboratory experiment
// ---------------------------------------------------------------------------

/** The test statistic S for a spread of the extinctions over the rates (lowest rate first). */
export function kendallStatistic(block, extinct) {
  return block.step * extinct.reduce((sum, value, index) => sum + value * block.rates[index].score, 0);
}

/** A spread as a row of small columns: one square per population that died out, lowest rate on the left. */
function spreadStrip(block, extinct) {
  const cell = 6;
  const gap = 1;
  const tallest = 7;
  const width = block.rates.length * (cell + 3) - 3;
  const height = tallest * (cell + gap) + 2;
  const marks = [s('line', { x1: 0, x2: width, y1: height - 0.5, y2: height - 0.5, class: 'spread-axis' })];
  extinct.forEach((value, index) => {
    for (let i = 0; i < Math.min(value, tallest); i += 1) {
      marks.push(s('rect', { x: index * (cell + 3), y: height - 2 - (i + 1) * (cell + gap) + gap, width: cell, height: cell, class: 'spread-mark' }));
    }
  });
  return s('svg', { class: 'spread', viewBox: `0 0 ${width} ${height}`, width, height, 'aria-hidden': 'true', focusable: 'false' }, marks);
}

export function kendall(data) {
  const block = data.kendall;
  const root = Math.sqrt(block.denominatorSquared);
  let extinct = [...block.examples[0].extinct];
  let preset = 0;

  const out = h('div', { class: 'deep-out', id: 'kendall-out', 'aria-live': 'polite' });
  const dotCells = block.rates.map(() => h('td', { class: 'kendall-dots' }));
  const inputs = block.rates.map((rate, index) => h('input', {
    type: 'number', class: 'kendall-input', id: `kendall-${index}`, min: 0, max: rate.populations, step: 1, value: extinct[index], inputmode: 'numeric',
    'aria-label': `Populations that died out at ${rate.rate} per day, of ${rate.populations}`,
    oninput: (event) => {
      const wanted = Math.round(Number(event.target.value));
      extinct[index] = Math.max(0, Math.min(rate.populations, Number.isFinite(wanted) ? wanted : 0));
      preset = -1;
      update();
    },
    onchange: (event) => { event.target.value = extinct[index]; },   // show the value that is used, if what was typed was out of range
  }));
  const presets = block.examples.map((example, index) => h('button', {
    type: 'button', class: 'kendall-preset', 'aria-pressed': 'false', dataset: { preset: index },
    onclick: () => {
      extinct = [...example.extinct];
      preset = index;
      inputs.forEach((input, at) => { input.value = extinct[at]; });
      update();
    },
  }, spreadStrip(block, example.extinct), h('span', { class: 'kendall-preset-label' }, example.label),
  hidden(`: ${example.extinct.join(', ')} died out, from the lowest rate to the highest`)));

  function update() {
    const placed = extinct.reduce((sum, value) => sum + value, 0);
    block.rates.forEach((rate, index) => replace(dotCells[index], dotArray(extinct[index], rate.populations, { perRow: 7, size: 7, gap: 2 })));
    presets.forEach((button, index) => button.setAttribute('aria-pressed', String(index === preset)));
    if (placed !== block.extinct) {
      out.dataset.state = 'incomplete';
      delete out.dataset.statistic;
      replace(out, h('p', { class: 'deep-verdict' }, `${placed} populations are marked as died out; in the experiment it was ${block.extinct}. `,
        placed < block.extinct ? `Mark ${block.extinct - placed} more to see the coefficient.` : `Take ${placed - block.extinct} away to see the coefficient.`));
      return;
    }
    const statistic = kendallStatistic(block, extinct);
    const tau = statistic / root;
    const twoSided = block.twoSidedTailByUnits[Math.abs(statistic) / block.step];
    const fits = tau.toFixed(2) === block.published.tau;
    const below = twoSided < Number(block.published.pBound);
    out.dataset.state = fits ? 'fits' : 'differs';
    out.dataset.statistic = String(statistic);
    replace(out, facts([
      ['Kendall’s τ-b', [h('strong', { id: 'kendall-tau' }, tau.toFixed(3).replace('-', '−')),
        fits ? `, printed with two decimals: ${block.published.tau}, as in the article. This is one of ${count(block.compatibleSpreads)} spreads that do so.`
          : `, printed with two decimals: ${tau.toFixed(2).replace('-', '−')}. The article reports ${block.published.tau}, so this spread cannot be the one of the experiment.`]],
      ['Exact two-sided p', [h('strong', { id: 'kendall-p' }, decimal(twoSided)),
        below ? `: below the bound that the article prints (p < ${block.published.pBound}).` : `: not below the bound that the article prints (p < ${block.published.pBound}).`]],
    ], 'facts deep-facts'));
  }
  update();

  const range = (low, high) => `${decimal(low)} to ${decimal(high)}`;
  const tauB = block.variants[0];
  const large = block.largeSample;
  const variantRow = (variant) => {
    const reaches = variant.S.length > 0;
    return h('tr', {},
      h('th', { scope: 'row' }, variant.coefficient.replace(/tau/g, 'τ')),
      h('td', {}, reaches ? 'yes' : `no: at most ${variant.largestPossible.toFixed(2)}`),
      h('td', { class: 'num' }, reaches ? (variant.pTwoSidedMin === variant.pTwoSidedMax ? decimal(variant.pTwoSidedMin) : range(variant.pTwoSidedMin, variant.pTwoSidedMax)) : 'not applicable'),
      h('td', {}, reaches ? (variant.pTwoSidedMax < Number(block.published.pBound) ? 'yes' : 'no') : 'not applicable'));
  };
  const blockSplits = Object.values(block.blocks.belowBound);

  return h('div', { class: 'deep kendall', id: 'deep-kendall-body' },
    tagged(data, 'published', `The article reports Kendall’s τ = ${block.published.tau} with p < ${block.published.pBound} for the rate of arrival and persistence, and p = ${block.published.logisticP} for a logistic regression. `,
      'It does not report how the twelve extinctions were spread over the rates, nor which coefficient and test were used.'),
    tagged(data, 'identity', `The design fixes how many of the ${block.populations} populations had each of the eleven rates, and ${block.extinct} died out. `,
      `That leaves ${count(block.allSpreads)} ways to spread the extinctions. ${count(block.compatibleSpreads)} of them give a coefficient that prints as ${block.published.tau}. Four of these are shown; they look quite different.`),
    h('div', { class: 'kendall-presets', role: 'group', 'aria-label': 'Four spreads that print as the published coefficient' }, presets),
    h('p', { class: 'small' }, 'Choose one, or change the numbers yourself. A filled mark is a population that died out.'),
    scrollBox(h('table', { class: 'plain-table kendall-table', id: 'kendall-table' },
      h('caption', { class: 'visually-hidden' }, 'Populations that died out, by rate of arrival'),
      h('tbody', {},
        h('tr', {}, h('th', { scope: 'row' }, 'Animals per day'), block.rates.map((rate) => h('th', { scope: 'col', class: 'num' }, rate.rate))),
        h('tr', {}, h('th', { scope: 'row' }, 'Populations'), block.rates.map((rate) => h('td', { class: 'num' }, String(rate.populations)))),
        h('tr', {}, h('th', { scope: 'row' }, 'Died out'), block.rates.map((rate, index) => h('td', { class: 'num' }, inputs[index]))),
        h('tr', { 'aria-hidden': 'true' }, h('th', { scope: 'row' }), dotCells)))),
    out,
    h('h4', { class: 'deep-h' }, 'What the published pair of numbers allows'),
    tagged(data, 'recomputed', `For the ${count(block.compatibleSpreads)} spreads that print as ${block.published.tau}, the exact two-sided p lies between ${decimal(tauB.pTwoSidedMin)} and ${decimal(tauB.pTwoSidedMax)}: `,
      `clearly below 0.001, not below ${block.published.pBound}. The usual large-sample test gives ${range(large[large.length - 1].tiesCorrected, large[0].tiesCorrected)}. `,
      `A τ-b of at least ${block.neededForBound.twoSided.tauB.toFixed(2)} would be needed for a two-sided p below ${block.published.pBound} (${block.neededForBound.oneSided.tauB.toFixed(2)} for a one-sided p).`),
    scrollBox(h('table', { class: 'plain-table kendall-variants', id: 'kendall-variants' },
      h('caption', {}, 'Other coefficients and tests that the two printed numbers could stand for'),
      h('thead', {}, h('tr', {}, ['Coefficient or test', `Can it print as ${block.published.tau}?`, 'Two-sided p', `Below ${block.published.pBound}?`].map((label, index) => h('th', { scope: 'col', class: index === 2 ? 'num' : null }, label)))),
      h('tbody', {},
        block.variants.map(variantRow),
        h('tr', {}, h('th', { scope: 'row' }, 'τ-b with a standard error that ignores ties'), h('td', {}, 'yes'),
          h('td', { class: 'num' }, range(large[large.length - 1].ignoringTies, large[0].ignoringTies)), h('td', {}, 'yes')),
        h('tr', {}, h('th', { scope: 'row' }, 'τ-b, shuffled within blocks'), h('td', {}, 'yes'),
          h('td', { class: 'num' }, 'depends on the blocks: see below'), h('td', {}, 'for some block patterns'))))),
    tagged(data, 'recomputed', `The article describes a blocked arrangement without details. Assumed here: ${block.blocks.assumption}. A test that shuffles outcomes only within blocks then depends on how the twelve extinctions fell into the blocks, which is not published. `,
      `With four each in three blocks (${block.blocks.reference.split.join(', ')}) and the largest coefficient that prints as ${block.published.tau}, the two-sided p is ${decimal(block.blocks.reference.pTwoSided)}. `,
      `Depending on the coefficient, ${Math.min(...blockSplits.map((entry) => entry.splits))} to ${Math.max(...blockSplits.map((entry) => entry.splits))} of the possible block patterns stay below ${block.published.pBound}; if extinctions fell into blocks by chance, such patterns together have a probability of ${decimal(Math.min(...blockSplits.map((entry) => entry.chance)) * 100, 1)}% to ${decimal(Math.max(...blockSplits.map((entry) => entry.chance)) * 100, 1)}%. `,
      `The ${block.blocks.likelySplits.splits} most likely patterns (together ${Math.floor(block.blocks.likelySplits.chance * 100)}%) give ${range(block.blocks.likelySplits.pMin, block.blocks.likelySplits.pMax)}.`),
    h('p', { class: 'small' }, h('strong', {}, 'Limit. '), 'Which coefficient and test the authors used cannot be told from the article, and how the extinctions were spread over rates and blocks is not published. ',
      'No error is shown. In every reading the association is positive and can be told from zero; what stays open is whether the printed bound holds for the coefficient as most readers would compute it.'),
    sources(data, block));
}

// ---------------------------------------------------------------------------
// 2. What the invasion rate ranks
// ---------------------------------------------------------------------------

/** The rate of the article for one interval: the change of log(cover + constant) per day. */
export function rate(start, end, constant, days = 14) {
  return (Math.log(end + constant) - Math.log(start + constant)) / days;
}

/** The constant at which two pools have the same rate, or null if there is none above zero. */
export function turningConstant(a, b) {
  const denominator = (a[1] - a[0]) - (b[1] - b[0]);
  if (Math.abs(denominator) < 1e-12) return null;
  const value = (a[0] * b[1] - b[0] * a[1]) / denominator;
  return value > 0 && Number.isFinite(value) ? value : null;
}

const RANK = { width: 380, height: 190, left: 46, right: 26, top: 14, bottom: 34, from: -2, to: 3 };

/** The two rates as curves over the constant (logarithmic axis), with the chosen constant and the turning point marked. */
function rateCurves(a, b, constant, scale) {
  const x = (value) => RANK.left + ((Math.log10(value) - RANK.from) / (RANK.to - RANK.from)) * (RANK.width - RANK.left - RANK.right);
  const grid = [];
  for (let exponent = RANK.from; exponent <= RANK.to + 1e-9; exponent += 0.05) grid.push(10 ** exponent);
  const of = (pool) => grid.map((value) => rate(pool[0] * scale, pool[1] * scale, value));
  const curves = [of(a), of(b)];
  const lowest = Math.min(0, ...curves.flat());
  const highest = Math.max(0, ...curves.flat()) || 1e-9;
  const y = (value) => RANK.top + (1 - (value - lowest) / (highest - lowest || 1)) * (RANK.height - RANK.top - RANK.bottom);
  const path = (values) => values.map((value, index) => `${index ? 'L' : 'M'}${x(grid[index]).toFixed(1)} ${y(value).toFixed(1)}`).join('');
  const turn = turningConstant([a[0] * scale, a[1] * scale], [b[0] * scale, b[1] * scale]);
  const inRange = (value) => value >= 10 ** RANK.from && value <= 10 ** RANK.to;
  const parts = [
    s('line', { x1: RANK.left, x2: RANK.width - RANK.right, y1: y(0), y2: y(0), class: 'rank-axis' }),
    [-2, -1, 0, 1, 2, 3].map((exponent) => [
      s('line', { x1: x(10 ** exponent), x2: x(10 ** exponent), y1: RANK.height - RANK.bottom, y2: RANK.height - RANK.bottom + 4, class: 'rank-axis' }),
      s('text', { x: x(10 ** exponent), y: RANK.height - RANK.bottom + 16, class: 'rank-tick', 'text-anchor': 'middle' }, String(10 ** exponent))]),
    s('text', { x: (RANK.left + RANK.width - RANK.right) / 2, y: RANK.height - 3, class: 'rank-tick', 'text-anchor': 'middle' }, 'constant added before the logarithm'),
    s('text', { x: 4, y: RANK.top + 4, class: 'rank-tick' }, 'rate'),
    s('path', { d: path(curves[0]), class: 'rank-line rank-a' }),
    s('path', { d: path(curves[1]), class: 'rank-line rank-b' }),
    s('text', { x: RANK.width - RANK.right + 4, y: y(curves[0][grid.length - 1]) + (curves[0][grid.length - 1] >= curves[1][grid.length - 1] ? -3 : 11), class: 'rank-label' }, 'A'),
    s('text', { x: RANK.width - RANK.right + 4, y: y(curves[1][grid.length - 1]) + (curves[1][grid.length - 1] > curves[0][grid.length - 1] ? -3 : 11), class: 'rank-label' }, 'B'),
  ];
  if (inRange(constant)) {
    parts.push(s('line', { x1: x(constant), x2: x(constant), y1: RANK.top, y2: RANK.height - RANK.bottom, class: 'rank-now' }),
      s('circle', { cx: x(constant), cy: y(rate(a[0] * scale, a[1] * scale, constant)), r: 4, class: 'rank-dot rank-a' }),
      s('rect', { x: x(constant) - 3.5, y: y(rate(b[0] * scale, b[1] * scale, constant)) - 3.5, width: 7, height: 7, class: 'rank-dot rank-b' }));
  }
  if (turn !== null && inRange(turn)) {
    parts.push(s('circle', { cx: x(turn), cy: y(rate(a[0] * scale, a[1] * scale, turn)), r: 6, class: 'rank-turn' }));
  }
  return s('svg', { class: 'rank-chart', viewBox: `0 0 ${RANK.width} ${RANK.height}`, role: 'img',
    'aria-label': `The rates of pool A (solid line) and pool B (dashed line) for constants from 0.01 to 1000. ${turn === null ? 'The lines do not cross.' : `The lines cross at a constant of ${formatNumber(turn, 3)}.`}` }, parts);
}

export function ranking(data) {
  const block = data.ranking;
  const current = { a: [...block.example.a], b: [...block.example.b], constant: 1, unit: 'percent' };
  const out = h('div', { class: 'deep-out', id: 'ranking-out', 'aria-live': 'polite' });
  const chart = h('div', { class: 'rank-area' });

  const number = (id, label, get, set, { min = 0, max = 100, step = 0.5 } = {}) => h('label', { class: 'rank-field', for: id }, h('span', {}, label),
    h('input', { type: 'number', id, min, max, step, value: get(), inputmode: 'decimal',
      oninput: (event) => {
        const wanted = Number(event.target.value);
        if (event.target.value !== '' && Number.isFinite(wanted) && wanted >= min && wanted <= max) { set(wanted); update(); }
      },
      onchange: (event) => { event.target.value = get(); } }));

  const constantInput = number('rank-c', 'Constant', () => current.constant, (value) => { current.constant = value; }, { min: 0.01, max: 1000, step: 'any' });

  function update() {
    // the unit: cover as a share divides every cover by 100; 'scaled' divides the constant as well
    const scale = current.unit === 'percent' ? 1 : 0.01;
    const constant = current.unit === 'shareScaled' ? current.constant * 0.01 : current.constant;
    const pools = [current.a, current.b].map((pool) => ({ change: pool[1] - pool[0], rate: rate(pool[0] * scale, pool[1] * scale, constant) }));
    const order = (x, y) => (Math.abs(x - y) < 1e-12 ? 0 : x > y ? 1 : -1);
    const byChange = order(pools[0].change, pools[1].change);
    const byRate = order(pools[0].rate, pools[1].rate);
    const word = (value) => (value === 0 ? 'neither' : value > 0 ? 'A' : 'B');
    const turn = turningConstant(current.a.map((value) => value * scale), current.b.map((value) => value * scale));
    // the turning constant in the unit in which the reader enters the constant
    const turnEntered = turn === null ? null : current.unit === 'shareScaled' ? turn * 100 : turn;
    out.dataset.byChange = word(byChange);
    out.dataset.byRate = word(byRate);
    out.dataset.turn = turnEntered === null ? 'none' : String(Number(turnEntered.toPrecision(6)));
    replace(chart, rateCurves(current.a, current.b, constant, scale));
    replace(out,
      scrollBox(h('table', { class: 'plain-table is-narrow', id: 'ranking-table' },
        h('caption', { class: 'visually-hidden' }, 'The two pools: change in percentage points and rate'),
        h('thead', {}, h('tr', {}, ['Pool', 'Start', 'End', 'Change in points', 'Rate per day'].map((label, index) => h('th', { scope: 'col', class: index ? 'num' : null }, label)))),
        h('tbody', {}, ['A', 'B'].map((name, index) => h('tr', {},
          h('th', { scope: 'row' }, name),
          h('td', { class: 'num' }, `${formatNumber(current[name.toLowerCase()][0], 4)}%`),
          h('td', { class: 'num' }, `${formatNumber(current[name.toLowerCase()][1], 4)}%`),
          h('td', { class: 'num' }, signed(pools[index].change, 4), byChange !== 0 && word(byChange) === name ? h('span', { class: 'best-tag' }, ' larger') : null),
          h('td', { class: 'num' }, pools[index].rate.toFixed(4).replace('-', '−'), byRate !== 0 && word(byRate) === name ? h('span', { class: 'best-tag' }, ' higher') : null)))))),
      h('p', { class: 'deep-verdict', id: 'ranking-verdict' },
        byChange === 0 || byRate === 0
          ? 'One of the two measures ties the pools, so there is no ranking to compare.'
          : byChange === byRate
            ? `Both measures rank pool ${word(byRate)} higher.`
            : `The measures disagree: the change in percentage points is larger for pool ${word(byChange)}, the rate is higher for pool ${word(byRate)}.`,
        turnEntered === null
          ? ' For these four values there is no constant above zero at which the two rates are equal: the ranking by the rate is the same for every constant.'
          : ` The two rates are equal at a constant of ${formatNumber(turnEntered, 4)}; below it one pool is ahead, above it the other.`),
      current.unit === 'share'
        ? h('p', { class: 'small' }, 'Cover as a share with an unchanged constant is the same as cover in per cent with a constant 100 times as large: a change of unit that changes the ranking.')
        : current.unit === 'shareScaled'
          ? h('p', { class: 'small' }, 'With the constant divided by 100 as well, every rate is exactly what it was in per cent. A measure of this kind keeps its meaning under a change of unit only if the constant is converted with it.')
          : null);
  }

  const presets = ['0.01', '0.1', '1', '5', '10', '100'].map((value) => h('button', { type: 'button', class: 'button', dataset: { constant: value },
    onclick: () => { current.constant = Number(value); constantInput.querySelector('input').value = value; update(); } }, value, value === '1' ? hidden(' (the constant of the article)') : null));
  update();

  const pairs = block.pairs;
  const same = pairs.bothRising + pairs.bothFalling;
  return h('div', { class: 'deep ranking', id: 'deep-ranking-body' },
    tagged(data, 'identity', 'The article’s absolute invasion rate is the change per day of the logarithm of cover plus one. On such a scale the same rise in percentage points counts for more the lower the starting cover, ',
      'and how much more depends on the constant: with a small constant the rate is close to the relative change, with a large one to the absolute change.'),
    tagged(data, 'hypothetical', `Two pools over ${block.intervalDays} days. ${block.example.note} Change the values and the constant.`),
    h('div', { class: 'rank-grid' },
      h('div', { class: 'rank-controls' },
        h('fieldset', { class: 'rank-pool' }, h('legend', {}, 'Pool A, cover in %'),
          number('rank-a0', 'Start', () => current.a[0], (value) => { current.a[0] = value; }), number('rank-a1', 'End', () => current.a[1], (value) => { current.a[1] = value; })),
        h('fieldset', { class: 'rank-pool' }, h('legend', {}, 'Pool B, cover in %'),
          number('rank-b0', 'Start', () => current.b[0], (value) => { current.b[0] = value; }), number('rank-b1', 'End', () => current.b[1], (value) => { current.b[1] = value; })),
        h('div', { class: 'rank-constant' }, constantInput, h('span', { class: 'presets', role: 'group', 'aria-label': 'Set the constant' }, presets)),
        choiceGroup({ name: 'rank-unit', label: 'Cover enters the formula as', current: current.unit, stacked: true,
          options: [{ id: 'percent', label: 'per cent (0 to 100), as in the article' }, { id: 'share', label: 'a share (0 to 1), constant unchanged' }, { id: 'shareScaled', label: 'a share (0 to 1), constant divided by 100 as well' }],
          onPick: (id) => { current.unit = id; update(); } })),
      h('div', {}, chart,
        h('ul', { class: 'legend' }, h('li', {}, h('span', { class: 'rank-key rank-key-a', 'aria-hidden': 'true' }), ' pool A'), h('li', {}, h('span', { class: 'rank-key rank-key-b', 'aria-hidden': 'true' }), ' pool B'),
          h('li', {}, h('span', { class: 'rank-key rank-key-now', 'aria-hidden': 'true' }), ' the constant you set'), h('li', {}, h('span', { class: 'rank-key rank-key-turn', 'aria-hidden': 'true' }), ' equal rates')))),
    out,
    h('h4', { class: 'deep-h' }, 'How often this happens in the rock pools'),
    tagged(data, 'recomputed', `In the authors’ archive, cover moved the same way in ${count(same)} pairs of pool-intervals (${count(pairs.bothRising)} both rising, ${count(pairs.bothFalling)} both falling). `,
      `The rate with the article’s constant of one ranks ${count(pairs.reversed)} of them (${Math.round((pairs.reversed / same) * 100)}%) differently from the change in percentage points: `,
      `${count(pairs.reversedRising)} of the rising pairs and ${count(pairs.reversedFalling)} of the falling ones.`),
    scrollBox(h('table', { class: 'plain-table is-narrow', id: 'ranking-constants' },
      h('caption', {}, 'The same data under other constants'),
      h('thead', {}, h('tr', {}, ['Constant', `Pairs ranked differently (of ${count(same)})`, 'p of the number of introductions: model coefficient', 'p: average effect'].map((label, index) => h('th', { scope: 'col', class: index ? 'num' : null }, label)))),
      h('tbody', {}, block.model.map((row) => {
        const reversed = block.reversedByConstant.find((entry) => entry.constant === row.constant);
        return h('tr', { class: row.constant === '1' ? 'is-best' : null },
          h('th', { scope: 'row' }, row.constant, row.constant === '1' ? h('span', { class: 'best-tag' }, ' as in the article') : null),
          h('td', { class: 'num' }, reversed ? count(reversed.reversed) : 'not applicable'),
          h('td', { class: 'num' }, decimal(row.coefficientP)),
          h('td', { class: 'num' }, decimal(row.averageEffectP)));
      })))),
    h('p', { class: 'small' }, h('strong', {}, 'What this means for the result. '), 'The sign of the effect of the number of introductions does not depend on the constant, and its average effect stays distinguishable from zero in every version. ',
      'Whether the model coefficient passes the usual threshold does depend on it. Where cover is small against the constant, the rate follows the absolute change; where cover is large against it, the rate follows the relative change. ‘A higher rate’ therefore means different things for different pools.'),
    sources(data, block));
}

// ---------------------------------------------------------------------------
// 3. Cover and dry mass
// ---------------------------------------------------------------------------

/** Pearson's correlation of two equally long lists. */
export function correlation(x, y) {
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0; let sxx = 0; let syy = 0;
  for (let i = 0; i < x.length; i += 1) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

/** The pools that each of the three sets of the cover figure holds. */
export function biomassSets(figure, removed) {
  const last = figure.surveys.length - 1;
  const points = figure.pools.map((pool) => ({ id: pool.id, cover: pool.cover[last], mass: pool.dryMass })).filter((point) => point.cover !== null && point.mass !== null);
  return {
    all: points,
    archived: points.filter((point) => point.id !== removed),
    occupied: points.filter((point) => point.id !== removed && point.cover > 0),
  };
}

const SCATTER = { width: 380, height: 240, left: 44, right: 14, top: 28, bottom: 36 };

function scatter(points, removed) {
  const nice = (value) => { const step = 10 ** Math.floor(Math.log10(value)); return Math.ceil(value / step) * step; };
  const maxX = nice(Math.max(...points.map((point) => point.cover)));
  const maxY = nice(Math.max(...points.map((point) => point.mass)));
  const x = (value) => SCATTER.left + (value / maxX) * (SCATTER.width - SCATTER.left - SCATTER.right);
  const y = (value) => SCATTER.height - SCATTER.bottom - (value / maxY) * (SCATTER.height - SCATTER.top - SCATTER.bottom);
  const atZero = points.filter((point) => point.cover === 0 && point.mass === 0).length;
  const ticks = (max) => [0, max / 2, max];
  return s('svg', { class: 'scatter', viewBox: `0 0 ${SCATTER.width} ${SCATTER.height}`, role: 'img',
    'aria-label': `Final cover (0 to ${maxX} per cent) against final dry mass (0 to ${maxY} grams) for ${points.length} pools; ${atZero} of them are at zero in both.` },
  s('line', { x1: SCATTER.left, x2: SCATTER.width - SCATTER.right, y1: y(0), y2: y(0), class: 'rank-axis' }),
  s('line', { x1: SCATTER.left, x2: SCATTER.left, y1: SCATTER.top, y2: y(0), class: 'rank-axis' }),
  ticks(maxX).map((value) => s('text', { x: x(value), y: y(0) + 14, class: 'rank-tick', 'text-anchor': 'middle' }, `${formatNumber(value, 3)}%`)),
  ticks(maxY).map((value) => s('text', { x: SCATTER.left - 6, y: y(value) + 4, class: 'rank-tick', 'text-anchor': 'end' }, formatNumber(value, 3))),
  s('text', { x: (SCATTER.left + SCATTER.width - SCATTER.right) / 2, y: SCATTER.height - 4, class: 'rank-tick', 'text-anchor': 'middle' }, 'cover at the last survey'),
  s('text', { x: 4, y: 11, class: 'rank-tick' }, 'dry mass, g'),
  points.filter((point) => point.id !== removed).map((point) => s('circle', { cx: x(point.cover), cy: y(point.mass), r: 3.2, class: 'scatter-dot' })),
  points.filter((point) => point.id === removed).map((point) => [
    s('circle', { cx: x(point.cover), cy: y(point.mass), r: 5, class: 'scatter-dot is-removed' }),
    s('text', { x: x(point.cover) - 9, y: y(point.mass) + 4, class: 'rank-label', 'text-anchor': 'end' }, `pool ${point.id}`)]));
}

export function biomass(data) {
  const block = data.biomass;
  const figure = db.data.figures.armstrongPools;
  const sets = biomassSets(figure, block.removed.pool);
  let which = 'all';
  const out = h('div', { class: 'deep-out', id: 'biomass-out', 'aria-live': 'polite' });
  const LABEL = {
    all: `All ${sets.all.length} pools`,
    archived: `Without pool ${block.removed.pool}, as in the archived script (${sets.archived.length})`,
    occupied: `Only pools with hydrilla at the end, without pool ${block.removed.pool} (${sets.occupied.length})`,
  };
  const stored = { all: block.allPools, archived: block.asArchived, occupied: block.occupied };
  const atZero = (points) => points.filter((point) => point.cover === 0 && point.mass === 0).length;
  const highest = Math.max(...sets.archived.map((point) => point.cover));
  const update = () => {
    const points = sets[which];
    const r = correlation(points.map((point) => point.cover), points.map((point) => point.mass));
    out.dataset.r = r.toFixed(4);
    out.dataset.pools = String(points.length);
    replace(out, scatter(points, block.removed.pool),
      h('p', { class: 'deep-verdict' }, `${points.length} pools`, atZero(points) ? ` (${atZero(points)} of them at zero in both measures)` : '', ': r = ', h('strong', { id: 'biomass-r' }, r.toFixed(2)),
        ` (95% interval ${stored[which].low.toFixed(2)} to ${stored[which].high.toFixed(2)}). `,
        which === 'archived' ? `This is the ${block.reported.r} of the article.` : which === 'all' ? `The article reports ${block.reported.r}.` : 'Here empty pools no longer add to the agreement.'));
  };
  update();
  return h('div', { class: 'deep biomass', id: 'deep-biomass-body' },
    tagged(data, 'published', `The article supports cover as a stand-in for biomass with a correlation of ${block.reported.r} between cover and dry mass at the end of the experiment.`),
    choiceGroup({ name: 'biomass-set', label: 'Pools', current: which, stacked: true, options: Object.entries(LABEL).map(([id, label]) => ({ id, label })), onPick: (id) => { which = id; update(); } }),
    out,
    tagged(data, 'recomputed', `The archived script obtains ${block.reported.r} after removing pool ${block.removed.pool} (${formatNumber(block.removed.cover, 3)}% cover, ${formatNumber(block.removed.dryMass, 3)} g; the next heaviest pool has ${formatNumber(block.removed.nextDryMass, 2)} g). `,
      'Neither the article nor its supplement mentions the removal. ',
      `${block.emptyPools} of the remaining ${block.asArchived.pools} pools are empty in both measures. Among the ${block.occupied.pools} pools with hydrilla, the dry mass per percentage point of cover ranges from ${formatNumber(block.gramsPerPoint.min, 2)} to ${formatNumber(block.gramsPerPoint.max, 2)} g, `,
      `a ${Math.round(block.gramsPerPoint.max / block.gramsPerPoint.min)}-fold range; for a pool of given cover, dry mass is predicted within a factor of about ${formatNumber(block.predictionFactor, 2)} either way.`),
    tagged(data, 'recomputed', `Before the flood, ${block.beforeFlood.aboveCalibrationRange} of the ${block.beforeFlood.positiveValues} cover values above zero were higher than the highest cover among these ${block.asArchived.pools} pools (${formatNumber(highest, 3)}%): there the stand-in is used outside the range in which it was checked.`),
    h('p', {}, h('strong', {}, 'What the correlation cannot show. '), 'It describes how closely cover and dry mass go together across pools at the last survey. It cannot show that a change of cover within a pool is a change of biomass: ',
      'dry mass was weighed once, by harvesting. ',
      h('a', { href: '#view=compare&part=Q&lens=success&model=proxy' }, 'A constructed example'), ' shows cover rising while mass falls.'),
    sources(data, block));
}

// ---------------------------------------------------------------------------
// 4. Do the two effects add up? Day 42
// ---------------------------------------------------------------------------

const ADD = { width: 330, height: 224, left: 40, right: 78, top: 28, bottom: 40 };

/**
 * Two small charts for the model 'additivity'. Left: the share of pools with hydrilla. Right: what
 * the second introduction changed, with 95% intervals. `source` is 'figure' or 'archive'; the count
 * of the other source is drawn hollow, so that the difference between the two is always in view.
 */
export function additivityCharts(data, source) {
  const block = data.additivity;
  const other = source === 'figure' ? 'archive' : 'figure';
  const column = (index) => ADD.left + 26 + index * ((ADD.width - ADD.left - ADD.right - 52) / 2);
  const frame = (y, ticks, format, title) => [
    ticks.map((value) => [
      s('line', { x1: ADD.left, x2: ADD.width - ADD.right, y1: y(value), y2: y(value), class: value === 0 ? 'rank-axis' : 'add-grid' }),
      s('text', { x: ADD.left - 6, y: y(value) + 4, class: 'rank-tick', 'text-anchor': 'end' }, format(value))]),
    block.fragments.map((fragments, index) => s('text', { x: column(index), y: ADD.height - ADD.bottom + 16, class: 'rank-tick', 'text-anchor': 'middle' }, String(fragments))),
    s('text', { x: (ADD.left + ADD.width - ADD.right) / 2, y: ADD.height - 6, class: 'rank-tick', 'text-anchor': 'middle' }, 'fragments per event'),
    s('text', { x: 2, y: 10, class: 'rank-tick' }, title)];
  const line = (points, className) => s('path', { d: points.map(([px, py], index) => `${index ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(''), class: className });
  const square = (cx, cy, className) => s('rect', { x: cx - 4.5, y: cy - 4.5, width: 9, height: 9, class: className });

  // left: shares
  const yShare = (value) => ADD.top + (1 - value) * (ADD.height - ADD.top - ADD.bottom);
  const one = block.presence[source].one.map((value) => value / block.pools.one);
  const two = block.presence[source].two.map((value) => value / block.pools.two);
  const oneOther = block.presence[other].one.map((value) => value / block.pools.one);
  const gains = block.gain[source];
  const mean = gains.reduce((sum, entry) => sum + entry.difference, 0) / gains.length;
  const differs = one.map((value, index) => Math.abs(value - oneOther[index]) > 1e-9);
  const shares = s('svg', { class: 'add-chart', viewBox: `0 0 ${ADD.width} ${ADD.height}`, role: 'img',
    'aria-label': `Share of pools with hydrilla on day 42. Two introductions: ${block.presence[source].two.map((value, index) => `${value} of ${block.pools.two} at ${block.fragments[index]} fragments`).join(', ')}. `
      + `One introduction: ${block.presence[source].one.map((value, index) => `${value} of ${block.pools.one} at ${block.fragments[index]}`).join(', ')}. `
      + `The dashed line is the one-introduction line moved up by the mean change of ${signed(mean * 100, 3)} points: what two introductions would show if the change were the same at every number of fragments.` },
  frame(yShare, [0, 0.5, 1], (value) => `${value * 100}%`, 'pools with hydrilla'),
  line(one.map((value, index) => [column(index), yShare(Math.min(1, Math.max(0, value + mean)))]), 'add-line is-expected'),
  line(two.map((value, index) => [column(index), yShare(value)]), 'add-line'),
  line(one.map((value, index) => [column(index), yShare(value)]), 'add-line'),
  differs.map((isDifferent, index) => (isDifferent ? [
    line([[column(index - 1), yShare(one[index - 1])], [column(index), yShare(oneOther[index])]], 'add-line is-other'),
    square(column(index), yShare(oneOther[index]), 'add-mark is-other'),
    s('text', { x: column(index) + 10, y: yShare(oneOther[index]) + 4, class: 'rank-tick' }, `${other}: ${block.presence[other].one[index]} of ${block.pools.one}`)] : null)),
  two.map((value, index) => s('circle', { cx: column(index), cy: yShare(value), r: 5, class: 'add-mark' })),
  one.map((value, index) => square(column(index), yShare(value), 'add-mark')));

  // right: what the second introduction changed, with intervals
  const lowest = Math.min(-0.5, ...gains.map((entry) => entry.low), ...block.gain[other].map((entry) => entry.low));
  const highest = Math.max(0.5, ...gains.map((entry) => entry.high), ...block.gain[other].map((entry) => entry.high));
  const span = Math.ceil(Math.max(-lowest, highest) * 4) / 4;
  const yGain = (value) => ADD.top + (1 - (value + span) / (2 * span)) * (ADD.height - ADD.top - ADD.bottom);
  const changes = s('svg', { class: 'add-chart', viewBox: `0 0 ${ADD.width} ${ADD.height}`, role: 'img',
    'aria-label': `What the second introduction changed, in percentage points with 95% intervals: ${gains.map((entry) => `${signed(entry.difference * 100, 3)} (${formatNumber(entry.low * 100, 3)} to ${formatNumber(entry.high * 100, 3)}) at ${entry.fragments} fragments`).join('; ')}. `
      + `Every interval includes zero. The dashed line marks the mean change, ${signed(mean * 100, 3)} points.` },
  frame(yGain, [-span, 0, span], (value) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value * 100)}`, 'two minus one introduction, points'),
  s('line', { x1: ADD.left, x2: ADD.width - ADD.right, y1: yGain(mean), y2: yGain(mean), class: 'add-line is-expected' }),
  gains.map((entry, index) => {
    const alternative = block.gain[other][index];
    const isDifferent = Math.abs(alternative.difference - entry.difference) > 1e-9;
    return [
      isDifferent ? [
        s('line', { x1: column(index) + 13, x2: column(index) + 13, y1: yGain(alternative.low), y2: yGain(alternative.high), class: 'add-interval is-other' }),
        square(column(index) + 13, yGain(alternative.difference), 'add-mark is-other'),
        s('text', { x: column(index) + 22, y: yGain(alternative.difference) + 4, class: 'rank-tick' }, other)] : null,
      s('line', { x1: column(index), x2: column(index), y1: yGain(entry.low), y2: yGain(entry.high), class: 'add-interval' }),
      s('circle', { cx: column(index), cy: yGain(entry.difference), r: 5, class: 'add-mark' })];
  }));

  return h('figure', { class: 'add', dataset: { source } },
    h('div', { class: 'add-pair' }, shares, changes),
    h('ul', { class: 'legend' },
      h('li', {}, h('span', { class: 'add-key is-circle', 'aria-hidden': 'true' }), ' two introductions (20 pools each)'),
      h('li', {}, h('span', { class: 'add-key is-square', 'aria-hidden': 'true' }), ' one introduction (10 pools each)'),
      h('li', {}, h('span', { class: 'add-key is-hollow', 'aria-hidden': 'true' }), ` the count of the other source (${other})`),
      h('li', {}, h('span', { class: 'add-key is-dashed', 'aria-hidden': 'true' }), ' the same change at every number of fragments')),
    h('figcaption', { class: 'small' },
      `Left: counts from the ${source === 'figure' ? 'article’s Figure 3' : 'authors’ archive'}. Right: the change with its 95% interval (Newcombe). `,
      'If the two effects added up on this scale, the three changes would be equal, and the line of the round marks would run along the dashed one. ',
      'In the article’s five scenarios this is what ‘only the number matters’ and ‘both add up’ predict; ‘only the fragments matter’ predicts no change at all, ',
      'negative density dependence a change that shrinks towards 16 fragments, and synergy a change that grows. The scenarios give directions, not sizes. ',
      'That reading of the scenarios is ours. Each of the three intervals includes zero and the dashed line, ',
      `and the interval of ‘the change at 16 fragments minus the change at 4’ runs from ${formatNumber(block.contrast[source].low * 100, 2)} to ${signed(block.contrast[source].high * 100, 2)} points: none of these patterns is ruled out.`));
}

// ---------------------------------------------------------------------------
// Shared: a labelled slider with its value beside it
// ---------------------------------------------------------------------------

function slider({ id, label, min, max, step = 1, value, text, onInput, note }) {
  const output = h('output', { class: 'p-value', for: id }, text(value));
  const input = h('input', { type: 'range', id, min, max, step, value, 'aria-valuetext': text(value),
    oninput: (event) => {
      const next = Number(event.target.value);
      output.textContent = text(next);
      event.target.setAttribute('aria-valuetext', text(next));
      onInput(next);
    } });
  return h('div', { class: 'p deep-slider' }, h('label', { class: 'p-label', for: id }, label), h('div', { class: 'p-input' }, input, output), note ? h('p', { class: 'small' }, note) : null);
}

const percent = (value, digits = 1) => `${(100 * value).toFixed(digits)}%`;
const derivation = (id, title, ...children) => h('details', { class: 'more deep-derivation', id }, h('summary', {}, title), children);

// ---------------------------------------------------------------------------
// 5. How long did the populations persist? (laboratory experiment)
// ---------------------------------------------------------------------------

/** Lowest and highest number of populations alive after the count of a day (days up to the last one). */
export function aliveOn(block, day) {
  return block.aliveByDay[Math.min(day, block.published.lastDay)];
}

/**
 * Lowest and highest mean time alive up to a day, in days, as [numerator, denominator] pairs for days up
 * to the last one. Beyond the last day the survivors may have died at once or lived on.
 */
export function meanTimeAlive(block, day) {
  const { populations, extinct, lastDay } = block.published;
  const survivors = populations - extinct;
  const within = Math.min(day, lastDay);
  const [low, high] = block.sumOfTimesUpToDay[within].map((sum) => (sum + survivors * within) / populations);
  return { low, high: high + (survivors / populations) * Math.max(0, day - lastDay), determined: day <= lastDay };
}

const SURV = { width: 560, height: 244, left: 46, right: 16, top: 30, bottom: 34, lastShown: 60, floor: 0.85 };

function survivalChart(block, day) {
  const { populations, lastDay } = block.published;
  const x = (value) => SURV.left + (value / SURV.lastShown) * (SURV.width - SURV.left - SURV.right);
  const y = (share) => SURV.top + ((1 - share) / (1 - SURV.floor)) * (SURV.height - SURV.top - SURV.bottom);
  const marks = [];
  // the band between the lowest and the highest possible share, day by day (a step function: the value of a day holds until the next count)
  for (let t = 0; t < lastDay; t += 1) {
    const [low, high] = block.aliveByDay[t];
    if (low !== high) marks.push(s('rect', { x: x(t), y: y(high / populations), width: x(t + 1) - x(t), height: y(low / populations) - y(high / populations), class: 'surv-band' }));
  }
  const line = (pick) => block.aliveByDay.map(([low, high], t) => {
    const value = (pick === 'low' ? low : high) / populations;
    return `${t === 0 ? 'M' : 'L'}${x(t).toFixed(1)},${y(value).toFixed(1)} L${x(Math.min(t + 1, lastDay)).toFixed(1)},${y(value).toFixed(1)}`;
  }).join(' ');
  marks.push(s('path', { d: line('high'), class: 'surv-line' }), s('path', { d: line('low'), class: 'surv-line' }));
  marks.push(s('rect', { x: x(lastDay), y: SURV.top, width: x(SURV.lastShown) - x(lastDay), height: SURV.height - SURV.top - SURV.bottom, class: 'surv-unknown' }),
    s('text', { x: (x(lastDay) + x(SURV.lastShown)) / 2, y: SURV.top + 44, class: 'rank-tick', 'text-anchor': 'middle' }, 'not observed'));
  const [low, high] = aliveOn(block, day);
  return s('svg', { class: 'surv-chart', viewBox: `0 0 ${SURV.width} ${SURV.height}`, role: 'img',
    'aria-label': `Share of the ${populations} populations alive from day 0 to day ${lastDay}; the vertical axis starts at ${percent(SURV.floor, 0)}. `
      + `Day ${day}: ${day > lastDay ? 'not observed' : low === high ? `${low} alive` : `${low} to ${high} alive`}.` },
  [1, 0.95, 0.9, SURV.floor].map((share) => [
    s('line', { x1: SURV.left, x2: SURV.width - SURV.right, y1: y(share), y2: y(share), class: share === SURV.floor ? 'rank-axis' : 'surv-grid' }),
    s('text', { x: SURV.left - 6, y: y(share) + 4, class: 'rank-tick', 'text-anchor': 'end' }, percent(share, 0))]),
  [0, 10, 20, 30, lastDay, 50, SURV.lastShown].map((t) => s('text', { x: x(t), y: SURV.height - SURV.bottom + 14, class: 'rank-tick', 'text-anchor': 'middle' }, String(t))),
  s('text', { x: (SURV.left + SURV.width - SURV.right) / 2, y: SURV.height - 4, class: 'rank-tick', 'text-anchor': 'middle' }, 'day of the experiment'),
  s('text', { x: 4, y: 11, class: 'rank-tick' }, `share alive (axis starts at ${percent(SURV.floor, 0)})`),
  marks,
  s('line', { x1: x(day), x2: x(day), y1: SURV.top, y2: SURV.height - SURV.bottom, class: 'surv-now' }));
}

export function survival(data) {
  const block = data.survival;
  const { populations, extinct, lastDay, mean, sd, minimum, maximum } = block.published;
  let day = lastDay;
  const out = h('div', { class: 'deep-out', id: 'survival-out', 'aria-live': 'polite' });
  const chartSlot = h('div', { class: 'surv-slot' });
  const days = (value) => formatNumber(value, 4);
  const update = () => {
    const [low, high] = aliveOn(block, day);
    const time = meanTimeAlive(block, day);
    out.dataset.day = String(day);
    out.dataset.alive = day > lastDay ? '' : `${low}-${high}`;
    out.dataset.mean = `${time.low.toFixed(4)}-${time.high.toFixed(4)}`;
    replace(chartSlot, survivalChart(block, day));
    replace(out,
      h('p', { class: 'deep-verdict', id: 'survival-verdict' },
        day > lastDay
          ? [`Day ${day} lies after the end of the experiment. How many populations were alive is not known: between none and ${populations - extinct}. `]
          : [`Alive after the count of day ${day}: `, h('strong', { id: 'survival-alive' }, low === high ? `${low} of ${populations}` : `${low} to ${high} of ${populations}`),
            low === high ? ` (${percent(low / populations, 2)}). ` : ' (the published numbers fix a range, not a value). '],
        `Mean time alive up to day ${day}: `, h('strong', { id: 'survival-mean' }, time.low.toFixed(2) === time.high.toFixed(2) ? `${time.low.toFixed(2)}` : `${time.low.toFixed(2)} to ${time.high.toFixed(2)}`, time.determined ? ` of ${day} days` : ' days'),
        time.determined ? '.' : '. The upper end assumes that every survivor lived on; the lower end, that all died right after the last count.'),
      day === lastDay - 1 ? h('p', { class: 'small' }, `Had the experiment ended on day ${day}, ${low} populations would count as persisting instead of ${populations - extinct}: two of the twelve extinctions fall on the last day.`) : null);
  };
  const control = slider({ id: 'survival-day', label: 'Read the experiment on day', min: 1, max: SURV.lastShown, value: day, text: (value) => String(value), onInput: (value) => { day = value; update(); } });
  const preset = (value, label) => h('button', { type: 'button', class: 'button', dataset: { day: value }, onclick: () => { day = value; control.querySelector('input').value = value; control.querySelector('output').textContent = String(value); update(); } }, label);
  update();
  return h('div', { class: 'deep survival', id: 'deep-survival-body' },
    tagged(data, 'published', `${extinct} of ${populations} populations went extinct within ${lastDay} days. For those twelve the article gives a mean time to extinction of ${mean} days (s.d. ${sd}, minimum ${minimum}, maximum ${maximum}) and a histogram.`),
    h('div', { class: 'surv-controls' }, control, h('span', { class: 'presets', role: 'group', 'aria-label': 'Set the day' }, preset(lastDay - 1, `Day ${lastDay - 1}`), preset(lastDay, `Day ${lastDay}, the end`), preset(SURV.lastShown, `Day ${SURV.lastShown}`))),
    chartSlot,
    h('ul', { class: 'legend' }, h('li', {}, h('span', { class: 'surv-key surv-key-line', 'aria-hidden': 'true' }), ' share alive'),
      h('li', {}, h('span', { class: 'surv-key surv-key-band', 'aria-hidden': 'true' }), ' range left open by the published numbers'),
      h('li', {}, h('span', { class: 'surv-key surv-key-unknown', 'aria-hidden': 'true' }), ' after the end: not observed')),
    out,
    tagged(data, 'recomputed', `What the published numbers fix. The histogram, the minimum and the maximum agree only if its classes end at the labelled day. Then four of the twelve times are known (${block.fixedTimes.join(', ')} days), `,
      `six lie between day 6 and day 10 and two between day 11 and day 15. ${count(block.sets.histogram)} sets of whole-day times fit the histogram; ${block.sets.mean} of them give a mean that rounds to ${mean}, and ${block.sets.meanAndSd} also an s.d. that rounds to ${sd}. `,
      'The published numbers are consistent with one another. No time is assigned to a single population here: the ranges above run over all sets that fit.'),
    tagged(data, 'recomputed', `The last day. No population was found extinct on any of the ${block.quietDays} days before the last one, and two were on the last. If two extinctions could fall on any of these ${block.quietDays + 1} days with equal chance, both would fall on the last with probability ${decimal(block.bothOnLastDay)}. `,
      `Whether the last count differed from the daily counts is not reported. Without the two, the mean time to extinction of the other ten is ${formatNumber(block.otherTen.mean[0], 3)} to ${formatNumber(block.otherTen.mean[1], 3)} days.`),
    tagged(data, 'recomputed', `One set of events, two tests. Persistence and time to extinction are tested as two hypotheses, on the same twelve extinctions. If extinction were unrelated to the treatments, the two test statistics would correlate at ${block.scoreCorrelation[0].toFixed(4)}: they are close to one test carried out twice.`),
    derivation('survival-how', 'How the mean time alive is computed',
      tagged(data, 'identity', 'The mean time alive up to day t is the area under the curve of the share alive from day 0 to day t. ',
        `It equals the mean of min(time, t) over all populations: for t up to ${lastDay}, (sum of min(time, t) over the twelve + ${populations - extinct} × t) / ${populations}. `,
        `For day ${lastDay} only the sum of the twelve times matters, which is ${block.sets.sums.join(' or ')} (a mean of ${mean} to one decimal): ${days(meanTimeAlive(block, lastDay).low)} to ${days(meanTimeAlive(block, lastDay).high)} days.`),
      h('p', { class: 'small' }, `A population alive at the end has lived at least ${lastDay} days and an unknown time after that. The mean time alive without a limit, and the median, cannot be computed from an experiment in which ${populations - extinct} of ${populations} populations outlived the observation.`)),
    h('p', {}, h('strong', {}, 'What the curve measures. '), `Living populations received new animals to the end; a population found extinct received nothing more. On day ${lastDay} a population counted as extant had been topped up ${block.daysSinceLastEvent[0]} to ${block.daysSinceLastEvent[1]} days before, depending on a calendar that the article does not give. `,
      'The curve shows uninterrupted presence under continuing supply, not establishment.'),
    sources(data, block));
}

// ---------------------------------------------------------------------------
// 6. Can we follow the same populations through the article's figure? (rock pools)
// ---------------------------------------------------------------------------

/** Lowest and highest number of units that can be in both of two groups of sizes a and b among n. */
export function overlapBounds(a, b, n) {
  return [Math.max(0, a + b - n), Math.min(a, b)];
}

/** The bounds of one level of knowledge: sums over its groups. */
export function levelBounds(level) {
  return level.groups.reduce(([low, high], group) => {
    const [l, u] = overlapBounds(group.before, group.end, group.pools);
    return [low + l, high + u];
  }, [0, 0]);
}

function rangeBar(end, low, high, exact) {
  const width = 520; const left = 14; const right = 14; const top = 26; const barHeight = 16;
  const x = (value) => left + (value / end) * (width - left - right);
  return s('svg', { class: 'range-bar', viewBox: `0 0 ${width} 66`, role: 'img',
    'aria-label': `A scale from 0 to ${end} pools. Possible: ${low === high ? low : `${low} to ${high}`}.${exact === null ? '' : ` The archived records give ${exact}.`}` },
  s('rect', { x: x(0), y: top, width: x(end) - x(0), height: barHeight, class: 'range-all' }),
  s('rect', { x: x(low), y: top, width: Math.max(x(high) - x(low), 3), height: barHeight, class: 'range-possible' }),
  exact === null ? null : [s('line', { x1: x(exact), x2: x(exact), y1: top - 8, y2: top + barHeight + 8, class: 'range-exact' }),
    s('text', { x: x(exact), y: top - 11, class: 'rank-label', 'text-anchor': 'middle' }, `archive: ${exact}`)],
  [0, low, high, end].filter((value, index, all) => all.indexOf(value) === index).map((value) => s('text', { x: x(value), y: top + barHeight + 16, class: 'rank-tick', 'text-anchor': 'middle' }, String(value))));
}

export function figure3(data) {
  const block = data.figure3;
  const steps = [...block.levels.map((level, index) => ({ id: `level${index + 1}`, label: index === 0 ? 'The two totals of the article' : `… ${level.known}`, level })),
    { id: 'archive', label: 'The archived records, pool by pool', level: null }];
  let step = steps[0].id;
  const out = h('div', { class: 'deep-out', id: 'figure3-out', 'aria-live': 'polite' });
  const named = { 1: 'one', 2: 'two', 3: 'three' };
  const update = () => {
    const current = steps.find((entry) => entry.id === step);
    const [low, high] = current.level ? levelBounds(current.level) : [block.archive.both, block.archive.both];
    out.dataset.low = String(low);
    out.dataset.high = String(high);
    const rows = current.level
      ? current.level.groups.map((group) => [group.name, group.pools, group.before, group.end, `${group.low} to ${group.high}`])
      : block.archive.cells.map((cell) => { const [assigned, fragments] = cell.group.split('x'); return [`${named[assigned]} × ${fragments}`, cell.pools, cell.before, cell.end, String(cell.both)]; });
    replace(out,
      rangeBar(block.end, low, high, current.level ? null : block.archive.both),
      h('p', { class: 'deep-verdict', id: 'figure3-verdict' }, `Of the ${block.end} pools with hydrilla at the end, `,
        h('strong', { id: 'figure3-range' }, low === high ? String(low) : `between ${low} and ${high}`), ' held hydrilla before the flood as well',
        current.level ? `: ${high - low + 1} possible answers, and every one of them fits what is known at this step.` : ` (${percent(low / block.end, 0)}).`),
      scrollBox(h('table', { class: 'plain-table is-narrow', id: 'figure3-table' },
        h('caption', { class: 'visually-hidden' }, 'Pools by group: before the flood, at the end, and in both'),
        h('thead', {}, h('tr', {}, ['Group', 'Pools', 'With hydrilla before the flood', 'At the end', current.level ? 'In both: possible' : 'In both'].map((label, index) => h('th', { scope: 'col', class: index ? 'num' : null }, label)))),
        h('tbody', {}, rows.map((row) => h('tr', {}, row.map((value, index) => (index ? h('td', { class: 'num' }, String(value)) : h('th', { scope: 'row' }, value)))))))),
      current.level ? null : [
        h('p', { class: 'small' }, `The archive has ${block.archive.before} pools with hydrilla on day 42, the article ${block.before}. `,
          block.differences.map(([label, fragments, article, archive]) => `They differ in one group (${label}, ${fragments} fragments: ${article} in the figure, ${archive} in the archive)`).join('; '), '. ',
          block.inadmissible.length ? 'In that group the archive’s number of pools found both times is lower than the figure’s counts allow: the two cannot both be right there.' : ''),
        h('h4', { class: 'deep-h' }, 'Found before and found at the end: four different things'),
        h('ul', { class: 'bullet', id: 'figure3-meanings' },
          h('li', {}, `Two positive records, on day 42 and on day 84: ${block.meanings.both} pools.`),
          h('li', {}, `Found at every survey in between as well: ${block.meanings.everySurvey} pools.`),
          h('li', {}, `Not found on day 56 and then given a third introduction: ${block.meanings.gapWithThird} pools. A later record cannot be told from new plants.`),
          h('li', {}, `Not found on day 56 and given nothing more: ${block.meanings.gapWithoutThird} pools. Their hydrilla was there or grew back: not found was not gone.`))]);
  };
  update();
  return h('div', { class: 'deep figure3', id: 'deep-figure3-body' },
    tagged(data, 'published', `Figure 3 of the article shows, group by group, how many pools held hydrilla before the flood (${block.before} of ${block.pools}) and at the end (${block.end}). Its caption says that the arrangement of the circles does not show which pool is which.`),
    choiceGroup({ name: 'figure3-step', label: 'What is known', current: step, stacked: true, options: steps.map((entry) => ({ id: entry.id, label: entry.label })), onPick: (id) => { step = id; update(); } }),
    out,
    derivation('figure3-how', 'Why these are the bounds, and why they cannot be narrowed',
      tagged(data, 'identity', 'If a of n pools held hydrilla before and b at the end, at least a + b − n and at most the smaller of a and b held it both times. Groups share no pools, so the bounds of the groups add up.'),
      h('p', { class: 'small' }, 'Every whole number between the two ends belongs to a table of the four kinds of pool (both, before only, at the end only, never) that fits the group’s counts; the stored output lists tables that reach both ends. ',
        'After the flood the figure separates two and three introductions, before the flood it shows them together. Every way of splitting the earlier counts was tried: the range stays the same.'),
      tagged(data, 'recomputed', `Within the nine groups, the pools with hydrilla at the end were not clearly the pools that had held it before: ${block.independence.observed} found both times, against ${formatNumber(block.independence.expected, 3)} expected if the two were unrelated within groups. `,
        'Which pools held hydrilla at the end was settled mostly by the third introduction.')),
    h('p', {}, h('strong', {}, 'What follows. '), 'A figure of counts per group cannot show persistence. It bounds how many populations could have lasted; whether they did needs the same pools at both times. The text of the article follows pools only from one survey to the next.'),
    sources(data, block));
}

// ---------------------------------------------------------------------------
// 7. Could more chances alone explain the result? (rock pools)
// ---------------------------------------------------------------------------

/** Share of units with at least one success among n independent chances of probability p. */
export function atLeastOne(p, n) {
  return 1 - (1 - p) ** n;
}

/** Deviance of binomial counts [[size, found, pools], ...] against fitted shares, relative to the observed shares. */
export function deviance(groups, shares) {
  const term = (k, n, q) => (k === 0 ? 0 : k * Math.log(k / (n * q))) + (k === n ? 0 : (n - k) * Math.log((n - k) / (n * (1 - q))));
  return 2 * groups.reduce((sum, [, found, pools], index) => sum + term(found, pools, Math.min(Math.max(shares[index], 1e-12), 1 - 1e-12)), 0);
}

/** The p that fits the counts best under 'one chance per fragment' (golden-section search on the deviance). */
export function bestChance(groups) {
  const f = (p) => deviance(groups, groups.map(([size]) => atLeastOne(p, size)));
  const ratio = (Math.sqrt(5) - 1) / 2;
  let a = 1e-6; let b = 1 - 1e-6;
  let c = b - ratio * (b - a); let d = a + ratio * (b - a);
  while (b - a > 1e-10) {
    if (f(c) < f(d)) { b = d; d = c; c = b - ratio * (b - a); } else { a = c; c = d; d = a + ratio * (b - a); }
  }
  return (a + b) / 2;
}

/** Exact (Clopper-Pearson) 95% interval of a share k of n, by bisection on the binomial tail. */
export function exactInterval(k, n, level = 0.95) {
  const choose = (m, r) => { let value = 1; for (let i = 1; i <= r; i += 1) value = (value * (m - r + i)) / i; return value; };
  const tail = (q, from) => { let total = 0; for (let i = from; i <= n; i += 1) total += choose(n, i) * q ** i * (1 - q) ** (n - i); return total; };
  const solve = (target, from) => { let low = 0; let high = 1; for (let i = 0; i < 60; i += 1) { const mid = (low + high) / 2; if (tail(mid, from) < target) low = mid; else high = mid; } return (low + high) / 2; };
  const alpha = (1 - level) / 2;
  return [k === 0 ? 0 : solve(alpha, k), k === n ? 1 : solve(1 - alpha, k + 1)];
}

const CHANCE = { width: 450, height: 250, left: 44, right: 62, top: 14, bottom: 36, maxSize: 17 };

function chanceChart(groups, curve, label) {
  const x = (value) => CHANCE.left + (value / CHANCE.maxSize) * (CHANCE.width - CHANCE.left - CHANCE.right);
  const y = (share) => CHANCE.height - CHANCE.bottom - share * (CHANCE.height - CHANCE.top - CHANCE.bottom);
  const path = Array.from({ length: 91 }, (_, index) => (index / 90) * CHANCE.maxSize).map((size, index) => `${index ? 'L' : 'M'}${x(size).toFixed(1)},${y(curve(size)).toFixed(1)}`).join(' ');
  return s('svg', { class: 'chance-chart', viewBox: `0 0 ${CHANCE.width} ${CHANCE.height}`, role: 'img',
    'aria-label': `Share of pools with hydrilla by fragments per event: observed ${groups.map(([size, found, pools]) => `${found} of ${pools} at ${size}`).join(', ')}; curve: ${label}, ${groups.map(([size]) => `${percent(curve(size), 0)} at ${size}`).join(', ')}.` },
  [0, 0.25, 0.5, 0.75, 1].map((share) => [
    s('line', { x1: CHANCE.left, x2: CHANCE.width - CHANCE.right, y1: y(share), y2: y(share), class: share === 0 ? 'rank-axis' : 'surv-grid' }),
    s('text', { x: CHANCE.left - 6, y: y(share) + 4, class: 'rank-tick', 'text-anchor': 'end' }, percent(share, 0))]),
  groups.map(([size]) => s('text', { x: x(size), y: CHANCE.height - CHANCE.bottom + 14, class: 'rank-tick', 'text-anchor': 'middle' }, String(size))),
  s('text', { x: (CHANCE.left + CHANCE.width - CHANCE.right) / 2, y: CHANCE.height - 4, class: 'rank-tick', 'text-anchor': 'middle' }, 'fragments per event'),
  s('path', { d: path, class: 'chance-curve' }),
  groups.map(([size, found, pools]) => {
    const [low, high] = exactInterval(found, pools);
    return [s('line', { x1: x(size), x2: x(size), y1: y(low), y2: y(high), class: 'chance-interval' }),
      s('circle', { cx: x(size), cy: y(found / pools), r: 4.5, class: 'chance-dot' }),
      s('text', { x: x(size) + 8, y: y(found / pools) + 4, class: 'rank-label' }, `${found} of ${pools}`)];
  }));
}

export function chances(data) {
  const block = data.chances;
  const current = { set: 'archive14', model: 'fragment', p: null };
  const out = h('div', { class: 'deep-out', id: 'chances-out', 'aria-live': 'polite' });
  const chartSlot = h('div', {});
  const setOf = () => block.datasets.find((entry) => entry.id === current.set);
  const fitted = () => (current.model === 'fragment' ? bestChance(setOf().groups) : setOf().groups.reduce((sum, [, found]) => sum + found, 0) / setOf().groups.reduce((sum, [, , pools]) => sum + pools, 0));
  const sliderSlot = h('div', {});
  const drawSlider = () => replace(sliderSlot, slider({ id: 'chances-p', label: current.model === 'fragment' ? 'Chance of one fragment, p' : 'Chance of one event, q', min: 0.01, max: 0.99, step: 0.005, value: current.p,
    text: (value) => value.toFixed(3), onInput: (value) => { current.p = value; update(); } }),
  h('button', { type: 'button', class: 'button', id: 'chances-best', onclick: () => { current.p = Math.round(fitted() * 200) / 200; drawSlider(); update(); } }, 'Set the best-fitting value'));
  const update = () => {
    const set = setOf();
    const curve = current.model === 'fragment' ? (size) => (size === 0 ? 0 : atLeastOne(current.p, size)) : (size) => (size === 0 ? 0 : current.p);
    const now = deviance(set.groups, set.groups.map(([size]) => curve(size)));
    const best = fitted();
    const lowest = deviance(set.groups, set.groups.map(([size]) => (current.model === 'fragment' ? atLeastOne(best, size) : best)));
    out.dataset.deviance = now.toFixed(3);
    out.dataset.best = best.toFixed(4);
    out.dataset.lowest = lowest.toFixed(3);
    out.dataset.fits = String(lowest <= block.criticalDeviance);
    replace(chartSlot, chanceChart(set.groups, curve, current.model === 'fragment' ? `one chance of ${current.p.toFixed(3)} per fragment` : `one chance of ${current.p.toFixed(3)} per event`));
    replace(out, h('p', { class: 'deep-verdict', id: 'chances-verdict' },
      `At the value shown the curve misses the counts by a deviance of ${formatNumber(now, 3)}. The best value is ${best.toFixed(3)} (deviance ${formatNumber(lowest, 3)}); a deviance above ${formatNumber(block.criticalDeviance, 3)} is more than chance explains at the usual 5% level. `,
      h('strong', { id: 'chances-fit' }, lowest <= block.criticalDeviance
        ? (current.model === 'fragment' ? 'One chance per fragment is compatible with these counts.' : 'One chance per event is compatible with these counts.')
        : (current.model === 'fragment' ? 'No single chance per fragment fits these counts.' : 'No single chance per event fits these counts.'))),
    set.pools === '30 pools' ? h('p', { class: 'small' }, `With ten pools per group size this comparison would miss most alternatives: it rejects in ${Math.round(100 * Math.min(...Object.values(block.power).slice(1)))}% to ${Math.round(100 * Math.max(...Object.values(block.power).slice(1)))}% of experiments if something else is true.`) : null);
  };
  current.p = Math.round(fitted() * 200) / 200;
  drawSlider();
  update();
  const second = block.secondEvent;
  const expectation = (label) => percent(second.predictions[label], 1);
  return h('div', { class: 'deep chances', id: 'deep-chances-body' },
    tagged(data, 'identity', 'The simplest account of ‘more propagules, more success’ needs only chance: if every fragment has the same chance p of leaving a population, whatever the others do, a pool with N fragments holds hydrilla with probability 1 − (1 − p)^N. The curve rises steeply and flattens towards 100%.'),
    h('div', { class: 'chance-grid' },
      h('div', { class: 'chance-controls' },
        choiceGroup({ name: 'chances-set', label: 'Counts', current: current.set, stacked: true, options: block.datasets.map((entry) => ({ id: entry.id, label: `${entry.label}: ${entry.groups.map(([, found, pools]) => `${found} of ${pools}`).join(', ')}` })),
          onPick: (id) => { current.set = id; current.p = Math.round(fitted() * 200) / 200; drawSlider(); update(); } }),
        choiceGroup({ name: 'chances-model', label: 'What has a chance', current: current.model, stacked: true,
          options: [{ id: 'fragment', label: 'every fragment, independently: 1 − (1 − p)^N' }, { id: 'event', label: 'the event as a whole, whatever its size: q' }],
          onPick: (id) => { current.model = id; current.p = Math.round(fitted() * 200) / 200; drawSlider(); update(); } }),
        sliderSlot),
      h('div', {}, chartSlot, h('p', { class: 'small' }, 'Dots: observed shares with exact 95% intervals. Line: the model at the value you set.'))),
    out,
    tagged(data, 'recomputed', `Up to day 28 every pool had received one introduction, so all 90 pools test the curve. On day 14 hydrilla was found in ${block.datasets[2].groups.map(([, found, pools]) => `${found} of ${pools}`).join(', ')} pools with 4, 8 and 16 fragments: the share does not rise with the number of fragments. `,
      `The 30 pools with one introduction before the flood, which seem to follow the curve, are too few to tell (and differ between the article and the archive in one count).`),
    h('h4', { class: 'deep-h' }, 'What the second introduction decides'),
    tagged(data, 'recomputed', `A flat curve has several explanations: some pools admit nothing, the fragments of one event share their fate, or surveys miss plants. They disagree about a second introduction into a pool where the first left nothing to find. `,
      `There were ${second.neverFound[1]} such pools; after the second introduction hydrilla was found in ${second.neverFound[0]} of them (${percent(second.neverFound[0] / second.neverFound[1], 0)}), about as often as after the first introduction overall (${second.firstEvent[0]} of ${second.firstEvent[1]}). In ${second.control[1]} pools with the same history and no second introduction it was found in ${second.control[0]}.`),
    scrollBox(h('table', { class: 'plain-table is-narrow', id: 'chances-second' },
      h('caption', {}, `What each account, fitted to day 14, expects for those ${second.neverFound[1]} pools`),
      h('thead', {}, h('tr', {}, ['Account', 'Expected share', `Probability of ${second.neverFound[0]} or more`].map((label, index) => h('th', { scope: 'col', class: index ? 'num' : null }, label)))),
      h('tbody', {}, Object.keys(second.predictions).map((label) => h('tr', { dataset: { account: label } },
        h('th', { scope: 'row' }, label.charAt(0).toUpperCase() + label.slice(1)), h('td', { class: 'num' }, expectation(label)), h('td', { class: 'num' }, second.tailUp[label] < 1e-4 ? 'less than 0.0001' : formatNumber(second.tailUp[label], 2))))))),
    h('p', { class: 'small', id: 'chances-second-note' }, 'The first account expects about the right share overall, but not by group size: ',
      `${block.sizes.map((size) => percent(atLeastOne(block.datasets[2].p, size), 0)).join(', ')} for 4, 8 and 16 fragments, against ${block.sizes.map((size) => `${second.bySize[String(size)][0]} of ${second.bySize[String(size)][1]}`).join(', ')} observed; day 14 already rules it out.`),
    h('p', {}, h('strong', {}, 'What follows. '), 'In this experiment a failed introduction was not a lasting property of the pool, and success did not depend on the number of fragments between 4 and 16. More chances worked as more events, not as more fragments per event. ',
      `Among pools with hydrilla, cover did rise with the number of fragments (median ${formatNumber(block.coverMedians['4'], 2)}%, ${formatNumber(block.coverMedians['8'], 2)}% and ${formatNumber(block.coverMedians['16'], 2)}% on day 14).`),
    derivation('chances-how', 'What agreement with such a curve can and cannot show',
      h('ul', { class: 'bullet' },
        h('li', {}, 'Agreement shows that the counts need nothing beyond equal, independent chances. It does not show that fragments are independent: other mechanisms give the same curve, and small groups reject little.'),
        h('li', {}, 'The chance p is not a property of a fragment. It is the chance that a fragment leaves something that is found at a given survey; it includes detection and changes with the day.'),
        h('li', {}, 'In the model, success is reached once and kept. In the data a pool can be found, not found and found again.'),
        h('li', {}, 'The curve cannot say which mechanism bends it. A second introduction into the same pools can.')),
      h('p', { class: 'small' }, 'Leung et al. (2004) treat each arrival as an independent chance. For repeated introductions we use Equation 3 of Blackburn et al. (2020). This is a special case of Wonham et al. (2013, Equation 2). None of the three studies fitted this model. We use it to ask whether extra chances alone could explain the pattern.')),
    sources(data, block));
}

// ---------------------------------------------------------------------------
// 8. More occupied pools, or more cover within occupied pools? (rock pools)
// ---------------------------------------------------------------------------

/**
 * The probability that a unit of the first group exceeds a unit of the second (ties count half), from the
 * shares above zero in both groups (p1, p0) and the same probability among pairs of two units above zero.
 * theta - 1/2 = (p1 - p0)/2 + p1 p0 (thetaPos - 1/2).
 */
export function rankParts(p1, p0, thetaPos) {
  const presence = (p1 - p0) / 2;
  const cover = p1 * p0 * (thetaPos - 0.5);
  return { theta: 0.5 + presence + cover, presence, cover, share: presence + cover === 0 ? null : presence / (presence + cover) };
}

function mosaic(p1, p0, thetaPos) {
  const size = 200; const left = 46; const top = 22;
  const w = (value) => value * size;
  const cell = (x, y, width, height, kind) => (width > 0 && height > 0 ? s('rect', { x: left + x, y: top + y, width, height, class: `mosaic-cell mosaic-${kind}` }) : null);
  return s('svg', { class: 'mosaic', viewBox: `0 0 ${left + size + 14} ${top + size + 34}`, role: 'img',
    'aria-label': `All pairs of one pool with and one pool without the third introduction, as a square. Both occupied: ${percent(p1 * p0)}; only the pool with: ${percent(p1 * (1 - p0))}; only the pool without: ${percent((1 - p1) * p0)}; both empty: ${percent((1 - p1) * (1 - p0))}.` },
  cell(0, 0, w(p1), w(1 - p0), 'win'),
  cell(0, w(1 - p0), w(p1), w(p0), 'mixed'),
  p1 > 0 && p0 > 0 ? s('rect', { x: left, y: top + w(1 - p0), width: w(p1) * thetaPos, height: w(p0), class: 'mosaic-cell mosaic-win is-part' }) : null,
  cell(w(p1), 0, w(1 - p1), w(1 - p0), 'tie'),
  cell(w(p1), w(1 - p0), w(1 - p1), w(p0), 'loss'),
  s('rect', { x: left, y: top, width: size, height: size, class: 'mosaic-frame' }),
  s('text', { x: left + w(p1) / 2, y: top - 6, class: 'rank-tick', 'text-anchor': 'middle' }, 'with: occupied'),
  s('text', { x: left - 6, y: top + w(1 - p0) / 2 + 4, class: 'rank-tick', 'text-anchor': 'end' }, 'empty'),
  s('text', { x: left - 6, y: top + w(1 - p0) + w(p0) / 2 + 4, class: 'rank-tick', 'text-anchor': 'end' }, p0 > 0.06 ? 'occup.' : ''),
  s('text', { x: left + size / 2, y: top + size + 16, class: 'rank-tick', 'text-anchor': 'middle' }, 'across: pools with the third introduction'),
  s('text', { x: left + size / 2, y: top + size + 29, class: 'rank-tick', 'text-anchor': 'middle' }, 'down: pools without'));
}

export function ranks(data) {
  const block = data.ranks;
  const observed = { k1: block.with.occupied, k0: block.without.occupied, thetaPos: block.thetaPos };
  const current = { ...observed };
  const pairs = block.with.pools * block.without.pools;
  const out = h('div', { class: 'deep-out', id: 'ranks-out', 'aria-live': 'polite' });
  const mosaicSlot = h('div', {});
  const controls = h('div', { class: 'ranks-controls' });
  const update = () => {
    const p1 = current.k1 / block.with.pools;
    const p0 = current.k0 / block.without.pools;
    const parts = rankParts(p1, p0, current.thetaPos);
    out.dataset.theta = parts.theta.toFixed(6);
    out.dataset.presence = parts.presence.toFixed(6);
    out.dataset.cover = parts.cover.toFixed(6);
    out.dataset.w = (pairs * (1 - parts.theta)).toFixed(2);
    replace(mosaicSlot, mosaic(p1, p0, current.thetaPos));
    replace(out, h('p', { class: 'deep-verdict', id: 'ranks-verdict' },
      'A pool with the third introduction has more cover than a pool without in ', h('strong', { id: 'ranks-theta' }, percent(parts.theta, 2)), ' of pairs (ties count half); ',
      `the statistic as reported would be W = ${formatNumber(pairs * (1 - parts.theta), 4)}. Of the ${formatNumber(100 * (parts.theta - 0.5), 4)} points above one half, `,
      h('strong', { id: 'ranks-presence' }, `${formatNumber(100 * parts.presence, 4)}`), ' follow from how many pools are occupied and ',
      h('strong', { id: 'ranks-cover' }, `${formatNumber(100 * parts.cover, 4)}`), ' from cover among occupied pools',
      parts.share === null || parts.share < 0 || parts.share > 1 ? '.' : [': ', h('strong', { id: 'ranks-share' }, `${Math.round(100 * parts.share)}%`), ' is presence.']));
  };
  const draw = () => replace(controls,
    slider({ id: 'ranks-k1', label: `Occupied pools with the third introduction (of ${block.with.pools})`, min: 0, max: block.with.pools, value: current.k1, text: String, onInput: (value) => { current.k1 = value; update(); } }),
    slider({ id: 'ranks-k0', label: `Occupied pools without it (of ${block.without.pools})`, min: 0, max: block.without.pools, value: current.k0, text: String, onInput: (value) => { current.k0 = value; update(); } }),
    slider({ id: 'ranks-pos', label: 'Among two occupied pools, the one with the third introduction has more cover in', min: 0, max: 1, step: 0.01, value: Math.round(current.thetaPos * 100) / 100, text: (value) => percent(value, 0),
      onInput: (value) => { current.thetaPos = value; update(); } }),
    h('p', { class: 'presets', role: 'group', 'aria-label': 'Set the three values' },
      h('button', { type: 'button', class: 'button', id: 'ranks-observed', onclick: () => { Object.assign(current, observed); draw(); update(); } }, 'As observed'),
      h('button', { type: 'button', class: 'button', id: 'ranks-same-cover', onclick: () => { Object.assign(current, observed, { thetaPos: 0.5 }); draw(); update(); } }, 'Same cover among occupied pools'),
      h('button', { type: 'button', class: 'button', id: 'ranks-same-presence', onclick: () => { Object.assign(current, observed, { k1: Math.round((observed.k0 / block.without.pools) * block.with.pools) }); draw(); update(); } }, 'Same share of occupied pools')));
  draw();
  update();
  const p = block.pairs;
  const interval = (name, digits = 0) => `${percent(block.intervals[name][0], digits)} to ${percent(block.intervals[name][1], digits)}`;
  return h('div', { class: 'deep ranks', id: 'deep-ranks-body' },
    tagged(data, 'published', `The article reports that pools with another introduction after the flood had more cover at the end than pools without (Mann-Whitney W = ${block.W.archived}; mean cover about 7.5 times as high).`),
    tagged(data, 'recomputed', `W counts pairs. Of the ${count(p.all)} pairs of one pool with and one pool without the third introduction, the pool without has more cover in ${p.withoutMore}, and ${p.tied} are ties: ${p.withoutMore} + ${p.tied}/2 = ${block.W.archived}. `,
      `Most pairs are decided before any cover is compared: in ${count(p.onlyWith)} only the pool with the third introduction holds hydrilla, in ${p.onlyWithout} only the other, and in ${p.bothEmpty} both are empty. Only ${p.bothOccupied} pairs compare two occupied pools.`),
    h('div', { class: 'ranks-grid' }, controls,
      h('div', {}, mosaicSlot,
        h('ul', { class: 'legend' }, h('li', {}, h('span', { class: 'mosaic-key mosaic-win', 'aria-hidden': 'true' }), ' the pool with has more cover'),
          h('li', {}, h('span', { class: 'mosaic-key mosaic-loss', 'aria-hidden': 'true' }), ' the pool without has more'),
          h('li', {}, h('span', { class: 'mosaic-key mosaic-tie', 'aria-hidden': 'true' }), ' both empty: a tie')))),
    out,
    tagged(data, 'recomputed', `As observed, ${Math.round(100 * block.presenceShare)}% of the rank difference is presence (95% interval ${interval('presence_share')}, from resampling pools). Among two occupied pools the one with the third introduction has more cover in ${percent(block.thetaPos, 0)} of pairs (${interval('theta_pos')}).`),
    scrollBox(h('table', { class: 'plain-table is-narrow', id: 'ranks-scales' },
      h('caption', {}, 'The same question on three scales'),
      h('thead', {}, h('tr', {}, ['How the difference is measured', 'Share that follows from presence'].map((label, index) => h('th', { scope: 'col', class: index ? 'num' : null }, label)))),
      h('tbody', {}, [['Ranks (the reported test)', block.shares.ranks], [`Ratio of mean cover (${formatNumber(block.means.ratio, 3)} in the archive), on the log scale`, block.shares.logRatio], ['Difference of mean cover', block.shares.difference]]
        .map(([label, value]) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', { class: 'num' }, percent(value, 0))))))),
    h('p', {}, h('strong', {}, 'An arithmetic split, not a causal one. '), `The occupied pools of the two groups are not comparable sets: without a third introduction they are the ${block.without.occupied} pools in which hydrilla was found after the flood without help, with it they include pools that would otherwise be empty. `,
      `Of the pools occupied at the end, ${block.foundOnDay56.with} of ${block.with.occupied} with the third introduction and ${block.foundOnDay56.without} of ${block.without.occupied} without had been found on day 56. Cover after a third introduction also includes the fragments that were put in. ‘More cover among occupied pools’ is therefore not ‘more growth’.`),
    derivation('ranks-how', 'Where the split comes from',
      tagged(data, 'identity', 'A pair of pools is of one of four kinds. Both empty: always a tie, counted as one half. Only the pool with the third introduction occupied: always a win. Only the other occupied: always a loss. Both occupied: a win with some probability t. ',
        'With p1 and p0 the shares of occupied pools, the share of wins is (1 − p1)(1 − p0)/2 + p1(1 − p0) + p1 p0 t, which equals 1/2 + (p1 − p0)/2 + p1 p0 (t − 1/2). The first term needs no cover values at all.'),
      h('p', { class: 'small' }, `The test is about how often one pool exceeds another, not about means or medians: the median of the pools without a third introduction is zero, and the largest cover at the end is in that group.`)),
    sources(data, block));
}
