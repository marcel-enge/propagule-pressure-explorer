/*
 * Drawings. Every number comes from the evidence file; nothing is computed here
 * except counts of what is already in it.
 *
 * Rules that all drawings follow
 *   - One mark is one unit the study observed (a population, a pond, a pool),
 *     so the denominator is always visible and can be counted.
 *   - A filled mark means 'success as this study reads it', an open mark means
 *     not; a short dash means no record. Colour only says which study it is.
 *   - Each study keeps its own time axis and its own outcome. Nothing is put
 *     on a common scale, because the outcomes are different things.
 *   - An estimate is drawn with its interval and printed as a number beside it.
 */

import { h, s, hidden, share, scrollBox } from './dom.js';

// ---------------------------------------------------------------------------
// 1. Timeline: when propagules arrive and when success is read
// ---------------------------------------------------------------------------

const TL = { width: 300, gutter: 100, right: 292, lane: 13, top: 18 };

/**
 * Small timeline of one study. `timeline` comes from the evidence file:
 *   arrivals.kind  'rhythm'      marks at a fixed rhythm (lanes: { label, every })
 *                  'events'      marks on given days   (lanes: { label, at: [...] })
 *                  'unobserved'  hatched spans: possible, never observed (lanes: { label, from, to })
 *   readouts.kind  'continuous' | 'surveys' | 'single'
 *   disturbances   [{ at, label }]
 */
