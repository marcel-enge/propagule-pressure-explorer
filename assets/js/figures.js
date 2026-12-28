/*
 * The view 'Numbers': what stands behind the results, one figure at a time.
 *
 *   design   Drake et al.: 16 combinations of size and rhythm; what each population was due
 *   trees    Kizuka et al.: 64 ponds as the published trees sort them; how good a tree is depends on the measure
 *   pools    Armstrong et al.: 90 pools, survey by survey; one pool can be followed
 *   rates    Armstrong et al.: the rate results under eight ways of analysing the same data
 *   cover    Armstrong et al.: where a difference in cover comes from, and which pools enter a test
 */

import { h, replace, hidden, share, announce, scrollBox } from './dom.js';
import { db, state, choice, writeHash, repoFileUrl, loadExtra } from './store.js';
import { evaluate } from './rules.js';
import { badge, outcomeIcon, basisTag, refDisclosure, noteDisclosure, choiceGroup, viewHeading, facts } from './parts.js';
import { dotArray, poolChart, poolTable, poolGroups, poolCount, poolCourses, receivedBy, when, treeFigure, performanceTable, designGrid, formatRate, forestPlot } from './charts.js';

/** Set by app.js: { setState, openDetail, goTo }. */
let actions = {};
export function connect(appActions) { actions = appActions; }

const FIGURE_TABS = [
  { id: 'design', figure: 'drakeDesign', label: 'Laboratory: the design' },
  { id: 'trees', figure: 'kizukaTrees', label: 'Ponds: the trees' },
  { id: 'pools', figure: 'armstrongPools', label: 'Rock pools: survey by survey' },
  { id: 'rates', figure: 'armstrongRates', label: 'Rock pools: the rates' },
  { id: 'cover', figure: null, label: 'Rock pools: cover' },
];

/** Numbers: a choice of five figures, one at a time, each with its sources. */
export function renderNumbers(container) {
  const tab = FIGURE_TABS.find((entry) => entry.id === state.figure);
  const figure = tab.figure ? db.data.figures[tab.figure]
    : { study: 'armstrong2027', title: 'where a difference in cover comes from', caption: 'Mean cover has two ingredients: how many pools hold any hydrilla, and how much the occupied pools hold. The article models them separately. Both figures are our own calculations from the authors’ archived data.' };
  const body = { design: designFigure, trees: treesFigure, pools: poolFigure, rates: ratesFigure, cover: coverFigure }[tab.id](figure);

  replace(container,
    h('div', { class: 'wrap' },
      viewHeading('view-h', 'The numbers behind the results',
        'One mark is one population, pond or pool, so every share can be counted. Each study keeps its own outcome and its own time axis. Nothing is put on a common scale, because the outcomes are different things.'),
      choiceGroup({ name: 'figure', label: 'Figure', options: FIGURE_TABS.map((entry) => ({ id: entry.id, label: entry.label })), current: state.figure,
        onPick: (value) => actions.setState({ figure: value }) }),
      h('article', { class: 'figure', id: `fig-${tab.id}`, dataset: { study: figure.study, figure: tab.id }, 'aria-labelledby': 'figure-h' },
        h('h2', { id: 'figure-h', tabindex: '-1' }, badge(figure.study), ' ', db.study[figure.study].label, ': ', figure.title),
        h('p', { class: 'figure-caption' }, figure.caption),
        body,
        figure.study === 'armstrong2027' ? archiveCredit() : null,
        tab.id === 'trees' ? h('p', { class: 'figure-attribution' }, 'Counts regrouped from Kizuka et al. (2014), ',
          h('a', { href: 'https://doi.org/10.1371/journal.pone.0099709' }, 'PLOS ONE'),
          ', ', h('a', { href: 'https://creativecommons.org/licenses/by/4.0/' }, 'CC BY 4.0'), '.') : null,
        boundaryNote(tab.id))));
  if (tab.id === 'pools') { connectPoolChart(); showCourse(state.course, { silent: true }); }
}

/**
 * An optional part of a figure that opens on request. Its data (data/deeper.json) and its code
 * (deeper.js) are loaded when it is first opened; 'more=<id>' in the address opens it.
 */
function deepDive(id, build) {
  const question = db.question[id];
  const body = h('div', { class: 'deep-body' });
  let filled = false;
  const fill = () => {
    if (filled) return;
    filled = true;
    replace(body, h('p', { class: 'small' }, 'Loading…'));
    Promise.all([loadExtra('deeper', 'data/deeper.json'), import('./deeper.js')])
      .then(([data, module]) => replace(body, build(module, data)))
      .catch((error) => {
        filled = false;
        replace(body, h('p', { class: 'notice' }, `This part could not be loaded (${error.message}). The rest of the page is not affected.`));
      });
  };
  const details = h('details', { class: 'more deep-dive', id: `deep-${id}`, open: state.more === id,
    ontoggle: (event) => {
      if (event.target.open) { fill(); state.more = id; } else if (state.more === id) state.more = null;
      writeHash();
    } },
  h('summary', {}, h('span', { class: 'deep-ask' }, question.ask)),
  h('p', { class: 'in-short', id: `deep-${id}-answer` }, h('strong', {}, 'In short: '), question.answer),
  body);
  if (state.more === id) fill();
  return details;
}

const figureFoot = (figure) => h('div', { class: 'statement-foot' }, basisTag(figure.basis), refDisclosure(figure.refs, 'Where are these numbers?'));

/** The evidence records of one study as a compact list, each with its outcome under the current rule. */
function resultList(studyId, filter = () => true) {
  const result = evaluate(db.data, choice());
  return h('ul', { class: 'result-list' }, db.data.predictions.filter((prediction) => prediction.study === studyId).flatMap((prediction) =>
    prediction.findings.filter((finding) => filter(finding, prediction)).map((finding) => h('li', {},
      outcomeIcon(result.finding[finding.id].outcome),
      h('span', {}, h('button', { type: 'button', class: 'link-button', 'aria-haspopup': 'dialog', dataset: { goto: finding.id }, onclick: () => actions.openDetail(prediction.id, finding.id) },
        `${prediction.short}: ${finding.label}`),
      hidden(` (${db.outcome[result.finding[finding.id].outcome].label})`), h('span', { class: 'result-stats' }, finding.stats))))));
}

