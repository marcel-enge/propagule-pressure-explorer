/*
 * The search for the smallest changes of the requirements (assets/js/rules.js).
 *
 * Three independent checks:
 *   1. against a second implementation written here from the definition, with the order of the
 *      options set by hand in this file and not read from the data;
 *   2. the properties a correct answer must have: every listed change lets the target in, none
 *      is smaller than another, every change that lets the target in is covered by a listed one,
 *      and no requirement is ever tightened;
 *   3. against the Python implementation (scripts/evidence_rules.py), for every choice and target.
 *
 * Run:  node --test tests/unit/*.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as rules from '../../assets/js/rules.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const data = JSON.parse(readFileSync(`${root}data/evidence.json`, 'utf8'));

// Set by hand: which options are looser than which, from the nearest to the loosest.
const LOOSER = {
  tested: { any: [], tested: ['any'] },
  pressure: { any: [], known: ['any'], controlled: ['known', 'any'] },
  identification: { any: [], assigned: ['any'], separable: ['assigned', 'any'] },
  success: { any: [], unsupplied: ['any'], selfsustaining: ['unsupplied', 'any'] },
};
const NAMES = Object.keys(LOOSER);
const targets = [{}, ...data.studies.map((study) => ({ study: study.id })), ...data.predictions.map((prediction) => ({ prediction: prediction.id }))];
const allChoices = rules.allChoices(data);
const textOf = (choice) => NAMES.map((name) => choice[name]).join('.');
// evaluations are reused between the checks of this file; the evidence file is not changed here
const cache = new Map();
const memo = new Map();
const evaluateOnce = (choice) => {
  const key = `${textOf(choice)}.${choice.reporting}.${choice.rule}`;
  if (!memo.has(key)) memo.set(key, rules.evaluate(data, choice));
  return memo.get(key);
};
const changeText = (changes) => changes.map((change) => `${change.requirement}:${change.from}>${change.to}`).sort().join(' ');

test('the order of the options in the data is the one set by hand here', () => {
  assert.deepEqual(data.requirements.map((requirement) => requirement.id), NAMES);
  for (const requirement of data.requirements) {
    assert.deepEqual(Object.fromEntries(requirement.options.map((option) => [option.id, option.relaxesTo ?? []])), LOOSER[requirement.id]);
  }
});

test('a looser option never excludes a result that a stricter one admits', () => {
  for (const reporting of data.assessment.reporting.options.map((option) => option.id)) {
    for (const prediction of data.predictions) for (const finding of prediction.findings) {
      const values = rules.valuesOf(prediction, finding, reporting);
      for (const requirement of data.requirements) for (const option of requirement.options) {
        const meets = (id) => Object.entries(requirement.options.find((entry) => entry.id === id).keep).every(([name, allowed]) => allowed.includes(values[name]));
        if (meets(option.id)) for (const looser of LOOSER[requirement.id][option.id]) assert.ok(meets(looser), `${finding.id}: ${requirement.id} ${option.id} -> ${looser}`);
      }
    }
  }
});

/** Written from the definition: no shared code with rules.js beyond the evaluation of one choice. */
function naive(choice, target) {
  const keeps = (candidate) => evaluateOnce(candidate).findings.some((row) => row.kept
    && (target.prediction ? row.prediction === target.prediction : target.study ? row.study === target.study : true));
  if (keeps(choice)) return null;
  const options = NAMES.map((name) => Object.keys(LOOSER[name]));
  const admitted = [];
  for (const a of options[0]) for (const b of options[1]) for (const c of options[2]) for (const d of options[3]) {
    const candidate = { ...choice, tested: a, pressure: b, identification: c, success: d };
    if (textOf(candidate) !== textOf(choice) && keeps(candidate)) admitted.push(candidate);
  }
  // distance of one requirement: 0 unchanged, n steps looser, Infinity for anything else
  const distance = (name, candidate) => {
    if (candidate[name] === choice[name]) return 0;
    const at = LOOSER[name][choice[name]].indexOf(candidate[name]);
    return at === -1 ? Infinity : at + 1;
  };
  const smallerOrEqual = (x, y) => NAMES.every((name) => {
    const dx = distance(name, x); const dy = distance(name, y);
    if (dx === 0) return true;                         // x leaves it alone
    if (dy === 0) return false;                        // x changes what y leaves alone
    return x[name] === y[name] || (Number.isFinite(dx) && Number.isFinite(dy) && dx <= dy);
  });
  return admitted.filter((x) => !admitted.some((y) => y !== x && smallerOrEqual(y, x))).map(textOf).sort();
}

