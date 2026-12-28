/*
 * The three questions of the side-by-side view, and the small models behind them.
 *
 *   What can we actually conclude?         statements that sound alike, checked against what the papers publish
 *   What are we holding constant?          four comparisons behind 'more propagule pressure', and how two components act together
 *   What changes when we change the definition of success?
 *
 * The models come from data/conclusions.json; their verdicts are derived in
 * the browser by conclude.js. This module is loaded only when it is needed.
 */

import { h, s, hidden, replace, scrollBox } from './dom.js';
import { db, state, writeHash, loadExtra, questionHref } from './store.js';
import { evaluate as evaluateChoice } from './rules.js';
import * as conclude from './conclude.js';
import { badge, studyName, studyCountWord, outcomeIcon, kindTag, refDisclosure, choiceGroup, facts, formatNumber } from './parts.js';
import { dotArray } from './charts.js';
import { additivityCharts } from './deeper.js';

let actions = {};
export function connect(appActions) { actions = appActions; }

// ---------------------------------------------------------------------------
// State of the open model, mirrored in the address bar as  with=x:22;assume:archive
// ---------------------------------------------------------------------------

function readModelState(model) {
  const values = Object.fromEntries(model.parameters.map((parameter) => [parameter.id, String(parameter.default)]));
  let active = [];
  for (const part of String(state.with ?? '').split(';')) {
    const [name, value] = part.split(':');
    if (name === 'assume') active = (value ?? '').split(',').filter((id) => (model.assumptions ?? []).some((assumption) => assumption.id === id));
    else if (model.parameters.some((parameter) => parameter.id === name) && value) {
      const parameter = model.parameters.find((entry) => entry.id === name);
      try {
        const wanted = conclude.parseFraction(value);
        if (conclude.parameterValues(parameter).some((allowed) => conclude.sameFraction(allowed, wanted))) values[name] = value;
      } catch { /* an unreadable value keeps the default */ }
    }
  }
  return { values, active };
}

function modelStateText(model, current) {
  const parts = model.parameters.filter((parameter) => current.values[parameter.id] !== String(parameter.default)).map((parameter) => `${parameter.id}:${current.values[parameter.id]}`);
  if (current.active.length) parts.push(`assume:${current.active.join(',')}`);
  return parts.join(';') || null;
}

function writeModelState(model, current) {
  state.with = modelStateText(model, current);
  writeHash();
}

// While the questions are drawn: how many examples were drawn, and whether something in the address was not understood.
let cardsDrawn = 0;
let addressRepaired = false;

// ---------------------------------------------------------------------------
// One model
// ---------------------------------------------------------------------------

/** The two sides of a quantity written as 'a / b', or null if the expression is not a plain ratio. */
function ratioParts(expression) {
  let depth = 0;
  let at = -1;
  for (let i = 0; i < expression.length; i += 1) {
    const sign = expression[i];
    if (sign === '(') depth += 1;
    else if (sign === ')') depth -= 1;
    else if (depth === 0 && (sign === '+' || sign === '-' || sign === '*')) return null;
    else if (depth === 0 && sign === '/') { if (at !== -1) return null; at = i; }
  }
  return at === -1 ? null : [expression.slice(0, at), expression.slice(at + 1)];
}

/** A quantity as text. A share keeps its counts ('10 of 12'), so that a reduced fraction never hides the denominator. */
function quantityText(quantity, value, names, model) {
  const number = conclude.fractionNumber(value);
  const exact = conclude.fractionText(value).replace('-', '−');
  if (quantity.format === 'share') {
    // A named ratio still refers to the original sample, even when its evaluated fraction is reduced.
    const reference = model.constants?.[quantity.expr];
    const parts = ratioParts(typeof reference === 'string' ? reference : quantity.expr);
    const sides = parts ? parts.map((side) => conclude.evaluate(side, names)) : null;
    const counts = sides && sides.every((side) => side.d === 1n) ? `${conclude.fractionText(sides[0])} of ${conclude.fractionText(sides[1])}` : exact;
    const percent = `${Math.round(number * 1000) / 10}%`;
    if (model.id === 'sametotal') return [h('strong', {}, percent), h('span', { class: 'small' }, ` (${counts})`)];
    return `${counts} (${percent})`;
  }
  if (quantity.format === 'points') return `${number > 0 ? '+' : ''}${formatNumber(number * 100, 3)} points${value.d === 1n ? '' : ` (${exact})`}`;
  return value.d === 1n ? exact : `${formatNumber(number, 4)} (${exact})`;
}