// ---------------------------------------------------------------------------
// Drake et al.: design, and what each population was due
// ---------------------------------------------------------------------------

function designFigure(figure) {
  const shared = new Map(figure.sameRate.flatMap((group) => group.cells.map((cell) => [cell.join('/'), group.rate])));
  const dueTable = h('table', { class: 'design-grid', id: 'due-grid', dataset: { study: figure.study } },
    h('caption', {}, 'Animals due before the final count (events × animals per event)'),
    h('thead', {},
      h('tr', {}, h('td', {}), h('th', { scope: 'colgroup', colspan: figure.sizes.length, class: 'design-axis' }, 'Animals per event')),
      h('tr', {}, h('th', { scope: 'col', class: 'design-axis' }, 'One event every'), figure.sizes.map((size) => h('th', { scope: 'col', class: 'num' }, String(size))))),
    h('tbody', {}, figure.everyDays.map((days) => h('tr', {},
      h('th', { scope: 'row' }, `${days} days`),
      figure.sizes.map((size) => {
        const cell = figure.cells.find((entry) => entry.size === size && entry.every === days);
        const rate = shared.get(`${size}/${days}`);
        return h('td', { class: `design-cell${rate ? ' is-shared' : ''}`, style: `--share:${(cell.animalsDue / 168).toFixed(3)}`, dataset: { rate: rate ?? '' } },
          h('span', { class: 'design-rate' }, String(cell.animalsDue)),
          h('span', { class: 'design-sub' }, `${cell.events} events`, rate ? `; rate ${rate}` : ''),
          h('span', { class: 'design-bar', 'aria-hidden': 'true' }));
      })))));
  return [
    h('div', { class: 'figure-pair' },
      h('div', {}, designGrid(figure),
        h('p', { class: 'figure-note' }, `${figure.populations} populations, ${figure.extinct} of them died out before ${when(figure, figure.finalCountDay)}. `,
          `Rates run from ${formatRate(Math.min(...figure.sizes), Math.max(...figure.everyDays))} to ${formatRate(Math.max(...figure.sizes), Math.min(...figure.everyDays))} ${figure.rateUnit}.`)),
      h('div', {}, dueTable,
        h('p', { class: 'figure-note' }, figure.plannedNote),
        h('p', { class: 'figure-note' }, figure.sameRateNote, ' They are outlined: ',
          figure.sameRate.map((group, index) => [index ? '; ' : '', `rate ${group.rate}: `, group.cells.map(([size, every]) => `${size} every ${every} days`).join(', ')]), '.'))),
    h('h3', { class: 'figure-sub' }, 'What the article reports for these treatments'),
    resultList(figure.study),
    noteDisclosure('D-N1'), noteDisclosure('D-N2'), noteDisclosure('D-N3'), noteDisclosure('D-N4'), noteDisclosure('D-N5'), noteDisclosure('D-N6'),
    h('h3', { class: 'figure-sub' }, 'Questions to examine'),
    deepDive('survival', (module, data) => module.survival(data)),
    deepDive('kendall', (module, data) => module.kendall(data)),
    h('p', { class: 'figure-note' }, 'Three small examples make these points tangible: ',
      [['conclude', 'supply', 'assigned, due and received'], ['success', 'growth', 'final size or growth'], ['success', 'stock', 'births and deaths'], ['constant', 'sameRate', 'two schedules of one rate']]
        .map(([lens, model, label], index) => [index ? ', ' : '', h('a', { href: `#view=compare&part=Q&lens=${lens}&model=${model}` }, label)]), '.'),
    figureFoot(figure),
  ];
}

// ---------------------------------------------------------------------------
// Kizuka et al.: the trees, and how good a tree is
// ---------------------------------------------------------------------------

/** Ways to judge a tree from its four counts. Exported for the tests of the recoding of the outcome. */
export const MEASURES = [
  { id: 'accuracy', label: 'Ponds classified correctly', of: (c) => (c.found + c.correctAbsent) / (c.found + c.correctAbsent + c.missed + c.falseAlarm) },
  { id: 'sensitivity', label: 'Ponds with a catch that are found (sensitivity)', of: (c) => c.found / (c.found + c.missed) },
  { id: 'specificity', label: 'Ponds without a catch that are left alone (specificity)', of: (c) => c.correctAbsent / (c.correctAbsent + c.falseAlarm) },
  { id: 'balanced', label: 'Mean of the two (balanced accuracy)', of: (c) => (c.found / (c.found + c.missed) + c.correctAbsent / (c.correctAbsent + c.falseAlarm)) / 2 },
  { id: 'ppv', label: 'Ponds labelled ‘present’ that had a catch', of: (c) => (c.found + c.falseAlarm ? c.found / (c.found + c.falseAlarm) : null) },
  { id: 'npv', label: 'Ponds labelled ‘absent’ that had none', of: (c) => (c.correctAbsent + c.missed ? c.correctAbsent / (c.correctAbsent + c.missed) : null) },
];

/** Short names of the rules for running text; a rule without an entry is called by its label. */
const SHORT_RULE = {
  A: 'the tree offered visibility', B: 'the tree offered road density', C: 'the tree offered urban land', L: 'the published tree',
  'always absent': '‘always absent’', 'always present': '‘always present’',
};

export function strategies(confusion, species, caught, ponds) {
  return [
    ...confusion.trees.filter((tree) => tree.species === species).map((tree) => ({ id: tree.id, label: `${tree.label} (Figure ${tree.figure}; splits on ${tree.splits})`, cells: tree.cells })),
    { id: 'always absent', label: 'No tree: call every pond ‘absent’', cells: { found: 0, falseAlarm: 0, missed: caught, correctAbsent: ponds - caught } },
    { id: 'always present', label: 'No tree: call every pond ‘present’', cells: { found: caught, falseAlarm: ponds - caught, missed: 0, correctAbsent: 0 } },
  ];
}