export function timelineFigure(study) {
  const t = study.timeline;
  const x = (value) => TL.gutter + ((value - t.start) / (t.end - t.start)) * (TL.right - TL.gutter);
  const lanes = t.arrivals.lanes;
  const readY = TL.top + lanes.length * TL.lane + 4;
  const axisY = readY + TL.lane + 3;
  // Leave room for the text bounds above the heading and below the tick labels.
  const height = axisY + 19;
  const laneY = (index) => TL.top + index * TL.lane;
  const patternId = `hatch-${study.letter}`;
  const parts = [];

  if (t.arrivals.kind === 'unobserved') {
    parts.push(s('defs', {},
      s('pattern', { id: patternId, width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
        s('rect', { width: 5, height: 5, class: 'tl-hatch-bg' }),
        s('rect', { width: 2, height: 5, class: 'tl-hatch' }))));
  }

  parts.push(s('text', { x: 3, y: 13, class: 'tl-head' }, t.arrivals.label));

  lanes.forEach((lane, index) => {
    const y = laneY(index);
    parts.push(s('text', { x: TL.gutter - 6, y: y + 10, class: 'tl-label', 'text-anchor': 'end' }, lane.label));
    parts.push(s('line', { x1: TL.gutter, x2: TL.right, y1: y + 6.5, y2: y + 6.5, class: 'tl-rail' }));
    if (t.arrivals.kind === 'unobserved') {
      parts.push(s('rect', { x: x(lane.from), y: y + 2, width: x(lane.to) - x(lane.from), height: 9, class: 'tl-span', fill: `url(#${patternId})` }));
      return;
    }
    const days = t.arrivals.kind === 'rhythm'
      ? Array.from({ length: Math.floor((t.end - 1 - t.start) / lane.every) + 1 }, (_, i) => t.start + i * lane.every)
      : lane.at;
    for (const day of days) {
      if (t.arrivals.kind === 'events') {                     // few events: an arrow head on a stem, easier to find than a bare tick
        parts.push(s('path', { d: `M${x(day) - 3.4} ${y + 1.5}h6.8l-3.4 5z`, class: 'tl-arrival' }));
        parts.push(s('rect', { x: x(day) - 0.8, y: y + 5.5, width: 1.6, height: 6, class: 'tl-arrival' }));
      } else {
        parts.push(s('rect', { x: x(day) - 0.9, y: y + 2, width: 1.8, height: 9, class: 'tl-arrival' }));
      }
    }
  });

  // when success is read
  parts.push(s('text', { x: TL.gutter - 6, y: readY + 10, class: 'tl-label tl-label-read', 'text-anchor': 'end' }, t.readouts.label));
  if (t.readouts.kind === 'continuous') {
    parts.push(s('line', { x1: x(t.start), x2: x(t.readouts.final), y1: readY + 6.5, y2: readY + 6.5, class: 'tl-watch' }));
    parts.push(s('circle', { cx: x(t.readouts.final), cy: readY + 6.5, r: 3.8, class: 'tl-read' }));
  } else {
    parts.push(s('line', { x1: TL.gutter, x2: TL.right, y1: readY + 6.5, y2: readY + 6.5, class: 'tl-rail' }));
    const days = t.readouts.kind === 'surveys' ? t.readouts.at : [t.readouts.final];
    for (const day of days) parts.push(s('circle', { cx: x(day), cy: readY + 6.5, r: 3.8, class: 'tl-read' }));
  }

  // disturbances cross every lane
  for (const event of t.disturbances) {
    parts.push(s('line', { x1: x(event.at), x2: x(event.at), y1: 13, y2: axisY, class: 'tl-flood' }));
    parts.push(s('text', { x: x(event.at) + 3, y: 13, class: 'tl-flood-label', 'text-anchor': 'start' }, event.label));
  }

  // axis
  parts.push(s('line', { x1: TL.gutter, x2: TL.right, y1: axisY, y2: axisY, class: 'tl-axis' }));
  for (const tick of t.ticks) {
    parts.push(s('line', { x1: x(tick), x2: x(tick), y1: axisY, y2: axisY + 3, class: 'tl-axis' }));
    parts.push(s('text', { x: x(tick), y: axisY + 13, class: 'tl-tick', 'text-anchor': tick === t.end || x(tick) > TL.right - 14 ? 'end' : 'middle' }, String(tick)));
  }
  parts.push(s('text', { x: TL.gutter - 6, y: axisY + 13, class: 'tl-tick', 'text-anchor': 'end' }, t.unit));

  const laneText = lanes.map((lane) => lane.label).join('; ');
  const label = `Timeline in ${t.unit}s, ${t.start} to ${t.end}. ${t.arrivals.label}: ${laneText}. ${t.readouts.label}: ${t.readouts.finalLabel}.`
    + (t.arrivals.kind === 'unobserved' && t.arrivals.note ? ' ' + t.arrivals.note : '')
    + (t.disturbances.length ? ` ${t.disturbances.map((event) => event.text).join(' ')}` : '');
  return s('svg', { class: 'timeline', viewBox: `0 0 ${TL.width} ${height}`, role: 'img', 'aria-label': label, dataset: { study: study.id } }, parts);
}

// ---------------------------------------------------------------------------
// 2. Unit marks: one mark per population, pond or pool
// ---------------------------------------------------------------------------

/**
 * `n` marks in rows of `perRow`: the first `yes` filled, the rest open, then
 * `missing` dashes for units without a record. Purely visual; the caller
 * prints the numbers next to it.
 */
export function dotArray(yes, n, { perRow = 10, size = 9, gap = 3, missing = 0 } = {}) {
  const total = n + missing;
  const rows = Math.ceil(total / perRow);
  const step = size + gap;
  const width = Math.min(total, perRow) * step - gap;
  const marks = [];
  for (let i = 0; i < total; i += 1) {
    const cx = (i % perRow) * step + size / 2;
    const cy = Math.floor(i / perRow) * step + size / 2;
    if (i >= n) marks.push(s('line', { x1: cx - size / 3, x2: cx + size / 3, y1: cy, y2: cy, class: 'dot-missing' }));
    else marks.push(s('circle', { cx, cy, r: size / 2 - 0.9, class: i < yes ? 'dot dot-yes' : 'dot dot-no' }));
  }
  return s('svg', { class: 'dots', viewBox: `0 0 ${width} ${rows * step - gap}`, width, height: rows * step - gap, 'aria-hidden': 'true', focusable: 'false' }, marks);
}

// ---------------------------------------------------------------------------
// 3. The 90 pools of the field experiment, survey by survey
// ---------------------------------------------------------------------------

const POOL = { gutter: 156, cell: 112, gap: 18, dot: 8, dotGap: 2.6, top: 50, row: 64 };

/**
 * A point in time as the figures print it: 'day 42'. The unit comes from the evidence file, and a
 * time that is not a whole number is printed with three significant digits.
 */
export function when(figure, value, { capital = false } = {}) {
  const unit = figure.timeUnit ?? 'day';
  const number = Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(3)));
  return `${capital ? unit[0].toUpperCase() + unit.slice(1) : unit} ${number}`;
}