function quantityRows(model, names) {
  const groups = [];
  for (const quantity of model.quantities) {
    const key = quantity.group ?? '';
    let group = groups.find((entry) => entry.key === key && key);
    if (!group) { group = { key, items: [] }; groups.push(group); }
    group.items.push(quantity);
  }
  return groups.map((group) => h('div', { class: 'q-group' },
    group.key ? h('p', { class: 'q-group-label' }, group.key) : null,
    h('dl', { class: 'q-list' }, group.items.map((quantity) => {
      const value = names[quantity.id];
      const number = conclude.fractionNumber(value);
      return h('div', { class: `q q-${quantity.format}`, dataset: { quantity: quantity.id } },
        h('dt', {}, quantity.label),
        h('dd', {},
          quantity.format === 'share' ? h('span', { class: 'q-bar', 'aria-hidden': 'true' }, h('span', { style: `width:${Math.max(0, Math.min(1, number)) * 100}%` })) : null,
          h('span', { class: 'q-value' }, quantityText(quantity, value, names, model))));
    }))));
}

/** Two small drawings for the model about seeing and making: an arrow from X to Y, and a hidden common cause. */
function causalDrawing() {
  const node = (x, y, label, hiddenCause = false) => [
    s('circle', { cx: x, cy: y, r: 15, class: hiddenCause ? 'dag-node is-hidden' : 'dag-node' }),
    s('text', { x, y: y + 4, class: 'dag-label', 'text-anchor': 'middle' }, label)];
  const arrow = (x1, y1, x2, y2) => s('line', { x1, y1, x2, y2, class: 'dag-edge', 'marker-end': 'url(#dag-arrow)' });
  return h('figure', { class: 'dag' },
    s('svg', { viewBox: '0 0 330 96', role: 'img', 'aria-label': 'Two possible stories behind the same table. Left: the connection acts on the fish. Right: a hidden common cause drives both the connection and the fish, and the connection itself does nothing.' },
      s('defs', {}, s('marker', { id: 'dag-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0 10 5 0 10Z', class: 'dag-head' }))),
      node(30, 66, 'X'), node(120, 66, 'Y'), arrow(46, 66, 104, 66),
      s('text', { x: 75, y: 14, class: 'dag-title', 'text-anchor': 'middle' }, 'The connection acts'),
      node(215, 66, 'X'), node(305, 66, 'Y'), node(260, 26, 'U', true), arrow(248, 37, 226, 54), arrow(272, 37, 294, 54),
      s('text', { x: 260, y: 92, class: 'dag-title', 'text-anchor': 'middle' }, 'A hidden cause drives both')),
    h('figcaption', { class: 'small' }, 'X: the pond receives reservoir water. Y: Bluegill were caught. U: something unrecorded, for example how often people visit. Both stories reproduce the published table; they disagree on what connecting a pond would do (an effect of 136/341, or none).'));
}

