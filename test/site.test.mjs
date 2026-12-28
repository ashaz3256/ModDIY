// Site routes (letters of intent, car requests, data requests, account deletion, events, owner stats, banner,
// error pages) against a mocked Supabase. No network and no paid calls.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createSiteApi, EVENT_NAMES, SERVER_EVENTS } from '../lib/site/routes.mjs';
import { createRateLimiter, clientId } from '../lib/site/ratelimit.mjs';
import { csvCell, loiRow, topCars } from '../lib/site/validate.mjs';
import { fixture } from './finder-fixture.mjs';
import { startSupabaseMock, ANON, SERVICE } from './supabase-mock.mjs';

const catalogue = await readCatalogue();

async function setup(t, { env = {}, service = true } = {}) {
  const sb = await startSupabaseMock();
  const site = createSiteApi({ env: { SUPABASE_URL: sb.url, SUPABASE_ANON_KEY: ANON, ...(service ? { SUPABASE_SERVICE_ROLE_KEY: SERVICE } : {}), OWNER_EMAILS: 'owner@example.com', ...env } });
  const server = createApp(catalogue, { ...fixture(), site }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((r) => { server.close(r); server.closeAllConnections(); }); await sb.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let ip = 1;
  const call = (path, { method = 'GET', body, token, headers = {}, from } = {}) => fetch(origin + path, {
    method,
    headers: { 'x-forwarded-for': from || '10.0.0.' + ip++, ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { sb, call, origin };
}
const letter = (over = {}) => ({ full_name: 'Sam Driver', role: 'Owner', organisation: "Sam's Garage", email: 'Sam@Example.com', phone: '+44 7700 900000', customer_type: 'garage', intent: 'pay', price_gbp: '9.99', price_period: 'month', notes: 'Quotes', signature: 'sam driver', agreed: true, source: 'instagram', elapsed: 9000, ...over });

test('a letter of intent is validated, saved through the server and counted', async (t) => {
  const { sb, call } = await setup(t);
  const bad = await call('/api/loi', { method: 'POST', body: letter({ email: 'nope', signature: 'someone else', agreed: false }) });
  assert.equal(bad.status, 422);
  const j = await bad.json();
  assert.deepEqual(Object.keys(j.fields).sort(), ['agreed', 'email', 'signature']);
  assert.equal(sb.db.letters_of_intent.length, 0);

  const ok = await call('/api/loi', { method: 'POST', body: letter() });
  assert.equal(ok.status, 201);
  const row = sb.db.letters_of_intent[0];
  assert.equal(row.email, 'sam@example.com');
  assert.equal(row.price_gbp, 9.99);
  assert.equal(row.source, 'instagram');
  assert.equal(row.agreed, true);
  assert.ok(sb.db.site_events.some((e) => e.name === 'letter_signed' && e.ref === 'instagram'));
  assert.ok(sb.db.site_events.every((e) => !JSON.stringify(e).includes('10.0.0.')), 'no IP address is stored');
});

test('spam letters are dropped quietly and repeat senders are rate-limited in Supabase', async (t) => {
  const { sb, call } = await setup(t);
  assert.equal((await call('/api/loi', { method: 'POST', body: letter({ website: 'http://spam' }) })).status, 200);
  assert.equal((await call('/api/loi', { method: 'POST', body: letter({ elapsed: 400 }) })).status, 200);
  assert.equal(sb.db.letters_of_intent.length, 0, 'honeypot and too-fast forms are not saved');

  // same email: two a day
  for (let i = 0; i < 2; i++) assert.equal((await call('/api/loi', { method: 'POST', body: letter() })).status, 201);
  const third = await call('/api/loi', { method: 'POST', body: letter() });
  assert.equal(third.status, 429);
  assert.match((await third.json()).error, /Too many tries/);

  // same connection: five an hour, whatever the email
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await call('/api/loi', { method: 'POST', from: '192.0.2.9', body: letter({ email: `p${i}@example.com` }) })).status);
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
  assert.ok(sb.log.some((l) => l.path === '/rest/v1/rpc/rate_limit_hit' && l.key === SERVICE), 'limits are kept in Supabase');
  sb.tick(3600);
  assert.equal((await call('/api/loi', { method: 'POST', from: '192.0.2.9', body: letter({ email: 'later@example.com' }) })).status, 201, 'the window resets');
});

test('letters work with only the public key, and say so clearly with no database', async (t) => {
  const { sb, call } = await setup(t, { service: false });
  assert.equal((await call('/api/loi', { method: 'POST', body: letter() })).status, 201);
  assert.equal(sb.db.letters_of_intent.length, 1);
  assert.equal(sb.log.at(-1).key, ANON);

  const app = createApp(catalogue, { ...fixture(), site: createSiteApi({ env: {} }) }).listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => new Promise((r) => { app.close(r); app.closeAllConnections(); }));
  const r = await fetch('http://127.0.0.1:' + app.address().port + '/api/loi', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(letter()) });
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /not switched on/);
});

