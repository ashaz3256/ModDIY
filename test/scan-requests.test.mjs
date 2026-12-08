import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { readCatalogue } from '../lib/builds.mjs';
import { carRequestCounts, carRequestRoute, memoryRequestStore } from '../lib/scan/requests.mjs';
import { createApp } from '../server.mjs';

test('memory store counts each person once per model, most wanted first', async () => {
  const m = memoryRequestStore();
  await m.save({ make: 'Ford', model: 'Focus' }, 'a');
  await m.save({ make: 'FORD', model: 'focus' }, 'a');
  await m.save({ make: 'Ford', model: 'Focus' }, 'b');
  await m.save({ make: 'Mazda', model: 'MX-5' }, 'c');
  const counts = await m.counts();
  assert.deepEqual(counts.map(({ make, model, people, requests }) => ({ make, model, people, requests })), [
    { make: 'Ford', model: 'Focus', people: 2, requests: 3 },
    { make: 'Mazda', model: 'Mx-5', people: 1, requests: 1 },
  ]);
});

test('with Supabase: saved with the user token, counts from scan_car_request_counts()', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith('/rpc/scan_car_request_counts')) return { ok: true, json: async () => [{ make: 'Ford', model: 'Focus', people: '4', requests: '6', last_at: '2026-12-07T00:00:00Z' }] };
    return { ok: true };
  };
  const auth = { token: 'tok', supabaseUrl: 'https://db.example.test', supabaseAnonKey: 'anon', fetchImpl };
  const out = await carRequestRoute({ method: 'POST', path: '/api/scan/car-requests', body: { make: 'Ford', model: 'Focus', bodyShape: 'estate' }, auth });
  assert.equal(out.status, 201);
  assert.equal(calls[0].url, 'https://db.example.test/rest/v1/scan_car_requests');
  assert.equal(calls[0].init.headers.authorization, 'Bearer tok');
  assert.deepEqual(JSON.parse(calls[0].init.body), { make: 'Ford', model: 'Focus', generation: null, body_shape: 'estate', year: null, source: 'request' });
  assert.deepEqual((await carRequestRoute({ method: 'GET', path: '/api/scan/car-requests/counts', auth })).data.counts, [{ make: 'Ford', model: 'Focus', people: 4, requests: 6, lastAt: '2026-12-07T00:00:00Z' }]);
  await assert.rejects(carRequestRoute({ method: 'POST', path: '/api/scan/car-requests', body: { make: 'Ford', model: 'Focus' }, auth: { ...auth, token: '' } }), (e) => e.status === 401);
  await assert.rejects(carRequestCounts({ ...auth, token: '' }), (e) => e.status === 401);
});

test('POST /api/scan/car-requests and GET /api/scan/car-requests/counts (local, no Supabase)', async (t) => {
  const server = createApp(await readCatalogue(), { providers: { chat: async () => ({}) } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/scan/car-requests';
  const post = (b) => fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  let r = await post({ make: 'Ford', model: 'Focus', year: 2014 });
  assert.equal(r.status, 201);
  assert.deepEqual(await r.json(), { saved: true, make: 'Ford', model: 'Focus' });
  assert.equal((await post({ make: 'Ford' })).status, 400);
  r = await fetch(base + '/counts');
  assert.equal((await r.json()).counts[0].people, 1);
  assert.equal((await fetch(base, { method: 'DELETE' })).status, 405);
});
