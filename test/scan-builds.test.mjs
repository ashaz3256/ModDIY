import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createBuildStore, validateBuild } from '../lib/scan/builds.mjs';
import { allModKeys } from '../lib/scan/catalogue.mjs';

const good = () => ({
  schema: 1,
  car: 'vw-golf-mk6',
  source: 'scan',
  paint: { hex: '#A9ADB0', finish: 'metallic' },
  wheels: { style: 'unknown', hex: '#303238' },
  rideOffsetMm: -30,
  variants: { frontBumper: 'standard' },
  tint: { rear: true },
  mods: ['lowered', 'lowered', 'front_lip'],
  confidence: { car: 0.9, paint: 0.7, wheels: 0.4, rideOffsetMm: 0.55, variants: 0.8, extra: 0.1 },
  confirmedByUser: ['wheels', 'rideOffsetMm'],
  sneaky: 'dropped',
});

test('mod keys are read from the studio list', () => {
  const keys = allModKeys();
  assert.ok(keys.length >= 25);
  for (const k of ['wrap_satin_black', 'lowered', 'carplay_screen', 'tint_rear']) assert.ok(keys.includes(k), k);
});

test('validateBuild cleans a good build and keeps only schema fields', () => {
  const b = validateBuild(good());
  assert.equal(b.paint.hex, '#a9adb0');
  assert.deepEqual(b.mods, ['lowered', 'front_lip']);
  assert.equal(b.sneaky, undefined);
  assert.equal(b.confidence.extra, undefined);
  assert.deepEqual(b.confirmedByUser, ['wheels', 'rideOffsetMm']);
  assert.deepEqual(Object.keys(b), ['schema', 'car', 'source', 'paint', 'wheels', 'rideOffsetMm', 'variants', 'tint', 'mods', 'confidence', 'confirmedByUser']);
  // an unsupported car is allowed as null, with only the standard bumper
  assert.equal(validateBuild({ ...good(), car: null, variants: { frontBumper: 'standard' } }).car, null);
});

test('validateBuild rejects anything outside the contract with a clear reason', () => {
  const cases = [
    [{ schema: 2 }, /schema/],
    [{ car: 'ferrari-f40' }, /car must be/],
    [{ source: 'photo' }, /source/],
    [{ paint: { hex: null, finish: 'gloss' } }, /paint.hex/],
    [{ paint: { hex: '#a9adb0', finish: 'chrome' } }, /finish/],
    [{ wheels: { style: 'Bad Style!', hex: null } }, /wheels.style/],
    [{ rideOffsetMm: -12.5 }, /rideOffsetMm/],
    [{ rideOffsetMm: 500 }, /rideOffsetMm/],
    [{ car: null, variants: { frontBumper: 'gti' } }, /frontBumper/],
    // no model has a GTI or R bumper, so no car can be saved with one (docs/BUILD_SCHEMA.md, Changes, 2026-12-08)
    [{ variants: { frontBumper: 'gti' } }, /frontBumper must be one of standard for this car/],
    [{ variants: { frontBumper: 'r' } }, /frontBumper must be one of standard for this car/],
    [{ variants: {} }, /frontBumper/],
    [{ tint: { rear: 'yes' } }, /tint.rear/],
    [{ mods: ['nitro'] }, /mods/],
    [{ confidence: { car: 2 } }, /confidence.car/],
    [{ confirmedByUser: ['everything'] }, /confirmedByUser/],
  ];
  for (const [patch, message] of cases) assert.throws(() => validateBuild({ ...good(), ...patch }), (e) => e.status === 400 && message.test(e.message), JSON.stringify(patch));
  assert.throws(() => validateBuild(null), /build object/);
});

