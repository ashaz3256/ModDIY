// Car profiles (lib/car-profile.mjs): who can change, list, follow and like, and what the public sees. Memory stores only.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { memoryDiaryStore } from '../lib/diary.mjs';
import { supabaseProfileStore, validateProfile } from '../lib/car-profile.mjs';
import { fixture } from './finder-fixture.mjs';

const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]).toString('base64');
const USERS = { a: { id: 'user-a', email: 'a@example.com' }, b: { id: 'user-b', email: 'b@example.com' }, boss: { id: 'user-o', email: 'owner@example.com', email_confirmed_at: '2026-01-01' } };
async function setup(t, extra = {}) {
  const server = createApp(await readCatalogue(), { ...fixture(), supabase: { configured: true, hasService: false, user: async (k) => USERS[k] || null }, diaryStore: memoryDiaryStore(), env: { OWNER_EMAILS: 'owner@example.com' }, ...extra }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return async (token, method, path, body) => {
    const r = await fetch('http://127.0.0.1:' + server.address().port + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) });
    return { status: r.status, data: await r.json() };
  };
}
async function car(call) {
  const id = (await call('a', 'POST', '/api/diary', { car: 'VW Golf Mk6', title: 'Weekend Golf' })).data.diary.id;
  const entry = (await call('a', 'POST', '/api/diary/' + id + '/entries', { title: 'New wheels', photo: JPEG, photoChecked: true })).data.entry.id;
  return { id, entry, p: '/api/car-profiles/' + id };
}

test('details are checked, and plates and contact details are refused', () => {
  assert.deepEqual(validateProfile({ about: ' Track  car ', details: { make: 'BMW', engine: 'petrol', turbo: 'yes', year: '2015', size: '2', colour: 'Blue', extra: 1 } }), { about: 'Track car', details: { make: 'BMW', engine: 'petrol', turbo: 'yes', year: 2015, size: '2.0', colour: 'Blue' } });
  assert.throws(() => validateProfile({ about: 'Mine is AB12 CDE' }), /number plate/);
  assert.throws(() => validateProfile({ details: { engine: 'steam' } }), /runs on/);
  assert.throws(() => validateProfile({ details: { year: 1800 } }), /year/);
});

test('a public profile is only listed once its owner asks and the site owner has looked', async (t) => {
  const call = await setup(t), { id, entry, p } = await car(call), list = async () => (await call(null, 'GET', '/api/car-profiles')).data.cars;
  assert.equal((await call('b', 'GET', p)).status, 404);
  assert.match((await call('a', 'PATCH', p, { listed: true })).data.error, /public first/);
  await call('a', 'PATCH', '/api/diary/' + id, { public: true });
  assert.equal((await call('b', 'PATCH', p, { listed: true })).status, 403);
  assert.deepEqual(await list(), []);
  assert.equal((await call('a', 'PATCH', p, { listed: true, cover: entry })).data.listing, 'waiting');
  assert.deepEqual(await list(), []);
  assert.deepEqual((await call('b', 'GET', '/api/car-profiles/waiting')).data, { owner: false, cars: [] });
  assert.equal((await call('boss', 'GET', '/api/car-profiles/waiting')).data.cars.length, 1);
  assert.equal((await call('a', 'POST', p + '/listing', { show: true })).status, 403);
  await call('boss', 'POST', p + '/listing', { show: true });
  const [c] = await list();
  assert.equal(c.title, 'Weekend Golf'); assert.match(c.cover, new RegExp(entry)); assert.doesNotMatch(JSON.stringify(c), /user-a|example/);
  // changed words or a changed cover photo are looked at again
  await call('a', 'PATCH', '/api/diary/' + id + '/entries/' + entry, { note: 'Bronze' });
  assert.equal((await list()).length, 1);
  await call('a', 'PATCH', '/api/diary/' + id + '/entries/' + entry, { photo: JPEG, photoChecked: true });
  assert.deepEqual(await list(), []);
  await call('boss', 'POST', p + '/listing', { show: true });
  await call('a', 'PATCH', '/api/diary/' + id, { title: 'Another name' });
  assert.deepEqual(await list(), []);
  await call('boss', 'POST', p + '/listing', { show: true });
  await call('a', 'PATCH', '/api/diary/' + id, { public: false });
  assert.deepEqual(await list(), []);
  await call('a', 'PATCH', '/api/diary/' + id, { public: true });
  await call('boss', 'POST', p + '/listing', { show: false });
  assert.equal((await call('a', 'PATCH', p, { listed: true })).status, 403);
  await call('a', 'PATCH', p, { listed: false });
  assert.equal((await call('a', 'GET', p)).data.listing, 'removed');
});

test('others can follow the car and like its posts, once each, and only the numbers show', async (t) => {
  const call = await setup(t), { id, entry, p } = await car(call);
  assert.equal((await call('b', 'POST', p + '/follow', { on: true })).status, 404);
  await call('a', 'PATCH', '/api/diary/' + id, { public: true });
  assert.equal((await call(null, 'POST', p + '/follow', { on: true })).status, 401);
  assert.equal((await call('a', 'POST', p + '/follow', { on: true })).status, 422);
  await call('b', 'POST', p + '/follow', { on: true });
  assert.deepEqual((await call('b', 'POST', p + '/follow', { on: true })).data, { following: true, followers: 1 });
  await call('b', 'POST', p + '/like', { entry, on: true });
  assert.deepEqual((await call('b', 'POST', p + '/like', { entry, on: true })).data, { liked: true, likes: 1 });
  assert.equal((await call('b', 'POST', p + '/like', { entry: id, on: true })).status, 404);
  const seen = (await call(null, 'GET', p)).data;
  assert.equal(seen.followers, 1); assert.equal(seen.likes[entry], 1); assert.equal(seen.listing, undefined); assert.doesNotMatch(JSON.stringify(seen), /user-/);
  assert.equal((await call('b', 'GET', '/api/car-profiles?following=1')).data.cars[0].id, id);
  assert.deepEqual((await call('b', 'POST', p + '/like', { entry, on: false })).data, { liked: false, likes: 0 });
});

test('before the SQL is run the profile still opens, without its social parts', async (t) => {
  const call = await setup(t, { profileStore: supabaseProfileStore({ rest: async () => ({ ok: false, status: 404 }) }) }), { id, p } = await car(call);
  assert.deepEqual((await call('a', 'GET', p)).data, { ready: false });
  assert.equal((await call('a', 'PATCH', '/api/diary/' + id, { title: 'Still saves' })).status, 200);
  assert.equal((await call('a', 'PATCH', p, { about: 'x' })).status, 502);
});

test('schema.sql has everything the migration has', () => {
  const read = (f) => readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8');
  assert.ok(read('schema.sql').includes(read('migrations/2026-12-31-car-profiles.sql').split('\n').slice(2).join('\n')));
});
