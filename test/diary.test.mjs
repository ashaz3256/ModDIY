// Build diaries (lib/diary.mjs, public/diary-photo.js): checks on what is saved, who can see a private diary, the
// photo plate check, totals, the community link and the /d share preview. Memory stores, no network, no keys.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp, sharedDiary } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { memoryCommunityStore } from '../lib/community.mjs';
import { cleanPlan, memoryDiaryStore, publicDiary, validateEntry } from '../lib/diary.mjs';
import { coverPlate, dragBox, fitSize } from '../public/diary-photo.js';
import { fixture } from './finder-fixture.mjs';

const catalogue = await readCatalogue();
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]).toString('base64');
const USERS = { 'tok-a': { id: 'user-a', email: 'a@example.com' }, 'tok-b': { id: 'user-b', email: 'b@example.com' }, 'tok-owner': { id: 'user-o', email: 'owner@example.com', email_confirmed_at: '2026-01-01' }, 'tok-fake': { id: 'user-f', email: 'owner@example.com' } };
const fakeSupabase = { configured: true, hasService: false, user: async (t) => USERS[t] || null };

async function setup(t) {
  const diaryStore = memoryDiaryStore(), communityStore = memoryCommunityStore();
  const server = createApp(catalogue, { ...fixture(), supabase: fakeSupabase, diaryStore, communityStore, env: { OWNER_EMAILS: 'owner@example.com' } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const call = async (path, { method = 'GET', body, token } = {}) => {
    const r = await fetch(origin + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const type = r.headers.get('content-type') || '';
    return { status: r.status, type, headers: r.headers, data: /json/.test(type) ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  return { call, diaryStore, communityStore };
}

test('an entry is checked: a title, a real date not in the future, a sane cost, a known mod type', () => {
  const opts = { categories: ['wheels', 'tint'], today: '2026-12-15' };
  const e = validateEntry({ title: '  Fitted  18in wheels ', category: 'wheels', costPence: 42000, doneOn: '2026-11-02', note: 'Line one\r\nLine two' }, opts);
  assert.deepEqual(e, { title: 'Fitted 18in wheels', category: 'wheels', cost_pence: 42000, done_on: '2026-11-02', note: 'Line one\nLine two' });
  assert.equal(validateEntry({ title: 'Tint' }, opts).done_on, '2026-12-15');
  assert.throws(() => validateEntry({ title: 'x' }, opts), /Say what you did/);
  assert.throws(() => validateEntry({ title: 'Tint', doneOn: '2027-01-01' }, opts), /future/);
  assert.throws(() => validateEntry({ title: 'Tint', doneOn: '2026-02-31x' }, opts), /date/);
  assert.throws(() => validateEntry({ title: 'Tint', costPence: -5 }, opts), /cost/);
  assert.throws(() => validateEntry({ title: 'Tint', costPence: 12.5 }, opts), /cost/);
  assert.throws(() => validateEntry({ title: 'Tint', category: 'rockets' }, opts), /Unknown mod type/);
});

test('number plates and contact details are refused in diary text', () => {
  const opts = { categories: [], today: '2026-12-15' };
  assert.throws(() => validateEntry({ title: 'New plates AB12 CDE' }, opts), /number plate/);
  assert.throws(() => validateEntry({ title: 'Wrap', note: 'ring me on 07700 900123' }, opts), /phone number/);
  assert.equal(validateEntry({ title: 'Fitted the AMG GT spoiler' }, opts).title, 'Fitted the AMG GT spoiler');
});

test('a photo must be a JPEG and must have had its plate checked on the device', () => {
  const opts = { categories: [], today: '2026-12-15' };
  assert.throws(() => validateEntry({ title: 'Wheels', photo: JPEG }, opts), /number plate/);
  assert.throws(() => validateEntry({ title: 'Wheels', photo: 'data:image/png;base64,iVBORw0KGgo=', photoChecked: true }, opts), /JPEG/);
  assert.throws(() => validateEntry({ title: 'Wheels', photo: 'data:image/jpeg;base64,' + 'A'.repeat(400001), photoChecked: true }, opts), /too large/);
  assert.equal(validateEntry({ title: 'Wheels', photo: JPEG, photoChecked: true }, opts).photo, JPEG);
});

test('a planned build keeps only the share link keys', () => {
  assert.equal(cleanPlan('https://moddiy.vercel.app/b?shared=1&car=Ford+Fiesta&mods=wheels_bronze&evil=1#x'), 'shared=1&car=Ford+Fiesta&mods=wheels_bronze');
  assert.equal(cleanPlan('https://moddiy.co.uk/b?shared=1&car=Ford+Fiesta&mods=wheels_bronze&evil=1#x'), 'shared=1&car=Ford+Fiesta&mods=wheels_bronze');
  assert.equal(cleanPlan('/b?shared=1&cost=64000'), 'shared=1&cost=64000');
  assert.equal(cleanPlan(''), null);
  assert.throws(() => cleanPlan('https://example.com/login?shared=0'), /Share my build/);
  assert.throws(() => cleanPlan('/b?shared=1&car=Golf+AB12CDE'), /number plate/);
});

test('the public view never carries the user id and adds up the costs', () => {
  const row = { id: 'd1', user_id: 'secret-user', car_name: 'VW Golf', title: null, is_public: true, plan: 'shared=1', community_id: null, created_at: 't' };
  const d = publicDiary(row, [{ id: 'e1', title: 'Wheels', cost_pence: 1000, done_on: '2026-01-01', photo: JPEG }, { id: 'e2', title: 'Tint', cost_pence: null, done_on: '2026-02-01' }]);
  assert.doesNotMatch(JSON.stringify(d), /secret-user/);
  assert.equal(d.totalPence, 1000); assert.equal(d.entryCount, 2); assert.equal(d.plan, '/b?shared=1');
  assert.equal(d.entries[0].photo, '/api/diary/d1/entries/e1/photo');
  assert.equal(d.mine, undefined);
  assert.equal(publicDiary(row, [], { viewer: 'secret-user' }).mine, true);
});

test('a diary is private to its owner until it is made public', async (t) => {
  const { call } = await setup(t);
  assert.equal((await call('/api/diary', { method: 'POST', body: { car: 'VW Golf Mk6' } })).status, 401);
  const made = await call('/api/diary', { method: 'POST', token: 'tok-a', body: { car: 'VW Golf Mk6', title: 'Weekend Golf' } });
  assert.equal(made.status, 201);
  const id = made.data.diary.id;
  assert.equal(made.data.diary.public, false);
  // the owner logs two mods, one with a photo
  const e1 = await call('/api/diary/' + id + '/entries', { method: 'POST', token: 'tok-a', body: { title: 'Fitted bronze wheels', category: 'wheels', costPence: 42000, doneOn: '2026-10-01', photo: JPEG, photoChecked: true } });
  assert.equal(e1.status, 201);
  assert.equal(e1.data.entry.categoryLabel, 'Wheels');
  const e2 = await call('/api/diary/' + id + '/entries', { method: 'POST', token: 'tok-a', body: { title: 'Window tint', costPence: 15000, doneOn: '2026-09-01' } });
  assert.equal(e2.status, 201);
  // nobody else sees it, not even its photo
  assert.equal((await call('/api/diary/' + id)).status, 404);
  assert.equal((await call('/api/diary/' + id, { token: 'tok-b' })).status, 404);
  assert.equal((await call('/api/diary/' + id + '/entries/' + e1.data.entry.id + '/photo')).status, 404);
  assert.equal((await call('/api/diary/' + id + '/entries', { method: 'POST', token: 'tok-b', body: { title: 'Sneaky' } })).status, 404);
  // the owner does, oldest first, with the total
  const own = await call('/api/diary/' + id, { token: 'tok-a' });
  assert.deepEqual(own.data.diary.entries.map((e) => e.title), ['Window tint', 'Fitted bronze wheels']);
  assert.equal(own.data.diary.totalPence, 57000);
  assert.equal(own.data.diary.mine, true);
  const ownPhoto = await call('/api/diary/' + id + '/entries/' + e1.data.entry.id + '/photo', { token: 'tok-a' });
  assert.equal(ownPhoto.status, 200);
  assert.match(ownPhoto.headers.get('cache-control'), /no-store/);
  // public: anyone can read it, but only the owner can change it
  assert.equal((await call('/api/diary/' + id, { method: 'PATCH', token: 'tok-b', body: { public: true } })).status, 404);
  assert.equal((await call('/api/diary/' + id, { method: 'PATCH', token: 'tok-a', body: { public: true } })).data.diary.public, true);
  const pub = await call('/api/diary/' + id);
  assert.equal(pub.status, 200);
  assert.equal(pub.data.diary.mine, undefined);
  assert.doesNotMatch(JSON.stringify(pub.data), /user-a|a@example\.com/);
  assert.equal((await call('/api/diary/' + id + '/entries/' + e1.data.entry.id + '/photo')).type, 'image/jpeg');
  assert.equal((await call('/api/diary/' + id + '/entries/' + e1.data.entry.id, { method: 'DELETE', token: 'tok-b' })).status, 403);
  // edit and delete an entry
  const ed = await call('/api/diary/' + id + '/entries/' + e2.data.entry.id, { method: 'PATCH', token: 'tok-a', body: { costPence: 18000 } });
  assert.equal(ed.data.entry.costPence, 18000);
  assert.equal((await call('/api/diary/' + id + '/entries/' + e1.data.entry.id, { method: 'DELETE', token: 'tok-a' })).status, 200);
  assert.equal((await call('/api/diary/' + id)).data.diary.totalPence, 18000);
  // listed for its owner only
  assert.equal((await call('/api/diary/mine', { token: 'tok-a' })).data.diaries.length, 1);
  assert.equal((await call('/api/diary/mine', { token: 'tok-b' })).data.diaries.length, 0);
  // delete the diary
  assert.equal((await call('/api/diary/' + id, { method: 'DELETE', token: 'tok-a' })).status, 200);
  assert.equal((await call('/api/diary/' + id, { token: 'tok-a' })).status, 404);
});

test('a diary links to its owner\'s own community post, and the feed can find it', async (t) => {
  const { call, communityStore } = await setup(t);
  const mine = await communityStore.insert('user-a', { car: 'VW Golf', car_key: 'vw golf', title: null, picks: { picks: { wheels: 'wheels_bronze' } }, image: null });
  const theirs = await communityStore.insert('user-b', { car: 'VW Golf', car_key: 'vw golf', title: null, picks: { picks: { wheels: 'wheels_bronze' } }, image: null });
  const id = (await call('/api/diary', { method: 'POST', token: 'tok-a', body: { car: 'VW Golf' } })).data.diary.id;
  assert.equal((await call('/api/diary/' + id, { method: 'PATCH', token: 'tok-a', body: { community: theirs.id } })).status, 422);
  const set = await call('/api/diary/' + id, { method: 'PATCH', token: 'tok-a', body: { community: mine.id, plan: 'https://moddiy.vercel.app/b?shared=1&mods=wheels_bronze' } });
  assert.equal(set.data.diary.community, '/community#' + mine.id);
  assert.equal(set.data.diary.plan, '/b?shared=1&mods=wheels_bronze');
  // a private diary is not shown on the feed
  assert.deepEqual((await call('/api/diary/for-community?ids=' + mine.id + ',' + theirs.id)).data.links, {});
  await call('/api/diary/' + id, { method: 'PATCH', token: 'tok-a', body: { public: true } });
  assert.deepEqual((await call('/api/diary/for-community?ids=' + mine.id + ',not-an-id')).data.links, { [mine.id]: '/d?id=' + id });
});

test('/d gives a public diary its own link preview, and leaves a private one alone', async () => {
  const store = memoryDiaryStore();
  const html = Buffer.from('<html><head><title>Build diary · ModDIY</title></head></html>');
  const d = await store.create('u', { car_name: 'Ford Fiesta ST', car_key: 'ford fiesta st', title: 'Red rocket' });
  await store.addEntry(d.id, 'u', { title: 'Wheels', cost_pence: 50000, done_on: '2026-01-01', photo: JPEG });
  const priv = await sharedDiary(html, d.id, { store, host: 'moddiy.vercel.app' });
  assert.equal(priv.toString(), html.toString());
  await store.update(d.id, { is_public: true });
  let counted = 0;
  const out = (await sharedDiary(html, d.id, { store, host: 'moddiy.vercel.app', record: () => counted++ })).toString();
  assert.match(out, /<title>Red rocket · car profile on ModDIY<\/title>/);
  assert.match(out, /1 mod done · £500 spent/);
  assert.match(out, /og:image" content="https:\/\/moddiy\.vercel\.app\/api\/diary\/[0-9a-f-]+\/entries\/[0-9a-f-]+\/photo"/);
  assert.equal(counted, 1);
  assert.equal((await sharedDiary(html, 'nope', { store })).toString(), html.toString());
});

test('covering a plate leaves no plate pixels, and drags turn into boxes inside the photo', () => {
  // a 40x20 image: white plate with black "characters" in the middle
  const W = 40, H = 20, data = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let x = 12; x < 28; x += 3) for (let y = 7; y < 13; y++) { const i = (y * W + x) * 4; data[i] = data[i + 1] = data[i + 2] = 0; }
  coverPlate({ data, width: W, height: H }, { x: 10, y: 5, width: 20, height: 10 });
  let dark = 0;
  for (let y = 5; y < 15; y++) for (let x = 10; x < 30; x++) if (data[(y * W + x) * 4] < 128) dark++;
  assert.equal(dark, 0);
  assert.deepEqual(dragBox({ x: 30, y: 15 }, { x: 10, y: -4 }, W, H), { x: 10, y: 0, width: 20, height: 15 });
  assert.equal(dragBox({ x: 1, y: 1 }, { x: 3, y: 3 }, W, H), null);
  assert.deepEqual(fitSize(4000, 3000), { width: 1280, height: 960 });
  assert.deepEqual(fitSize(800, 600), { width: 800, height: 600 });
});

test('schema.sql and the migration create the same diary tables, for the server only', () => {
  const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const migration = readFileSync(new URL('../supabase/migrations/2026-12-15-build-diaries.sql', import.meta.url), 'utf8');
  for (const sql of [schema, migration]) {
    for (const name of ['build_diaries', 'diary_entries']) {
      assert.match(sql, new RegExp('create table if not exists public\\.' + name + ' '));
      assert.match(sql, new RegExp('alter table public\\.' + name + ' enable row level security'));
    }
    assert.match(sql, /drop trigger if exists diary_entries_totals/);
    assert.doesNotMatch(sql, /grant [^;]*(build_diaries|diary_entries)[^;]*to (anon|authenticated)/i);
  }
  assert.match(migration, /grant select, insert, update, delete on public\.build_diaries, public\.diary_entries to service_role/);
  // the diary page is shipped with the server function, so /d can read it on Vercel
  assert.match(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'), /public\/diary\.html/);
});

test('the site owner can take a public diary down, and do nothing else to it', async (t) => {
  const { call } = await setup(t), as = (token, method, body, path = '') => call('/api/diary/' + id + path, { method, body, token });
  const id = (await call('/api/diary', { method: 'POST', token: 'tok-a', body: { car: 'VW Golf Mk6' } })).data.diary.id;
  assert.equal((await as('tok-owner', 'PATCH', { public: false })).status, 404, 'a private diary is private from the site owner too');
  await as('tok-a', 'PATCH', { public: true }); assert.equal((await as('tok-owner', 'GET')).data.canTakeDown, true); assert.equal((await as('tok-b', 'GET')).data.canTakeDown, undefined);
  for (const [who, body] of [['tok-b', { public: false }], ['tok-fake', { public: false }], ['tok-owner', { title: 'Mine now' }], ['tok-owner', { public: false, title: 'Mine now' }], ['tok-owner', { public: true }]]) assert.equal((await as(who, 'PATCH', body)).status, 403, who);
  assert.equal((await as('tok-owner', 'POST', { title: 'Sneaky' }, '/entries')).status, 403);
  assert.equal((await as('tok-owner', 'PATCH', { public: false })).status, 200); assert.equal((await as(undefined, 'GET')).status, 404); assert.equal((await as('tok-a', 'GET')).status, 200, 'its writer still has it');
  await as('tok-a', 'PATCH', { public: true }); assert.equal((await as('tok-b', 'DELETE')).status, 403); assert.equal((await as('tok-owner', 'DELETE')).status, 200); assert.equal((await as('tok-a', 'GET')).status, 404);
});