function modelCard(model) {
  const data = db.conclusions;
  const current = readModelState(model);
  cardsDrawn += 1;
  if (cardsDrawn === 1 && modelStateText(model, current) !== state.with) {      // a value that this example does not have came with the address
    state.with = modelStateText(model, current);
    addressRepaired = true;
  }
  const out = h('div', { class: 'model-out', id: `model-out-${model.id}`, 'aria-live': 'polite' });
  const list = h('ol', { class: 'statements', id: `statements-${model.id}` });
  const valueOutputs = {};
  // a drawing that follows the setting (so far: the counts of day 42 against 'the effects add up')
  const drawing = model.diagram === 'additivity' ? h('div', { class: 'model-drawing', id: `model-drawing-${model.id}` }) : null;
  const draw = () => {
    if (!drawing) return;
    const source = current.values.source === '1' ? 'archive' : 'figure';
    if (db.extra.deeper) replace(drawing, additivityCharts(db.extra.deeper, source));
    else {
      replace(drawing, h('p', { class: 'small' }, 'Loading the chart…'));
      loadExtra('deeper', 'data/deeper.json').then(draw).catch((error) => replace(drawing, h('p', { class: 'small' }, `The chart could not be loaded (${error.message}). The numbers on the right are not affected.`)));
    }
  };

  const update = () => {
    const values = Object.fromEntries(Object.entries(current.values).map(([name, value]) => [name, conclude.parseFraction(value)]));
    const names = conclude.namesIn(model, values);
    const allowed = (model.constraints ?? []).every((text) => conclude.evaluate(text, names) === true);
    for (const parameter of model.parameters) {
      const value = current.values[parameter.id];
      valueOutputs[parameter.id].textContent = parameter.options ? parameter.options[Number(value) - Number(parameter.min)] : value.replace('-', '−');
    }
    replace(out, allowed ? quantityRows(model, names) : h('p', { class: 'small' }, 'This combination did not occur in the experiment.'));
    replace(list, model.statements.map((statement) => {
      const result = conclude.verdict(model, statement, current.active);
      const label = data.verdicts.find((entry) => entry.id === result.verdict);
      const here = allowed ? conclude.holdsAt(model, statement, values) : null;
      const base = conclude.verdict(model, statement, []).verdict;
      return h('li', { class: `statement-row verdict-${result.verdict}`, dataset: { statement: statement.id, verdict: result.verdict } },
        h('span', { class: 'verdict' }, h('span', { class: 'verdict-symbol', 'aria-hidden': 'true' }, label.symbol), ' ', label.label),
        h('div', { class: 'statement-body' },
          h('p', { class: 'statement-claim' }, statement.text),
          h('p', { class: 'statement-reason' }, result.reason,
            here === null || result.missing.length ? null : ` At the setting shown it is ${here ? 'true' : 'false'}.`,
            current.active.length && result.verdict !== base ? ' This depends on what you chose to assume.' : null),
          statement.note ? h('p', { class: 'small' }, statement.note) : null,
          result.verdict === 'open' && statement.needs ? h('p', { class: 'small' }, h('strong', {}, 'What would settle it: '), statement.needs) : null,
          result.missing.length ? h('p', { class: 'small' }, h('strong', {}, 'Why that is not given: '), result.missing[0].why) : null,
          statement.kind ? kindTag(statement.kind, data.kinds) : null));
    }));
    draw();
    writeModelState(model, current);
  };

  const control = (parameter) => {
    const id = `p-${model.id}-${parameter.id}`;
    const values = conclude.parameterValues(parameter).map(conclude.fractionText);
    valueOutputs[parameter.id] = h('output', { class: 'p-value', for: id });
    const set = (value) => { current.values[parameter.id] = value; update(); };
    let input;
    if (parameter.options && parameter.options.length <= 3) {
      input = h('span', { class: 'choice-options', role: 'radiogroup', 'aria-labelledby': `${id}-label` }, parameter.options.map((label, index) =>
        h('label', { class: 'option' },
          h('input', { type: 'radio', name: id, value: values[index], checked: current.values[parameter.id] === values[index], onchange: () => set(values[index]) }),
          h('span', {}, label))));
    } else if (parameter.options) {
      input = h('select', { id, onchange: (event) => set(event.target.value) }, parameter.options.map((label, index) =>
        h('option', { value: values[index], selected: current.values[parameter.id] === values[index] }, label)));
    } else {
      input = h('input', { type: 'range', id, min: 0, max: values.length - 1, step: 1, value: Math.max(0, values.indexOf(current.values[parameter.id])),
        'aria-valuetext': current.values[parameter.id],
        oninput: (event) => { event.target.setAttribute('aria-valuetext', values[Number(event.target.value)]); set(values[Number(event.target.value)]); } });
    }
    return h('div', { class: 'p', dataset: { parameter: parameter.id } },
      h('label', { class: 'p-label', id: `${id}-label`, for: parameter.options && parameter.options.length <= 3 ? null : id }, parameter.label),
      h('div', { class: 'p-input' }, input, parameter.options ? hidden(valueOutputs[parameter.id]) : valueOutputs[parameter.id]),
      parameter.note ? h('p', { class: 'small' }, parameter.note) : null);
  };

  const card = h('article', { class: 'model', id: `model-${model.id}`, dataset: { model: model.id, study: model.study ?? 'none' }, 'aria-labelledby': `model-h-${model.id}` },
    h('header', { class: 'model-head' },
      h('p', { class: 'model-kicker' }, model.study ? studyName(model.study) : `All ${studyCountWord()} studies`, ' · ', kindTag(model.kind, data.kinds), ' · ', h('span', { class: 'model-title' }, model.title)),
      h('h3', { id: `model-h-${model.id}`, tabindex: '-1' }, db.question[model.id]?.ask ?? model.title),
      db.question[model.id] ? h('p', { class: 'in-short', id: `model-answer-${model.id}` }, h('strong', {}, 'In short: '), db.question[model.id].answer) : null,
      h('p', { class: 'model-question' }, model.question),
      h('p', { class: 'model-intro' }, model.intro)),
    model.diagram === 'scm' ? causalDrawing() : null,
    drawing,
    h('div', { class: 'model-grid' },
      h('div', { class: 'model-controls' },
        model.parameters.map(control),
        (model.presets ?? []).length ? h('p', { class: 'presets' }, model.presets.map((preset) =>
          h('button', { type: 'button', class: 'button', onclick: () => {
            for (const [name, value] of Object.entries(preset.set)) current.values[name] = String(value);
            for (const parameter of model.parameters) {
              const values = conclude.parameterValues(parameter).map(conclude.fractionText);
              const input = card.querySelector(`#p-${model.id}-${parameter.id}`);
              if (input?.type === 'range') input.value = values.indexOf(current.values[parameter.id]);
              else if (input) input.value = current.values[parameter.id];
              for (const radio of card.querySelectorAll(`input[name="p-${model.id}-${parameter.id}"]`)) radio.checked = radio.value === current.values[parameter.id];
            }
            update();
          } }, preset.label))) : null,
        (model.assumptions ?? []).length ? h('fieldset', { class: 'assumptions' },
          h('legend', {}, 'Add an assumption'),
          model.assumptions.map((assumption) => h('label', { class: 'assumption' },
            h('input', { type: 'checkbox', value: assumption.id, checked: current.active.includes(assumption.id),
              onchange: (event) => { current.active = model.assumptions.map((entry) => entry.id).filter((id) => (id === assumption.id ? event.target.checked : current.active.includes(id))); update(); } }),
            h('span', {}, h('span', { class: 'assumption-label' }, assumption.label), h('span', { class: 'small' }, ` ${assumption.why}`))))) : null),
      out),
    h('h4', { class: 'statements-h' }, 'What follows?'),
    list,
    refDisclosure(model.refs.filter((ref) => db.doc[ref.doc]), 'Where do the numbers come from?'));
  update();
  return card;
}

