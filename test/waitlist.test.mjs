// The waitlist (docs/WAITLIST.md): saved once per person, never lost quietly, kept apart from the build emails it shares a
// table with, unsubscribe, and the owner's list and CSV. Mocked Supabase, no network.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createSiteApi } from '../lib/site/routes.mjs';
import { buildEmailRow } from '../lib/site/build-emails.mjs';
import { waitlistRow, welcomeEmail } from '../lib/site/waitlist.mjs';
import { fixture } from './finder-fixture.mjs';
import { startSupabaseMock, ANON, SERVICE } from './supabase-mock.mjs';

const catalogue = await readCatalogue();
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

async function setup(t, { db = true, mail = {}, env = {} } = {}) {
  const sb = await startSupabaseMock();
  sb.db.build_emails = [];
  sb.addUser('owner', { email: 'owner@example.com' });
  const sent = [];
  const site = createSiteApi({
    env: { ...(db ? { SUPABASE_URL: sb.url, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE } : {}), OWNER_EMAILS: 'owner@example.com', SITE_URL: 'https://moddiy.example', ...env },
    notifier: { configured: true, shopsConfigured: true, send: async (m) => { sent.push(m); return true; }, ...mail },
  });
  const server = createApp(catalogue, { ...fixture(), site }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((r) => { server.close(r); server.closeAllConnections(); }); await sb.close(); });
  let ip = 1;
  const call = (path, { method = 'GET', body, token, from } = {}) => fetch('http://127.0.0.1:' + server.address().port + path, {
    method,
    headers: { 'x-forwarded-for': from || '10.3.0.' + ip++, ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const join = (body, opts) => call('/api/waitlist', { method: 'POST', body, ...opts });
  return { sb, call, join, sent };
}

test('joining saves the email, the car and where they came from', async (t) => {
  const { sb, join } = await setup(t);
  const bad = await join({ email: 'nope' });
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys((await bad.json()).fields), ['email']);
  assert.equal((await join({ email: 'Sam@Example.com ', car: '  BMW M4  2016 ', source: 'TikTok<script>' })).status, 201);
  assert.equal((await join({ email: 'ali@example.com' })).status, 201);
  const [sam, ali] = sb.db.build_emails;
  assert.deepEqual([sam.email, sam.car, sam.source, sam.marketing_ok, sam.mods], ['sam@example.com', 'BMW M4 2016', 'waitlist.tiktokscript', true, []]);
  assert.match(sam.token, /^[0-9a-f-]{36}$/);
  assert.deepEqual([ali.car, ali.source], [null, 'waitlist']);
  assert.ok(waitlistRow({ email: 'a@b.co', source: 'x'.repeat(90) }).row.source.length <= 60, 'fits the source column');
});

test('joining twice keeps one row, says the same thing, and can add the car later', async (t) => {
  const { sb, join } = await setup(t);
  const first = await join({ email: 'sam@example.com', source: 'tiktok' }), again = await join({ email: 'SAM@example.com', car: 'Ford Focus' });
  assert.deepEqual([first.status, await first.json()], [again.status, await again.json()], 'the answer does not say who is already on the list');
  assert.equal(sb.db.build_emails.length, 1);
  assert.deepEqual([sb.db.build_emails[0].car, sb.db.build_emails[0].source], ['Ford Focus', 'waitlist.tiktok']);
  await join({ email: 'sam@example.com' });
  assert.equal(sb.db.build_emails[0].car, 'Ford Focus', 'a blank car does not wipe the one they gave');
});

test('a sign-up that is not saved is never reported as saved', async (t) => {
  const off = await setup(t, { db: false });
  const r = await off.join({ email: 'sam@example.com' });
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /hello@moddiy\.co\.uk/);
  const { sb, join } = await setup(t);
  sb.failOn('build_emails');
  assert.equal((await join({ email: 'sam@example.com' })).status, 502);
});