test('only a confirmed owner can export letters as CSV and count them by role and source', async (t) => {
  const { sb, call } = await setup(t);
  sb.db.letters_of_intent.push(
    { created_at: '2026-12-01', full_name: '=HYPERLINK("x")', role: 'Owner', email: 'a@example.com', phone: '+44 7700 900000', customer_type: 'garage', intent: 'pay', notes: 'line one\nline "two"', source: 'instagram' },
    { created_at: '2026-12-02', full_name: 'Bo', role: 'Driver', email: 'b@example.com', customer_type: 'driver', intent: 'use', source: null },
    { created_at: '2026-12-03', full_name: 'Cy', role: 'Driver', email: 'c@example.com', customer_type: 'driver', intent: 'use', source: 'instagram' },
  );
  sb.addUser('owner', { email: 'owner@example.com' });
  sb.addUser('stranger', {});
  sb.addUser('unconfirmed', { email: 'owner@example.com', email_confirmed_at: null });

  assert.equal((await call('/api/loi/export.csv')).status, 401);
  assert.equal((await call('/api/loi/export.csv', { token: 'stranger' })).status, 403);
  assert.equal((await call('/api/loi/export.csv', { token: 'unconfirmed' })).status, 403);
  assert.equal((await call('/api/loi/stats', { token: 'stranger' })).status, 403);

  const csv = await call('/api/loi/export.csv', { token: 'owner' });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.headers.get('content-disposition'), /attachment/);
  const bytes = Buffer.from(await csv.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM so Excel reads \u00a3 and accents');
  const text = bytes.subarray(3).toString('utf8');
  assert.ok(text.startsWith('created_at,full_name,role'));
  assert.ok(text.includes(`"'=HYPERLINK(""x"")"`), 'formulas are neutralised');
  assert.ok(text.includes(',+44 7700 900000,'), 'phone numbers are left alone');
  assert.ok(text.includes('"line one\nline ""two"""'));

  const stats = await (await call('/api/loi/stats', { token: 'owner' })).json();
  assert.equal(stats.total, 3);
  assert.deepEqual(stats.byRole, [{ name: 'driver', count: 2 }, { name: 'garage', count: 1 }]);
  assert.deepEqual(stats.bySource, [{ name: 'instagram', count: 2 }, { name: '(none)', count: 1 }]);
});

test('owner pages refuse clearly when the owner is not set up', async (t) => {
  const { sb, call } = await setup(t, { env: { OWNER_EMAILS: '' } });
  sb.addUser('owner', { email: 'owner@example.com' });
  const r = await call('/api/stats', { token: 'owner' });
  assert.equal(r.status, 403);
  assert.match((await r.json()).error, /OWNER_EMAILS/);
});

test('car requests are saved once per person per car and the public list shows counts, never emails', async (t) => {
  const { sb, call } = await setup(t);
  const ask = (email, over = {}) => call('/api/car-requests', { method: 'POST', body: { make: 'Volkswagen', model: 'Golf GTI', year: 2016, email, ...over } });
  assert.equal((await ask('a@example.com')).status, 201);
  assert.equal((await ask('A@example.com')).status, 201);
  assert.equal(sb.db.car_requests.length, 1, 'the same person asking twice counts once');
  await ask('b@example.com', { make: 'volkswagen', model: 'golf gti' });
  await ask('c@example.com', { make: 'Ford', model: 'Fiesta ST', year: '2019' });
  const bad = await ask('d@example.com', { make: '', year: 1800 });
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys((await bad.json()).fields).sort(), ['make', 'year']);

  const top = await (await call('/api/car-requests/top')).json();
  assert.equal(top.available, true);
  assert.equal(top.total, 3);
  assert.deepEqual(top.cars[0], { make: 'Volkswagen', model: 'Golf GTI', year: 2016, count: 2 });
  assert.ok(!JSON.stringify(top).includes('@'), 'no emails in the public list');
  assert.ok(sb.db.site_events.some((e) => e.name === 'car_requested'));
});