/** A row of buttons for the models of a lens, and the open model below it. */
function modelPicker(ids, heading) {
  const open = ids.includes(state.model) ? state.model : ids[0];
  const button = (id) => h('button', { type: 'button', class: `button${id === open ? ' is-primary' : ''}`, 'aria-pressed': String(id === open), dataset: { model: id },
    onclick: () => actions.setState({ model: id, with: null }, `Question: ${db.question[id]?.ask ?? db.model[id].title}`) },
  db.model[id].study ? badge(db.model[id].study) : null, ' ', db.question[id]?.ask ?? db.model[id].title);
  // many examples are sorted by study, so that the row can be scanned
  const grouped = ids.length > 5;
  const groups = [...db.data.studies.map((study) => ({ label: study.label, study: study.id, ids: ids.filter((id) => db.model[id].study === study.id) })),
    { label: `All ${studyCountWord()} studies`, study: null, ids: ids.filter((id) => !db.model[id].study) }].filter((group) => group.ids.length);
  return h('div', { class: 'model-area' },
    heading ? h('h3', { class: 'model-area-h' }, heading) : null,
    ids.length > 1 ? h('div', { class: `model-tabs${grouped ? ' is-grouped' : ''}`, role: 'group', 'aria-label': 'Questions to examine' },
      grouped
        ? groups.map((group) => h('div', { class: 'model-tab-group', role: 'group', 'aria-label': group.label, dataset: { study: group.study ?? 'none' } },
          h('span', { class: 'model-tab-label', 'aria-hidden': 'true' }, group.label), h('span', { class: 'model-tab-buttons' }, group.ids.map(button))))
        : ids.map(button)) : null,
    modelCard(db.model[open]));
}

