// Price-drop alerts (lib/price-watch.mjs): watching a finder listing, the daily check, the email and unsubscribing.
// The finder runs on its saved fixture and the mailer is a stand-in: no network, no keys, no paid calls.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { alertEmail, cheapest, createMailer, isDrop, MAX_WATCHES, memoryWatchStore, runPriceCheck, searchKey } from '../lib/price-watch.mjs';
import { car, fixture, mod } from './finder-fixture.mjs';

const catalogue = await readCatalogue();

async function setup(t, env = { CRON_SECRET: 'cron-secret', SITE_URL: 'https://moddiy.test' }) {
  const watchStore = memoryWatchStore(), sent = [];
  const mailer = { configured: true, async send(m) { sent.push(m); return true; } };
  const server = createApp(catalogue, { ...fixture(), watchStore, mailer, env }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const call = async (path, { method = 'GET', body, headers = {} } = {}) => {
    const r = await fetch(origin + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: /json/.test(r.headers.get('content-type') || '') ? await r.json() : await r.text() };
  };
  const search = (await call('/api/search', { method: 'POST', body: { car, mod } })).data;
  return { call, watchStore, sent, search };
}

test('cheapest picks the lowest priced listing that is not known to misfit', () => {
  const r = { products: [
    { pricePence: 1000, fit: { status: 'incompatible' } },
    { pricePence: null, fit: { status: 'listed' } },
    { pricePence: 3000, fit: { status: 'conditional' } },
    { pricePence: 2500, fit: { status: 'unconfirmed' } },
    { pricePence: 4000, fit: { status: 'listed' } },
  ] };
  assert.equal(cheapest(r).pricePence, 3000);
  assert.equal(cheapest({ products: [] }), null);
});

test('a drop must be at least £1 and 5%', () => {
  assert.equal(isDrop(4000, 3800), true);
  assert.equal(isDrop(4000, 3850), false);
  assert.equal(isDrop(1000, 950), false, '5% of £10 is under £1');
  assert.equal(isDrop(1000, 900), true);
  assert.equal(isDrop(null, 900), false);
});

test('watching a listing from the finder, listing and removing it', async (t) => {
  const { call, search, watchStore } = await setup(t);
  const priced = search.products.find((p) => p.pricePence != null);
  const unpriced = search.products.find((p) => p.pricePence == null);
  assert.ok(priced && unpriced, 'the fixture has a priced and an unpriced listing');
  assert.equal((await call('/api/price-watches', { method: 'POST', body: { productId: unpriced.id } })).status, 422);
  assert.equal((await call('/api/price-watches', { method: 'POST', body: { productId: 'nope' } })).status, 400);
  const made = await call('/api/price-watches', { method: 'POST', body: { productId: priced.id } });
  assert.equal(made.status, 201);
  assert.equal(made.data.watch.startPence, priced.pricePence);
  assert.equal(made.data.emailOn, true);
  // the same part again is the same watch
  await call('/api/price-watches', { method: 'POST', body: { productId: priced.id } });
  const list = await call('/api/price-watches');
  assert.equal(list.data.watches.length, 1);
  assert.doesNotMatch(JSON.stringify(list.data), /unsubscribe|token/i);
  const row = [...watchStore.rows.values()][0];
  assert.equal(row.search_key, searchKey(car, mod));
  assert.equal((await call('/api/price-watches/' + row.id, { method: 'DELETE' })).status, 200);
  assert.equal((await call('/api/price-watches')).data.watches.length, 0);
});

test('the daily check needs the cron secret', async (t) => {
  const { call } = await setup(t);
  assert.equal((await call('/api/cron/price-check')).status, 401);
  assert.equal((await call('/api/cron/price-check', { headers: { authorization: 'Bearer wrong-secret' } })).status, 401);
  const ok = await call('/api/cron/price-check', { headers: { authorization: 'Bearer cron-secret' } });
  assert.equal(ok.status, 200);
});

test('without CRON_SECRET the check is off', async (t) => {
  const { call } = await setup(t, {});
  assert.equal((await call('/api/cron/price-check', { headers: { authorization: 'Bearer ' } })).status, 503);
});

test('a drop is emailed once, shown on the profile, and the link stops the alerts', async (t) => {
  const { call, search, watchStore, sent } = await setup(t);
  const priced = search.products.find((p) => p.pricePence != null);
  await call('/api/price-watches', { method: 'POST', body: { productId: priced.id } });
  const row = [...watchStore.rows.values()][0];
  const run = () => call('/api/cron/price-check', { headers: { authorization: 'Bearer cron-secret' } });

  // same price as when it was saved: nothing to say
  let r = await run();
  assert.deepEqual([r.data.checked, r.data.drops, sent.length], [1, 0, 0]);
  assert.ok(row.last_checked_at);

  // it was dearer when they saved it: now it has dropped
  row.last_pence = priced.pricePence + 1500;
  row.email = 'driver@example.com';   // local work has no login, so no email
  r = await run();
  assert.deepEqual([r.data.drops, r.data.emailed, sent.length], [1, 1, 1]);
  assert.equal(row.last_pence, priced.pricePence);
  assert.match(sent[0].subject, /Price drop/);
  assert.equal(sent[0].to, 'driver@example.com');
  assert.match(sent[0].text, /https:\/\/moddiy\.test\/api\/price-watches\/stop\?token=/);
  assert.equal(sent[0].unsubscribe, 'https://moddiy.test/api/price-watches/stop?token=' + row.unsubscribe_token);
  const drop = (await call('/api/price-watches')).data.watches[0].drop;
  assert.equal(drop.pence, priced.pricePence);

  // the next run does not repeat it
  r = await run();
  assert.equal(sent.length, 1);

  const stop = await call('/api/price-watches/stop?token=' + row.unsubscribe_token);
  assert.equal(stop.status, 200);
  assert.match(stop.data, /Alerts stopped/);
  assert.equal(row.active, false);
  assert.equal((await run()).data.watches, 0);
  assert.equal((await call('/api/price-watches/stop?token=00000000-0000-4000-8000-000000000000')).status, 404);
});

test('one run searches each car and mod once and stops at the search limit', async () => {
  const store = memoryWatchStore();
  for (const [i, m] of ['a', 'a', 'b', 'c', 'd'].entries()) await store.add('u' + i, 'u' + i + '@example.com', { product_id: String(i).padStart(32, '0'), car: 'Golf', mod: 'mod ' + m, search_key: searchKey('Golf', 'mod ' + m), url: 'https://x.test', start_pence: 5000, last_pence: 5000 });
  const searched = [];
  const finder = { async search(c, m) { searched.push(m); return { products: [{ pricePence: 4000, fit: { status: 'listed' }, url: 'https://shop.test/p', name: 'Part' }] }; } };
  const sent = [];
  const summary = await runPriceCheck({ store, finder, mailer: { async send(x) { sent.push(x); return true; } }, site: 'https://s.test', maxSearches: 3 });
  assert.deepEqual(searched, ['mod a', 'mod b', 'mod c']);
  assert.deepEqual([summary.searches, summary.checked, summary.drops, summary.emailed], [3, 4, 4, 4]);
  // the one not checked today goes first tomorrow
  assert.equal((await store.due(1))[0].mod, 'mod d');
});

test('a failed search is counted and skipped, the run carries on', async () => {
  const store = memoryWatchStore();
  await store.add('u', 'u@example.com', { product_id: 'a'.repeat(32), car: 'Golf', mod: 'x', search_key: 'golf|x', url: 'https://x.test', start_pence: 5000, last_pence: 5000 });
  await store.add('u', 'u@example.com', { product_id: 'b'.repeat(32), car: 'Golf', mod: 'y', search_key: 'golf|y', url: 'https://x.test', start_pence: 5000, last_pence: 5000 });
  const finder = { async search(c, m) { if (m === 'x') throw new Error('quota'); return { products: [] }; } };
  const s = await runPriceCheck({ store, finder, mailer: { send: async () => true }, site: 'https://s.test' });
  assert.deepEqual([s.searches, s.failed, s.checked], [2, 1, 1]);
});

test('watches are capped per person', async () => {
  const store = memoryWatchStore();
  for (let i = 0; i < MAX_WATCHES; i++) assert.ok(await store.add('u', 'e', { product_id: String(i).padStart(32, '0') }));
  assert.equal(await store.add('u', 'e', { product_id: 'f'.repeat(32) }), null);
});

test('the email says where the price came from and how to stop it; mailer stays off without keys', async () => {
  const mail = alertEmail({ mod: 'gloss black mirror caps', car: 'MINI', last_pence: 4000, unsubscribe_token: 't' }, { pricePence: 3500, name: '<b>Caps</b>', url: 'https://shop.test/x', seller: 'Shop' }, 'https://s.test');
  assert.match(mail.subject, /£35\.00/);
  assert.match(mail.html, /&lt;b&gt;Caps/);
  assert.match(mail.text, /can be wrong or out of date/);
  assert.equal(createMailer({ env: {} }).configured, false);
  assert.equal(await createMailer({ env: {} }).send({ to: 'x@y.z' }), false);
  const calls = [];
  const m = createMailer({ env: { RESEND_API_KEY: 'k', ALERT_FROM_EMAIL: 'ModDIY <a@b.c>' }, fetchImpl: async (url, init) => { calls.push([url, JSON.parse(init.body)]); return { ok: true }; } });
  assert.equal(await m.send({ to: 'x@y.z', ...mail }), true);
  assert.equal(calls[0][0], 'https://api.resend.com/emails');
  assert.deepEqual(calls[0][1].to, ['x@y.z']);
  assert.equal(calls[0][1].headers['List-Unsubscribe'], '<https://s.test/api/price-watches/stop?token=t>');
});
