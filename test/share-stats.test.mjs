// The Share picture on /garage (public/share-picture.js) and what each ?ref= link brings on /stats. Mocked Supabase, no network, no AI.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { STEPS, createSiteApi, refTable } from '../lib/site/routes.mjs';
import { H, W, carWords, cropFor, modLines, panels, shareLink } from '../public/share-picture.js';
import { colourOption } from '../public/mod-ask.js';
import { fixture } from './finder-fixture.mjs';
import { startSupabaseMock, ANON, SERVICE } from './supabase-mock.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('the link opens /garage with the same mods and ?ref=share, and carries nothing else', () => {
  const u = new URL(shareLink(['wheels:gold', 'roof_black']));
  assert.equal(u.origin + u.pathname, 'https://moddiy.co.uk/garage'); assert.deepEqual([...u.searchParams], [['mods', 'wheels:gold,roof_black'], ['ref', 'share']]);
  assert.ok(colourOption('wheels:gold'), 'the page can read a mixed colour back');
  const page = read('public/garage.html'); assert.match(page, /\(link\.get\('mods'\) \|\| ''\)\.split\(','\)/); assert.match(page, /shareLink\(modsOf\(s\)\.map\(\(x\) => x\.o\.key\), location\.origin\)/);
});

test('a car name with a number plate, an email or a phone number in it is not written on the picture', () => {
  for (const no of ['AB12 CDE', 'my golf ab12cde', 'sam@example.com', '07700 900123', '+44 7700 900123', 'https://x.y']) assert.equal(carWords(no), '', no);
  for (const yes of ['Ford Fiesta ST', 'BMW M4 2016', 'SL 55 AMG', 'Audi A3 2021', 'VW Golf Mk6']) assert.equal(carWords(yes), yes);
});

test('both pictures are the same size, stay inside their space, and lose little of the photo', () => {
  assert.deepEqual([W, H], [1080, 1920]);
  for (const r of [0.5, 9 / 16, 0.75, 0.99, 1, 4 / 3, 1.5, 16 / 9, 2.4]) {
    const [a, b] = panels(r, 1080, 1330);
    assert.deepEqual([a.w, a.h, a.crop], [b.w, b.h, b.crop], 'before and after line up');
    for (const p of [a, b]) {
      assert.ok(p.x >= -0.01 && p.y >= -0.01 && p.x + p.w <= 1080.01 && p.y + p.h <= 1330.01, `${r} fits`);
      assert.ok(p.crop.w > 0.79 && p.crop.h > 0.79, `${r} keeps the car whole`);
      assert.ok(Math.abs((p.crop.w * r) / p.crop.h - p.w / p.h) < 0.01, `${r} is not stretched`);
    }
    assert.ok(r < 1 ? b.x >= a.x + a.w && a.y === b.y : b.y >= a.y + a.h && a.x === b.x, 'side by side for a tall photo, stacked for a wide one');
  }
});

test('an AI picture of another shape is trimmed to fit, not squashed', () => {
  const [, p] = panels(0.75, 1080, 1200); assert.equal(cropFor(0.78, 0.75, p), p.crop, 'nearly the same shape: lines up with the photo');
  for (const r of [1.6, 0.5]) { const c = cropFor(r, 0.75, p); assert.ok(Math.abs((c.w * r) / c.h - p.w / p.h) < 0.01); assert.ok(c.x >= 0 && c.y >= 0 && c.w <= 1 && c.h <= 1); }
});

test('a long list of mods is cut to fit and says how many are left', () => {
  const width = (t) => t.length * 10;
  assert.deepEqual(modLines(['Gold wheels', 'Black roof'], 400, 2, width), ['Gold wheels, Black roof']);
  const lines = modLines(['Gold wheels', 'Black roof', 'Ducktail spoiler', 'Matte grey wrap', 'Red calipers', 'Tinted windows'], 300, 2, width);
  assert.equal(lines.length, 2); assert.match(lines.join(' '), /and \d more$/); assert.ok(lines.every((l) => width(l) <= 300)); assert.deepEqual(modLines([], 300, 2, width), []);
});