// ---------------------------------------------------------------------------
// The tables behind the third question: where a difference in cover comes from, and who enters a test
// ---------------------------------------------------------------------------

export function decomposition(table) {
  const select = h('select', { id: 'split-select' }, table.comparisons.map((item) => h('option', { value: item.id }, item.label)));
  const out = h('div', { class: 'split-out', 'aria-live': 'polite' });
  const bar = (label, value, interval, scale) => h('div', { class: 'split-row' },
    h('span', { class: 'split-label' }, label),
    h('span', { class: 'split-track', 'aria-hidden': 'true' },
      h('span', { class: `split-bar${value < 0 ? ' is-negative' : ''}`, style: `width:${(Math.abs(value) / scale) * 50}%; ${value < 0 ? 'right' : 'left'}:50%` })),
    h('span', { class: 'split-value' }, `${formatNumber(value, 3)} points`, h('span', { class: 'small' }, ` (${formatNumber(interval[0], 3)} to ${formatNumber(interval[1], 3)})`)));
  const update = () => {
    const item = table.comparisons.find((entry) => entry.id === select.value);
    const scale = Math.max(Math.abs(item.difference), Math.abs(item.throughShare), Math.abs(item.throughCover), 1);
    const includesZero = (interval) => interval[0] <= 0 && interval[1] >= 0;
    replace(out,
      scrollBox(h('table', { class: 'plain-table is-narrow' },
        h('caption', { class: 'visually-hidden' }, `${item.a.label} and ${item.b.label}: share of pools with hydrilla, cover where present, mean cover of all pools`),
        h('thead', {}, h('tr', {}, ['Group', 'Pools with hydrilla', 'Cover where present', 'Mean cover of all pools'].map((label, index) => h('th', { scope: 'col', class: index ? 'num' : null }, label)))),
        h('tbody', {}, [item.a, item.b].map((group) => h('tr', {}, h('th', { scope: 'row' }, group.label),
          h('td', { class: 'num' }, `${formatNumber(group.share * 100, 3)}%`), h('td', { class: 'num' }, `${formatNumber(group.coverWherePresent, 3)}%`),
          h('td', { class: 'num' }, `${formatNumber(group.share * group.coverWherePresent, 3)}%`)))))),
      h('div', { class: 'split-bars' },
        bar('Difference in mean cover', item.difference, item.intervals.difference, scale),
        bar('through more pools with hydrilla', item.throughShare, item.intervals.throughShare, scale),
        bar('through more cover where it is present', item.throughCover, item.intervals.throughCover, scale)),
      h('p', { class: 'small' }, includesZero(item.intervals.throughShare) && includesZero(item.intervals.throughCover)
        ? 'Both parts have intervals that include zero: neither can be told from chance on its own.'
        : `The interval of the part ${includesZero(item.intervals.throughShare) ? 'through cover where present' : 'through the share of pools'} excludes zero${includesZero(item.intervals.throughShare) || includesZero(item.intervals.throughCover) ? '; the other part cannot be told from chance' : ', and so does the other'}.`,
        ` Intervals: ${table.interval}.`));
  };
  select.addEventListener('change', update);
  update();
  return h('section', { class: 'lens-table', id: 'decomposition', dataset: { study: 'armstrong2027' } },
    h('h3', {}, table.title), kindTag(table.kind, db.conclusions.kinds),
    h('p', { class: 'small' }, table.plain),
    h('p', {}, h('label', { for: 'split-select', class: 'choice-label' }, 'Comparison '), select),
    out, refDisclosure(table.refs));
}