function treeQuality(figure) {
  const confusion = figure.confusion;
  let species = 'bluegill';
  let measure = 'accuracy';
  let weight = 50;
  const out = h('div', { class: 'quality-out', 'aria-live': 'polite' });
  const update = () => {
    const entry = figure.species.find((item) => item.id === species);
    const list = strategies(confusion, species, entry.caught, figure.ponds);
    const of = MEASURES.find((item) => item.id === measure).of;
    const scored = list.map((item) => ({ ...item, value: of(item.cells) }));
    const best = Math.max(...scored.map((item) => item.value ?? -1));
    const w = weight / 100;
    const costs = list.map((item) => ({ ...item, cost: w * item.cells.missed + (1 - w) * item.cells.falseAlarm }));
    const cheapest = Math.min(...costs.map((item) => item.cost));
    const steps = confusion.thresholds[species === 'bluegill' ? 'bluegillFive' : 'bass'];
    const name = (id) => SHORT_RULE[id] ?? list.find((item) => item.id === id)?.label.split(' (')[0] ?? id;
    const never = list.filter((item) => !steps.some((step) => step.best === item.id));
    const turns = (sequence) => sequence.slice(0, -1).map((step, index) => [index ? '; ' : '', `${step.upTo} (from ${name(step.best)} to ${name(sequence[index + 1].best)})`]);
    replace(out,
      scrollBox(h('table', { class: 'plain-table quality-table' },
        h('caption', {}, `${entry.name}: ${MEASURES.find((item) => item.id === measure).label.toLowerCase()}`),
        h('thead', {}, h('tr', {}, ['Rule', 'Found', 'False alarms', 'Missed', 'Correctly absent', 'Value'].map((label, index) => h('th', { scope: 'col', class: index ? 'num' : null }, label)))),
        h('tbody', {}, scored.map((item) => h('tr', { class: item.value === best ? 'is-best' : null, dataset: { strategy: item.id } },
          h('th', { scope: 'row' }, item.label, item.value === best ? h('span', { class: 'best-tag' }, ' best by this measure') : null),
          h('td', { class: 'num' }, String(item.cells.found)), h('td', { class: 'num' }, String(item.cells.falseAlarm)),
          h('td', { class: 'num' }, String(item.cells.missed)), h('td', { class: 'num' }, String(item.cells.correctAbsent)),
          h('td', { class: 'num' }, item.value === null ? 'not defined' : item.value.toFixed(3))))))),
      h('p', { class: 'quality-cost', id: 'quality-cost' },
        `If a missed pond weighs ${weight}% and a false alarm ${100 - weight}%, the cheapest rule is: `,
        h('strong', {}, costs.filter((item) => Math.abs(item.cost - cheapest) < 1e-9).map((item) => name(item.id)).join(' or ')), '.'),
      h('p', { class: 'small' }, 'Exact turning points of that weight: ', turns(steps), '.',
        never.length ? ` Never the cheapest, whatever the weight: ${never.map((item) => name(item.id)).join(' and ')}.` : '',
        species === 'bluegill' ? [' Among the three trees alone, the turning points are ', turns(confusion.thresholds.bluegillTrees), '.'] : null));
  };
  const slider = h('input', { type: 'range', id: 'cost-weight', min: 0, max: 100, step: 1, value: weight, 'aria-describedby': 'quality-cost',
    oninput: (event) => { weight = Number(event.target.value); say(); update(); } });
  const say = () => slider.setAttribute('aria-valuetext', `a missed pond weighs ${weight}%, a false alarm ${100 - weight}%`);
  say();
  update();
  return h('section', { class: 'quality', id: 'tree-quality', 'aria-labelledby': 'quality-h' },
    h('h3', { id: 'quality-h', class: 'figure-sub' }, 'How good is a tree? It depends on the measure'),
    h('p', { class: 'figure-note' }, confusion.note, ' All measures describe the 64 ponds from which the trees were built; none says how a tree would do on other ponds, and none says how well a stand-in tracks the fish that arrived.'),
    choiceGroup({ name: 'quality-species', label: 'Species', current: species, onPick: (id) => { species = id; update(); },
      options: figure.species.map((item) => ({ id: item.id, label: item.name })) }),
    choiceGroup({ name: 'quality-measure', label: 'Measure', current: measure, onPick: (id) => { measure = id; update(); },
      options: MEASURES.map((item) => ({ id: item.id, label: item.label })) }),
    h('p', { class: 'p' }, h('label', { for: 'cost-weight', class: 'p-label' }, 'Weight of a missed pond against a false alarm'), slider),
    out,
    h('p', { class: 'small' }, confusion.costNote));
}

function treesFigure(figure) {
  return [
    treeFigure(figure, actions.openDetail),
    scrollBox(performanceTable(figure)),
    treeQuality(figure),
    noteDisclosure('K-N1'), noteDisclosure('K-N2'), noteDisclosure('K-N5'), noteDisclosure('K-N4'), noteDisclosure('K-N3'), noteDisclosure('K-N6'), noteDisclosure('K-N7'), noteDisclosure('K-N8'),
    h('p', { class: 'figure-note' }, 'Five small examples: ',
      [['conclude', 'detection', 'caught is not the same as present'], ['conclude', 'scm', 'seeing a difference and making one'], ['conclude', 'viewshed', 'easier to see, or simply larger'],
        ['conclude', 'switches', 'do the trees err on the same ponds'], ['success', 'catch', 'two catch lists that fit every published number']]
        .map(([lens, model, label], index) => [index ? ', ' : '', h('a', { href: `#view=compare&part=Q&lens=${lens}&model=${model}` }, label)]), '.'),
    figureFoot(figure),
  ];
}

// ---------------------------------------------------------------------------
// Armstrong et al.: the pools
// ---------------------------------------------------------------------------

const presentWord = (mark) => (mark === '1' ? 'present' : mark === '0' ? 'absent' : 'no record');