/** How many introductions a pool had received before the survey of this day. */
export function receivedBy(assigned, day, introductions) {
  return introductions.filter((introDay, index) => index < assigned && introDay < day).length;
}

/** Groups of pools for the chart: by number of introductions assigned, or by fragments per event. */
export function poolGroups(figure, grouping) {
  const key = grouping === 'fragments' ? 'fragments' : 'assigned';
  const levels = [...new Set(figure.pools.map((pool) => pool[key]))].sort((a, b) => a - b);
  // A pool keeps its place in every survey. Pools that held hydrilla longest come first, so survivors line up.
  const weight = (pool) => [...pool.present].reverse().reduce((sum, mark, index) => sum + (mark === '1' ? 2 ** (5 - index) : 0), 0);
  return levels.map((level) => ({
    level,
    label: grouping === 'fragments'
      ? `${level} fragments per event`
      : `${level} introduction${level === 1 ? '' : 's'}`,
    pools: figure.pools.filter((pool) => pool[key] === level).sort((a, b) => weight(b) - weight(a) || a.id - b.id),
  }));
}

/**
 * Kinds of course of a pool over the surveys, as in analysis/armstrong_trajectories.R (sections 3 and 4).
 * A survey without a record counts neither as 'found' nor as 'not found'. The kinds overlap.
 */
export function poolCourses(figure) {
  const last = figure.surveys.length - 1;
  const before = figure.surveys.filter((day) => day < figure.flood).length - 1;      // the last survey before the flood
  const found = (pool, index) => pool.present[index] === '1';
  const afterFlood = figure.surveys.map((day, index) => index).filter((index) => index > before);
  const day = (index) => when(figure, figure.surveys[index]);
  return [
    { id: 'through', label: 'found at every survey', test: (pool) => pool.present.includes('1') && !pool.present.includes('0') },
    { id: 'again', label: 'found again after a gap', test: (pool) => /10+1/.test(pool.present.replace(/-/g, '')) },
    { id: 'back-after-flood', label: `found on ${day(before)}, not on ${day(before + 1)}, found again later`,
      test: (pool) => found(pool, before) && pool.present[before + 1] === '0' && afterFlood.slice(1).some((index) => found(pool, index)) },
    { id: 'gone-after-flood', label: `found on ${day(before)}, at no survey after the flood`,
      test: (pool) => found(pool, before) && afterFlood.every((index) => pool.present[index] === '0') },
    { id: 'lost', label: 'found at some survey, not at the end', test: (pool) => pool.present.includes('1') && pool.present[last] === '0' },
    { id: 'never', label: 'never found', test: (pool) => !pool.present.includes('1') },
  ];
}

/** Pools with hydrilla, pools with a record, pools without one: for one group at one survey. */
export function poolCount(pools, surveyIndex) {
  const marks = pools.map((pool) => pool.present[surveyIndex]);
  return { yes: marks.filter((mark) => mark === '1').length, n: marks.filter((mark) => mark !== '-').length, missing: marks.filter((mark) => mark === '-').length };
}

/** The pools in the order in which the chart draws them: row by row, left to right. */
export function poolOrder(figure, grouping) {
  return poolGroups(figure, grouping).map((group) => group.pools.map((pool) => pool.id));
}