/** Present at the end: an unbroken record since the flood, or a record that returns? */
export function presence(table) {
  const columns = Object.entries(table.columns);
  const total = (key) => table.rows.reduce((sum, row) => sum + row[key], 0);
  return h('section', { class: 'lens-table', id: 'presence', dataset: { study: 'armstrong2027' } },
    h('h3', {}, table.title), kindTag(table.kind, db.conclusions.kinds),
    h('p', { class: 'small' }, table.plain),
    scrollBox(h('table', { class: 'plain-table is-narrow' },
      h('caption', { class: 'visually-hidden' }, 'Rock pools with hydrilla at the end, by number of introductions'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Pools assigned'), h('th', { scope: 'col', class: 'num' }, 'Pools'), columns.map(([, label]) => h('th', { scope: 'col', class: 'num' }, label)))),
      h('tbody', {}, table.rows.map((row) => h('tr', {}, h('th', { scope: 'row' }, row.label), h('td', { class: 'num' }, String(row.pools)), columns.map(([key]) => h('td', { class: 'num' }, String(row[key])))))),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'all'), h('td', { class: 'num' }, String(total('pools'))), columns.map(([key]) => h('td', { class: 'num' }, String(total(key)))))))),
    h('p', { class: 'small' }, table.note),
    h('div', { class: 'cols' }, db.data.studies.map((study) => h('section', { class: 'col', dataset: { study: study.id } },
      h('h4', {}, studyName(study.id)), h('p', { class: 'small' }, table.perStudy[study.id])))),
    h('p', { class: 'small' }, 'In the chart of the pools, each kind of course can be highlighted: ',
      h('a', { href: '#view=numbers&figure=pools&course=back-after-flood' }, 'rock pools, survey by survey'), '.'),
    refDisclosure(table.refs));
}

