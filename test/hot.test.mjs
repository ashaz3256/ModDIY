// "How hot is your car?" (/hot) and the drag race (/race): docs/HOT.md. Memory store, no network, no keys.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { memoryCommunityStore } from '../lib/community.mjs';
import { contestAt, contestBefore, daysLeft, pairs } from '../public/contest.js';
import { challenge, challengeLink, cleanName, GEARS, ghostAt, newRun, QUARTER, revs, RIVALS, shift, step } from '../public/race-sim.js';
import { fixture } from './finder-fixture.mjs';

const catalogue = await readCatalogue();
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]).toString('base64');
const USERS = { a: { id: 'user-a', email: 'a@example.com' }, b: { id: 'user-b', email: 'b@example.com' }, c: { id: 'user-c', email: 'c@example.com' }, o: { id: 'user-o', email: 'owner@example.com', email_confirmed_at: '2026-01-01' } };
const NOW = Date.parse('2027-01-10T12:00:00Z');

async function setup(t, now = () => NOW) {
  const store = memoryCommunityStore();
  const server = createApp(catalogue, { ...fixture(), supabase: { configured: true, hasService: false, user: async (k) => USERS[k] || null }, communityStore: store, env: { OWNER_EMAILS: 'owner@example.com' }, now }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  return { store, call: async (path, { method = 'GET', body, as } = {}) => {
    const r = await fetch(origin + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(as ? { authorization: 'Bearer ' + as } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: /json/.test(r.headers.get('content-type') || '') ? await r.json() : null };
  } };
}
const entry = (over = {}) => ({ kind: 'real', car: 'Ford Fiesta ST', title: 'First car', image: JPEG, photoChecked: true, ...over });
const send = async (call, as, over) => (await call('/api/community', { method: 'POST', as, body: entry(over) })).data.post;
const show = (call, id, hidden = false) => call('/api/community/' + id + '/hide', { method: 'POST', as: 'o', body: { hidden } });

test('a real photo needs a login, a plate check and the site owner before anyone sees it', async (t) => {
  const { call } = await setup(t);
  assert.equal((await call('/api/community', { method: 'POST', body: entry() })).status, 401);
  assert.equal((await call('/api/community', { method: 'POST', as: 'a', body: entry({ photoChecked: undefined }) })).status, 422);
  assert.equal((await call('/api/community', { method: 'POST', as: 'a', body: entry({ image: null }) })).status, 422);
  assert.equal((await call('/api/community', { method: 'POST', as: 'a', body: entry({ kind: 'video' }) })).status, 400);
  assert.equal((await call('/api/community', { method: 'POST', as: 'a', body: entry({ title: 'AB12 CDE' }) })).status, 422, 'no plates in the caption');
  const post = await send(call, 'a');
  assert.equal(post.waiting, true); assert.equal(post.kind, 'real');
  const board = async (as) => (await call('/api/community/contest?board=real', { as })).data.entries.length;
  assert.equal(await board(), 0); assert.equal((await call('/api/community')).data.posts.length, 0, 'not in the community feed either');
  assert.equal((await call('/api/community/' + post.id)).status, 404); assert.equal((await call('/api/community/' + post.id + '/image')).status, 404);
  // the person who sent it cannot let it through, by showing it or by hiding it first
  for (const hidden of [false, true]) assert.equal((await call('/api/community/' + post.id + '/hide', { method: 'POST', as: 'a', body: { hidden } })).status, 403);
  // the queue is the owner's alone
  assert.deepEqual((await call('/api/community/waiting', { as: 'a' })).data, { owner: false, entries: [] });
  assert.deepEqual((await call('/api/community/waiting')).data, { owner: false, entries: [] });
  const q = (await call('/api/community/waiting', { as: 'o' })).data; assert.equal(q.entries.length, 1); assert.equal(q.entries[0].picture, JPEG);
  assert.equal((await show(call, post.id)).status, 200);
  assert.equal(await board(), 1); assert.equal((await call('/api/community/waiting', { as: 'o' })).data.entries.length, 0);
  // one that is refused is gone from the queue and cannot be put back by its sender
  const bad = await send(call, 'b'); await show(call, bad.id, true);
  assert.equal((await call('/api/community/waiting', { as: 'o' })).data.entries.length, 0); assert.equal(await board(), 1);
  assert.equal((await call('/api/community/' + bad.id + '/hide', { method: 'POST', as: 'b', body: { hidden: false } })).status, 403);
});

test('one vote each, not for your own car, most votes first, and no names', async (t) => {
  const { call } = await setup(t);
  const fiesta = await send(call, 'a'), golf = await send(call, 'b', { car: 'VW Golf' }); await show(call, fiesta.id); await show(call, golf.id);
  const like = (id, as) => call('/api/community/' + id + '/like', { method: 'POST', as, body: { like: true } });
  assert.equal((await like(golf.id)).status, 401); assert.equal((await like(golf.id, 'b')).status, 403, 'not your own');
  await like(golf.id, 'a'); await like(golf.id, 'c'); await like(golf.id, 'c'); await like(fiesta.id, 'c');
  const { entries, contest } = (await call('/api/community/contest?board=real', { as: 'a' })).data;
  assert.equal(contest.name, 'January 2027');
  assert.deepEqual(entries.map((e) => [e.car, e.likes, e.liked, Boolean(e.mine)]), [['VW Golf', 2, true, false], ['Ford Fiesta ST', 1, false, true]]);
  assert.doesNotMatch(JSON.stringify(entries), /user-|example\.com/);
});

test('real cars and AI pictures are kept apart, and 3D builds are in neither', async (t) => {
  const { call } = await setup(t);
  const real = await send(call, 'a'), ai = await send(call, 'a', { kind: 'ai', picks: { boot: 'ducktail', wheels: 'custom' }, custom: { wheels: '#b98d3e' } }); await show(call, real.id); await show(call, ai.id);
  assert.equal((await call('/api/community', { method: 'POST', as: 'a', body: { car: 'VW Golf', picks: { wheels: 'wheels_bronze' }, image: JPEG } })).status, 201);
  const kinds = async (b) => (await call('/api/community/contest?board=' + b)).data.entries.map((e) => e.kind);
  assert.deepEqual(await kinds('real'), ['real']); assert.deepEqual(await kinds('dream'), ['ai']); assert.deepEqual(await kinds('nonsense'), ['real']);
});

test('a new month starts empty and names last month\'s winner', async (t) => {
  let now = NOW; const { call, store } = await setup(t, () => now);
  const post = await send(call, 'a'); await show(call, post.id); await call('/api/community/' + post.id + '/like', { method: 'POST', as: 'b', body: { like: true } });
  assert.ok((await store.get(post.id)).created_at < '2027-02', 'sent in before February');
  now = Date.parse('2027-02-03T09:00:00Z');
  const feb = (await call('/api/community/contest')).data;
  assert.equal(feb.contest.name, 'February 2027'); assert.equal(feb.entries.length, 0); assert.equal(feb.last.name, 'January 2027'); assert.equal(feb.last.winner.likes, 1);
});

test('the months: the first runs from launch to the end of January, then one each', () => {
  const first = contestAt(Date.parse('2026-12-28T00:00:00Z'));
  assert.deepEqual([first.name, first.from, first.to], ['January 2027', null, '2027-02-01T00:00:00.000Z']); assert.equal(contestBefore(first), null);
  assert.equal(daysLeft(first, Date.parse('2027-01-31T12:00:00Z')), 1);
  assert.equal(contestBefore(contestAt(Date.parse('2028-01-05T00:00:00Z'))).name, 'December 2027');
});

test('pairs: each car once, never your own, one you have voted for or one you have seen', () => {
  const list = [...'abcdefg'].map((id) => ({ id })); list[0].mine = true; list[1].liked = true;
  const p = pairs(list, new Set(['c'])); assert.equal(p.length, 2); assert.deepEqual(p.flat().map((e) => e.id).sort(), ['d', 'e', 'f', 'g']);
  assert.equal(pairs([{ id: 'x' }]).length, 0);
});

test('the race: only timing counts, and the same taps give the same time', () => {
  const run = (at) => { const r = newRun(); while (!r.done && r.t < 60) { step(r); if (revs(r) >= at && r.gear < GEARS - 1 && !r.cut) shift(r); } return r; };
  const good = run(0.93), early = run(0.6), late = run(1);
  assert.equal(good.t, run(0.93).t); assert.ok(good.t > 11.6 && good.t < 12, String(good.t));
  assert.ok(early.t > good.t + 1 && late.t > good.t); assert.deepEqual(good.shifts, Array(GEARS - 1).fill('perfect'));
  assert.equal(ghostAt(0, 13), 0); assert.equal(ghostAt(13, 13), QUARTER); assert.ok(RIVALS.every((r) => r.ms / 1000 > good.t), 'every rival can be beaten');
});

test('a challenge link: a believable time and a plain name, nothing else', () => {
  const link = challengeLink(12431, "Ford Fiesta <b>'ST'</b>"); assert.equal(link, "https://moddiy.co.uk/race?t=12431&car=Ford%20Fiesta%20b'ST'b");
  assert.deepEqual(challenge('?t=12431&car=Ford%20Fiesta'), { name: 'Ford Fiesta', ms: 12431, friend: true });
  for (const bad of ['', '?t=1', '?t=9000', '?t=abc', '?t=12431.5', '?t=999999']) assert.equal(challenge(bad), null, bad);
  assert.equal(cleanName('<script>alert(1)</script>'), 'scriptalert1script'); assert.equal(cleanName('x'.repeat(80)).length, 30);
});

test('the pages say what is real, and nothing here sends people to 3D', () => {
  const read = (p) => readFileSync(new URL('../public/' + p, import.meta.url), 'utf8'), hot = read('hot.html'), race = read('race.html');
  assert.match(hot, /We check each photo before it goes up/); assert.match(hot, /marked as an AI picture/); assert.match(hot, /No prize/);
  assert.match(race, /Keep it off the road/);
  for (const html of [hot, race]) assert.doesNotMatch(html.slice(html.indexOf('<main'), html.indexOf('</main>')), /\/studio/);
});