test('the page looks for plates again before sharing, asks people to look too, and shares without sending the photo to us', () => {
  const page = read('public/garage.html'), js = read('public/share-picture.js');
  assert.match(page, /id="save"[^>]*>Save picture<\/a><button class="btn dark" type="button" id="share" hidden>Share<\/button>/);
  assert.match(page, /a = await plateless\(photo, !ours\), b = await plateless\(shot\.image\)/); assert.match(page, /Can you still read a number plate\? Cover it before you share\./);
  assert.match(js, /After: AI picture/); assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|sendBeacon/, 'the picture is never sent to us');
  assert.doesNotMatch(page, /from '\/share-picture\.js'/, 'it is loaded when it is needed, not with the page');
});

test('each link: people, once a day, for every step; builds started leaves the steps out', () => {
  const [photo, picture, plan] = Object.keys(STEPS), row = (ref, path, visitor) => ({ ref, path, visitor });
  const t = refTable([{ ref: 'tiktok', name: 'visit', events: 9, visitors: 3 }, { ref: 'tiktok', name: 'build_started', events: 6, visitors: 3 }, { ref: 'share', name: 'visit', events: 20, visitors: 2 }], {
    steps: [row('tiktok', photo, 'a'), row('tiktok', photo, 'a'), row('tiktok', photo, 'b'), row('tiktok', picture, 'a'), row('tiktok', plan, 'a')],
    shares: [{ ref: 'tiktok', visitor: 'a' }, { ref: 'tiktok', visitor: 'a' }, { ref: 'f-abcd2345', visitor: 'c' }],
    joined: [{ source: 'waitlist.tiktok', email: 'a@example.com' }, { source: 'waitlist.insta', email: 'b@example.com' }, { source: 'waitlist', email: 'c@example.com' }],
  });
  const of = (ref) => { const r = t.find((x) => x.ref === ref); return [r.visitors, r.photo, r.picture, r.plan, r.sharers, r.joined]; };
  assert.deepEqual(of('tiktok'), [3, 2, 1, 1, 1, 1]); assert.equal(t.find((x) => x.ref === 'tiktok').builds, 1);
  assert.deepEqual(of('share'), [2, 0, 0, 0, 0, 0]); assert.deepEqual(of('friend invites'), [0, 0, 0, 0, 1, 0]); assert.deepEqual(of('insta'), [0, 0, 0, 0, 0, 1], 'joined, though their browser asked not to be counted');
  assert.equal(t[0].ref, 'tiktok', 'most people first'); assert.equal(t.length, 4, 'nobody without a link is listed');
});