test('the public list shows only cars we know, by our own names for them', () => {
  const typed = [['Visit', 'evil.example', 90], ['Ford', 'any rude words', 80], ['vw', 'golf!! evil.example', 3], ['Volkswagen', 'Golf', 4], ['VW', 'Golf GTI evil.example', 2], ['Citroën', 'c3', 1]].map(([make, model, requests]) => ({ make, model, year: 2015, requests }));
  assert.deepEqual(topCars(typed), [{ make: 'Volkswagen', model: 'Golf', year: 2015, count: 7 }, { make: 'Volkswagen', model: 'Golf GTI', year: 2015, count: 2 }, { make: 'Citroen', model: 'C3', year: 2015, count: 1 }]);
});

test('the public form and signed-in requests share one table and one top list (docs/CAR_REQUESTS.md)', async (t) => {
  const { sb, call } = await setup(t);
  // the signed-in path reads the Supabase settings from the environment, as server.mjs does
  const before = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY };
  process.env.SUPABASE_URL = sb.url; process.env.SUPABASE_ANON_KEY = ANON;
  t.after(() => { for (const [k, v] of [['SUPABASE_URL', before.url], ['SUPABASE_ANON_KEY', before.key]]) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  sb.addUser('sam', {});
  assert.equal((await call('/api/car-requests', { method: 'POST', body: { make: 'Ford', model: 'Focus', year: 2014, email: 'a@example.com' } })).status, 201);
  // no email: a signed-in request, which needs a login when accounts are on
  assert.equal((await call('/api/car-requests', { method: 'POST', body: { make: 'Ford', model: 'Focus', year: 2014 } })).status, 401);
  const mine = await call('/api/car-requests', { method: 'POST', token: 'sam', body: { make: 'Ford', model: 'Focus', year: 2014, bodyShape: 'estate' } });
  assert.equal(mine.status, 201);
  assert.equal((await call('/api/car-requests', { method: 'POST', token: 'sam', body: { make: 'ford', model: 'focus', year: 2014 } })).status, 201);
  assert.equal(sb.db.car_requests.length, 2, 'one row from the form, one from the signed-in user asking twice');
  assert.deepEqual(sb.db.car_requests.map((r) => r.car_key), ['ford|focus|2014', 'ford|focus|2014']);
  assert.equal(sb.db.car_requests[1].user_id, 'u-sam');
  assert.equal(sb.db.car_requests[1].body_shape, 'estate');
  const top = await (await call('/api/car-requests/top')).json();
  assert.deepEqual(top.cars[0], { make: 'Ford', model: 'Focus', year: 2014, count: 2 });
  assert.equal((await call('/api/car-requests/counts')).status, 401);
  const counts = (await (await call('/api/car-requests/counts', { token: 'sam' })).json()).counts;
  assert.deepEqual(counts.map(({ make, model, people }) => ({ make, model, people })), [{ make: 'Ford', model: 'Focus', people: 2 }]);
  assert.ok(!JSON.stringify(counts).includes('@'), 'no emails in the counts');
});

test('anyone can ask for their data to be deleted; signed-in users can delete their own account', async (t) => {
  const { sb, call } = await setup(t);
  assert.equal((await call('/api/data-requests', { method: 'POST', body: { email: 'x', kind: 'delete' } })).status, 422);
  assert.equal((await call('/api/data-requests', { method: 'POST', body: { email: 'sam@example.com', kind: 'delete', details: 'Signed a letter' } })).status, 201);
  assert.equal(sb.db.data_requests[0].kind, 'delete');

  const me = sb.addUser('sam', { email: 'sam@example.com' });
  sb.db.scans.push({ user_id: me.id, scan_id: 's1' }, { user_id: 'someone-else', scan_id: 's2' });
  sb.db.letters_of_intent.push({ email: 'SAM@example.com', user_id: null }, { email: 'other@example.com' });
  sb.db.car_requests.push({ email: 'sam@example.com', car_key: 'k' }, { email: 'other@example.com', car_key: 'k' });

  assert.equal((await call('/api/account/delete', { method: 'POST', body: { confirm: 'DELETE' } })).status, 401);
  assert.equal((await call('/api/account/delete', { method: 'POST', token: 'sam', body: { confirm: 'yes' } })).status, 400);
  assert.equal(sb.deletedUsers.length, 0);
  const r = await call('/api/account/delete', { method: 'POST', token: 'sam', body: { confirm: 'DELETE' } });
  assert.equal(r.status, 200);
  assert.deepEqual(sb.db.scans.map((s) => s.scan_id), ['s2']);
  assert.deepEqual(sb.db.letters_of_intent.map((l) => l.email), ['other@example.com']);
  assert.deepEqual(sb.db.car_requests.map((l) => l.email), ['other@example.com']);
  assert.deepEqual(sb.deletedUsers, [me.id]);
});

test('deleting an account takes that address’s rows only, not those of one that looks like it', async (t) => {
  const { sb, call } = await setup(t); sb.db.build_emails = [];
  for (const [token, email] of [['one', 'john_smith@example.com'], ['two', 'a%b*c@example.com']]) {
    sb.addUser(token, { email }); const others = ['john.smith@example.com', 'johnxsmith@example.com', 'aXbYc@example.com', 'a@example.com'];
    for (const table of ['letters_of_intent', 'car_requests', 'quote_requests', 'fitters', 'build_emails']) sb.db[table] = [...others, email.toUpperCase(), email].map((e) => ({ email: e }));
    assert.equal((await call('/api/account/delete', { method: 'POST', token, body: { confirm: 'DELETE' } })).status, 200);
    for (const table of ['letters_of_intent', 'car_requests', 'quote_requests', 'fitters', 'build_emails']) assert.deepEqual(sb.db[table].map((r) => r.email), others, table);
  }
});

test('if part of a deletion fails, the login is kept so the user can retry', async (t) => {
  const { sb, call } = await setup(t);
  sb.addUser('sam', {});
  sb.failOn('car_requests');
  const r = await call('/api/account/delete', { method: 'POST', token: 'sam', body: { confirm: 'DELETE' } });
  assert.equal(r.status, 502);
  assert.equal(sb.deletedUsers.length, 0);
});

test('events are counted without cookies or IPs, unknown names are ignored, and the owner sees totals', async (t) => {
  const { sb, call } = await setup(t);
  for (const name of ['visit', 'visit', 'build_started', 'made_up']) {
    const r = await call('/api/events', { method: 'POST', from: '198.51.100.7', headers: { 'user-agent': 'test' }, body: { name, path: '/studio?x=1', ref: 'tiktok<script>' } });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('set-cookie'), null);
  }
  assert.equal(sb.db.site_events.length, 3);
  // what the server counts itself is not taken from a page
  for (const name of SERVER_EVENTS) assert.equal((await call('/api/events', { method: 'POST', body: { name } })).status, 204);
  assert.equal(sb.db.site_events.length, 3);
  assert.ok(SERVER_EVENTS.every((n) => EVENT_NAMES.includes(n)) && !SERVER_EVENTS.includes('build_shared'));
  assert.equal(sb.db.site_events[0].path, '/studio');
  assert.equal(sb.db.site_events[0].ref, 'tiktokscript');
  assert.equal(new Set(sb.db.site_events.map((e) => e.visitor)).size, 1);
  assert.ok(!JSON.stringify(sb.db.site_events).includes('198.51.100.7'));

  sb.db.scans.push({ status: 'uploaded' }, { status: 'sample_shown' }, { status: 'model_ready' });
  sb.addUser('owner', { email: 'owner@example.com' });
  assert.equal((await call('/api/stats')).status, 401);
  const s = await (await call('/api/stats', { token: 'owner' })).json();
  assert.equal(s.totals.visit, 2);
  assert.equal(s.totals.build_started, 1);
  assert.equal(s.tables.scansStarted, 3);
  assert.equal(s.tables.scansFinished, 2);
  assert.equal(s.daily.find((d) => d.name === 'visit').visitors, 1);
});