test('the listed changes equal those of a second implementation, for every choice and target', () => {
  let compared = 0;
  for (const choice of allChoices.filter((entry) => entry.rule === 'two-tier' && entry.reporting === 'open')) {
    for (const target of targets) {
      const expected = naive(choice, target);
      const found = rules.smallestChanges(data, choice, target, cache);
      if (expected === null) { assert.equal(found.remains, true); assert.equal(found.proposals.length, 0); continue; }
      assert.equal(found.remains, false);
      assert.deepEqual(found.proposals.map((proposal) => textOf(proposal.choice)).sort(), expected, `${textOf(choice)} ${JSON.stringify(target)}`);
      compared += 1;
    }
  }
  assert.ok(compared > 1000, `${compared} comparisons`);
});

test('every listed change is sound, minimal and complete, and none tightens a requirement', () => {
  for (const choice of allChoices) {
    const candidates = rules.requirementChoices(data, choice);
    for (const target of [{}, { study: 'kizuka2014' }, { prediction: 'A-E9' }, { prediction: 'D-E4' }]) {
      const found = rules.smallestChanges(data, choice, target, cache);
      if (found.remains) continue;
      for (const proposal of found.proposals) {
        assert.ok(rules.keepsTarget(evaluateOnce(proposal.choice), target), 'a listed change must let the target in');
        assert.ok(proposal.by.length > 0);
        assert.equal(proposal.choice.rule, choice.rule);
        assert.equal(proposal.choice.reporting, choice.reporting);
        for (const change of proposal.changes) {
          assert.ok(!LOOSER[change.requirement][change.to].includes(change.from), `tightened: ${change.requirement} ${change.from} -> ${change.to}`);
          assert.equal(change.steps, LOOSER[change.requirement][change.from].includes(change.to) ? LOOSER[change.requirement][change.from].indexOf(change.to) + 1 : null);
        }
      }
      // complete: every admitted combination contains one of the listed changes, going at least as far
      const covers = (proposal, candidate) => proposal.changes.every((change) => candidate[change.requirement] === change.to
        || (change.steps !== null && LOOSER[change.requirement][change.to].includes(candidate[change.requirement])));
      for (const candidate of candidates) {
        if (textOf(candidate) === textOf(choice) || !rules.keepsTarget(evaluateOnce(candidate), target)) continue;
        assert.ok(found.proposals.some((proposal) => covers(proposal, candidate)), `${textOf(choice)} -> ${textOf(candidate)} is not covered`);
      }
      // minimal: no listed change is covered by another listed change
      for (const a of found.proposals) for (const b of found.proposals) {
        if (a !== b) assert.ok(!covers(a, b.choice) || changeText(a.changes) === changeText(b.changes), 'one listed change contains another');
      }
      assert.ok(found.proposals.some((proposal) => proposal.fewest) || !found.proposals.length);
    }
  }
});

test('hand-set cases', () => {
  const base = rules.defaultChoice(data);
  const strict = rules.smallestChanges(data, { ...base, tested: 'tested', identification: 'separable', success: 'unsupplied' });
  // Worked out by hand: without the test requirement the untested count of day 84 by fragments remains (A-E2.3);
  // without the success requirement the tested, separable results of both experiments remain. Relaxing 'separable'
  // alone does not help: the only other result about presence after the end (A-E9.1) has no test.
  assert.deepEqual(strict.proposals.map((proposal) => changeText(proposal.changes)), ['tested:tested>any', 'success:unsupplied>any']);
  assert.deepEqual(strict.proposals[0].by, ['A-E2.3']);
  assert.deepEqual(strict.blockedBy, []);
  // 'Self-sustaining' admits nothing in these three studies. The smallest step back is the next weaker meaning of
  // success, 'still there after introductions ended' (a self-sustaining population is still there, so this is a
  // relaxation, not a change of subject): it brings back the two counts of the last survey. Dropping the requirement
  // altogether is a larger step and is therefore not listed.
  const self = rules.smallestChanges(data, { ...base, success: 'selfsustaining' });
  assert.deepEqual(self.blockedBy, ['success']);
  assert.deepEqual(self.proposals.map((proposal) => changeText(proposal.changes)), ['success:selfsustaining>unsupplied']);
  assert.deepEqual(self.proposals.map((proposal) => proposal.relaxesOnly), [true]);
  assert.deepEqual(self.proposals[0].by, ['A-E2.3', 'A-E9.1']);
  // The pond survey has no test and no known pressure: both requirements must go, and 'measured or controlled' is not loose enough.
  const ponds = rules.smallestChanges(data, { ...base, tested: 'tested', pressure: 'controlled' }, { study: 'kizuka2014' });
  assert.deepEqual(ponds.proposals.map((proposal) => changeText(proposal.changes)), ['pressure:controlled>any tested:tested>any']);
  assert.deepEqual(ponds.proposals[0].changes.find((change) => change.requirement === 'pressure').steps, 2);
  assert.deepEqual(ponds.blockedBy.sort(), ['pressure', 'tested']);
  // A prediction that remains needs no change.
  assert.equal(rules.smallestChanges(data, base, { prediction: 'A-E9' }).remains, true);
});

