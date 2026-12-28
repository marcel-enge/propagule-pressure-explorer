// The page and the background preload can ask for one file before either has a result.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => JSON.parse(readFileSync(new URL(`../../data/${file}.json`, import.meta.url), 'utf8'));
const reply = (value) => ({ ok: true, json: async () => value });
let serial = 0;
const fresh = () => import(`../../assets/js/store.js?visit=${++serial}`);

function gate() {
  let release;
  const waiting = new Promise((resolve) => { release = resolve; });
  return { waiting, release };
}

test('a visit and a preload share one transfer until parsing finishes', async (t) => {
  const { db, loadExtra } = await fresh();
  const data = read('conclusions');
  const parsing = gate(), started = gate();
  const request = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, json: async () => { started.release(); await parsing.waiting; return data; },
  }));
  const load = () => loadExtra('conclusions', 'data/conclusions.json');
  const first = load();
  const early = load();
  await started.waiting;
  const late = load();
  assert.equal(db.conclusions, null);
  assert.deepEqual(db.model, {});
  assert.equal(Object.hasOwn(db.extra, 'conclusions'), false);
  parsing.release();
  for (const result of await Promise.all([first, early, late])) assert.strictEqual(result, data);
  assert.strictEqual(await load(), data);
  assert.equal(request.mock.callCount(), 1);
  assert.strictEqual(db.conclusions, data);
  assert.deepEqual(Object.keys(db.model).sort(), data.models.map((m) => m.id).sort());
  for (const model of data.models) assert.strictEqual(db.model[model.id], model);
});

test('different files may finish out of order without blocking or replacing each other', async (t) => {
  const { db, loadExtra } = await fresh();
  const pending = gate();
  const request = t.mock.method(globalThis, 'fetch', async (path) => {
    if (path === 'data/trace.json') await pending.waiting;
    return reply(read(path.split('/').pop().split('.')[0]));
  });
  const slow = loadExtra('trace', 'data/trace.json');
  const quick = await loadExtra('hik', 'data/hi_knowledge_counts.json');
  assert.deepEqual(quick, read('hi_knowledge_counts'));
  assert.equal(Object.hasOwn(db.extra, 'trace'), false);
  pending.release();
  assert.deepEqual(await slow, read('trace'));
  assert.strictEqual(db.extra.hik, quick);
  assert.equal(request.mock.callCount(), 2);
});

const faults = [
  ['a lost connection', () => { throw new Error('transfer interrupted'); }],
  ['a server error', () => ({ ok: false, status: 503 })],
  ['truncated JSON', () => ({ ok: true, json: async () => JSON.parse('{') })],
  ['a null result', () => reply(null)],
  ['an empty model list', () => reply({ models: [] })],
  ['an incomplete model index', () => reply({ models: [{ id: 'first' }, null] })],
  ['duplicate identifiers', () => reply({ models: [{ id: 'same' }, { id: 'same' }] })],
];
for (const [label, fault] of faults) {
  test(`${label} leaves no partial result and a later attempt can succeed`, async (t) => {
    const { db, loadExtra } = await fresh();
    const load = () => loadExtra('conclusions', 'data/conclusions.json');
    let broken = true;
    const valid = read('conclusions');
    const request = t.mock.method(globalThis, 'fetch', async () => broken ? fault() : reply(valid));
    const both = await Promise.allSettled([load(), load()]);
    assert.deepEqual(both.map((r) => r.status), ['rejected', 'rejected']);
    assert.equal(request.mock.callCount(), 1);
    assert.deepEqual(db.model, {});
    assert.equal(db.conclusions, null);
    assert.equal(Object.hasOwn(db.extra, 'conclusions'), false);
    broken = false;
    assert.strictEqual(await load(), valid);
    assert.strictEqual(await load(), valid);
    assert.equal(request.mock.callCount(), 2);
    assert.strictEqual(db.model[valid.models[0].id], valid.models[0]);
  });
}