/** The record of one pool as a small table: what it had received before each survey, and what was found. */
function poolRecord(figure, pool) {
  return [
    h('p', { class: 'pool-record-lead' },
      h('strong', {}, `Pool ${pool.id}`), `: assigned ${pool.assigned} introduction${pool.assigned === 1 ? '' : 's'} of ${pool.fragments} fragments`,
      pool.flooded ? '' : '; not reached by the flood',
      pool.turions === 1 ? '; turions at the end' : pool.turions === 0 ? '; no turions at the end' : '', '.'),
    h('table', { class: 'plain-table is-narrow', id: 'pool-record-table' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Survey'), h('th', { scope: 'col', class: 'num' }, 'Received before'), h('th', { scope: 'col', class: 'num' }, `${(figure.timeUnit ?? 'day').replace(/^./, (letter) => letter.toUpperCase())}s since the last`), h('th', { scope: 'col' }, 'Hydrilla'), h('th', { scope: 'col', class: 'num' }, 'Cover'))),
      h('tbody', {}, figure.surveys.map((day, index) => {
        const received = receivedBy(pool.assigned, day, figure.introductions);
        return h('tr', {},
          h('th', { scope: 'row' }, when(figure, day, { capital: true })),
          h('td', { class: 'num' }, String(received)),
          h('td', { class: 'num' }, String(day - figure.introductions[received - 1])),
          h('td', {}, presentWord(pool.present[index])),
          h('td', { class: 'num' }, pool.cover[index] === null ? 'no record' : `${pool.cover[index]}%`));
      }))),
    h('p', { class: 'small' }, '‘Received before’ counts the introductions made before that survey. ',
      `One more introduction always means ${figure.introductions[1] - figure.introductions[0]} fewer ${figure.timeUnit ?? 'day'}s since the last one.`),
  ];
}

/** Narrow screens get the chart with the surveys from top to bottom. */
const narrow = () => window.matchMedia('(max-width: 46rem)').matches;

function figure3Table(figure) {
  const printed = figure.figure3;
  const archive = (assigned, fragments, day) => {
    const pools = figure.pools.filter((pool) => assigned.includes(pool.assigned) && pool.fragments === fragments);
    return share(pools.filter((pool) => pool.present[figure.surveys.indexOf(day)] === '1').length, pools.length);
  };
  // the two surveys that Figure 3 shows: the last one before the flood, and the last one of all
  const beforeFlood = figure.surveys.filter((day) => day < figure.flood).pop();
  const atEnd = figure.surveys[figure.surveys.length - 1];
  const rows = [
    ['Before the flood, one introduction', printed.before.one, [1], beforeFlood], ['Before the flood, two introductions', printed.before.two, [2, 3], beforeFlood],
    ['At the end, one introduction', printed.after.one, [1], atEnd], ['At the end, two introductions', printed.after.two, [2], atEnd], ['At the end, three introductions', printed.after.three, [3], atEnd],
  ];
  return h('details', { class: 'more' },
    h('summary', {}, 'Figure 3 of the article against the archive'),
    scrollBox(h('table', { class: 'plain-table' },
      h('caption', {}, `Pools with hydrilla by fragments per event: as printed in Figure 3, and as counted from the archive (${figure.timeUnit ?? 'day'}s ${beforeFlood} and ${atEnd})`),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Group'), [4, 8, 16].flatMap((fragments) => [h('th', { scope: 'col', class: 'num' }, `${fragments}: figure`), h('th', { scope: 'col', class: 'num' }, `${fragments}: archive`)]))),
      h('tbody', {}, rows.map(([label, group, assigned, day]) => h('tr', {}, h('th', { scope: 'row' }, label),
        [4, 8, 16].flatMap((fragments, index) => {
          const fromFigure = share(group.counts[index], group.of);
          const fromArchive = archive(assigned, fragments, day);
          return [h('td', { class: 'num' }, fromFigure), h('td', { class: `num${fromFigure === fromArchive ? '' : ' is-different'}` }, fromArchive, fromFigure === fromArchive ? null : hidden(' (differs)'))];
        })))))),
    h('p', { class: 'small' }, printed.note, ' One cell differs: one introduction of 16 fragments, 9 of 10 in the figure and 7 of 10 in the archive, which is the version submitted for review.'));
}

/** Compare equal inputs by the last pre-flood survey, irrespective of later assignments. */
function sameTotalComparisons(figure) {
  const day = figure.surveys.filter((time) => time < figure.flood).at(-1);
  const survey = figure.surveys.indexOf(day);
  const sizes = [4, 8, 16]; // Columns of the published Figure 3, in order.
  const before = figure.figure3.before;
  const format = (value) => value.toLocaleString('en-GB', { maximumFractionDigits: 1 });
  function group(events, fragments) {
    const pools = figure.pools.filter((pool) => pool.fragments === fragments
      && receivedBy(pool.assigned, day, figure.introductions) === events);
    const count = poolCount(pools, survey);
    const printed = events === 1 ? before.one : before.two;
    const label = `${events} × ${fragments}`;
    return { ...count, label, articleYes: printed.counts[sizes.indexOf(fragments)], articleN: printed.of };
  }
  function difference([one, two]) {
    if (!one.n || !two.n) return h('p', {}, 'At least one group has no records for this survey.');
    const numerator = two.yes * one.n - one.yes * two.n;
    if (!numerator) return h('p', {}, 'The two groups had the same share of pools with hydrilla.');
    const points = 100 * Math.abs(numerator) / (one.n * two.n);
    const amount = points < 0.1 ? 'less than 0.1' : format(points);
    const direction = numerator > 0 ? 'higher' : 'lower';
    return h('p', {}, 'The share was ', h('strong', {}, `${amount} percentage ${amount === '1' ? 'point' : 'points'} ${direction}`),
      ' in pools that received two additions.');
  }
  // This interpretation concerns the two observed comparisons, not arbitrary future records.
  const totals = sizes.filter((total) => sizes.includes(total / 2));
  const pairs = totals.map((total) => [group(1, total), group(2, total / 2)]);
  const supportsReading = pairs.every(([one, two]) => one.n === 10 && two.n === 20)
    && pairs[0][1].yes * pairs[0][0].n > pairs[0][0].yes * pairs[0][1].n
    && pairs[1][1].yes * pairs[1][0].n < pairs[1][0].yes * pairs[1][1].n;
  function reading() {
    return h('div', { class: 'pool-reading' },
      h('p', {}, h('strong', {}, 'Did splitting the total help?')),
      h('p', {}, 'With eight fragments, a larger share of pools had hydrilla after two additions. With sixteen, it was the other way round.'),
      h('p', {}, 'Each comparison had only 10 pools in one group and 20 in the other. The results are consistent with a benefit, a disadvantage or no difference. ',
        h('strong', {}, 'We cannot tell whether the two approaches work equally well.')));
  }
  // Only the 1 × 16 count differs between the two sources. Keep the 90-pool survey data intact.
  let source = state.poolSource ?? 'archive';
  const links = [];
  const address = () => '#view=compare&part=Q&lens=constant&model=sameTotal' + (source === 'archive' ? '&with=source:1' : '');
  function comparison(total, index) {
    const original = pairs[index];
    const differences = original.filter((row) => row.articleYes !== row.yes || row.articleN !== row.n);
    const choice = total === 16 && differences.length === 1 && differences[0] === original[0];
    const [first, second] = original;
    const link = h('a', { href: address() }, 'Check both totals in Compare');
    links.push(link);
    const outcome = h('div', { class: 'total-counts' });
    const credit = h('p', { class: 'small' });
    function update() {
      const printed = choice && source === 'article';
      const rows = printed ? original.map((row) => ({ ...row, yes: row.articleYes, n: row.articleN, missing: 0 })) : original;
      replace(outcome, scrollBox(h('table', { class: 'plain-table is-narrow' },
        h('caption', {}, `Pools with hydrilla on ${when(figure, day)}`),
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col' }, 'Added'),
          h('th', { scope: 'col', class: 'num' }, 'Share'),
          h('th', { scope: 'col', class: 'num' }, 'Pools'))),
        h('tbody', {}, rows.map((row) => h('tr', {},
          h('th', { scope: 'row' }, row.label),
          h('td', { class: 'num' }, h('strong', {}, row.n ? `${format(100 * row.yes / row.n)}%` : 'No data')),
          h('td', {}, share(row.yes, row.n))))))),
        rows.filter((row) => row.missing).map((row) => h('p', {}, `${row.label}: ${row.missing} without a record.`)),
        difference(rows));
      if (!differences.length) credit.textContent = 'Both counts from the archive match Figure 3 of the article.';
      else replace(credit, h('strong', {}, 'Sources differ. '), differences.map((row) => printed
        ? `For ${row.label}, the archive gives ${share(row.yes, row.n, true)}. The table uses ${share(row.articleYes, row.articleN, true)} from Figure 3.`
        : `For ${row.label}, Figure 3 shows ${share(row.articleYes, row.articleN, true)}. The table uses ${share(row.yes, row.n, true)} from the archive.`).join(' '));
    }
    function select(id) {
      source = id;
      state.poolSource = id;
      writeHash();
      update();
      for (const next of links) next.setAttribute('href', address());
      announce(`${outcome.querySelector('tbody tr').innerText}. ${outcome.lastElementChild.textContent}`);
    }
    update();
    const picker = choice ? h('fieldset', { class: 'pool-source' },
      h('legend', {}, `Which count should the table use for ${first.label}?`),
      [['archive', 'Research archive', first.yes, first.n], ['article', 'Article, Figure 3', first.articleYes, first.articleN]]
        .map(([id, label, yes, n]) => h('label', {},
          h('input', { type: 'radio', name: 'poolSource', value: id, checked: source === id, onchange: () => select(id) }),
          h('span', {}, `${label} · ${share(yes, n)} pools`)))) : null;
    return h('details', { class: 'more', dataset: { total }, open: choice && Boolean(state.poolSource) },
      h('summary', {}, `${total} fragments in total · `, h('strong', {}, `${first.label} vs ${second.label}`)),
      picker, outcome,
      supportsReading ? reading() : null,
      h('p', {}, `All pools received fragments on ${when(figure, figure.introductions[0])}. The second addition came on ${when(figure, figure.introductions[1])}. `,
        'Splitting the total also meant adding some fragments more recently. We cannot separate those effects here.'),
      credit, h('p', {}, link));
  }
  return h('section', { class: 'pool-totals', 'aria-labelledby': 'pool-totals-h' },
    h('h4', { id: 'pool-totals-h' }, 'Same total, different timing'),
    h('p', {}, 'Compare pools that received the same total number of fragments before the flood.'),
    totals.map(comparison));
}

