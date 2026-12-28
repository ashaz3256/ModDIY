// Mod fitters and leads (docs/FITTERS.md): sign-up, matching a studio request to local shops, shop emails only with a
// verified sender, the owner's view and manual billing marks. Mocked Supabase and a stub mailer: no network, no cost.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createSiteApi, EVENT_NAMES } from '../lib/site/routes.mjs';
import { cleanAreas, fitterRow, leadEmail, matchFitters, outward, tradeFor, tradesFor, TRADES, TRADE_KEYS } from '../lib/site/fitters.mjs';
import { createNotifier } from '../lib/site/notify.mjs';
import { webLink } from '../lib/site/validate.mjs';
import { fixture } from './finder-fixture.mjs';
import { startSupabaseMock, ANON, SERVICE } from './supabase-mock.mjs';

const catalogue = await readCatalogue();
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

async function setup(t, { shops = false } = {}) {
  const sb = await startSupabaseMock();
  const sent = [];
  const notifier = { configured: true, shopsConfigured: shops, send: async (m) => { sent.push(m); return true; } };
  const site = createSiteApi({ env: { SUPABASE_URL: sb.url, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, OWNER_EMAILS: 'owner@example.com' }, notifier });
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
const shop = (over = {}) => ({ id: 'f-' + Math.random().toString(36).slice(2), created_at: '2026-12-01T00:00:00Z', business_name: 'Shop', contact_name: 'Jo Fitter', email: 'jo@shop.example', status: 'active', areas: ['M'], trades: ['wrap'], ...over });
const signup = (over = {}) => ({
  business_name: 'Northern Wraps', contact_name: 'Alex Fitter', email: 'Alex@NorthernWraps.example', phone: '0161 000 0000',
  link: '@northernwraps', postcode: 'm12 4ab', areas: ['SK', 'm14', 'junk area', '12'], trades: ['wrap', 'tint', 'nonsense'],
  notes: 'Mobile tint too', agreed: true, elapsed: 8000, ...over,
});
const request = (over = {}) => ({
  name: 'Sam Driver', email: 'sam@example.com', phone: '07700 900000', postcode: 'M14 5RT', car: 'Ford Fiesta 2017',
  mods: [{ key: 'lowered', label: 'Stance: Lowered' }, { key: 'wrap_red', label: 'Wrap: Gloss red' }],
  timing: 'month', contact_ok: true, share_ok: true, source: 'tiktok', elapsed: 8000, ...over,
});

test('every studio category needs a trade a shop can sign up for; repairs need none', () => {
  for (const c of JSON.parse(read('data/mods-catalogue.json')).categories) {
    for (const o of c.options) assert.ok(TRADE_KEYS.includes(tradeFor(o.key)), o.key);
    assert.ok(tradeFor(c.id + '_custom'), c.id + '_custom');
  }
  assert.equal(tradeFor('lowered'), 'suspension');
  assert.equal(tradeFor('wrap_red'), 'wrap');
  assert.equal(tradeFor('tint_rear'), 'tint');
  assert.equal(tradeFor('repair_brake_pads'), null);
  assert.equal(tradeFor('made_up'), null);
  assert.deepEqual(tradesFor([{ key: 'wrap_red' }, { key: 'wrap_white' }, { key: 'calipers_red' }]), ['wrap', 'wheels']);
  // the sign-up page offers exactly these trades, with the same labels
  const page = read('public/fitters.html');
  const offered = [...page.matchAll(/name="trades" value="(\w+)"> ([^<]+)</g)].map((m) => [m[1], m[2].trim()]);
  assert.deepEqual(offered, Object.entries(TRADES).map(([k, v]) => [k, v.label]));
});

test('the sign-up check keeps clean areas and trades and always covers the shop\'s own area', () => {
  const { row, errors } = fitterRow(signup());
  assert.deepEqual(errors, {});
  assert.equal(row.postcode, 'M12 4AB');
  assert.equal(row.email, 'alex@northernwraps.example');
  assert.deepEqual(row.areas, ['M', 'SK', 'M14']);
  assert.deepEqual(row.trades, ['wrap', 'tint']);
  const bad = fitterRow({ business_name: 'x', email: 'no', postcode: '123', trades: [], link: 'not a link at all', agreed: false }).errors;
  assert.deepEqual(Object.keys(bad).sort(), ['agreed', 'business_name', 'contact_name', 'email', 'link', 'postcode', 'trades']);
  assert.deepEqual(cleanAreas('M, sk4;  ec1a OLD123 bad!'), ['M', 'SK4', 'EC1A']);
  assert.deepEqual(outward('m145rt'), { area: 'M', district: 'M14' });
  assert.ok(!fitterRow(signup({ link: 'https://northernwraps.example' })).errors.link);
});

test('matching picks up to three active local shops that fit the build, spreading leads', () => {
  const q = request();
  const fs = [
    shop({ business_name: 'Paused', status: 'paused', trades: ['wrap', 'suspension'] }),
    shop({ business_name: 'Pending', status: 'pending' }),
    shop({ business_name: 'Leeds', areas: ['LS'], trades: ['wrap', 'suspension'] }),
    shop({ business_name: 'Tint only', trades: ['tint'] }),
    shop({ id: 'busy', business_name: 'Busy wrap', trades: ['wrap'] }),
    shop({ id: 'quiet', business_name: 'Quiet wrap', trades: ['wrap'] }),
    shop({ business_name: 'District coilovers', areas: ['M14'], trades: ['suspension'] }),
    shop({ business_name: 'Both', areas: ['M'], trades: ['wrap', 'suspension'] }),
  ];
  const picks = matchFitters(q, fs, { leadCounts: { busy: 5 } });
  assert.deepEqual(picks.map((p) => p.fitter.business_name), ['Both', 'District coilovers', 'Quiet wrap']);
  assert.deepEqual(picks[0].trades, ['suspension', 'wrap']);
  assert.deepEqual(matchFitters(request({ mods: [{ key: 'repair_pads', label: 'Repair: pads' }] }), fs), []);
  assert.deepEqual(matchFitters(request({ postcode: 'nonsense' }), fs), []);
});

test('the lead email gives the shop the build and how to reach the driver, and promises no price', () => {
  const m = leadEmail({ ...request(), postcode: 'M14 5RT', notes: 'Have the springs' }, shop({ business_name: 'Both' }), ['wrap']);
  assert.deepEqual(m.to, ['jo@shop.example']);
  assert.equal(m.replyTo, 'sam@example.com');
  assert.match(m.subject, /Ford Fiesta 2017, M14$/);
  assert.match(m.text, /- Wrap: Gloss red/);
  assert.doesNotMatch(m.text, /Stance/, 'only the mods this shop fits');
  assert.match(m.text, /Phone: 07700 900000/);
  assert.doesNotMatch(m.text, /£|quote|price/i);
});

test('a shop signs up as pending, the owner is told, and it is counted', async (t) => {
  const { sb, call, sent } = await setup(t);
  const bad = await call('/api/fitters', { method: 'POST', body: signup({ trades: [] }) });
  assert.equal(bad.status, 422);
  assert.ok((await bad.json()).fields.trades);
  assert.equal((await call('/api/fitters', { method: 'POST', body: signup({ website: 'x' }) })).status, 200);
  assert.equal(sb.db.fitters.length, 0);
  assert.equal((await call('/api/fitters', { method: 'POST', body: signup() })).status, 201);
  const row = sb.db.fitters[0];
  assert.equal(row.status, undefined, 'status is left to the database default (pending)');
  assert.deepEqual(row.trades, ['wrap', 'tint']);
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /Northern Wraps/);
  assert.equal(sent[0].to, undefined, 'goes to the owner');
  assert.ok(sb.db.site_events.some((e) => e.name === 'fitter_signed_up'));
});