export function selection(table) {
  const out = h('div', { class: 'selection-out', 'aria-live': 'polite' });
  let which = 'selected';
  const update = () => {
    const result = table.results.find((entry) => entry.id === which);
    replace(out,
      h('ul', { class: 'counts-list' }, table.groups.map((group) => h('li', { class: 'counts-row' },
        dotArray(which === 'selected' ? group.kept : group.assigned, group.assigned, { perRow: 15, size: 8, gap: 2 }),
        h('span', { class: 'counts-number' }, which === 'selected' ? `${group.kept} of ${group.assigned}` : `${group.assigned} of ${group.assigned}`),
        h('span', { class: 'counts-label' }, `pools ${group.label} enter the test`)))),
      facts([
        ['Absolute rate', `Mann–Whitney W = ${result.absoluteRate.W}, p = ${formatNumber(result.absoluteRate.p, 2)}`],
        ['Relative rate', result.relativeRate ? `Mann–Whitney W = ${result.relativeRate.W}, p = ${formatNumber(result.relativeRate.p, 2)}` : 'not defined for a pool that was empty two weeks earlier'],
        ['Reading', result.reading],
      ]),
      kindTag(result.kind, db.conclusions.kinds));
  };
  const picker = choiceGroup({ name: 'selection', label: 'Compare', current: which,
    options: table.results.map((entry) => ({ id: entry.id, label: entry.label })), onPick: (id) => { which = id; update(); } });
  update();
  return h('section', { class: 'lens-table', id: 'selection', dataset: { study: 'armstrong2027' } },
    h('h3', {}, table.title), kindTag(table.kind, db.conclusions.kinds),
    h('p', { class: 'small' }, table.plain),
    picker, out,
    h('p', { class: 'small' }, `All ${table.removed.withAbsoluteRateZero} pools that the selection removes have a defined absolute rate of exactly zero. `,
      `${table.directionOfChange.note} With the third introduction: ${table.directionOfChange.with.join(', ')}; without: ${table.directionOfChange.without.join(', ')}.`),
    refDisclosure(table.refs));
}

// ---------------------------------------------------------------------------
// The three lenses
// ---------------------------------------------------------------------------

function concludeLens(lens) {
  return modelPicker(lens.models);
}

function constantLens(lens) {
  const open = lens.questions.find((question) => question.id === state.model) ?? lens.questions[0];
  const result = evaluateChoice(db.data, db.defaultChoice);
  const findings = Object.values(db.finding).filter(({ finding }) => open.holds.includes(finding.holds));
  return [
    choiceGroup({ name: 'constant', label: 'The comparison', current: open.id, stacked: true,
      options: lens.questions.map((question) => ({ id: question.id, label: question.label, plain: question.plain })),
      onPick: (id) => actions.setState({ model: id, with: null }) }),
    h('p', { class: 'lens-plain' }, open.plain),
    h('div', { class: 'cols' }, db.data.studies.map((study) => {
      const own = findings.filter(({ prediction }) => prediction.study === study.id);
      return h('section', { class: 'col', dataset: { study: study.id } },
        h('h3', {}, studyName(study.id)),
        h('p', {}, open.perStudy[study.id]),
        own.length ? h('ul', { class: 'result-list' }, own.map(({ finding, prediction }) => h('li', {},
          outcomeIcon(result.finding[finding.id].outcome),
          h('span', {}, h('button', { type: 'button', class: 'link-button', 'aria-haspopup': 'dialog', dataset: { goto: finding.id }, onclick: () => actions.openDetail(prediction.id, finding.id) },
            `${prediction.short}: ${finding.label}`),
          hidden(` (${db.outcome[result.finding[finding.id].outcome].label})`)))))
          : h('p', { class: 'small' }, 'No evidence record makes this comparison.'));
    })),
    h('p', { class: 'small' }, lens.note),
    (open.models ?? []).length ? modelPicker(open.models, 'Try it') : null,
    open.id === 'moreEvents' ? modelPicker(['recency'], 'Why the number of events is never varied alone') : null,
  ];
}

function successLens(lens) {
  return [
    h('div', { class: 'cols' }, db.data.studies.map((study) => {
      const entry = lens.perStudy[study.id];
      return h('section', { class: 'col success-col', dataset: { study: study.id } },
        h('h3', {}, studyName(study.id)),
        facts([
          ['Reported', [h('strong', {}, entry.reported.label), `: ${entry.reported.plain}`]],
          ['Alternative', [h('strong', {}, entry.alternative.label), `: ${entry.alternative.plain}`]],
          ['Stays the same', entry.same],
          ['The question becomes', entry.target],
        ], 'facts success-facts'),
        h('h4', {}, 'Conclusions that stay'), h('ul', { class: 'bullet' }, entry.kept.map((text) => h('li', {}, text))),
        h('h4', {}, 'Conclusions that change'), h('ul', { class: 'bullet' }, entry.changed.map((text) => h('li', {}, text))),
        h('p', { class: 'small' }, h('strong', {}, 'Needed to answer the new question: '), entry.needs));
    })),
    modelPicker(lens.models, 'Try it'),
    presence(db.conclusions.tables.presence),
    h('p', { class: 'lens-plain' }, 'For the rock pools the same switch is shown with the data: ',
      h('a', { href: '#view=numbers&figure=cover' }, 'where a difference in cover comes from, and which pools enter a test'), '.'),
  ];
}