/** The 90 pools at six surveys, grouped by a chosen treatment, with a panel to follow one pool. */
function poolFigure(figure) {
  const grouping = state.pools;
  const groups = poolGroups(figure, grouping);
  const followed = figure.pools.find((pool) => pool.id === state.pool) || null;
  return [
    choiceGroup({ name: 'pools', label: 'Group the pools by', current: grouping, onPick: (value) => actions.setState({ pools: value }),
      options: [{ id: 'number', label: 'number of introductions' }, { id: 'fragments', label: 'fragments per event' }] }),
    h('div', { class: 'pool-shortcuts', role: 'group', 'aria-label': 'Survey table and comparisons before the flood' },
      h('button', { type: 'button', class: 'button', onclick: () => showPoolTable() }, 'Survey table'),
      h('button', { type: 'button', class: 'button', onclick: () => showPoolTable(8) }, '1 × 8 vs 2 × 4'),
      h('button', { type: 'button', class: 'button', onclick: () => showPoolTable(16) }, '1 × 16 vs 2 × 8 · Choose source')),
    courseSelect(figure),
    h('p', { class: 'scroll-hint', hidden: true }, 'The chart is wider than this screen: scroll it sideways to see all six surveys.'),
    h('div', { class: 'pool-area' },
      h('div', { class: 'pool-scroll', tabindex: '0', role: 'region', 'aria-label': 'Chart of the 90 pools; scrolls sideways on a narrow screen' },
        poolChart(figure, grouping, state.pool, narrow()))),
    h('ul', { class: 'legend' },
      h('li', {}, dotArray(1, 1), ' hydrilla present'),
      h('li', {}, dotArray(0, 1), ' absent'),
      h('li', {}, dotArray(0, 0, { missing: 1 }), ' no record'),
      h('li', {}, h('span', { class: 'legend-arrow', 'aria-hidden': 'true' }, '▼'), grouping === 'number' ? ' fragments added to these pools' : ' fragments added (outlined: only to the pools assigned that many introductions)'),
      h('li', {}, h('span', { class: 'legend-flood', 'aria-hidden': 'true' }), ' flood')),
    h('div', { class: 'pool-course-out', id: 'course-out', 'aria-live': 'polite' }, courseText(figure, grouping, state.course)),
    h('p', { class: 'figure-note' },
      grouping === 'number'
        ? 'Follow one group through the surveys. Until day 28 the three groups had received the same, and they already differ. Day 42 is the only survey before the flood at which input differed. The third introduction went into pools the flood had mostly emptied, and it is also the most recent one.'
        : 'Follow one group through the surveys. Before the flood, pools given more fragments held hydrilla slightly more often; at the end the counts are 13, 13 and 15 of 30.'),

    h('section', { class: 'pool-follow', 'aria-labelledby': 'follow-h' },
      h('h3', { id: 'follow-h' }, 'Follow one pool through the six surveys'),
      h('p', { class: 'small', id: 'follow-how' }, 'Point at a mark, tap or click it, or choose a pool from the list. The pool is ringed at every survey and its record is printed below.'),
      h('div', { class: 'pool-controls' },
        h('label', { for: 'pool-select' }, 'Pool'),
        h('select', { id: 'pool-select', 'aria-describedby': 'follow-how', onchange: (event) => followPool(event.target.value ? Number(event.target.value) : null) },
          h('option', { value: '', selected: !followed }, 'none'),
          groups.map((group) => h('optgroup', { label: group.label }, group.pools.map((pool) =>
            h('option', { value: String(pool.id), selected: followed?.id === pool.id }, `Pool ${pool.id}`))))),
        h('button', { type: 'button', class: 'button', id: 'pool-prev', onclick: () => stepPool(-1) }, 'Previous pool'),
        h('button', { type: 'button', class: 'button', id: 'pool-next', onclick: () => stepPool(1) }, 'Next pool'),
        h('button', { type: 'button', class: 'button', id: 'pool-clear', hidden: !followed, onclick: () => followPool(null) }, 'Stop following')),
      h('div', { class: 'pool-record', id: 'pool-record' }, followed ? poolRecord(figure, followed) : null)),

    h('h3', { class: 'figure-sub' }, 'What the article reports about pools with hydrilla'),
    resultList(figure.study, (finding, prediction) => prediction.relation.effect === 'A-O3'),
    h('p', { class: 'figure-note' }, figure.note),
    h('details', { class: 'more', open: Boolean(state.poolSource) },
      h('summary', {}, 'The same counts as a table'),
      sameTotalComparisons(figure),
      scrollBox(poolTable(figure, grouping))),
    figure3Table(figure),
    noteDisclosure('A-N7'), noteDisclosure('A-N12'), noteDisclosure('A-N17'), noteDisclosure('A-N18'), noteDisclosure('A-N16'), noteDisclosure('A-N13'), noteDisclosure('A-N9'),
    noteDisclosure('A-N19'), noteDisclosure('A-N20'), noteDisclosure('A-N23'), noteDisclosure('A-N24'), noteDisclosure('A-N26'),
    h('h3', { class: 'figure-sub' }, 'Questions to examine'),
    deepDive('figure3', (module, data) => module.figure3(data)),
    deepDive('chances', (module, data) => module.chances(data)),
    h('p', { class: 'figure-note' }, 'Six small examples: ',
      [['constant', 'moreEvents', 'one more introduction is also a more recent one'], ['constant', 'sameTotal', 'the same total in one event or in two'], ['constant', 'interaction', 'do the two effects add up'],
        ['conclude', 'dose', 'a rising line is not a steady rise'], ['conclude', 'strata', 'through the flood: comparing only pools that held hydrilla'], ['conclude', 'turions', 'turions at the end']]
        .map(([lens, model, label], index) => [index ? ', ' : '', h('a', { href: `#view=compare&part=Q&lens=${lens}&model=${model}` }, label)]), '.'),
    h('p', { class: 'figure-attribution' }, figure.coverNote, ' ', h('a', { href: 'data/armstrong_pools.csv' }, 'Download this table (CSV)')),
    figureFoot(figure),
  ];
}

