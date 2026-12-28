/*
 * A fourth study that the repository was not written for (tests/fourth-study/synthetic.mjs; invented test
 * material). The test answers, by running it: what follows from the data alone when a study is added, what
 * has to be written by hand, and whether classification, requirements and the two rule engines still agree.
 *
 * The expectations below are set by hand from the description of the invented study, not computed from it.
 *
 * Run:  node --test tests/unit/fourth-study.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as rules from '../../assets/js/rules.js';
import { addSyntheticStudy, SYNTHETIC, EXPECTED } from '../fourth-study/synthetic.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const json = (name) => JSON.parse(readFileSync(`${root}${name}`, 'utf8'));
const base = Object.freeze({ evidence: json('data/evidence.json'), conclusions: json('data/conclusions.json'), deeper: json('data/deeper.json') });
const more = addSyntheticStudy(base);
const python = spawnSync('python3', ['--version']).status === 0;
const scratch = mkdtempSync(join(tmpdir(), 'fourth-study-'));

/** The conditions of the validator that an evidence file violates (those that look at the file alone). */
function violated(evidence, name) {
  const file = join(scratch, `${name}.json`);
  writeFileSync(file, JSON.stringify(evidence));
  const run = spawnSync('python3', ['-I', '-B', `${root}scripts/validate_data.py`, '--data', file], { encoding: 'utf8' });
  if (run.error) throw run.error;
  const lines = run.stdout.split('\n').filter((line) => line.startsWith('  - ')).map((line) => line.slice(4));
  if (run.status !== 0 && !lines.length) throw new Error(`the validator stopped: ${run.stderr.slice(-800)}`);
  return lines;
}
const codes = (lines) => [...new Set(lines.map((line) => line.split(' ')[0]))].sort();
const kept = (evidence, choice) => rules.evaluate(evidence, { ...rules.defaultChoice(evidence), ...choice }).findings.filter((row) => row.kept);
const synthetic = (rows) => rows.filter((row) => row.id.startsWith('S-')).map((row) => row.id).sort();

test('the real records are not touched by adding a study', () => {
  for (const key of ['studies', 'predictions', 'statements', 'variables', 'analyses', 'studyHypotheses', 'scales', 'documents']) {
    assert.deepEqual(more.evidence[key].slice(0, base.evidence[key].length), base.evidence[key], key);
  }
  assert.equal(more.evidence.studies.length, 4);
  assert.equal(more.evidence.studies.at(-1).id, SYNTHETIC);
});

test('the validator accepts the structure; what it objects to is text that counts the studies', { skip: !python }, () => {
  const found = violated(more.evidence, 'with-study');
  // The schema, the references, the classification and the supply computed from the schedule all hold for the new
  // study without a change to any file of the repository. What no longer holds are the texts of the explorer that
  // state numbers ('8 of the 48 evidence records'): they were written for three studies and are checked against
  // the data (condition C11). They have to be rewritten by a person.
  assert.deepEqual(codes(found), ['C11'], found.slice(0, 5).join('\n'));
});

test('a study without an entry under every difference between the studies is noticed', { skip: !python }, () => {
  const found = violated(addSyntheticStudy(base, { withDifferences: false }).evidence, 'no-differences');
  assert.ok(codes(found).includes('C14'), found.slice(0, 5).join('\n'));
});

test('the four invented results receive the outcomes that their description implies', () => {
  const result = rules.evaluate(more.evidence, rules.defaultChoice(more.evidence));
  const outcome = Object.fromEntries(result.findings.map((row) => [row.id, row.outcome]));
  for (const [id, expected] of Object.entries(EXPECTED)) assert.equal(outcome[id], expected, id);
  // by hand: 48 real results (8 supports, 13 in line, 26 not clear, 1 nothing reported) and 4 invented ones (2 supports, 1 against, 1 contradicts)
  assert.deepEqual(result.tally, { supports: 10, inline: 13, unclear: 26, counter: 1, contradicts: 1, none: 1 });
});

test('the real results are judged exactly as before, under every combination of requirements, reading and rule', () => {
  for (const choice of rules.allChoices(base.evidence)) {
    const before = rules.evaluate(base.evidence, choice).findings.map((row) => [row.id, row.outcome, row.kept]);
    const after = rules.evaluate(more.evidence, choice).findings.filter((row) => !row.id.startsWith('S-')).map((row) => [row.id, row.outcome, row.kept]);
    assert.deepEqual(after, before, JSON.stringify(choice));
  }
});