test('a studio request becomes leads for matching shops; held for the owner while shop emails are off', async (t) => {
  const { sb, call, sent } = await setup(t);
  sb.db.fitters.push(shop({ id: 'a', business_name: 'Both', trades: ['wrap', 'suspension'] }), shop({ id: 'b', business_name: 'Leeds', areas: ['LS'] }));
  const r = await call('/api/quotes', { method: 'POST', body: request() });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).matched, 1);
  assert.equal(sb.db.fitter_leads.length, 1);
  const lead = sb.db.fitter_leads[0];
  assert.equal(lead.fitter_id, 'a');
  assert.equal(lead.quote_id, sb.db.quote_requests[0].id);
  assert.deepEqual(lead.trades, ['suspension', 'wrap']);
  assert.equal(lead.sent_via, null);
  assert.equal(sent.length, 1, 'only the owner is emailed');
  assert.match(sent[0].text, /Passed to: Both/);
  assert.ok(sb.db.site_events.some((e) => e.name === 'lead_matched'));

  // no tick to share, or a repairs request: nothing is passed on
  for (const body of [request({ share_ok: false, email: 'b@example.com' }), request({ source: 'repairs', email: 'c@example.com' })]) {
    const x = await call('/api/quotes', { method: 'POST', body });
    assert.equal((await x.json()).matched, 0);
  }
  assert.equal(sb.db.fitter_leads.length, 1);
  assert.equal(sb.db.quote_requests[1].share_ok, false);
});

