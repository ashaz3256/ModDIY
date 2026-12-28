// Fitting quote requests (docs/QUOTES.md): validated, saved in Supabase, emailed to the owner, listed for the owner,
// deleted with the account. Mocked Supabase and a stub mailer: no network, no paid calls.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createSiteApi, EVENT_NAMES } from '../lib/site/routes.mjs';
import { quoteRequest, POSTCODE, QUOTE_STATUSES } from '../lib/site/validate.mjs';
import { createNotifier, quoteEmail } from '../lib/site/notify.mjs';
import { fixture } from './finder-fixture.mjs';
import { startSupabaseMock, ANON, SERVICE } from './supabase-mock.mjs';

const catalogue = await readCatalogue();
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

async function setup(t, { env = {}, db = true, mail = true } = {}) {
  const sb = await startSupabaseMock();
  const sent = [];
  const notifier = { configured: mail, send: async (m) => { if (!mail) return false; sent.push(m); return mail !== 'fail'; } };
  const site = createSiteApi({ env: { ...(db ? { SUPABASE_URL: sb.url, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE } : {}), OWNER_EMAILS: 'owner@example.com', ...env }, notifier });
  const server = createApp(catalogue, { ...fixture(), site }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((r) => { server.close(r); server.closeAllConnections(); }); await sb.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let ip = 1;
  const call = (path, { method = 'GET', body, token, from, headers = {} } = {}) => fetch(origin + path, {
    method,
    headers: { ...headers, 'x-forwarded-for': from || '10.1.0.' + ip++, ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { sb, call, sent };
}
const request = (over = {}) => ({
  name: 'Sam Driver', email: 'Sam@Example.com', phone: '07700 900000', postcode: 'm11ae', car: 'Ford Fiesta 2017',
  mods: [{ key: 'lowered', label: 'Stance: Lowered' }, { key: 'wrap_red', label: 'Wrap: Gloss red' }],
  timing: 'month', notes: 'Have the springs already', contact_ok: true, source: 'tiktok', elapsed: 8000, ...over,
});

test('a quote request is checked, saved, emailed to the owner and counted', async (t) => {
  const { sb, call, sent } = await setup(t);
  const bad = await call('/api/quotes', { method: 'POST', body: request({ email: 'x', postcode: '12345', mods: [], contact_ok: false }) });
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys((await bad.json()).fields).sort(), ['contact_ok', 'email', 'mods', 'postcode']);
  assert.equal(sb.db.quote_requests.length, 0);
  assert.equal(sent.length, 0);

  const ok = await call('/api/quotes', { method: 'POST', body: request() });
  assert.equal(ok.status, 201);
  const row = sb.db.quote_requests[0];
  assert.equal(row.postcode, 'M1 1AE');
  assert.equal(row.email, 'sam@example.com');
  assert.deepEqual(row.mods.map((m) => m.key), ['lowered', 'wrap_red']);
  assert.equal(row.timing, 'month');
  assert.equal(row.status, undefined, 'status is left to the database default');
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /Ford Fiesta 2017, M1 1AE \(2 mods\)/);
  assert.match(sent[0].text, /- Stance: Lowered/);
  assert.equal(sent[0].replyTo, 'sam@example.com');
  assert.ok(sb.db.site_events.some((e) => e.name === 'quote_requested' && e.ref === 'tiktok'));
});

test('spam is dropped quietly and one email can ask three times a day', async (t) => {
  const { sb, call } = await setup(t);
  assert.equal((await call('/api/quotes', { method: 'POST', body: request({ website: 'x' }) })).status, 200);
  assert.equal((await call('/api/quotes', { method: 'POST', body: request({ elapsed: 500 }) })).status, 200);
  assert.equal(sb.db.quote_requests.length, 0);
  const statuses = [];
  for (let i = 0; i < 4; i++) statuses.push((await call('/api/quotes', { method: 'POST', body: request() })).status);
  assert.deepEqual(statuses, [201, 201, 201, 429]);
});

test('a request is not lost when only one of the database and the email works', async (t) => {
  const { sb, call, sent } = await setup(t);
  sb.failOn('quote_requests');
  assert.equal((await call('/api/quotes', { method: 'POST', body: request() })).status, 201, 'emailed, so accepted');
  assert.equal(sent.length, 1);

  const noMail = await setup(t, { mail: 'fail' });
  noMail.sb.failOn('quote_requests');
  const r = await noMail.call('/api/quotes', { method: 'POST', body: request() });
  assert.equal(r.status, 502);
  assert.match((await r.json()).error, /could not be sent/);

  const emailOnly = await setup(t, { db: false });
  assert.equal((await emailOnly.call('/api/quotes', { method: 'POST', body: request() })).status, 201);
  assert.equal(emailOnly.sent.length, 1);

  const neither = await setup(t, { db: false, mail: false });
  assert.equal((await neither.call('/api/quotes', { method: 'POST', body: request() })).status, 503);
});

test('only the owner can list quote requests and move their status on', async (t) => {
  const { sb, call } = await setup(t);
  const id = '11111111-2222-3333-4444-555555555555';
  sb.db.quote_requests.push({ id, created_at: '2026-12-09T10:00:00Z', name: 'Sam', email: 's@example.com', postcode: 'M1 1AE', car: 'Fiesta', mods: [{ key: 'lowered', label: 'Stance: Lowered' }], timing: 'asap', status: 'new' });
  sb.addUser('owner', { email: 'owner@example.com' });
  sb.addUser('stranger', {});
  assert.equal((await call('/api/quotes')).status, 401);
  assert.equal((await call('/api/quotes', { token: 'stranger' })).status, 403);
  const list = await (await call('/api/quotes', { token: 'owner' })).json();
  assert.equal(list.quotes.length, 1);
  assert.deepEqual(list.statuses, QUOTE_STATUSES);

  assert.equal((await call('/api/quotes/' + id, { method: 'PATCH', token: 'stranger', body: { status: 'contacted' } })).status, 403);
  assert.equal((await call('/api/quotes/' + id, { method: 'PATCH', token: 'owner', body: { status: 'sold' } })).status, 400);
  assert.equal((await call('/api/quotes/' + id, { method: 'PATCH', token: 'owner', body: { status: 'contacted', owner_note: ' Rang 2 garages ' } })).status, 200);
  assert.equal(sb.db.quote_requests[0].status, 'contacted');
  assert.equal(sb.db.quote_requests[0].owner_note, 'Rang 2 garages');

  const stats = await (await call('/api/stats', { token: 'owner' })).json();
  assert.equal(stats.tables.quoteRequests, 1);
});

test('deleting an account deletes its quote requests, and works on a database without the table', async (t) => {
  const { sb, call } = await setup(t);
  const me = sb.addUser('sam', { email: 'sam@example.com' });
  sb.db.quote_requests.push({ email: 'sam@example.com' }, { user_id: me.id, email: 'old@example.com' }, { email: 'other@example.com' });
  assert.equal((await call('/api/account/delete', { method: 'POST', token: 'sam', body: { confirm: 'DELETE' } })).status, 200);
  assert.deepEqual(sb.db.quote_requests.map((q) => q.email), ['other@example.com']);

  const old = await setup(t);
  old.sb.addUser('kim', {});
  delete old.sb.db.quote_requests;   // the mock answers 404 for a missing table, as PostgREST does
  assert.equal((await old.call('/api/account/delete', { method: 'POST', token: 'kim', body: { confirm: 'DELETE' } })).status, 200);
});

test('the validator matches the database rules', () => {
  const { row, errors } = quoteRequest(request({ postcode: ' sw1a  1aa ', mods: [{ key: 'Wrap Red!', label: 'Wrap' }, { key: '', label: 'x' }, 'junk'] }));
  assert.deepEqual(errors, {});
  assert.equal(row.postcode, 'SW1A 1AA');
  assert.deepEqual(row.mods, [{ key: 'wrap_red', label: 'Wrap' }]);
  for (const pc of ['M1 1AE', 'SW1A 1AA', 'B33 8TH', 'CR2 6XH', 'DN55 1PT', 'W1A 0AX']) assert.match(pc, /^[A-Z]{1,2}[0-9][A-Z0-9]? [0-9][A-Z]{2}$/, pc);
  assert.ok(POSTCODE.test('EC1A1BB'));
  assert.equal(quoteRequest(request({ timing: 'yesterday' })).row.timing, 'later');
  assert.ok(quoteRequest(request({ phone: 'call me' })).errors.phone);
  assert.equal(quoteRequest(request({ mods: Array.from({ length: 40 }, (_, i) => ({ key: 'm' + i, label: 'M' })) })).row.mods.length, 25);
  const sql = read('supabase/schema.sql');
  assert.match(sql, /postcode ~ '\^\[A-Z\]\{1,2\}\[0-9\]\[A-Z0-9\]\? \[0-9\]\[A-Z\]\{2\}\$'/);
  assert.match(sql, /jsonb_array_length\(mods\) between 1 and 25/);
  assert.match(sql, /status in \('new', 'contacted', 'quoted', 'booked', 'closed'\)/);
  assert.deepEqual(QUOTE_STATUSES, ['new', 'contacted', 'quoted', 'booked', 'closed']);
});

test('the quote migration is safe to run twice, and every list of event names agrees', () => {
  const code = (s) => s.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  const sql = code(read('supabase/migrations/2026-12-09-quote-requests.sql'));
  for (const m of sql.matchAll(/create table ([^\n(]+)/gi)) assert.match(m[1], /^if not exists /i, m[0]);
  for (const m of sql.matchAll(/create index ([^\n]+)/gi)) assert.match(m[1], /^if not exists /i, m[0]);
  for (const m of sql.matchAll(/create policy ("[^"]+") on ([\w.]+)/gi)) assert.ok(sql.includes(`drop policy if exists ${m[1]} on ${m[2]}`), m[0]);
  assert.doesNotMatch(sql, /\bdrop (table|function)\b/i);
  assert.match(sql, /^begin;$/m); assert.match(sql, /^commit;$/m);
  const lists = [sql, code(read('supabase/schema.sql'))].flatMap((s) => [...s.matchAll(/name in \(([^)]+)\)/g)].map((m) => m[1].replace(/'/g, '').split(',')));
  assert.ok(lists.length >= 3);
  for (const l of lists) assert.deepEqual(l, EVENT_NAMES);
  const page = /var EVENTS = \[([^\]]+)\]/.exec(read('public/site.js'))[1].replace(/['\s]/g, '').split(',');
  assert.deepEqual(page, EVENT_NAMES);
  assert.ok(EVENT_NAMES.includes('legal_checked') && EVENT_NAMES.includes('quote_requested'));
});

test('the notifier stays quiet without a key and posts to Resend with one', async () => {
  assert.equal(await createNotifier({ OWNER_EMAILS: 'o@example.com' }).send({ subject: 's', text: 't' }), false);
  const calls = [];
  const n = createNotifier({ RESEND_API_KEY: 're_test', OWNER_EMAILS: 'a@example.com, b@example.com' }, async (url, init) => { calls.push({ url, init }); return { ok: true }; });
  assert.equal(n.configured, true);
  const { row } = quoteRequest(request());
  assert.equal(await n.send(quoteEmail(row, 'https://moddiy.vercel.app')), true);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.to, ['a@example.com', 'b@example.com']);
  assert.equal(body.reply_to, 'sam@example.com');
  assert.match(body.text, /https:\/\/moddiy\.vercel\.app\/stats/);
  assert.equal(calls[0].init.headers.authorization, 'Bearer re_test');
  const broken = createNotifier({ RESEND_API_KEY: 'k', OWNER_EMAILS: 'a@example.com' }, async () => { throw new Error('down'); });
  assert.equal(await broken.send({ subject: 's', text: 't' }), false);
});

test('the owner is told when somebody asks for their data', async (t) => {
  const { sb, call, sent } = await setup(t);
  assert.equal((await call('/api/data-requests', { method: 'POST', body: { email: 'sam@example.com', kind: 'delete', details: 'Signed a letter' } })).status, 201);
  assert.equal(sb.db.data_requests.length, 1);
  assert.equal(sent.length, 1); assert.match(sent[0].subject, /^Data request: delete/); assert.match(sent[0].text, /sam@example\.com/); assert.equal(sent[0].replyTo, 'sam@example.com');
});

test('a browser that asks not to be tracked is not counted, by the page or by the server', async (t) => {
  const { sb, call } = await setup(t);
  const from = '10.9.0.1';
  await call('/api/quotes', { method: 'POST', body: request(), from, headers: { 'sec-gpc': '1' } });
  await call('/api/quotes', { method: 'POST', body: request(), from, headers: { dnt: '1' } });
  assert.equal(sb.db.quote_requests.length, 2); assert.equal(sb.db.site_events.length, 0);
  await call('/api/quotes', { method: 'POST', body: request(), from });
  assert.ok(sb.db.site_events.length > 0, 'and without the signal it is');
});