/** A choice of courses to highlight in the chart; the counts are printed under the chart. */
function courseSelect(figure) {
  return h('p', { class: 'pool-controls pool-course' },
    h('label', { for: 'course-select' }, 'Highlight the pools that were'),
    h('select', { id: 'course-select', 'aria-controls': 'course-out', onchange: (event) => showCourse(event.target.value || null) },
      h('option', { value: '', selected: !state.course }, 'no highlight'),
      poolCourses(figure).map((course) => h('option', { value: course.id, selected: state.course === course.id }, course.label))));
}

function courseText(figure, grouping, id) {
  const course = poolCourses(figure).find((entry) => entry.id === id);
  if (!course) return null;
  const groups = poolGroups(figure, grouping);
  const all = figure.pools.filter(course.test).length;
  const last = figure.introductions.length;
  const before = figure.surveys.filter((day) => day < figure.flood).length - 1;
  const lostAtFlood = figure.pools.filter((pool) => pool.present[before] === '1' && pool.present[before + 1] === '0');
  const third = lostAtFlood.filter((pool) => pool.assigned === last);
  const rest = lostAtFlood.filter((pool) => pool.assigned < last);
  return [
    h('p', { id: 'course-count' }, h('strong', {}, `${all} of ${figure.pools.length} pools`), ` were ${course.label}: `,
      groups.map((group, index) => [index ? '; ' : '', `${group.pools.filter(course.test).length} of ${group.pools.length} with ${group.label}`]), '. The other pools are dimmed in the chart.'),
    id === 'back-after-flood' ? h('p', { class: 'small' }, `${third.filter(course.test).length} of the ${third.length} pools that then received a third introduction were found again, `,
      `and ${rest.filter(course.test).length} of the ${rest.length} that received nothing more.`) : null,
    h('p', { class: 'small' }, '‘Not found’ is what was recorded. A pool that was not found is not known to have been empty, ',
      'and a pool that is found again may hold surviving plants, regrowth or the fragments that had just been added.'),
  ];
}