test('stats tell MOT reports, plate checks, quotes and repairs apart by the page they came from', async (t) => {
  const { sb, call } = await setup(t, { env: { OWNER_EMAILS: 'owner@example.com' } });
  sb.addUser('owner', { email: 'owner@example.com' });
  const empty = await (await call('/api/stats', { token: 'owner' })).json();
  assert.deepEqual(empty.tools, { plates: 0, motReports: 0, quotesChecked: 0, repairsViewed: 0 });
  for (const [name, path] of [['reg_looked_up', '/mot'], ['reg_looked_up', '/mot'], ['reg_looked_up', '/studio'], ['repair_viewed', '/mot'], ['repair_viewed', '/mot'], ['repair_viewed', '/mot'], ['repair_viewed', '/quote-check'], ['repair_viewed', '/repairs'], ['legal_checked', '/mod-check']])
    assert.equal((await call('/api/events', { method: 'POST', body: { name, path } })).status, 204);
  const s = await (await call('/api/stats', { token: 'owner' })).json();
  assert.deepEqual(s.tools, { plates: 2, motReports: 3, quotesChecked: 1, repairsViewed: 1 });
  const page = readFileSync(new URL('../public/stats.html', import.meta.url), 'utf8');
  assert.ok(!page.includes("'MOT checks opened'"), 'checks of a mod are not called MOT checks'); assert.match(page, /'Mods checked against the law', s\.totals\.legal_checked/);
});

