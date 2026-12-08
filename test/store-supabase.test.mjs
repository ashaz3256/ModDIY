import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createConfiguredStore,
  createLayeredStore,
  createSupabaseStore,
  ttls,
} from '../lib/store-supabase.mjs';
import { createStore } from '../lib/store.mjs';

const KEY = 'service-role-secret-key';
const URL_ = 'https://project.supabase.co';
const id = (n) => String(n).padStart(32, '0');

// A small in-memory stand-in for Supabase's PostgREST endpoint for one table.
function mockSupabase({ down = false, status = 200 } = {}) {
  const rows = new Map();
  const log = [];
  const state = { down, status };
  const fetchImpl = async (target, init = {}) => {
    const u = new URL(target);
    log.push({ method: init.method || 'GET', url: target, headers: init.headers, body: init.body });
    if (state.down) throw new TypeError('fetch failed');
    if (state.status !== 200) return new Response('{}', { status: state.status });
    if (u.pathname !== '/rest/v1/finder_cache') return new Response('{}', { status: 404 });
    if (init.headers?.apikey !== KEY || init.headers?.Authorization !== 'Bearer ' + KEY)
      return new Response('{}', { status: 401 });
    if ((init.method || 'GET') === 'POST') {
      const row = JSON.parse(init.body);
      rows.set(row.kind + '/' + row.id, row);
      return new Response(null, { status: 201 });
    }
    const q = u.searchParams;
    const kind = q.get('kind').replace(/^eq\./, ''),
      rid = q.get('id').replace(/^eq\./, ''),
      after = q.get('expires_at').replace(/^gt\./, '');
    const row = rows.get(kind + '/' + rid);
    return new Response(JSON.stringify(row && row.expires_at > after ? [{ value: row.value }] : []), { status: 200 });
  };
  return { fetchImpl, rows, log, state };
}

test('remote store round-trips a record through the REST API with the service key in headers only', async () => {
  const mock = mockSupabase();
  const store = createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mock.fetchImpl });
  await store.put('product', id(1), { name: 'cap', pricePence: 4000 });
  assert.deepEqual(await store.get('product', id(1)), { name: 'cap', pricePence: 4000 });
  assert.equal(await store.get('product', id(2)), null);
  assert.ok(mock.log.every((l) => !l.url.includes(KEY)), 'the key never appears in a URL');
  const write = mock.log.find((l) => l.method === 'POST');
  assert.match(write.url, /on_conflict=kind,id/);
  assert.match(write.headers.Prefer, /merge-duplicates/);
});

test('remote records expire after their time to live', async () => {
  const mock = mockSupabase();
  let t = Date.parse('2026-12-01T00:00:00Z');
  const store = createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mock.fetchImpl, now: () => t });
  await store.put('product', id(1), { a: 1 });
  await store.put('guide-index-v4', id(1), { b: 2 });
  t += ttls['guide-index-v4'] - 1000;
  assert.deepEqual(await store.get('guide-index-v4', id(1)), { b: 2 });
  t += 2000;
  assert.equal(await store.get('guide-index-v4', id(1)), null);
  assert.deepEqual(await store.get('product', id(1)), { a: 1 }, 'longer-lived kinds are unaffected');
});

test('remote store refuses bad ids and kinds, keeps booklets and huge values local', async () => {
  const mock = mockSupabase();
  const store = createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mock.fetchImpl });
  await assert.rejects(() => store.put('product', '../x', {}), /Invalid record ID/);
  await assert.rejects(() => store.put('pro duct', id(1), {}), /Invalid record ID/);
  assert.equal(await store.get('product', 'nope'), null);
  await store.put('booklet', id(1), Buffer.from('%PDF-'));
  await store.put('product', id(2), { big: 'x'.repeat(1024 * 1024) });
  assert.equal(mock.log.length, 0, 'no request was made for either');
  assert.equal(await store.get('booklet', id(1)), null);
});

test('remote store reports HTTP failures as errors (the layered store absorbs them)', async () => {
  for (const status of [401, 500, 503]) {
    const mock = mockSupabase({ status });
    const store = createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mock.fetchImpl });
    await assert.rejects(() => store.put('product', id(1), {}), /HTTP /);
    await assert.rejects(() => store.get('product', id(1)), /HTTP /);
  }
  assert.throws(() => createSupabaseStore({ url: '', key: KEY }), /required/);
});