test('scripts are dropped; many people on one phone network can still join; one address cannot be hammered', async (t) => {
  const { sb, join } = await setup(t);
  assert.equal((await join({ email: 'bot@example.com', website: 'http://spam' })).status, 200);
  assert.equal(sb.db.build_emails.length, 0);
  for (let i = 0; i < 40; i++) assert.equal((await join({ email: `p${i}@example.com` }, { from: '198.51.100.7' })).status, 201);
  assert.equal((await join({ email: 'p41@example.com' }, { from: '198.51.100.7' })).status, 429);
  for (let i = 0; i < 5; i++) assert.equal((await join({ email: 'sam@example.com' })).status, 201);
  assert.equal((await join({ email: 'sam@example.com' })).status, 429);
});

test('the waitlist and the build emails share a table but never mix', async (t) => {
  const { sb, call, join, sent } = await setup(t);
  await join({ email: 'sam@example.com', car: 'BMW M4', source: 'tiktok' });
  const build = buildEmailRow({ email: 'ali@example.com', car: 'Golf', share: 'shared=1&car=Golf&mods=wheels_bronze', source: 'waitlist.x' }).row;
  assert.equal(build.source, null, 'a build cannot pass itself off as a waitlist sign-up');
  sb.db.build_emails.push({ ...build, token: '11111111-2222-4333-8444-555555555555', created_at: new Date().toISOString() });

  const builds = await (await call('/api/build-emails', { token: 'owner' })).json();
  assert.deepEqual(builds.emails.map((e) => e.email), ['ali@example.com']);
  assert.doesNotMatch(await (await call('/api/build-emails/export.csv', { token: 'owner' })).text(), /sam@example/);
  assert.deepEqual(await (await call('/api/build-emails/send-waiting', { method: 'POST', token: 'owner' })).json(), { ok: true, sent: 1, of: 1 });
  assert.deepEqual(sent.map((m) => [m.to, m.subject]), [[['sam@example.com'], 'You’re on the ModDIY waitlist'], [['ali@example.com'], 'Your build and parts list']], 'nobody on the waitlist is sent an empty build');

  const list = await (await call('/api/waitlist', { token: 'owner' })).json();
  assert.deepEqual(list, { total: 1, bySource: [{ name: 'tiktok', count: 1 }], cars: [{ name: 'bmw m4', count: 1 }] });
  const { tables } = await (await call('/api/stats', { token: 'owner' })).json();
  assert.deepEqual([tables.waitlist, tables.buildEmails], [1, 1]);
});

test('joining sends one email, with a link to try a mod and one that takes them off the list', async (t) => {
  const { sb, call, join, sent } = await setup(t);
  await join({ email: 'sam@example.com', car: 'BMW M4 2016' }); await join({ email: 'sam@example.com', car: 'Ford Focus' });
  assert.equal(sent.length, 1, 'joining again does not send it again'); assert.deepEqual(sent[0].to, ['sam@example.com']);
  assert.match(sent[0].text, /when your BMW M4 2016 is ready to see in 3D/); assert.match(sent[0].text, /https:\/\/moddiy\.example\/garage\?ref=welcome-email\n/);
  assert.ok(sb.db.build_emails[0].emailed_at);
  const off = /https:\/\/moddiy\.example(\/api\/build-emails\/unsubscribe\?t=[0-9a-f-]{36})$/.exec(sent[0].text)[1];
  assert.equal((await call(off)).status, 200); assert.equal(sb.db.build_emails.length, 0);
  // anybody can type somebody else's address, so what they type as a car cannot put a link in the email
  for (const car of ['win at www.evil.com', 'http://evil', '<b>evil.co</b>', null]) assert.match(welcomeEmail({ email: 'a@b.co', car, token: 'x' }, 'https://moddiy.example').text, /when your car is ready/);
});