test('with a verified sender, each matched shop is emailed the lead', async (t) => {
  const { sb, call, sent } = await setup(t, { shops: true });
  sb.db.fitters.push(shop({ id: 'a', business_name: 'Both', email: 'both@shop.example', trades: ['wrap', 'suspension'] }));
  assert.equal((await call('/api/quotes', { method: 'POST', body: request() })).status, 201);
  const toShop = sent.find((m) => m.to?.includes('both@shop.example'));
  assert.ok(toShop);
  assert.equal(toShop.replyTo, 'sam@example.com');
  assert.equal(sb.db.fitter_leads[0].sent_via, 'email');
  assert.ok(sb.db.fitter_leads[0].sent_at);
});

test('a broken fitters table never loses the driver\'s request', async (t) => {
  const { sb, call } = await setup(t);
  sb.failOn('fitters');
  const r = await call('/api/quotes', { method: 'POST', body: request() });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).matched, 0);
  assert.equal(sb.db.quote_requests.length, 1);
});

test('only the owner sees fitters and leads, switches shops on and marks leads sent or billed', async (t) => {
  const { sb, call } = await setup(t);
  const fid = '11111111-2222-3333-4444-555555555555', lid = '66666666-2222-3333-4444-555555555555';
  sb.db.fitters.push(shop({ id: fid, status: 'pending' }));
  sb.db.fitter_leads.push({ id: lid, fitter_id: fid, quote_id: 'q', created_at: '2026-12-14T00:00:00Z', sent_via: null, sent_at: null, billed_at: null });
  sb.addUser('owner', { email: 'owner@example.com' });
  sb.addUser('stranger', {});
  assert.equal((await call('/api/fitters')).status, 401);
  assert.equal((await call('/api/fitters', { token: 'stranger' })).status, 403);
  const list = await (await call('/api/fitters', { token: 'owner' })).json();
  assert.equal(list.fitters.length, 1);
  assert.equal(list.leads.length, 1);
  assert.deepEqual(list.statuses, ['pending', 'active', 'paused']);
  assert.equal(list.emailsOn, false);
  assert.equal((await call('/api/fitters/' + fid, { method: 'PATCH', token: 'stranger', body: { status: 'active' } })).status, 403);
  assert.equal((await call('/api/fitters/' + fid, { method: 'PATCH', token: 'owner', body: { status: 'vip' } })).status, 400);
  assert.equal((await call('/api/fitters/' + fid, { method: 'PATCH', token: 'owner', body: { status: 'active' } })).status, 200);
  assert.equal(sb.db.fitters[0].status, 'active');
  assert.equal((await call('/api/fitter-leads/' + lid, { method: 'PATCH', token: 'owner', body: { sent: true, billed: true } })).status, 200);
  assert.equal(sb.db.fitter_leads[0].sent_via, 'manual');
  assert.ok(sb.db.fitter_leads[0].billed_at);
  assert.equal((await call('/api/fitter-leads/' + lid, { method: 'PATCH', token: 'owner', body: { billed: false } })).status, 200);
  assert.equal(sb.db.fitter_leads[0].billed_at, null);
  assert.equal((await call('/api/fitter-leads/' + lid, { method: 'PATCH', token: 'owner', body: {} })).status, 400);
});