test('the requirements sort the invented results as their description implies', () => {
  const e = more.evidence;
  // a significance test: all but the counts of the small lakes
  assert.deepEqual(synthetic(kept(e, { tested: 'tested' })), ['S-E1.1', 'S-E2.1', 'S-E4.1']);
  // pressure known: counted or set, so all four; set by experimenters: only the pond experiment
  assert.deepEqual(synthetic(kept(e, { pressure: 'known' })), ['S-E1.1', 'S-E2.1', 'S-E3.1', 'S-E4.1']);
  assert.deepEqual(synthetic(kept(e, { pressure: 'controlled' })), ['S-E2.1']);
  // 'measured or controlled' and 'controlled only' differ for the first time: no real study counted arrivals without setting them
  const realKnown = kept(base.evidence, { pressure: 'known' }).length;
  assert.equal(realKnown, kept(base.evidence, { pressure: 'controlled' }).length);
  assert.equal(kept(e, { pressure: 'known' }).length - kept(e, { pressure: 'controlled' }).length, 3);
  // assigned, and assigned and separable: the randomized pond experiment
  assert.deepEqual(synthetic(kept(e, { identification: 'assigned' })), ['S-E2.1']);
  assert.deepEqual(synthetic(kept(e, { identification: 'separable' })), ['S-E2.1']);
  // a self-sustaining population: all four invented results, and no real one
  assert.deepEqual(kept(e, { success: 'selfsustaining' }).map((row) => row.id).sort(), ['S-E1.1', 'S-E2.1', 'S-E3.1', 'S-E4.1']);
  assert.equal(kept(base.evidence, { success: 'selfsustaining' }).length, 0);
  // the strictest of each: one result remains, and it speaks against its prediction
  const strictest = kept(e, { tested: 'tested', pressure: 'controlled', identification: 'separable', success: 'selfsustaining' });
  assert.deepEqual(strictest.map((row) => [row.id, row.outcome]), [['S-E2.1', 'contradicts']]);
});

test('a population that sustains itself is also ‘still there after introductions ended’', () => {
  // The weaker meaning of success must admit whatever the stronger one admits. With three studies this could not
  // be seen, because none has a result of the stronger kind. The invented study has four.
  const e = more.evidence;
  const stronger = kept(e, { success: 'selfsustaining' }).map((row) => row.id);
  const weaker = kept(e, { success: 'unsupplied' }).map((row) => row.id);
  for (const id of stronger) assert.ok(weaker.includes(id), `${id} is self-sustaining and must count as still there`);
  // and the two real results that were read after the last introduction are still there, without being self-sustaining
  assert.deepEqual(weaker.filter((id) => !id.startsWith('S-')).sort(), ['A-E2.3', 'A-E9.1']);
  // every looser option admits at least what a stricter one admits, for every requirement and every other setting
  for (const requirement of e.requirements) {
    for (const option of requirement.options) {
      for (const looser of option.relaxesTo ?? []) {
        for (const choice of rules.requirementChoices(e, rules.defaultChoice(e)).filter((candidate) => candidate[requirement.id] === option.id)) {
          const strict = kept(e, choice).map((row) => row.id);
          const loose = kept(e, { ...choice, [requirement.id]: looser }).map((row) => row.id);
          for (const id of strict) assert.ok(loose.includes(id), `${requirement.id}: ${option.id} admits ${id}, ${looser} does not`);
        }
      }
    }
  }
});

test('whether introductions had ended is computed from the schedule of the new study, in months', () => {
  const study = more.evidence.studies.find((entry) => entry.id === SYNTHETIC);
  assert.equal(rules.supplyFromSchedule(study.schedule, { surveys: [72], groups: [1] }), 'ended');
  assert.equal(rules.supplyFromSchedule(study.schedule, { surveys: [8], groups: [1] }), 'continuing');
});

test('units of evidence: four studies, and the invented one is counted once', () => {
  const result = rules.evaluate(more.evidence, rules.defaultChoice(more.evidence));
  assert.deepEqual(result.units, { finding: 52, prediction: 33, hypothesis: 8, study: 4 });
});