test('an email that cannot be sent never loses a sign-up, and joining again sends it', async (t) => {
  let up = false; const tries = [], off = await setup(t, { mail: { shopsConfigured: false } }), down = await setup(t, { mail: { send: async (m) => { tries.push(m); return up; } } });
  assert.equal((await off.join({ email: 'sam@example.com' })).status, 201); assert.deepEqual([off.sent.length, off.sb.db.build_emails.length], [0, 1]);
  assert.equal((await down.join({ email: 'sam@example.com', car: 'BMW M4' })).status, 201); assert.ok(!down.sb.db.build_emails[0].emailed_at);
  up = true; assert.equal((await down.join({ email: 'sam@example.com' })).status, 201);
  assert.equal(tries.length, 2); assert.match(tries[1].text, /your BMW M4 is/); assert.ok(down.sb.db.build_emails[0].emailed_at); assert.ok(tries[1].text.endsWith(down.sb.db.build_emails[0].token));
  // the day's limit stops the emails, not the sign-ups
  const busy = await setup(t, { env: { WAITLIST_EMAILS_PER_DAY: '2' } });
  for (let i = 0; i < 4; i++) assert.equal((await busy.join({ email: `p${i}@example.com` })).status, 201);
  assert.deepEqual([busy.sent.length, busy.sb.db.build_emails.length], [2, 4]);
});

test('only the owner sees the list; the CSV has every person, past the 1,000 rows Supabase sends at once', async (t) => {
  const { sb, call, join } = await setup(t);
  await join({ email: 'sam@example.com', car: '=HYPERLINK("http://evil")', source: 'insta' });
  for (let i = 0; i < 2300; i++) sb.db.build_emails.push({ email: `p${i}@example.com`, car: null, source: 'waitlist.tiktok', marketing_ok: true, token: 't' + i, created_at: '2026-12-28T00:00:00Z' });
  assert.equal((await call('/api/waitlist')).status, 401);
  sb.addUser('sam', {});
  assert.equal((await call('/api/waitlist/export.csv', { token: 'sam' })).status, 403);
  const list = await (await call('/api/waitlist', { token: 'owner' })).json();
  assert.equal(list.total, 2301);
  assert.ok(!JSON.stringify(list).includes('@'), 'the summary has no emails in it');
  const lines = (await (await call('/api/waitlist/export.csv', { token: 'owner' })).text()).trim().split('\r\n');
  assert.equal(lines.length, 2302);
  assert.match(lines[0], /created_at,email,car,source,unsubscribe_link$/);
  const sam = lines.find((l) => l.includes('sam@example.com'));
  assert.ok(sam.includes(`https://moddiy.example/api/build-emails/unsubscribe?t=${sb.db.build_emails[0].token}`));
  assert.ok(sam.includes(`"'=HYPERLINK`), 'a formula typed as a car does not run in a spreadsheet');
});

test('unsubscribing takes them off the list, joining again puts them back, deleting the account removes them', async (t) => {
  const { sb, call, join } = await setup(t);
  await join({ email: 'sam@example.com' });
  const total = async () => (await (await call('/api/waitlist', { token: 'owner' })).json()).total;
  assert.equal((await call('/api/build-emails/unsubscribe?t=' + sb.db.build_emails[0].token)).status, 200);
  assert.equal(await total(), 0);
  assert.equal(sb.db.build_emails.length, 0, 'the address is deleted, as the privacy page says');
  await join({ email: 'sam@example.com' });
  assert.equal(await total(), 1);
  assert.equal(sb.db.build_emails.length, 1);
  sb.addUser('sam', { email: 'sam@example.com' });
  assert.equal((await call('/api/account/delete', { method: 'POST', token: 'sam', body: { confirm: 'DELETE' } })).status, 200);
  assert.equal(sb.db.build_emails.length, 0);
});

test('the page is served and linked, and the privacy notice covers it', async (t) => {
  const { call } = await setup(t);
  const r = await call('/waitlist');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /<h1>See mods on your car before you buy<\/h1>/);
  assert.match(read('public/index.html'), /href="\/waitlist"/);
  assert.match(read('public/sitemap.xml'), /\/waitlist</);
  assert.match(read('public/privacy.html'), /<strong>Waitlist\.<\/strong>/); assert.match(read('public/privacy.html'), /We send one email to say you have joined\./);
});