const RENDER = { conclude: concludeLens, constant: constantLens, success: successLens };

/** Every question that the application lets a reader examine, with its short answer and a link to the place. */
export function questionIndex() {
  const questions = db.data.questions ?? [];
  const groups = [...db.data.studies.map((study) => ({ label: study.label, study: study.id })), { label: `All ${studyCountWord()} studies`, study: null }]
    .map((group) => ({ ...group, items: questions.filter((question) => question.study === group.study) })).filter((group) => group.items.length);
  const kinds = db.conclusions?.kinds ?? [];
  const kindOf = (question) => question.kind ?? db.model[question.id]?.kind;
  return h('details', { class: 'more q-index', id: 'q-index', open: state.more === 'questions',
    ontoggle: (event) => { if (event.target.open) state.more = 'questions'; else if (state.more === 'questions') state.more = null; writeHash(); } },
  h('summary', {}, `All ${questions.length} questions, each with its short answer`),
  h('div', { class: 'q-groups' }, groups.map((group) => h('section', { class: 'q-group', dataset: { study: group.study ?? 'none' }, 'aria-label': group.label },
    h('p', { class: 'q-group-h' }, group.study ? badge(group.study) : null, ' ', h('strong', {}, group.label)),
    h('ul', { class: 'q-list' }, group.items.map((question) => h('li', { class: 'q-item', dataset: { question: question.id } },
      h('a', { class: 'q-ask', href: questionHref(question) }, question.ask),
      h('span', { class: 'q-answer' }, question.answer),
      kindOf(question) && kinds.length ? kindTag(kindOf(question), kinds) : null)))))));
}

/** The three questions, with one of them open. */
export function renderLenses(container) {
  const data = db.conclusions;
  const lens = data.lenses.find((entry) => entry.id === state.lens);
  const known = lens.questions ? lens.questions.map((question) => question.id) : lens.models;
  cardsDrawn = 0;
  addressRepaired = false;
  if (state.model !== null && !known.includes(state.model)) {                    // an example or comparison that this question does not have
    state.model = null;
    addressRepaired = true;
  }
  replace(container,
    questionIndex(),
    h('div', { class: 'lens-tabs', role: 'group', 'aria-label': 'Questions' }, data.lenses.map((entry) =>
      h('button', { type: 'button', class: `lens-tab${entry.id === lens.id ? ' is-open' : ''}`, 'aria-pressed': String(entry.id === lens.id), dataset: { lens: entry.id },
        onclick: () => actions.setState({ lens: entry.id, model: null, with: null }, `Question: ${entry.title}`) }, entry.title))),
    h('section', { class: 'lens', id: `lens-${lens.id}`, 'aria-labelledby': 'lens-h' },
      h('h2', { id: 'lens-h', tabindex: '-1' }, lens.title),
      h('p', { class: 'lens-intro' }, lens.plain),
      h('ul', { class: 'legend kinds' }, data.kinds.map((kind) => h('li', {}, kindTag(kind.id, data.kinds)))),
      RENDER[lens.id](lens)));
  if (!cardsDrawn && state.with !== null) {
    state.with = null;
    addressRepaired = true;
  }
  if (addressRepaired) writeHash();                                              // the address holds only what was understood
}