/** The 30 marks of one group at one survey, with the count under them. */
function poolCell(group, surveyIndex, day, x, y, followed) {
  const step = POOL.dot + POOL.dotGap;
  const count = poolCount(group.pools, surveyIndex);
  const cell = s('g', { class: 'pool-cell', transform: `translate(${x} ${y})`, dataset: { day, level: group.level } });
  group.pools.forEach((pool, poolIndex) => {
    const cx = (poolIndex % 10) * step + POOL.dot / 2 + 4;
    const cy = Math.floor(poolIndex / 10) * step + POOL.dot / 2 + 2;
    const mark = pool.present[surveyIndex];
    const attributes = { class: `pool-dot ${mark === '1' ? 'dot-yes' : mark === '0' ? 'dot-no' : 'dot-missing'}${pool.id === followed ? ' is-followed' : ''}`, dataset: { pool: pool.id, survey: surveyIndex } };
    cell.append(mark === '-'
      ? s('line', { x1: cx - 3, x2: cx + 3, y1: cy, y2: cy, ...attributes })
      : s('circle', { cx, cy, r: POOL.dot / 2 - 0.8, ...attributes }));
    // a larger, invisible target on top of the mark, so that a finger can hit it
    cell.append(s('rect', { x: cx - step / 2, y: cy - step / 2, width: step, height: step, class: 'pool-hit', dataset: { pool: pool.id, survey: surveyIndex } }));
  });
  cell.append(s('text', { x: POOL.cell / 2, y: 3 * step + 13, class: 'pool-count', 'text-anchor': 'middle' }, share(count.yes, count.n)));
  return cell;
}

function poolSummary(figure, groups, tall) {
  const lastGroup = groups[groups.length - 1];
  const unit = figure.timeUnit ?? 'day';
  const across = `surveys on ${unit}s ${figure.surveys.join(', ')}`;
  const down = groups.map((group) => group.label).join(', ');
  return `${figure.title}. ${tall ? `Columns: ${down}. Rows: ${across}` : `Rows: ${down}. Columns: ${across}`}. `
    + `Introductions on ${unit}s ${figure.introductions.join(', ')}, flood on ${when(figure, figure.flood)}. `
    + `On the last day, ${figure.pools.filter((pool) => pool.present.endsWith('1')).length} of ${figure.pools.length} pools held hydrilla, `
    + `${poolCount(lastGroup.pools, figure.surveys.length - 1).yes} of them in the group ‘${lastGroup.label}’. The table below gives every count.`;
}

/**
 * The chart in two layouts with the same marks: wide (surveys from left to
 * right, groups as rows) and, for narrow screens, tall (surveys from top to
 * bottom, groups as columns), so that all six surveys fit without scrolling sideways.
 */
export function poolChart(figure, grouping, followed = null, tall = false) {
  return tall ? poolChartTall(figure, grouping, followed) : poolChartWide(figure, grouping, followed);
}