test('/stats end to end: two links, real requests, past the 1,000 rows Supabase sends at once, and Do Not Track is kept', async (t) => {
  const sb = await startSupabaseMock(); sb.db.build_emails = []; sb.addUser('owner', { email: 'owner@example.com' });
  const site = createSiteApi({ env: { SUPABASE_URL: sb.url, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, OWNER_EMAILS: 'owner@example.com' } });
  const server = createApp(await readCatalogue(), { ...fixture(), site }).listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { await new Promise((r) => { server.close(r); server.closeAllConnections(); }); await sb.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (path, body, from, more = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': from, ...more }, body: JSON.stringify(body) });
  const does = async (from, ref, list) => { for (const [name, path] of list) assert.equal((await post('/api/events', { name, path, ref }, from)).status, 204); };
  await does('10.0.0.1', 'tiktok', [['visit', '/garage'], ['visit', '/'], ['build_started', '/garage/photo'], ['build_started', '/garage'], ['build_started', '/garage/picture'], ['build_shared', '/garage'], ['visit', '/plan'], ['build_started', '/plan/opened']]);
  await does('10.0.0.2', 'tiktok', [['visit', '/waitlist']]); await does('10.0.0.3', 'insta', [['visit', '/garage'], ['build_started', '/garage/photo']]);
  await post('/api/events', { name: 'visit', path: '/garage', ref: 'insta' }, '10.0.0.4', { DNT: '1' });
  assert.equal((await post('/api/waitlist', { email: 'sam@example.com', source: 'tiktok' }, '10.0.0.2')).status, 201);
  const stats = async () => (await fetch(base + '/api/stats', { headers: { authorization: 'Bearer owner' } })).json(), pickOut = (s) => s.refs.map((r) => [r.ref, r.visitors, r.photo, r.picture, r.plan, r.sharers, r.joined]);
  let s = await stats(); assert.equal(s.refsAvailable, true); assert.equal(s.totals.build_started, 1, 'the steps are not counted as builds');
  assert.deepEqual(pickOut(s), [['tiktok', 2, 1, 1, 1, 1, 1], ['insta', 1, 1, 0, 0, 0, 0]]);
  const day = new Date().toISOString().slice(0, 10); for (let i = 0; i < 2300; i++) sb.db.site_events.push({ id: 9000 + i, day, name: 'build_started', path: '/garage/photo', ref: 'insta', visitor: 'v' + i });
  sb.db.site_events.push({ id: 1, day: '2020-01-01', name: 'build_started', path: '/garage/photo', ref: 'old', visitor: 'x' });
  s = await stats(); assert.equal(s.refs.find((r) => r.ref === 'insta').photo, 2301); assert.equal(s.refs.some((r) => r.ref === 'old'), false, 'outside the period');
  assert.equal(JSON.stringify(s).includes('sam@example.com'), false, 'no email in the counts');
});

test('the pages send each step, use no cookies, and every step is a name the database already takes', () => {
  const garage = read('public/garage.html'), site = read('public/site.js');
  assert.match(garage, /if \(check\) window\.modTrack\?\.\('build_started', 'photo'\)/); assert.match(garage, /modTrack\?\.\('build_started', 'picture'\)/); assert.match(read('public/plan-page.js'), /modTrack\?\.\('build_started', 'opened'\)/);
  assert.doesNotMatch(site + garage + read('public/share-picture.js'), /document\.cookie/); assert.match(site, /location\.pathname \+ \(step \? '\/' \+ step : ''\)/);
  const stats = read('public/stats.html'); for (const head of ['Visits', 'Photo added', 'Picture made', 'Plan opened', 'Shared', 'Joined waitlist']) assert.ok(stats.includes(`<th class="n">${head}</th>`), head);
});

test('the launch video is off the site: no page, no file, no link, and old links go home', async (t) => {
  for (const f of ['public/launch.html', 'public/assets/moddiy-launch.mp4', 'public/assets/moddiy-launch.jpg']) assert.equal(existsSync(new URL('../' + f, import.meta.url)), false, f);
  const pages = readdirSync(new URL('../public/', import.meta.url), { recursive: true }).map(String).filter((f) => /\.(html|js|css|xml|txt)$/.test(f) && !f.startsWith('vendor'));
  assert.ok(pages.length > 50); for (const f of pages) assert.doesNotMatch(read('public/' + f), /moddiy-launch|["'/]launch(\.html)?["'<?#]/, f);
  assert.doesNotMatch(read('server.mjs'), /moddiy-launch/);
  const server = createApp(await readCatalogue(), fixture()).listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => { server.close(); server.closeAllConnections(); });
  const r = await fetch('http://127.0.0.1:' + server.address().port + '/launch', { redirect: 'manual' }); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/');
});

test('short links open the waitlist with the right name on it', async (t) => {
  const server = createApp(await readCatalogue(), fixture()).listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => { server.close(); server.closeAllConnections(); });
  const go = async (path) => { const r = await fetch('http://127.0.0.1:' + server.address().port + path, { redirect: 'manual' }); return [r.status, r.headers.get('location')]; };
  for (const [path, ref] of [['/tiktok', 'tiktok'], ['/TikTok', 'tiktok'], ['/tiktok/', 'tiktok'], ['/insta', 'insta'], ['/youtube', 'youtube']]) assert.deepEqual(await go(path), [302, '/waitlist?ref=' + ref], path);
  assert.equal((await go('/constructor'))[0], 404, 'only the names on the list');
});