/** Dim the pools that do not have the chosen course (or none), say the counts, and keep the choice in the address. */
function showCourse(id, { silent = false } = {}) {
  const figure = db.data.figures.armstrongPools;
  const course = poolCourses(figure).find((entry) => entry.id === id) || null;
  state.course = course ? course.id : null;
  const chart = document.querySelector('.pool-chart');
  if (chart) {
    chart.classList.toggle('has-course', Boolean(course));
    const chosen = new Set(course ? figure.pools.filter(course.test).map((pool) => String(pool.id)) : []);
    for (const dot of chart.querySelectorAll('.pool-dot')) dot.classList.toggle('is-course', chosen.has(dot.dataset.pool));
  }
  const out = document.getElementById('course-out');
  if (out && !silent) replace(out, courseText(figure, state.pools, state.course));
  if (!silent) writeHash();
}

/** The pools in the order of the chart: row by row, left to right. */
function poolSequence() {
  return poolGroups(db.data.figures.armstrongPools, state.pools).flatMap((group) => group.pools.map((pool) => pool.id));
}

/** Follows the next or previous pool in the order in which the chart draws them. */
function stepPool(step) {
  const sequence = poolSequence();
  const at = sequence.indexOf(state.pool);
  followPool(at === -1 ? sequence[step > 0 ? 0 : sequence.length - 1] : sequence[(at + step + sequence.length) % sequence.length]);
}

/** Mark one pool at every survey (or none), print its record, and keep the choice in the address. */
function followPool(id, { silent = false } = {}) {
  const figure = db.data.figures.armstrongPools;
  const pool = figure.pools.find((entry) => entry.id === id) || null;
  state.pool = pool ? pool.id : null;
  for (const dot of document.querySelectorAll('.pool-dot.is-followed')) dot.classList.remove('is-followed');
  if (pool) for (const dot of document.querySelectorAll(`.pool-dot[data-pool="${pool.id}"]`)) dot.classList.add('is-followed');
  const select = document.getElementById('pool-select');
  if (select) select.value = pool ? String(pool.id) : '';
  const clear = document.getElementById('pool-clear');
  if (clear) {
    if (!pool && document.activeElement === clear) select.focus();
    clear.hidden = !pool;
  }
  replace(document.getElementById('pool-record'), pool ? poolRecord(figure, pool) : null);
  writeHash();
  if (!silent) {
    announce(pool
      ? `Pool ${pool.id}: assigned ${pool.assigned} introduction${pool.assigned === 1 ? '' : 's'} of ${pool.fragments} fragments. Hydrilla ${figure.surveys.map((day, index) => `${when(figure, day)} ${presentWord(pool.present[index])}`).join(', ')}.`
      : 'No pool is followed.');
  }
}

let poolWatch = null;
let layoutWatch = null;

/**
 * Pointer and touch on the chart. Pointing at a mark previews that pool; a
 * click or tap follows it, and a second one on the same pool lets it go. The
 * list and the two buttons do the same for the keyboard.
 */
function connectPoolChart() {
  const area = document.querySelector('.pool-area');
  if (poolWatch) { poolWatch.disconnect(); poolWatch = null; }
  if (!area) return;

  // Draw the other layout when the window crosses the width at which the chart turns.
  if (!layoutWatch) {
    layoutWatch = window.matchMedia('(max-width: 46rem)');
    layoutWatch.addEventListener('change', () => {
      const chart = document.querySelector('.pool-chart');
      if (chart && (chart.dataset.layout === 'tall') !== narrow()) actions.setState({});
    });
  }

  // Say that the chart scrolls sideways exactly when it does.
  const region = area.querySelector('.pool-scroll');
  const hint = document.querySelector('.scroll-hint');
  const showHint = () => { hint.hidden = region.scrollWidth <= region.clientWidth + 1; };
  showHint();
  if ('ResizeObserver' in window) {
    poolWatch = new ResizeObserver(showHint);
    poolWatch.observe(region);
  }

  const preview = (id) => {
    for (const dot of area.querySelectorAll('.pool-dot.is-previewed')) dot.classList.remove('is-previewed');
    if (id !== null) for (const dot of area.querySelectorAll(`.pool-dot[data-pool="${id}"]`)) dot.classList.add('is-previewed');
  };
  const poolAt = (event) => {
    const hit = event.target.closest('[data-pool]');
    return hit ? Number(hit.dataset.pool) : null;
  };
  area.addEventListener('pointerover', (event) => { if (event.pointerType === 'mouse') preview(poolAt(event)); });
  area.addEventListener('pointerleave', () => preview(null));
  area.addEventListener('click', (event) => {
    const id = poolAt(event);
    if (id === null) return;
    followPool(id === state.pool ? null : id);
  });
}

// ---------------------------------------------------------------------------
// Armstrong et al.: the rate results under eight analyses; cover
// ---------------------------------------------------------------------------