test('the notifier only emails shops with a verified sender, and sends to the address given', async () => {
  assert.equal(createNotifier({ RESEND_API_KEY: 'k', OWNER_EMAILS: 'o@example.com' }).shopsConfigured, false);
  const calls = [];
  const n = createNotifier({ RESEND_API_KEY: 'k', OWNER_EMAILS: 'o@example.com', NOTIFY_FROM: 'ModDIY <hi@moddiy.example>' }, async (url, init) => { calls.push(JSON.parse(init.body)); return { ok: true }; });
  assert.equal(n.shopsConfigured, true);
  await n.send({ to: ['shop@example.com'], subject: 's', text: 't' });
  assert.deepEqual(calls[0].to, ['shop@example.com']);
});

test('the fitters migration is safe to run twice, and schema.sql has the same tables and event names', () => {
  const code = (s) => s.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  const sql = code(read('supabase/migrations/2026-12-14-mod-fitters.sql'));
  const schema = code(read('supabase/schema.sql'));
  for (const m of sql.matchAll(/create table ([^\n(]+)/gi)) assert.match(m[1], /^if not exists /i, m[0]);
  for (const m of sql.matchAll(/create index ([^\n]+)/gi)) assert.match(m[1], /^if not exists /i, m[0]);
  assert.match(sql, /add column if not exists share_ok/);
  assert.doesNotMatch(sql, /\bdrop (table|function)\b/i);
  assert.match(sql, /^begin;$/m); assert.match(sql, /^commit;$/m);
  for (const s of [sql, schema]) {
    for (const name of ['fitters', 'fitter_leads']) {
      assert.match(s, new RegExp('create table if not exists public\\.' + name + ' '));
      assert.match(s, new RegExp('alter table public\\.' + name + ' enable row level security'));
    }
    assert.match(s, /status in \('pending', 'active', 'paused'\)/);
    assert.match(s, new RegExp("trades <@ array\\[" + TRADE_KEYS.map((k) => "'" + k + "'").join(',') + '\\]'));
  }
  assert.doesNotMatch(read('supabase/schema.sql'), /^(<{7}|={7}|>{7})/m, 'no merge conflict markers');
  // every migration that lists event names lists all of them
  for (const f of ['2026-12-09-funnel-events', '2026-12-09-quote-requests', '2026-12-09-share-cost-events', '2026-12-09-community-price-alerts', '2026-12-14-mod-fitters']) {
    const lists = [...code(read('supabase/migrations/' + f + '.sql')).matchAll(/name in \(([^)]+)\)/g)].map((m) => m[1].replace(/'/g, '').split(','));
    assert.ok(lists.length, f);
    for (const l of lists) assert.deepEqual(l, EVENT_NAMES, f);
  }
  assert.ok(EVENT_NAMES.includes('fitter_signed_up') && EVENT_NAMES.includes('lead_matched'));
});

test('the studio asks to share with fitters, and /fitters is served', () => {
  const studio = read('public/studio.html');
  assert.match(studio, /Get this fitted near me/);
  assert.match(studio, /share_ok: \$\('qOk'\)\.checked/);
  assert.match(studio, /pass my name, email, phone, car, mods and postcode to up to 3 local fitters/);
  assert.match(read('server.mjs'), /'\/fitters': '\/fitters\.html'/);
  assert.match(read('public/privacy.html'), /Fitting shops that sign up/);
});

test('a website typed without https:// is kept as a website, and an Instagram name as a name', () => {
  assert.deepEqual(['www.north.co.uk', 'facebook.com/north', 'north-wraps.co.uk', '@north', 'north.wraps', 'https://north.com', ''].map(webLink),
    ['https://www.north.co.uk', 'https://facebook.com/north', 'https://north-wraps.co.uk', '@north', 'north.wraps', 'https://north.com', '']);
});
