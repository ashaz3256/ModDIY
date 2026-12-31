// Car pages (lib/car-pages.mjs, docs/CAR_PAGES.md): what may be posted, who sees what, follows, comments, reports and the photo
// check. The same story runs on the memory store and on the Supabase store, which talks to a real Postgres (test/pg.mjs).
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { memoryCarPageStore, suggestHandle, supabaseCarPageStore, validateHandle, validatePage, validatePhoto } from '../lib/car-pages.mjs';
import { memoryDiaryStore, supabaseDiaryStore } from '../lib/diary.mjs';
import { fixture } from './finder-fixture.mjs';
import { database, sqlFile } from './pg.mjs';

const catalogue = await readCatalogue();
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]).toString('base64');
const uid = (n) => '00000000-0000-4000-8000-00000000000' + n;
const USERS = Object.fromEntries(['a', 'b', 'c', 'd', 'owner'].map((k, i) => [k, { id: uid(i + 1), email: k + '@example.com', email_confirmed_at: '2026-01-01' }]));

// PostgREST, as far as lib/car-pages.mjs and lib/diary.mjs use it, on top of the test Postgres and with the server's own role
async function postgrest() {
  const db = await database();
  for (const u of Object.values(USERS)) await db.query('insert into auth.users (id, email) values ($1, $2)', [u.id, u.email]);
  const run = async (sql, params) => { try { return { ok: true, status: 200, data: JSON.parse(JSON.stringify((await db.as('service_role', sql, { params })).rows)) }; } catch (e) { return { ok: false, status: e.code === '23505' ? 409 : 400, data: { code: e.code, message: e.message } }; } };
  return {
    db,
    async rest(table, { method = 'GET', query = '', body, headers = {} } = {}) {
      const q = new URLSearchParams(query), params = [], put = (v) => '$' + params.push(v), where = [];
      for (const [k, v] of q) {
        if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
        const [, op, want] = /^(eq|in|like|lt|is)\.(.*)$/.exec(v);
        where.push(op === 'in' ? `${k}::text in (${want.slice(1, -1).split(',').map(put).join(',')})` : op === 'like' ? `${k} like ${put(want.replaceAll('*', '%'))}` : `${k}::text ${op === 'lt' ? '<' : '='} ${put(want)}`);
      }
      const cond = where.length ? ' where ' + where.join(' and ') : '', cols = q.get('select') || '*', back = headers.Prefer?.includes('representation') ? ' returning ' + cols : '';
      const keys = Object.keys(body || {});
      if (method === 'GET') return run(`select ${cols} from ${table}${cond}${q.get('order') ? ' order by ' + q.get('order').replaceAll('.', ' ') : ''}${q.get('limit') ? ' limit ' + q.get('limit') : ''}`, params);
      if (method === 'POST') return run(`insert into ${table} (${keys}) values (${keys.map((k) => put(body[k]))})${q.get('on_conflict') ? ` on conflict (${q.get('on_conflict')}) do nothing` : ''}${back}`, params);
      if (method === 'PATCH') { assert.ok(cond, 'never change a whole table'); return run(`update ${table} set ${keys.map((k) => k + ' = ' + put(body[k]))}${cond}${back}`, params); }
      assert.ok(cond, 'never empty a whole table'); return run(`delete from ${table}${cond}${back}`, params);
    },
    rpc: (name, args) => run(`select * from ${name}(${Object.keys(args).map((k, i) => k + ' => $' + (i + 1))})`, Object.values(args)),
  };
}
async function setup(t, kind) {
  const pg = kind === 'supabase' ? await postgrest() : null;
  const carPageStore = pg ? supabaseCarPageStore(pg) : memoryCarPageStore(), diaryStore = pg ? supabaseDiaryStore(pg) : memoryDiaryStore();
  const server = createApp(catalogue, {
    ...fixture(), carPageStore, diaryStore, supabase: { configured: true, hasService: false, user: async (k) => USERS[k] || null },
    env: { OWNER_EMAILS: 'owner@example.com', RESEND_API_KEY: 'x', NOTIFY_FROM: 'ModDIY <a@example.com>', OWNER_EMAIL: 'owner@example.com' }, fetchImpl: async () => new Response('{}'),
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const call = async (as, method, path, body) => {
    const r = await fetch(origin + (path.startsWith('/c/') || path.startsWith('/feed') ? path : '/api/car-pages' + path.replace(/^~/, '')), { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(as ? { authorization: 'Bearer ' + as } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const type = r.headers.get('content-type') || '', data = /json/.test(type) ? await r.json() : await r.text();
    if (/json/.test(type)) for (const u of Object.values(USERS)) assert.ok(!JSON.stringify(data).includes(u.id) && !JSON.stringify(data).includes(u.email), 'who owns a car leaked from ' + path);
    return { status: r.status, type, cache: r.headers.get('cache-control'), data };
  };
  return { call, pg, diaryStore };
}

test('names, addresses and words are checked', () => {
  assert.equal(suggestHandle('  Škoda Fabia vRS! '), 'skoda-fabia-vrs');
  assert.equal(validateHandle('@Weekend-Golf'), 'weekend-golf');
  for (const bad of ['ab', 'a--b', '-golf', 'golf_1', 'x'.repeat(31), 'admin', 'ab12cde', 'ab12-cde', 'golf-ab12cde']) assert.throws(() => validateHandle(bad), undefined, bad);
  assert.throws(() => validatePage({ name: 'G', car: 'VW Golf' }), /name/); assert.throws(() => validatePage({ name: 'Golf', car: '' }), /make and model/);
  assert.throws(() => validatePage({ name: 'Golf', car: 'VW Golf', bio: 'buy at www.example.com' }), /web link/);
  assert.throws(() => validatePage({ name: 'Golf', car: 'VW Golf', bio: 'call 07700 900123' }), /phone/);
  assert.throws(() => validatePage({ name: 'Golf', car: 'VW Golf', year: 'old' }), /year/); assert.throws(() => validatePage({ name: 'Golf', car: 'VW Golf', bhp: 0 }), /power/);
  assert.equal(validatePage({ name: 'Golf', car: 'VW Golf', engine: '2.0 TSI' }).engine, '2.0 TSI');
  assert.deepEqual(validatePage({ colour: 'Blue' }, { partial: true }), { colour: 'Blue' });
  assert.throws(() => validatePhoto({ photo: JPEG }), /number plate/); assert.throws(() => validatePhoto({ photo: 'data:image/png;base64,AAAA', photoChecked: true }), /JPEG/);
});

for (const kind of ['memory', 'supabase']) {
  test('pages, posts, follows and comments (' + kind + ')', async (t) => {
    const { call, pg, diaryStore } = await setup(t, kind);
    assert.equal((await call('', 'POST', '~', { name: 'Blue', car: 'VW Golf' })).status, 401);
    const made = await call('a', 'POST', '~', { name: 'Weekend Golf', car: 'VW Golf Mk6', diary: 'new', bio: 'Slowly getting there' });
    assert.equal(made.status, 201, JSON.stringify(made.data)); assert.equal(made.data.page.url, '/c/weekend-golf'); assert.equal(made.data.page.diary.public, true);
    assert.equal((await call('b', 'POST', '~', { name: 'Weekend Golf', car: 'VW Golf' })).status, 409);
    assert.equal((await call('b', 'POST', '~', { name: 'Red Rocket', car: 'Ford Fiesta ST' })).status, 201);
    // someone else's diary cannot be shown, and their private one stays private
    const priv = await diaryStore.create(USERS.a.id, { car_name: 'Secret', car_key: 'secret' });
    assert.equal((await call('b', 'PATCH', '~/c/red-rocket', { diary: priv.id })).status, 422); assert.equal((await diaryStore.get(priv.id)).is_public, false);
    // a mod from the diary, on the page and in a post
    const e = await diaryStore.addEntry(made.data.page.diaryId, USERS.a.id, { title: 'Bronze wheels', cost_pence: 42000, done_on: '2026-10-01' });
    assert.equal((await call('a', 'POST', '~/c/weekend-golf/posts', {})).status, 422);
    assert.equal((await call('b', 'POST', '~/c/weekend-golf/posts', { text: 'Sneaky' })).status, 403);
    assert.equal((await call('a', 'POST', '~/c/weekend-golf/posts', { text: 'my reg is AB12 CDE' })).status, 422);
    const post = (await call('a', 'POST', '~/c/weekend-golf/posts', { text: 'On at last', entry: e.id })).data.post;
    assert.deepEqual(post.mod, { title: 'Bronze wheels', costPence: 42000 });
    const page = (await call('', 'GET', '~/c/weekend-golf')).data.page;
    assert.equal(page.mine, undefined); assert.equal(page.postCount, 1); assert.equal(page.diary.totalPence, 42000); assert.equal(page.diary.mods[0].id, undefined);
    // follow, like, comment as your own car
    assert.equal((await call('a', 'POST', '~/c/weekend-golf/follow', { follow: true })).status, 422);
    for (let i = 0; i < 2; i++) assert.deepEqual((await call('b', 'POST', '~/c/weekend-golf/follow', { follow: true })).data, { followers: 1, following: true });
    assert.deepEqual((await call('b', 'POST', '~/posts/' + post.id + '/like', { like: true })).data, { likes: 1, liked: true });
    assert.equal((await call('c', 'POST', '~/posts/' + post.id + '/comments', { text: 'Nice' })).status, 409, 'no car, no comment');
    assert.equal((await call('b', 'POST', '~/posts/' + post.id + '/comments', { text: 'Nice', as: 'weekend-golf' })).status, 422);
    const said = (await call('b', 'POST', '~/posts/' + post.id + '/comments', { text: 'Nice wheels' })).data.comment;
    assert.equal(said.page.name, 'Red Rocket');
    const seen = (await call('', 'GET', '~/posts/' + post.id + '/comments')).data.comments; assert.equal(seen.length, 1); assert.equal(seen[0].canDelete, undefined);
    let feed = (await call('b', 'GET', '~/feed?following=1')).data.posts; assert.equal(feed.length, 1); assert.equal(feed[0].likes, 1); assert.equal(feed[0].liked, true); assert.equal(feed[0].comments, 1);
    assert.equal((await call('c', 'GET', '~/feed?following=1')).data.posts.length, 0); assert.equal((await call('', 'GET', '~/feed?following=1')).status, 401);
    // who can delete a comment: its car, or the car it is on
    assert.equal((await call('c', 'DELETE', '~/comments/' + said.id)).status, 403); assert.equal((await call('a', 'DELETE', '~/comments/' + said.id)).status, 200);
    assert.equal((await call('', 'GET', '~/feed')).data.posts[0].comments, 0);
    // finding cars
    assert.deepEqual((await call('', 'GET', '~?car=golf')).data.pages.map((p) => p.handle), ['weekend-golf']); assert.equal((await call('', 'GET', '~')).data.pages[0].followers, 1);
    // hidden: gone for everyone but its owner, then back
    assert.equal((await call('a', 'PATCH', '~/c/weekend-golf', { status: 'removed' })).status, 422);
    await call('a', 'PATCH', '~/c/weekend-golf', { status: 'hidden' });
    assert.equal((await call('b', 'GET', '~/c/weekend-golf')).status, 404); assert.equal((await call('', 'GET', '~/feed')).data.posts.length, 0); assert.equal((await call('b', 'GET', '~/posts/' + post.id + '/comments')).status, 404);
    assert.equal((await call('a', 'GET', '~/c/weekend-golf')).data.page.status, 'hidden');
    assert.doesNotMatch((await call('', 'GET', '/c/weekend-golf')).data, /Weekend Golf/);
    await call('a', 'PATCH', '~/c/weekend-golf', { status: 'public', year: 2011, bhp: 210 });
    const html = await call('', 'GET', '/c/weekend-golf'); assert.match(html.data, /<title>Weekend Golf · VW Golf Mk6 on ModDIY<\/title>/); assert.match(html.data, /1 follower\./); assert.equal((await call('', 'GET', '/c/nobody-here')).status, 404);
    // a private diary takes its mods off the page
    await diaryStore.update(made.data.page.diaryId, { is_public: false }); assert.equal((await call('', 'GET', '~/c/weekend-golf')).data.page.diary, null);
    // pages of posts
    for (let i = 0; i < 16; i++) await (await import('node:timers/promises')).setTimeout(2), await call('a', 'POST', '~/c/weekend-golf/posts', { text: 'Post ' + i });
    const one = (await call('', 'GET', '~/c/weekend-golf/posts')).data, two = (await call('', 'GET', '~/c/weekend-golf/posts?before=' + encodeURIComponent(one.next))).data;
    assert.equal(one.posts.length, 15); assert.deepEqual(two.posts.map((p) => p.text), ['Post 0', 'On at last']); assert.equal(two.next, null);
    // delete
    assert.equal((await call('b', 'DELETE', '~/c/weekend-golf')).status, 403); assert.equal((await call('a', 'DELETE', '~/c/weekend-golf')).status, 200); assert.equal((await call('', 'GET', '~/feed')).data.posts.length, 0);
    if (pg) {
      for (const role of ['anon', 'authenticated']) for (const sql of ['select * from car_pages', 'select * from car_reports', 'select * from car_feed()']) { const r = await pg.db.as(role, sql, { user: USERS.b.id }).catch(() => ({ rows: [] })); assert.equal(r.rows.length, 0, role + ' ' + sql); }
      await pg.db.query('delete from auth.users where id = $1', [USERS.b.id]); assert.equal((await pg.db.query('select * from car_pages')).rows.length, 0, 'deleting an account deletes its cars');
    }
  });

  test('photos wait for the site owner, and reports hide things (' + kind + ')', async (t) => {
    const { call } = await setup(t, kind);
    await call('a', 'POST', '~', { name: 'Blue', car: 'VW Golf', handle: 'blue-golf' });
    assert.equal((await call('a', 'POST', '~/c/blue-golf/photo', { kind: 'cover', photo: JPEG })).status, 422, 'no plate check');
    const cover = (await call('a', 'POST', '~/c/blue-golf/photo', { kind: 'cover', photo: JPEG, photoChecked: true })).data.page.cover; assert.equal(cover.waiting, true);
    const url = '~' + cover.url.slice('/api/car-pages'.length);
    assert.equal((await call('b', 'GET', url)).status, 404); assert.equal((await call('a', 'GET', url)).cache, 'private, no-store'); assert.equal((await call('b', 'GET', '~/c/blue-golf')).data.page.cover, null);
    // a photo with no words is not in the feed yet; with words, only the words are
    const bare = (await call('a', 'POST', '~/c/blue-golf/posts', { photo: JPEG, photoChecked: true })).data.post; assert.equal(bare.photoWaiting, true);
    const both = (await call('a', 'POST', '~/c/blue-golf/posts', { text: 'New wheels', photo: JPEG, photoChecked: true })).data.post;
    let feed = (await call('b', 'GET', '~/feed')).data.posts; assert.deepEqual(feed.map((p) => [p.text, p.photo]), [['New wheels', null]]); assert.equal((await call('b', 'POST', '~/posts/' + bare.id + '/like', { like: true })).status, 404);
    // only the site owner has the queue
    assert.deepEqual((await call('b', 'GET', '~/queue')).data, { owner: false, photos: [], reports: [] }); assert.equal((await call('b', 'POST', '~/queue', { photo: cover.url.split('/').pop(), ok: true })).status, 403);
    const queue = (await call('owner', 'GET', '~/queue')).data; assert.deepEqual(queue.photos.map((p) => p.kind), ['cover', 'post', 'post']);
    await call('owner', 'POST', '~/queue', { photo: queue.photos[0].id, ok: true }); await call('owner', 'POST', '~/queue', { photo: queue.photos[1].id, ok: false }); await call('owner', 'POST', '~/queue', { photo: queue.photos[2].id, ok: true });
    const now = await call('b', 'GET', url); assert.equal(now.status, 200); assert.equal(now.type, 'image/jpeg');
    const page = (await call('b', 'GET', '~/c/blue-golf')).data.page; assert.equal(page.cover.waiting, false); assert.equal(page.album.length, 1);
    // a new cover takes the old one's place and is checked again
    await call('a', 'POST', '~/c/blue-golf/photo', { kind: 'cover', photo: JPEG, photoChecked: true }); assert.equal((await call('b', 'GET', url)).status, 404);
    // three different people hide a post; the same person three times does not
    assert.equal((await call('a', 'POST', '~/report', { kind: 'post', id: both.id })).status, 422);
    for (let i = 0; i < 3; i++) await call('b', 'POST', '~/report', { kind: 'post', id: both.id, reason: 'Rude' });
    assert.equal((await call('', 'GET', '~/feed')).data.posts.length, 1);
    await call('c', 'POST', '~/report', { kind: 'post', id: both.id }); await call('d', 'POST', '~/report', { kind: 'post', id: both.id });
    assert.equal((await call('', 'GET', '~/feed')).data.posts.length, 0); assert.equal((await call('b', 'GET', '~/c/blue-golf')).data.page.album.length, 0);
    const [r] = (await call('owner', 'GET', '~/queue')).data.reports; assert.equal(r.count, 3); assert.equal(r.text, 'New wheels');
    await call('owner', 'POST', '~/queue', { kind: 'post', id: r.id, keep: true });
    feed = (await call('b', 'GET', '~/feed')).data.posts; assert.ok(feed[0].photo); assert.equal((await call('owner', 'GET', '~/queue')).data.reports.length, 0);
    // a page that is taken down stays down until the site owner puts it back
    await call('b', 'POST', '~/report', { kind: 'page', id: 'blue-golf' }); const [p] = (await call('owner', 'GET', '~/queue')).data.reports;
    await call('owner', 'POST', '~/queue', { kind: 'page', id: p.id, keep: false });
    assert.equal((await call('b', 'GET', '~/c/blue-golf')).status, 404); assert.equal((await call('a', 'PATCH', '~/c/blue-golf', { status: 'public' })).status, 403); assert.equal((await call('a', 'POST', '~/c/blue-golf/posts', { text: 'Hi' })).status, 403);
    await call('owner', 'POST', '~/queue', { kind: 'page', id: p.id, keep: true }); assert.equal((await call('b', 'GET', '~/c/blue-golf')).status, 200);
  });
}

test('the migration and schema.sql have the same SQL, it can run twice, and the page is shipped with the server', async () => {
  const migration = sqlFile('migrations/2026-12-31-car-pages.sql'), body = migration.slice(migration.indexOf('-- ---- Car pages'));
  assert.ok(sqlFile('schema.sql').includes(body.trim())); const db = await database(); await db.exec(migration);
  assert.match(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'), /public\/car-page\.html/);
});