test('status banner comes from env, browsers get HTML error pages and the landing page sits at /', async (t) => {
  const { call } = await setup(t, { env: { SITE_BANNER: 'Search is slow today.', SITE_BANNER_LEVEL: 'warn' } });
  assert.deepEqual(await (await call('/api/site-status')).json(), { banner: { message: 'Search is slow today.', level: 'warn' } });

  const page = await call('/no-such-page', { headers: { accept: 'text/html' } });
  assert.equal(page.status, 404);
  assert.match(await page.text(), /Page <span>not found/);
  const api = await call('/no-such-page');
  assert.equal(api.status, 404);
  assert.match(api.headers.get('content-type'), /json/);
  assert.equal((await call('/api/nope', { headers: { accept: 'text/html' } })).headers.get('content-type').includes('json'), true);

  const home = await (await call('/')).text();
  assert.match(home, /<h1>See a mod on your car before you buy it<\/h1>/); assert.match(home, /<form class="plate" id="plate" action="\/mot">/);
  assert.match(await (await call('/demo')).text(), /Product finder/);
  for (const p of ['/privacy', '/terms', '/credits', '/request-car', '/stats', '/login', '/loi', '/profile']) assert.equal((await call(p)).status, 200, p);

  const { call: quiet } = await setup(t);
  assert.deepEqual(await (await quiet('/api/site-status')).json(), { banner: null });
});

test('the rate limiter falls back to memory without Supabase and windows reset', async () => {
  let t = 0;
  const lim = createRateLimiter(null, { now: () => t });
  const r = [];
  for (let i = 0; i < 4; i++) r.push((await lim.hit('k', { limit: 3, windowSec: 60 })).ok);
  assert.deepEqual(r, [true, true, true, false]);
  t = 61000;
  assert.equal((await lim.hit('k', { limit: 3, windowSec: 60 })).ok, true);
  const a = clientId({ headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' } }), b = clientId({ headers: { 'x-forwarded-for': '1.2.3.4' } });
  assert.equal(a, b);
  assert.ok(!a.includes('1.2.3.4'));
});

test('validators match the database rules', () => {
  assert.deepEqual(loiRow({ ...letter(), price_gbp: '', price_period: 'nonsense' }).errors, {});
  assert.equal(loiRow({ ...letter(), price_gbp: '-3' }).errors.price_gbp, 'Enter an amount in pounds.');
  assert.equal(loiRow({ ...letter(), customer_type: 'hacker' }).errors.customer_type, 'Choose one.');
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell(null), '');
});