function poolChartWide(figure, grouping, followed) {
  const groups = poolGroups(figure, grouping);
  const colX = (index) => POOL.gutter + index * (POOL.cell + POOL.gap);
  const gapX = (index) => colX(index) - POOL.gap / 2;                       // middle of the gap in front of column `index`
  const width = colX(figure.surveys.length - 1) + POOL.cell + 6;
  const height = POOL.top + groups.length * POOL.row + 6;
  const parts = [];

  // which survey column follows each introduction, and which follows the flood
  const columnAfter = (day) => figure.surveys.findIndex((survey) => survey > day);
  const introColumns = figure.introductions.map(columnAfter);
  const floodColumn = columnAfter(figure.flood);

  // the flood: a band through all rows
  parts.push(s('rect', { x: gapX(floodColumn) - 4, y: 20, width: 8, height: height - 24, class: 'pool-flood' }));
  parts.push(s('text', { x: gapX(floodColumn), y: 12, class: 'pool-event pool-event-flood', 'text-anchor': 'middle' }, `flood, ${when(figure, figure.flood)}`));

  // header: introductions (in the gaps) and survey days (above the columns)
  figure.introductions.forEach((day, index) => {
    const xMid = Math.max(gapX(introColumns[index]), POOL.gutter - POOL.gap / 2);
    parts.push(s('text', { x: xMid, y: 12, class: 'pool-event', 'text-anchor': index === 0 ? 'end' : 'middle' }, `introduction, ${when(figure, day)}`));
  });
  figure.surveys.forEach((day, index) => {
    parts.push(s('text', { x: colX(index) + POOL.cell / 2, y: 36, class: 'pool-day', 'text-anchor': 'middle' }, when(figure, day)));
  });

  groups.forEach((group, rowIndex) => {
    const y = POOL.top + rowIndex * POOL.row;
    parts.push(s('text', { x: 0, y: y + 13, class: 'pool-row' }, group.label));
    parts.push(s('text', { x: 0, y: y + 28, class: 'pool-row-sub' }, `${group.pools.length} pools`));

    // arrival marks: in which gaps did this group receive fragments?
    figure.introductions.forEach((day, index) => {
      const receives = grouping === 'fragments' ? true : index < group.level;
      if (!receives) return;
      const xMid = gapX(introColumns[index]);
      const partial = grouping === 'fragments' && index > 0;                  // only some pools of a fragments group
      parts.push(s('path', { d: `M${xMid - 4} ${y + 6}h8l-4 7z`, class: `pool-arrival${partial ? ' is-partial' : ''}` }));
      parts.push(s('line', { x1: xMid, x2: xMid, y1: y + 13, y2: y + 30, class: `pool-arrival-stem${partial ? ' is-partial' : ''}` }));
    });

    figure.surveys.forEach((day, surveyIndex) => parts.push(poolCell(group, surveyIndex, day, colX(surveyIndex), y, followed)));
  });

  return s('svg', { class: 'pool-chart', viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': poolSummary(figure, groups, false), dataset: { study: figure.study, grouping, layout: 'wide' } }, parts);
}

const TALL = { gutter: 46, gap: 10, head: 38, row: 58, event: 24 };

function poolChartTall(figure, grouping, followed) {
  const groups = poolGroups(figure, grouping);
  const colX = (index) => TALL.gutter + index * (POOL.cell + TALL.gap);
  const width = colX(groups.length - 1) + POOL.cell + 4;
  const parts = [];

  // column heads: the groups
  groups.forEach((group, index) => {
    const [first, ...rest] = group.label.split(' per ');
    parts.push(s('text', { x: colX(index) + 4, y: 13, class: 'pool-row' }, first));
    parts.push(s('text', { x: colX(index) + 4, y: 28, class: 'pool-row-sub' }, `${rest.length ? `per ${rest[0]}, ` : ''}${group.pools.length} pools`));
  });

  // what happened before each survey: an introduction, or the flood
  const rowAfter = (day) => figure.surveys.findIndex((survey) => survey > day);
  const before = figure.surveys.map(() => null);
  figure.introductions.forEach((day, index) => { before[rowAfter(day)] = { kind: 'introduction', day, index }; });
  before[rowAfter(figure.flood)] = { kind: 'flood', day: figure.flood };

  let y = TALL.head;
  figure.surveys.forEach((day, surveyIndex) => {
    const event = before[surveyIndex];
    if (event?.kind === 'flood') {
      parts.push(s('rect', { x: 0, y: y + 8, width, height: 8, class: 'pool-flood' }));
      parts.push(s('text', { x: 0, y: y + 5, class: 'pool-event pool-event-flood' }, `flood, ${when(figure, event.day)}`));
    } else if (event) {
      parts.push(s('text', { x: 0, y: y + 14, class: 'pool-event' }, `introduction, ${when(figure, event.day)}`));
      groups.forEach((group, groupIndex) => {
        const receives = grouping === 'fragments' ? true : event.index < group.level;
        if (!receives) return;
        const xMid = colX(groupIndex) + POOL.cell - 10;
        const partial = grouping === 'fragments' && event.index > 0;
        parts.push(s('line', { x1: xMid, x2: xMid, y1: y + 2, y2: y + 12, class: `pool-arrival-stem${partial ? ' is-partial' : ''}` }));
        parts.push(s('path', { d: `M${xMid - 4} ${y + 12}h8l-4 7z`, class: `pool-arrival${partial ? ' is-partial' : ''}` }));
      });
    }
    if (event) y += TALL.event;
    parts.push(s('text', { x: 0, y: y + 13, class: 'pool-day' }, when(figure, day)));
    groups.forEach((group, groupIndex) => parts.push(poolCell(group, surveyIndex, day, colX(groupIndex), y, followed)));
    y += TALL.row;
  });

  return s('svg', { class: 'pool-chart is-tall', viewBox: `0 0 ${width} ${y}`, role: 'img', 'aria-label': poolSummary(figure, groups, true), dataset: { study: figure.study, grouping, layout: 'tall' } }, parts);
}

/**
 * The pool chart as an ordinary table. Counts and the introductions received
 * before a survey stand in rows of their own, so that no cell holds two numbers.
 */
export function poolTable(figure, grouping) {
  const groups = poolGroups(figure, grouping);
  const byNumber = grouping === 'number';
  const counts = (pools) => figure.surveys.map((day, index) => {
    const count = poolCount(pools, index);
    return h('td', { class: 'num' }, share(count.yes, count.n), count.missing ? hidden(`, ${count.missing} without a record`) : null);
  });
  return h('table', { class: 'plain-table pool-table', id: 'pool-table' },
    h('caption', {}, 'Pools with hydrilla at each survey', byNumber ? ', and the introductions each group had received before it' : ''),
    h('thead', {}, h('tr', {},
      h('th', { scope: 'col' }, 'Pools'), byNumber ? h('th', { scope: 'col' }, 'Row') : null,
      figure.surveys.map((day) => h('th', { scope: 'col', class: 'num' }, when(figure, day, { capital: true }))))),
    groups.map((group) => h('tbody', { dataset: { level: group.level } },
      h('tr', {},
        h('th', { scope: 'rowgroup', rowspan: byNumber ? 2 : null }, group.label),
        byNumber ? h('th', { scope: 'row', class: 'pool-table-row' }, 'with hydrilla') : null,
        counts(group.pools)),
      byNumber ? h('tr', { class: 'pool-table-received' },
        h('th', { scope: 'row', class: 'pool-table-row' }, 'introductions received before'),
        figure.surveys.map((day) => h('td', { class: 'num' }, String(receivedBy(group.level, day, figure.introductions))))) : null)),
    h('tfoot', {}, h('tr', {},
      h('th', { scope: 'row', colspan: byNumber ? 2 : null }, 'All pools'),
      counts(figure.pools))));
}

// ---------------------------------------------------------------------------
// 4. The ponds of the survey, sorted the way the published trees sort them
// ---------------------------------------------------------------------------

export function treeFigure(figure, openPrediction) {
  return h('div', { class: 'tree-fig', dataset: { study: figure.study } },
    figure.species.map((species) =>
      h('section', { class: 'tree-species', 'aria-labelledby': `tree-${species.id}` },
        h('h3', { id: `tree-${species.id}` }, `${species.name}: caught in ${share(species.caught, figure.ponds)} ponds`),
        h('ul', { class: 'counts-list' }, species.leaves.map((leaf) =>
          h('li', { class: 'counts-row' },
            dotArray(leaf.yes, leaf.n),
            h('span', { class: 'counts-number' }, share(leaf.yes, leaf.n)),
            h('span', { class: 'counts-label' }, leaf.label, h('span', { class: 'counts-detail' }, leaf.detail)),
            h('button', { type: 'button', class: 'link-button counts-go', dataset: { goto: leaf.prediction }, onclick: () => openPrediction(leaf.prediction) },
              'Prediction', hidden(` behind this count: ${leaf.label}`))))))));
}

export function performanceTable(figure) {
  return h('table', { class: 'plain-table is-narrow' },
    h('caption', {}, figure.performanceNote),
    h('thead', {}, h('tr', {}, ['Tree', 'Misclassified', 'Sensitivity', 'Specificity'].map((label, index) => h('th', { scope: 'col', class: index ? 'num' : null }, label)))),
    h('tbody', {}, figure.performance.map((row) =>
      h('tr', {},
        h('th', { scope: 'row' }, row.tree),
        h('td', { class: 'num' }, `${row.misclassified}%`),
        h('td', { class: 'num' }, row.sensitivity.toFixed(2)),
        h('td', { class: 'num' }, row.specificity.toFixed(2))))));
}

// ---------------------------------------------------------------------------
// 5. The laboratory design: sixteen combinations, eleven rates
// ---------------------------------------------------------------------------

/** Rate of arrival as the paper's Table 1 prints it: two decimals, trailing zeros dropped. */
export function formatRate(size, everyDays) {
  return String(Number((size / everyDays).toFixed(2)));
}

export function designGrid(figure) {
  return h('table', { class: 'design-grid', dataset: { study: figure.study } },
    h('caption', {}, `Rate of arrival in ${figure.rateUnit}; each cell has ${figure.replicates} populations`),
    h('thead', {},
      h('tr', {}, h('td', {}), h('th', { scope: 'colgroup', colspan: figure.sizes.length, class: 'design-axis' }, 'Animals per event')),
      h('tr', {}, h('th', { scope: 'col', class: 'design-axis' }, 'One event every'), figure.sizes.map((size) => h('th', { scope: 'col', class: 'num' }, String(size))))),
    h('tbody', {}, figure.everyDays.map((days) =>
      h('tr', {},
        h('th', { scope: 'row' }, `${days} days`),
        figure.sizes.map((size) =>
          h('td', { class: 'design-cell', style: `--share:${(size / days / (Math.max(...figure.sizes) / Math.min(...figure.everyDays))).toFixed(3)}` },
            h('span', { class: 'design-rate' }, formatRate(size, days)),
            h('span', { class: 'design-bar', 'aria-hidden': 'true' })))))));
}

// ---------------------------------------------------------------------------
// 6. One estimate under several analyses: dots with intervals on a shared axis
// ---------------------------------------------------------------------------

const FOREST = { width: 320, height: 26, pad: 10 };

/** An estimate with four decimals, the precision at which the rows can be told apart. */
export function formatEstimate(value, digits = 4) {
  const text = value.toFixed(digits);
  return Number(text) === 0 ? '0' : text.replace('-', '−');
}

const FOREST_WORD = {
  added: { archived: 'as in the data file', designed: 'only where introduced' },
  number: { coded: 'as coded', received: 'as received' },
  time: { flood: 'flood phase', day: 'survey day' },
};

/**
 * `robustness` comes from an evidence record in the evidence file: one row per
 * version of the analysis, each with { added, number, time, estimate, low, high }.
 * Every row is drawn on the same axis, with a dashed line at zero ('no effect'),
 * and its numbers are printed beside it. The three choices that make up a
 * version stand in columns of their own, so that rows can be compared choice by choice.
 */
export function forestPlot(robustness, studyId) {
  const values = robustness.rows.flatMap((row) => [row.low, row.high]).concat(0);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = (value) => FOREST.pad + ((value - min) / (max - min)) * (FOREST.width - 2 * FOREST.pad);
  const strip = (row) => s('svg', { class: 'forest-strip', viewBox: `0 0 ${FOREST.width} ${FOREST.height}`, 'aria-hidden': 'true', focusable: 'false' },
    s('line', { x1: x(0), x2: x(0), y1: 0, y2: FOREST.height, class: 'forest-zero' }),
    s('line', { x1: x(row.low), x2: x(row.high), y1: FOREST.height / 2, y2: FOREST.height / 2, class: 'forest-interval' }),
    s('circle', { cx: x(row.estimate), cy: FOREST.height / 2, r: 4.6, class: 'forest-dot' }));
  // Zero is always labelled; the ends of the axis only where their labels have room beside it.
  const ticks = [0, min, max].filter((tick, index, all) => all.indexOf(tick) === index && (tick === 0 || Math.abs(x(tick) - x(0)) > 56));
  const axis = s('svg', { class: 'forest-strip forest-axis', viewBox: `0 0 ${FOREST.width} 20`, 'aria-hidden': 'true', focusable: 'false' },
    s('line', { x1: FOREST.pad, x2: FOREST.width - FOREST.pad, y1: 0.5, y2: 0.5, class: 'forest-axis-line' }),
    ticks.map((tick) => [
      s('line', { x1: x(tick), x2: x(tick), y1: 0, y2: 4, class: 'forest-axis-line' }),
      s('text', { x: x(tick), y: 16, class: 'forest-tick', 'text-anchor': x(tick) < 24 ? 'start' : x(tick) > FOREST.width - 24 ? 'end' : 'middle' }, formatEstimate(tick)),
    ]));
  const excludesZero = (row) => row.low > 0 || row.high < 0;
  const clear = robustness.rows.filter(excludesZero).length;
  return h('div', { class: 'forest', dataset: { study: studyId } },
    h('p', { class: 'forest-title' }, `Effect of the number of introductions on the ${robustness.quantity}`, h('span', { class: 'forest-unit' }, ` ${robustness.unit}`)),
    scrollBox(h('table', { class: 'forest-table' },
      h('caption', { class: 'visually-hidden' }, `Effect of the number of introductions on the ${robustness.quantity}, under eight ways of analysing the same data`),
      h('thead', {}, h('tr', {}, ['Added cover', 'Number', 'Time'].map((label) => h('th', { scope: 'col' }, label)),
        h('th', { scope: 'col' }, hidden('Estimate and interval, drawn')), h('th', { scope: 'col', class: 'num' }, 'Estimate (interval)'))),
      h('tbody', {}, robustness.rows.map((row) =>
        h('tr', { class: `forest-row${row.id === robustness.asPublished ? ' is-published' : ''}`, dataset: { row: row.id, clear: String(excludesZero(row)) } },
          h('td', {}, FOREST_WORD.added[row.added], row.id === robustness.asPublished ? hidden(' (the analysis as the authors archived it)') : null),
          h('td', {}, FOREST_WORD.number[row.number]),
          h('td', {}, FOREST_WORD.time[row.time]),
          h('td', { class: 'forest-cell' }, strip(row)),
          h('td', { class: 'num forest-number' }, formatEstimate(row.estimate),
            h('span', { class: 'forest-range' }, ` (${formatEstimate(row.low)} to ${formatEstimate(row.high)})`),
            hidden(excludesZero(row) ? '; the interval excludes zero' : '; the interval includes zero'))))),
      h('tfoot', { 'aria-hidden': 'true' }, h('tr', {}, h('td', { colspan: 3 }), h('td', { class: 'forest-cell' }, axis), h('td', {}))))),
    h('p', { class: 'forest-note' }, `Shaded row: the analysis as the authors archived it. Dashed line: no effect. Interval: ${robustness.interval}. `,
      `In ${clear} of ${robustness.rows.length} versions the interval excludes zero. Values are shown with four decimals.`,
      robustness.rows.some((row) => row.singularResamples) ? ` Resamples in which the model estimated no variance between pools: ${robustness.rows.map((row) => row.singularResamples).join(', ')} (rows in this order, of ${robustness.resamples} each).` : ''));
}