async function serve(t, options) {
  const server = createApp(await readCatalogue(), options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  return (path, init = {}) => fetch(origin + path, { ...init, headers: { 'content-type': 'application/json', ...init.headers } });
}

test('save, load and list builds (local memory store)', async (t) => {
  const api = await serve(t, { buildStore: createBuildStore({}) });
  let r = await api('/api/builds', { method: 'POST', body: JSON.stringify({ build: good() }) });
  assert.equal(r.status, 201);
  const saved = await r.json();
  assert.match(saved.id, /^[0-9a-f-]{36}$/);
  r = await api('/api/builds/' + saved.id);
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).build, validateBuild(good()));
  assert.equal((await (await api('/api/builds')).json()).builds.length, 1);
  assert.equal((await api('/api/builds/00000000-0000-4000-8000-000000000000')).status, 404);
  assert.equal((await api('/api/builds/not-an-id')).status, 404);
  r = await api('/api/builds', { method: 'POST', body: JSON.stringify({ build: { ...good(), car: 'tesla' } }) });
  assert.equal(r.status, 400);
  // another user's token cannot see this one's build
  assert.equal((await api('/api/builds/' + saved.id, { headers: { authorization: 'Bearer someone-else' } })).status, 404);
});

test('with Supabase the store sends the user token and needs a login', async (t) => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    const u = new URL(url);
    if (init.method === 'POST') return Response.json([{ id: '11111111-1111-4111-8111-111111111111', build: JSON.parse(init.body).build, created_at: '2026-12-07T00:00:00Z' }], { status: 201 });
    if (u.searchParams.get('id') === 'eq.11111111-1111-4111-8111-111111111111') return Response.json([{ id: '11111111-1111-4111-8111-111111111111', build: validateBuild(good()), created_at: 'x' }]);
    if (init.headers.authorization === 'Bearer expired') return new Response('{}', { status: 401 });
    return Response.json([]);
  };
  const store = createBuildStore({ supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'anon', fetchImpl });
  const api = await serve(t, { buildStore: store });
  assert.equal((await api('/api/builds', { method: 'POST', body: JSON.stringify({ build: good() }) })).status, 401);
  const auth = { authorization: 'Bearer user-token' };
  let r = await api('/api/builds', { method: 'POST', headers: auth, body: JSON.stringify({ build: good() }) });
  assert.equal(r.status, 201);
  const post = calls.at(-1);
  assert.equal(post.url, 'https://example.supabase.co/rest/v1/builds?select=id,build,created_at');
  assert.equal(post.init.headers.authorization, 'Bearer user-token');
  assert.equal(post.init.headers.apikey, 'anon');
  assert.equal(post.init.headers.prefer, 'return=representation');
  assert.deepEqual(JSON.parse(post.init.body), { car_id: 'vw-golf-mk6', source: 'scan', build: validateBuild(good()) });
  r = await api('/api/builds/11111111-1111-4111-8111-111111111111', { headers: auth });
  assert.equal(r.status, 200);
  assert.equal((await api('/api/builds/22222222-2222-4222-8222-222222222222', { headers: auth })).status, 404);
  assert.equal((await api('/api/builds', { headers: { authorization: 'Bearer expired' } })).status, 401);
});

test('an insert that returns no row is a clear 502, not a crash', async (t) => {
  const fetchImpl = async () => Response.json([], { status: 201 });
  const api = await serve(t, { buildStore: createBuildStore({ supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'anon', fetchImpl }) });
  const r = await api('/api/builds', { method: 'POST', headers: { authorization: 'Bearer user-token' }, body: JSON.stringify({ build: good() }) });
  assert.equal(r.status, 502);
});

test('schema.sql defines cars and builds with row-level security, seeded with every car id', () => {
  const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /create table if not exists public\.cars/);
  assert.match(sql, /create table if not exists public\.builds/);
  assert.match(sql, /alter table public\.builds enable row level security/);
  for (const op of ['read', 'insert', 'update', 'delete']) assert.match(sql, new RegExp('"own builds: ' + op + '"[^;]*user_id = auth\\.uid\\(\\)'));
  for (const id of ['vw-golf-mk6', 'bmw-m5-f90', 'bmw-1-series-f20']) assert.match(sql, new RegExp("\\('" + id + "'"));
});