function ratesFigure(figure) {
  return [
    h('div', { class: 'forest-pair' }, figure.findings.map((id) => {
      const { finding, prediction } = db.finding[id];
      return h('section', { class: 'forest-one', dataset: { finding: id }, 'aria-labelledby': `forest-${id}` },
        h('h3', { id: `forest-${id}` }, prediction.title),
        forestPlot(finding.robustness, figure.study),
        h('p', {}, h('button', { type: 'button', class: 'link-button', 'aria-haspopup': 'dialog', dataset: { goto: id }, onclick: () => actions.openDetail(prediction.id, id) },
          'Open this result', hidden(`: ${prediction.title}`))));
    })),
    facts([
      ['First row', 'the analysis as archived: it reproduces the article’s Table 1'],
      ['Added cover', 'as in the data file, or only where an introduction took place'],
      ['Number', 'as coded by the authors, or as actually received before each survey'],
      ['Time', 'before or after the flood, or each survey compared within itself'],
    ], 'facts rates-facts'),
    h('p', { class: 'figure-note' }, figure.note),
    noteDisclosure('A-N8'), noteDisclosure('A-N11'), noteDisclosure('A-N2'), noteDisclosure('A-N10'), noteDisclosure('A-N21'),
    h('h3', { class: 'figure-sub' }, 'A question to examine'),
    deepDive('ranking', (module, data) => module.ranking(data)),
    h('p', { class: 'figure-note' }, 'All steps, with the numbers of observations and the checks of the model fits: ',
      h('a', { href: repoFileUrl('docs/statistical-audit.md') }, 'statistical audit'), ' and the stored outputs ',
      h('a', { href: repoFileUrl('analysis/armstrong_sensitivity_output.txt') }, 'armstrong_sensitivity_output.txt'), ' and ',
      h('a', { href: repoFileUrl('analysis/armstrong_bootstrap_output.txt') }, 'armstrong_bootstrap_output.txt'), '.'),
    figureFoot(figure),
  ];
}

let lensesModule = null;   // assets/js/lenses.js, once it has been loaded

function coverFigure() {
  const slot = h('div', { class: 'lens-tables' });
  const draw = (data, lenses) => replace(slot, lenses.decomposition(data.tables.decomposition), lenses.selection(data.tables.selection));
  if (lensesModule && db.conclusions) {
    draw(db.conclusions, lensesModule);
  } else {
    replace(slot, h('p', { class: 'small' }, 'Loading…'));
    Promise.all([loadExtra('conclusions', 'data/conclusions.json'), import('./lenses.js')]).then(([data, lenses]) => {
      lensesModule = lenses;
      lenses.connect(actions);
      draw(data, lenses);
    }).catch((error) => replace(slot, h('p', { class: 'notice' }, `This figure could not be loaded (${error.message}). The other figures are not affected.`)));
  }
  return [
    slot,
    h('h3', { class: 'figure-sub' }, 'What the article reports about cover and the rates'),
    resultList('armstrong2027', (finding, prediction) => prediction.relation.effect !== 'A-O3'),
    noteDisclosure('A-N15'), noteDisclosure('A-N14'), noteDisclosure('A-N22'), noteDisclosure('A-N25'),
    h('h3', { class: 'figure-sub' }, 'Questions to examine'),
    deepDive('ranks', (module, data) => module.ranks(data)),
    deepDive('biomass', (module, data) => module.biomass(data)),
  ];
}

// These diagnostics do not change the classification of evidence records.
function boundaryNote(id) {
  const notes = {
    design: ['Does a product term always test an interaction?',
      'In Drake et al., Table 2, the product alone gives a test of immigration rate (model 5, p = 0.0085). Adding that product to both main effects asks a different question (model 1, p = 0.61). The additive and product-only models are not nested.'],
    trees: ['Can we tell which type of connection matters more?',
      'Of 33 connected ponds, 27 had a catch. Between 13 and 19 of the 19 directly connected ponds could account for those 27. Either group could have the larger share. Even a split chosen to maximize Gini gain under equal costs and empirical priors need not resolve the direction.'],
    pools: ['What changed between surveys?',
      'The paper gives 62 occupied pools before the flood and 51 losses. The archive gives 60, with 51 losses, nine retained and two newly positive. Its total of 11 after the flood is not a count of retained pools.',
      'Before the second introduction, detection in pools assigned two or three introductions was five percentage points lower than in those assigned one (day 28). By day 42 it was 15 points higher. The gap was already changing before day 28.',
      'Ten controls received no introductions. One has a positive presence record on day 56. Zero introductions does not define a dose per event. These controls are outside the 90 treated pools.'],
    rates: ['Which coefficient tests an interaction?',
      'For occupancy the estimate reported for the interaction agrees with the fragment coefficient at zero introductions. The archived fit gives a different interaction (−0.1061, p = 0.122). Neither term alone describes a probability difference.'],
    cover: ['What do the two measurements tell us?',
      'Positive recorded cover and recorded presence have different missing values on day 28. A rank test on cover combines occupancy and amount where occupied. It is not a separate test of presence.'],
  };
  const [title, ...paragraphs] = notes[id];
  return h('details', { class: 'more boundary' }, h('summary', {}, title),
    paragraphs.map(text => h('p', {}, text)),
    h('a', { href: repoFileUrl('docs/endpoint-checks.md') }, 'Sources, assumptions and calculations'));
}

function archiveCredit() {
  return h('p', { class: 'figure-attribution archive-credit' },
    'Data derived from Joshua9280 (2026), Zenodo, version Publish, ',
    h('a', { href: 'https://doi.org/10.5281/zenodo.21266684' }, 'doi:10.5281/zenodo.21266684'), ', ',
    h('a', { href: 'https://creativecommons.org/licenses/by/4.0/' }, 'CC BY 4.0'),
    '. Pool and survey records were selected, reshaped and visualized for this comparison.');
}

/** Open the requested view in place, keeping the chart and its grouping intact. */
function showPoolTable(total) {
  const table = document.getElementById('pool-table');
  const panel = table.closest('details');
  panel.open = true;
  const comparison = total ? panel.querySelector(`details[data-total="${total}"]`) : null;
  if (comparison) comparison.open = true;
  const target = comparison ? comparison.querySelector('summary') : table.caption;
  if (!comparison) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start', behavior: 'instant' });
}
