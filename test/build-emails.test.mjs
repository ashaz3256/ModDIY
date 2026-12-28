// "Email me this build" (docs/BUILD_EMAILS.md): checked, saved, emailed when sending is set up, links rebuilt on our own
// address, unsubscribe, owner list/CSV/send-waiting, deleted with the account. Mocked Supabase and a stub mailer.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createSiteApi } from '../lib/site/routes.mjs';
import { buildEmail, buildEmailRow, cleanQuery } from '../lib/site/build-emails.mjs';
import { fixture } from './finder-fixture.mjs';
import { startSupabaseMock, ANON, SERVICE } from './supabase-mock.mjs';

const catalogue = await readCatalogue();
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

async function setup(t, { db = true, sending = true, env = {} } = {}) {
  const sb = await startSupabaseMock();
  sb.db.build_emails = [];
  const sent = [];
  const notifier = { configured: true, shopsConfigured: sending, send: async (m) => { sent.push(m); return true; } };
  const site = createSiteApi({ env: { ...(db ? { SUPABASE_URL: sb.url, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE } : {}), OWNER_EMAILS: 'owner@example.com', SITE_URL: 'https://moddiy.example', ...env }, notifier });
  const server = createApp(catalogue, { ...fixture(), site }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((r) => { server.close(r); server.closeAllConnections(); }); await sb.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let ip = 1;
  const call = (path, { method = 'GET', body, token } = {}) => fetch(origin + path, {
    method,
    headers: { 'x-forwarded-for': '10.2.0.' + ip++, ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { sb, call, sent };
}
const request = (over = {}) => ({
  email: 'Sam@Example.com', car: 'Ford Fiesta 2017', mods: ['Wheels: Gloss black', 'Stance: Lowered'],
  share: 'shared=1&car=Ford+Fiesta+2017&generic=hatchback&mods=wheels_gloss_black,lowered&cost=64000',
  parts: '/build?car=Ford+Fiesta+2017&mods=%5B%7B%22mod%22%3A%22gloss+black+alloy+wheels%22%7D%5D',
  costPence: 64000, marketing_ok: false, source: 'tiktok', elapsed: 5000, ...over,
});

test('links are rebuilt from known keys only', () => {
  assert.equal(cleanQuery('https://evil.example/b?shared=1&car=Golf&next=https://evil', ['shared', 'car']), 'shared=1&car=Golf');
  assert.equal(cleanQuery(42, ['car']), '');
  const { row, errors } = buildEmailRow(request({ share: 'car=Golf' }));
  assert.deepEqual(Object.keys(errors), ['mods'], 'a share link must be a /b?shared=1 link');
  assert.equal(row.share_query, null);
  const mail = buildEmail({ ...buildEmailRow(request()).row, token: 't' }, 'https://moddiy.example');
  for (const url of mail.text.match(/https?:\/\/\S+/g)) assert.ok(url.startsWith('https://moddiy.example/'), url);
  assert.match(mail.text, /£640/);
  assert.doesNotMatch(mail.text, /unsubscribe/, 'no updates asked for, so no updates line');
});

test('a build email is checked, saved and sent to the visitor', async (t) => {
  const { sb, call, sent } = await setup(t);
  const bad = await call('/api/build-emails', { method: 'POST', body: request({ email: 'nope', mods: [], share: '' }) });
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys((await bad.json()).fields).sort(), ['email', 'mods']);

  const ok = await call('/api/build-emails', { method: 'POST', body: request({ marketing_ok: true }) });
  assert.equal(ok.status, 201);
  assert.deepEqual(await ok.json(), { ok: true, emailed: true });
  const row = sb.db.build_emails[0];
  assert.equal(row.email, 'sam@example.com');
  assert.equal(row.cost_pence, 64000);
  assert.equal(row.marketing_ok, true);
  assert.ok(row.emailed_at, 'marked as sent');
  assert.deepEqual(sent[0].to, ['sam@example.com']);
  assert.match(sent[0].text, /https:\/\/moddiy\.example\/b\?shared=1&car=Ford\+Fiesta\+2017/);
  assert.match(sent[0].text, /https:\/\/moddiy\.example\/build\?car=/);
  assert.match(sent[0].text, /unsubscribe\?t=[0-9a-f-]{36}/);

  // spam trap: looks fine, keeps nothing
  const trap = await call('/api/build-emails', { method: 'POST', body: request({ website: 'x' }) });
  assert.equal(trap.status, 200);
  assert.equal(sb.db.build_emails.length, 1);
});

test('the email says only what is on our own menu, whatever the browser sends', async (t) => {
  const { sb, call, sent } = await setup(t), evil = 'Your parcel is held, pay at https://evil.example';
  const odd = request({ car: 'Win at evil.example', mods: [evil, evil], parts: '/build?car=x&mods=' + encodeURIComponent(JSON.stringify([{ mod: evil }])), share: 'shared=1&car=www.evil.example&mods=lowered,made_up&custom=wrap:c8141b,' + encodeURIComponent(evil) + '&generic=' + encodeURIComponent(evil) });
  assert.equal((await call('/api/build-emails', { method: 'POST', body: odd })).status, 201);
  assert.doesNotMatch(JSON.stringify(sent[0]) + JSON.stringify(sb.db.build_emails[0]), /evil|parcel|made_up/i);
  assert.equal(sent[0].subject, 'Your build and parts list');
  assert.match(sent[0].text, /- Wrap: own colour\n- Stance: Lowered\n/);
  // no build we know: nothing is saved or sent. A row from before this rule, with no readable build, is never sent either
  for (const share of ['', 'shared=1&car=Golf', 'shared=1&mods=made_up']) assert.equal((await call('/api/build-emails', { method: 'POST', body: request({ share }) })).status, 422);
  assert.equal(buildEmail({ email: 'a@example.com', mods: [evil], share_query: null }, 'https://moddiy.example'), null);
  // one address in the box is one address on the envelope, and me+1@ is the same person as me@
  for (const email of ['a@example.com,b@example.com', 'a@example.com;b@example.com', 'A <a@example.com>', '"a b"@example.com']) assert.equal((await call('/api/build-emails', { method: 'POST', body: request({ email }) })).status, 422, email);
  const again = []; for (let i = 0; i < 5; i++) again.push((await call('/api/build-emails', { method: 'POST', body: request({ email: `me+${i}@example.com` }) })).status);
  assert.deepEqual(again, [201, 201, 201, 201, 429]);
});

test('without a sending domain the email is saved to send later, and the owner can send it', async (t) => {
  const { sb, call, sent } = await setup(t, { sending: false });
  const r = await call('/api/build-emails', { method: 'POST', body: request() });
  assert.equal(r.status, 201);
  assert.deepEqual(await r.json(), { ok: true, emailed: false });
  assert.equal(sent.length, 0);
  assert.equal(sb.db.build_emails[0].emailed_at, undefined);

  assert.equal((await call('/api/build-emails')).status, 401);
  sb.addUser('owner', { email: 'owner@example.com' });
  const list = await (await call('/api/build-emails', { token: 'owner' })).json();
  assert.equal(list.total, 1); assert.equal(list.waiting, 1); assert.equal(list.sendingOn, false);
  assert.equal(list.emails[0].token, undefined, 'tokens never leave the server');
  const csv = await call('/api/build-emails/export.csv', { token: 'owner' });
  assert.equal(csv.status, 200);
  assert.match(await csv.text(), /sam@example\.com,Ford Fiesta 2017,Wheels: Gloss black; Stance: Lowered,64000/);
  assert.equal((await call('/api/build-emails/send-waiting', { method: 'POST', token: 'owner' })).status, 503);
});

test('the owner sends waiting emails once sending is on', async (t) => {
  const { sb, call, sent } = await setup(t);
  sb.db.build_emails.push({ ...buildEmailRow(request()).row, token: '11111111-2222-4333-8444-555555555555', created_at: new Date().toISOString() });
  sb.addUser('owner', { email: 'owner@example.com' });
  const r = await call('/api/build-emails/send-waiting', { method: 'POST', token: 'owner' });
  assert.deepEqual(await r.json(), { ok: true, sent: 1, of: 1 });
  assert.equal(sent.length, 1);
  assert.ok(sb.db.build_emails[0].emailed_at);
});

test('unsubscribe stops updates for that address', async (t) => {
  const { sb, call } = await setup(t);
  await call('/api/build-emails', { method: 'POST', body: request({ marketing_ok: true }) });
  const token = sb.db.build_emails[0].token;
  assert.equal((await call('/api/build-emails/unsubscribe?t=not-a-token')).status, 400);
  const r = await call('/api/build-emails/unsubscribe?t=' + token);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Unsubscribed/);
  assert.deepEqual(sb.db.build_emails, [], 'the address is gone, so there is nothing left to send updates to');
});

test('no database and no sending: says so instead of losing the email', async (t) => {
  const { call } = await setup(t, { db: false, sending: false });
  const r = await call('/api/build-emails', { method: 'POST', body: request() });
  assert.equal(r.status, 503);
});

test('deleting an account deletes its build emails', async (t) => {
  const { sb, call } = await setup(t);
  await call('/api/build-emails', { method: 'POST', body: request() });
  sb.addUser('sam', { email: 'sam@example.com' });
  const r = await call('/api/account/delete', { method: 'POST', token: 'sam', body: { confirm: 'DELETE' } });
  assert.equal(r.status, 200);
  assert.equal(sb.db.build_emails.length, 0);
});

test('studio, SQL and privacy notice are wired up', () => {
  const studio = read('public/studio.html');
  assert.match(studio, /id="emailBtn"/);
  assert.match(studio, /mountEmailBuild\(\$\('emailBtn'\)/);
  const sql = read('supabase/schema.sql'), mig = read('supabase/migrations/2026-12-15-build-emails.sql');
  for (const s of [sql, mig]) {
    assert.match(s, /create table if not exists public\.build_emails/);
    assert.match(s, /build_emails enable row level security/);
  }
  assert.ok(sql.indexOf('public.build_emails') < sql.indexOf("Rights for the server's service role key"), 'table comes before the grants, which stay last');
  assert.match(read('public/privacy.html'), /Email me this build/);
});