test('layered store: a cold start finds records that only the remote store holds', async () => {
  const mock = mockSupabase();
  const remote = createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mock.fetchImpl });
  const first = createLayeredStore(createStore(), remote);
  await first.put('product', id(1), { name: 'cap' });
  // A new server process: empty memory, no files, same Supabase.
  const second = createLayeredStore(createStore(), remote);
  assert.deepEqual(await second.get('product', id(1)), { name: 'cap' });
  const requests = mock.log.length;
  assert.deepEqual(await second.get('product', id(1)), { name: 'cap' });
  assert.equal(mock.log.length, requests, 'the remote hit was copied into the local store');
});

test('layered store: local records are served without touching the network', async () => {
  const mock = mockSupabase();
  const store = createLayeredStore(createStore(), createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mock.fetchImpl }));
  await store.put('product', id(1), { a: 1 });
  const before = mock.log.length;
  await store.get('product', id(1));
  assert.equal(mock.log.length, before);
});

test('layered store: a Supabase outage never breaks reads or writes', async () => {
  const mock = mockSupabase({ down: true });
  const errors = [];
  const store = createLayeredStore(
    createStore(),
    createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mock.fetchImpl }),
    { onError: (e) => errors.push(e.message) },
  );
  assert.deepEqual(await store.put('product', id(1), { a: 1 }), { a: 1 });
  assert.deepEqual(await store.get('product', id(1)), { a: 1 }, 'the local copy still works');
  assert.equal(await store.get('product', id(9)), null, 'a miss during an outage is a plain miss');
  assert.ok(errors.length >= 2);
});

test('layered store: repeated failures pause the remote store, then it is tried again', async () => {
  const mock = mockSupabase({ down: true });
  let t = 0;
  const store = createLayeredStore(createStore(), createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mock.fetchImpl }), {
    now: () => t,
    failures: 3,
    pauseMs: 60000,
  });
  for (let i = 1; i <= 3; i++) await store.get('product', id(i));
  assert.equal(mock.log.length, 3);
  for (let i = 4; i <= 8; i++) await store.get('product', id(i));
  assert.equal(mock.log.length, 3, 'paused: no further requests');
  t += 61000;
  mock.state.down = false;
  await store.put('product', id(20), { ok: true });
  assert.equal(mock.log.length, 4, 'retried after the pause');
  assert.equal(mock.rows.size, 1);
});

test('layered store: invalid ids still throw, as they do for the local store', async () => {
  const store = createLayeredStore(createStore(), createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mockSupabase().fetchImpl }));
  await assert.rejects(() => store.put('product', '../../x', {}), /Invalid record ID/);
  assert.equal(await store.get('product', '../../x'), null);
});

test('layered store: booklets stay local and never go to Supabase', async () => {
  const mock = mockSupabase();
  const store = createLayeredStore(createStore(), createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mock.fetchImpl }));
  await store.put('booklet', id(1), Buffer.from('%PDF-1.4'));
  assert.equal((await store.get('booklet', id(1))).toString(), '%PDF-1.4');
  assert.equal(mock.log.length, 0);
});

test('configuration: Supabase is used only when the URL and the service key are both set', () => {
  assert.equal(createConfiguredStore(undefined, {}).layered, undefined);
  assert.equal(createConfiguredStore(undefined, { SUPABASE_URL: URL_ }).layered, undefined);
  assert.equal(createConfiguredStore(undefined, { SUPABASE_SERVICE_ROLE_KEY: KEY }).layered, undefined);
  assert.equal(createConfiguredStore(undefined, { SUPABASE_URL: URL_, SUPABASE_SERVICE_ROLE_KEY: KEY }).layered, true);
  // The public anon key must never be mistaken for the service key.
  assert.equal(createConfiguredStore(undefined, { SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'anon' }).layered, undefined);
});

test('the full finder flow works with the layered store (product written, then read after a cold start)', async () => {
  const mock = mockSupabase();
  const remote = createSupabaseStore({ url: URL_, key: KEY, fetchImpl: mock.fetchImpl });
  const warm = createLayeredStore(createStore(), remote);
  const record = { id: id(5), name: 'Golf cap', costs: [], contents: [] };
  await warm.put('product', record.id, record);
  const cold = createLayeredStore(createStore(), remote);
  assert.deepEqual(await cold.get('product', record.id), record);
});