test('options that are not nested: a change to a neighbouring option is listed as a replacement, not as a relaxation', () => {
  // Technical test data, not the evidence file: 'Success means' as it was defined before a self-sustaining population
  // counted as 'still there after introductions ended'. The two options then excluded each other.
  const other = structuredClone(data);
  const success = other.requirements.find((requirement) => requirement.id === 'success');
  success.options.find((option) => option.id === 'unsupplied').keep.successFacet = ['persist'];
  success.options.find((option) => option.id === 'selfsustaining').relaxesTo = ['any'];
  const found = rules.smallestChanges(other, { ...rules.defaultChoice(other), success: 'selfsustaining' });
  assert.deepEqual(found.proposals.map((proposal) => changeText(proposal.changes)), ['success:selfsustaining>any', 'success:selfsustaining>unsupplied']);
  assert.deepEqual(found.proposals.map((proposal) => proposal.relaxesOnly), [true, false]);
  assert.equal(found.proposals[1].changes[0].steps, null);
  assert.deepEqual(found.proposals[1].by, ['A-E2.3', 'A-E9.1']);
});

test('idle requirements: a looser option that leaves exactly the same results', () => {
  for (const choice of allChoices.filter((entry) => entry.rule === 'two-tier' && entry.reporting === 'open')) {
    const kept = (value) => rules.evaluate(data, value).findings.filter((row) => row.kept).map((row) => row.id).join(' ');
    const idle = rules.idleRequirements(data, choice);
    for (const name of NAMES) {
      const same = LOOSER[name][choice[name]].filter((id) => kept({ ...choice, [name]: id }) === kept(choice));
      const entry = idle.find((item) => item.requirement === name);
      if (!same.length) { assert.equal(entry, undefined); continue; }
      assert.equal(entry.to, same[same.length - 1]);
      assert.equal(entry.whole, same.length === LOOSER[name][choice[name]].length);
    }
  }
  // set by hand: no study counted arrivals without setting them, so 'controlled' and 'measured or controlled' keep the same results
  const base = rules.defaultChoice(data);
  assert.ok(rules.idleRequirements(data, { ...base, pressure: 'controlled' }).some((entry) => entry.requirement === 'pressure' && entry.to === 'known'));
});

test('what holds under every setting is derived from all 648 settings', () => {
  const all = rules.acrossAllChoices(data);
  assert.equal(all.settings, allChoices.length);
  assert.equal(all.keptDependsOnReadingOrRule, false);
  // recount with plain loops
  const base = rules.defaultChoice(data);
  const combos = rules.requirementChoices(data, base);
  assert.equal(all.empty, combos.filter((combo) => rules.evaluate(data, combo).units.finding === 0).length);
  for (const study of data.studies) {
    assert.equal(all.perStudy[study.id], combos.filter((combo) => rules.evaluate(data, combo).findings.some((row) => row.kept && row.study === study.id)).length);
  }
  let against = 0;
  for (const combo of combos) for (const reporting of ['open', 'table', 'abstract']) {
    const tally = rules.evaluate(data, { ...combo, reporting }).tally;
    if (tally.contradicts + tally.counter > 0) against += 1;
  }
  assert.equal(all.byRule['two-tier'].against, against);
  // set by hand: the pond survey has no test, no known pressure, nothing assigned and one survey per pond, so it remains only when nothing is required
  assert.equal(all.perStudy.kizuka2014, 1);
});

test('the Python implementation lists the same changes for every choice and target', (t) => {
  const run = spawnSync('python3', ['-I', '-B', `${root}scripts/evidence_rules.py`, '--changes-json'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.error) throw run.error;
  assert.equal(run.status, 0, run.stderr.slice(-800));
  const rows = JSON.parse(run.stdout);
  assert.equal(rows.length, allChoices.length);
  let compared = 0;
  for (const row of rows) {
    assert.deepEqual(rules.idleRequirements(data, row.choice), row.idle);
    for (const entry of row.targets) {
      const found = rules.smallestChanges(data, row.choice, entry.target, cache);
      assert.equal(found.remains, entry.remains);
      assert.deepEqual(found.blockedBy, entry.blockedBy);
      assert.deepEqual(found.proposals.map((proposal) => ({ changes: proposal.changes, fewest: proposal.fewest, mildest: proposal.mildest, relaxesOnly: proposal.relaxesOnly, by: proposal.by, units: proposal.units })), entry.proposals);
      compared += 1;
    }
  }
  assert.equal(compared, allChoices.length * targets.length);
});
