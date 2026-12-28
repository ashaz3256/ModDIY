// Community builds feed (lib/community.mjs): publishing, privacy checks, the feed and its car filter, likes, and
// moderation (the poster hides or deletes, the site owner hides). Memory store, no network, no keys.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { readModsCatalogue } from '../lib/mods.mjs';
import { carKey, describePicks, memoryCommunityStore, personalText, publicPost, validatePost } from '../lib/community.mjs';
import { fixture } from './finder-fixture.mjs';

const catalogue = await readCatalogue();
const mods = await readModsCatalogue();
// a tiny real JPEG header is enough for the check: FF D8 FF
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]).toString('base64');
const USERS = {
  'tok-a': { id: 'user-a', email: 'a@example.com' },
  'tok-b': { id: 'user-b', email: 'b@example.com' },
  'tok-owner': { id: 'user-o', email: 'owner@example.com', email_confirmed_at: '2026-01-01' },
};
const fakeSupabase = { configured: true, hasService: false, user: async (t) => USERS[t] || null };

async function setup(t) {
  const store = memoryCommunityStore();
  const server = createApp(catalogue, { ...fixture(), supabase: fakeSupabase, communityStore: store, env: { OWNER_EMAILS: 'owner@example.com' } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const call = async (path, { method = 'GET', body, token } = {}) => {
    const r = await fetch(origin + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const type = r.headers.get('content-type') || '';
    return { status: r.status, type, data: /json/.test(type) ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  return { call, store };
}
const build = (over = {}) => ({ car: 'VW Golf Mk6', title: 'Weekend Golf', picks: { wheels: 'wheels_bronze', stance: 'lowered', wrap: 'custom' }, custom: { wrap: '#123ABC' }, finish: { wrap: 'satin', stance: 'gloss' }, image: JPEG, ...over });

test('a post is checked: known mods only, a custom colour where allowed, a JPEG picture', () => {
  const p = validatePost(build(), mods);
  assert.deepEqual(p.picks, { picks: { wheels: 'wheels_bronze', stance: 'lowered', wrap: 'custom' }, custom: { wrap: '#123abc' }, finish: { wrap: 'satin' } });
  assert.equal(p.car_key, 'vw golf mk6');
  assert.throws(() => validatePost(build({ picks: { wheels: 'wheels_gold' } }), mods), /Unknown mod/);
  assert.throws(() => validatePost(build({ picks: { nope: 'x' } }), mods), /Unknown mod category/);
  assert.throws(() => validatePost(build({ picks: {} }), mods), /at least one mod/);
  assert.throws(() => validatePost(build({ image: 'data:image/png;base64,iVBORw0KGgo=' }), mods), /JPEG/);
  assert.throws(() => validatePost(build({ image: 'data:image/jpeg;base64,' + Buffer.from('not a jpeg at all').toString('base64') }), mods), /JPEG/);
  assert.throws(() => validatePost(build({ car: 'x' }), mods), /Name the car/);
  assert.equal(validatePost(build({ image: null }), mods).image, null);
});

test('number plates, emails and phone numbers are kept out of public posts, model badges are not', () => {
  for (const bad of ['AB12 CDE', 'my golf ab12cde', 'sam@example.com', 'ring 07700 900123']) assert.ok(personalText(bad), bad);
  for (const ok of ['BMW M3 CSL', 'Mercedes SL 55 AMG', 'Golf GTI 16V', 'Audi A4 TDI', 'Ford Fiesta ST 2018', 'Golf R32']) assert.equal(personalText(ok), '', ok);
  assert.throws(() => validatePost(build({ title: 'Plate is LB07 SEO' }), mods), /number plate/);
  assert.throws(() => validatePost(build({ car: 'Golf ring 07700900123' }), mods), /phone number/);
});

test('the public view never carries the user id, and labels each mod', () => {
  const row = { id: 'x', user_id: 'secret-user', car_name: 'VW Golf', title: null, picks: { picks: { wheels: 'wheels_bronze', wrap: 'custom' }, custom: { wrap: '#123abc' } }, like_count: 2, has_image: true, created_at: 't' };
  const p = publicPost(row, mods);
  assert.doesNotMatch(JSON.stringify(p), /secret-user/);
  assert.equal(p.image, '/api/community/x/image');
  assert.deepEqual(describePicks(row.picks, mods).map((m) => m.label), ['Bronze', 'Custom colour #123abc']);
  assert.equal(publicPost(row, mods, { viewer: 'secret-user' }).mine, true);
  assert.equal(carKey('  VW  Golf-Mk6 '), 'vw golfmk6');
});

// puts a post up the way the site owner does on /hot, after looking at its picture
const putUp = async (call, made) => { assert.equal((await call('/api/community/' + made.data.post.id + '/hide', { method: 'POST', body: { hidden: false }, token: 'tok-owner' })).status, 200); return made; };

test('publish needs a login, then the picture is looked at, then the post is in the feed with it', async (t) => {
  const { call } = await setup(t);
  assert.equal((await call('/api/community', { method: 'POST', body: build() })).status, 401);
  const made = await call('/api/community', { method: 'POST', body: build(), token: 'tok-a' });
  assert.equal(made.status, 201);
  assert.equal(made.data.post.mine, true);
  // nobody but its poster and the site owner sees it yet, and the poster cannot put it up
  assert.equal(made.data.post.waiting, true);
  assert.equal((await call('/api/community')).data.posts.length, 0);
  for (const path of ['', '/image']) for (const token of [undefined, 'tok-b']) assert.equal((await call('/api/community/' + made.data.post.id + path, { token })).status, 404);
  assert.equal((await call('/api/community/' + made.data.post.id + '/hide', { method: 'POST', body: { hidden: false }, token: 'tok-a' })).status, 403);
  assert.deepEqual((await call('/api/community/waiting', { token: 'tok-b' })).data, { owner: false, entries: [] });
  const queue = (await call('/api/community/waiting', { token: 'tok-owner' })).data.entries;
  assert.deepEqual(queue.map((q) => [q.id, q.kind]), [[made.data.post.id, '3d']]);
  // without a picture there is nothing to look at, so a build goes straight up
  const plain = await call('/api/community', { method: 'POST', body: build({ image: null, title: 'No picture' }), token: 'tok-b' });
  assert.equal(plain.data.post.hidden, false);
  assert.equal((await call('/api/community/' + plain.data.post.id, { method: 'DELETE', token: 'tok-b' })).status, 200);
  await putUp(call, made);
  const feed = await call('/api/community');
  assert.equal(feed.status, 200);
  assert.equal(feed.data.posts.length, 1);
  const post = feed.data.posts[0];
  assert.equal(post.car, 'VW Golf Mk6');
  assert.equal(post.mine, undefined);
  assert.doesNotMatch(JSON.stringify(feed.data), /user-a|a@example\.com/);
  const img = await call(post.image);
  assert.equal(img.status, 200);
  assert.equal(img.type, 'image/jpeg');
  assert.equal(img.data[0], 0xff);
  const one = await call('/api/community/' + post.id);
  assert.equal(one.data.post.title, 'Weekend Golf');
});

test('the feed filters by car, and lists the cars that have posts', async (t) => {
  const { call } = await setup(t);
  await putUp(call, await call('/api/community', { method: 'POST', body: build(), token: 'tok-a' }));
  await putUp(call, await call('/api/community', { method: 'POST', body: build({ car: 'Ford Fiesta ST', title: '' }), token: 'tok-b' }));
  await putUp(call, await call('/api/community', { method: 'POST', body: build({ car: 'ford  fiesta st', title: 'Two' }), token: 'tok-a' }));
  assert.equal((await call('/api/community')).data.posts.length, 3);
  const fiesta = await call('/api/community?car=' + encodeURIComponent('Ford Fiesta ST'));
  assert.equal(fiesta.data.posts.length, 2);
  assert.ok(fiesta.data.posts.every((p) => /fiesta/i.test(p.car)));
  assert.equal((await call('/api/community?car=fiesta')).data.posts.length, 2, 'part of the name is enough');
  assert.equal((await call('/api/community?car=' + encodeURIComponent('%'))).data.posts.length, 3, 'signs that mean "anything" to a database are dropped');
  const cars = await call('/api/community/cars');
  assert.deepEqual(cars.data.cars.map((c) => [c.key, c.posts]), [['ford fiesta st', 2], ['vw golf mk6', 1]]);
});

test('likes: one per person, can be taken back, and need a login', async (t) => {
  const { call } = await setup(t);
  const { post } = (await putUp(call, await call('/api/community', { method: 'POST', body: build(), token: 'tok-a' }))).data;
  assert.equal((await call('/api/community/' + post.id + '/like', { method: 'POST', body: { like: true } })).status, 401);
  assert.equal((await call('/api/community/' + post.id + '/like', { method: 'POST', body: { like: true }, token: 'tok-b' })).data.likes, 1);
  assert.equal((await call('/api/community/' + post.id + '/like', { method: 'POST', body: { like: true }, token: 'tok-b' })).data.likes, 1);
  assert.equal((await call('/api/community/' + post.id + '/like', { method: 'POST', body: { like: true }, token: 'tok-a' })).data.likes, 2);
  const seen = await call('/api/community', { token: 'tok-b' });
  assert.equal(seen.data.posts[0].liked, true);
  assert.equal(seen.data.posts[0].likes, 2);
  assert.equal((await call('/api/community/' + post.id + '/like', { method: 'POST', body: { like: false }, token: 'tok-b' })).data.likes, 1);
});

test('the poster hides, shows and deletes their post; nobody else can', async (t) => {
  const { call } = await setup(t);
  const { post } = (await putUp(call, await call('/api/community', { method: 'POST', body: build(), token: 'tok-a' }))).data;
  const hide = (token, hidden) => call('/api/community/' + post.id + '/hide', { method: 'POST', body: { hidden }, token });
  assert.equal((await hide('tok-b', true)).status, 403);
  assert.equal((await hide('tok-a', true)).status, 200);
  assert.equal((await call('/api/community')).data.posts.length, 0);
  assert.equal((await call('/api/community/' + post.id)).status, 404, 'a hidden post is gone for the public');
  assert.equal((await call(post.image)).status, 404, 'and so is its picture');
  const mine = await call('/api/community/mine', { token: 'tok-a' });
  assert.equal(mine.data.posts[0].hidden, true);
  assert.equal((await hide('tok-a', false)).status, 200);
  assert.equal((await call('/api/community')).data.posts.length, 1);
  assert.equal((await call('/api/community/' + post.id, { method: 'DELETE', token: 'tok-b' })).status, 403);
  assert.equal((await call('/api/community/' + post.id, { method: 'DELETE', token: 'tok-a' })).status, 200);
  assert.equal((await call('/api/community/mine', { token: 'tok-a' })).data.posts.length, 0);
});

test('the site owner can hide any post, and the poster cannot show it again', async (t) => {
  const { call } = await setup(t);
  const { post } = (await putUp(call, await call('/api/community', { method: 'POST', body: build(), token: 'tok-a' }))).data;
  assert.equal((await call('/api/community/' + post.id + '/hide', { method: 'POST', body: { hidden: true }, token: 'tok-owner' })).status, 200);
  assert.equal((await call('/api/community')).data.posts.length, 0);
  const back = await call('/api/community/' + post.id + '/hide', { method: 'POST', body: { hidden: false }, token: 'tok-a' });
  assert.equal(back.status, 403);
  assert.match(back.data.error, /hidden by ModDIY/);
  assert.equal((await call('/api/community/mine', { token: 'tok-a' })).data.posts[0].hiddenBy, 'moderator');
});

test('bad requests get clear errors, not crashes', async (t) => {
  const { call } = await setup(t);
  assert.equal((await call('/api/community/not-an-id')).status, 404);
  assert.equal((await call('/api/community/00000000-0000-4000-8000-000000000000')).status, 404);
  assert.equal((await call('/api/community?before=yesterday')).status, 400);
  const plate = await call('/api/community', { method: 'POST', body: build({ title: 'AB12 CDE' }), token: 'tok-a' });
  assert.equal(plate.status, 422);
  assert.match(plate.data.error, /number plate/);
});
