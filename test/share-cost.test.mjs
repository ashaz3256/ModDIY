import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildTotal, cheapestOffer, costKey, pounds, readBuildCost, saveBuildCost } from '../public/build-cost.js';
import { readShare, shareParams, shareSummary, shareUrl } from '../public/share.js';
import { carTitle, modelsFor } from '../public/car-models.js';
import { COLOUR_HEX } from '../lib/scan/reg.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { EVENT_NAMES } from '../lib/site/routes.mjs';
import { createApp } from '../server.mjs';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('the cheapest offer: delivered total first, item price otherwise, never one that does not fit', () => {
  assert.equal(cheapestOffer([]), null);
  const best = cheapestOffer([
    { id: 'a', name: 'A', pricePence: 9000, deliveredPence: 9900, seller: 'Shop A' },
    { id: 'b', name: 'B', pricePence: 5000, fit: { status: 'incompatible' } },
    { id: 'c', name: 'C', pricePence: 9500 },
    { id: 'd', name: 'D', pricePence: null },
  ]);
  assert.deepEqual(best, { pence: 9500, delivered: false, id: 'c', name: 'C', seller: '' });
  assert.equal(cheapestOffer([{ pricePence: 0 }, { pricePence: -5 }]), null);
});

test('a build total adds the cheapest offer per mod and lists the mods still without a price', () => {
  const t = buildTotal([
    { mod: 'gloss black alloy wheels', status: 'ready', products: [{ id: 'w', pricePence: 40000, deliveredPence: 41000 }] },
    { mod: 'rear tint', status: 'ready', products: [{ id: 't', pricePence: 2299 }] },
    { mod: 'spoiler', status: 'error', products: [] },
    { mod: 'lowering springs', status: 'ready', products: [] },
  ]);
  assert.equal(t.totalPence, 43299);
  assert.deepEqual(t.priced.map((r) => r.mod), ['gloss black alloy wheels', 'rear tint']);
  assert.deepEqual(t.missing, ['spoiler', 'lowering springs']);
  assert.equal(t.complete, false);
  assert.equal(t.postageUnknown, true);
  assert.equal(buildTotal([]).totalPence, null);
  assert.equal(buildTotal([{ mod: 'x', status: 'ready', products: [{ deliveredPence: 100 }] }]).complete, true);
});

test('prices read as whole pounds in headlines (rounded up) and exact on lines', () => {
  assert.equal(pounds(64001), '£641');
  assert.equal(pounds(64000), '£640');
  assert.equal(pounds(123456700), '£1,234,567');
  assert.equal(pounds(1299, { exact: true }), '£12.99');
  assert.equal(pounds(null), '');
});

test('a build cost is found again for the same car and mods in any order, and expires after a week', () => {
  const s = memory(), t0 = 1_000_000;
  assert.equal(costKey(' Ford  Fiesta ', [{ mod: 'B' }, 'a', 'a']), 'ford fiesta|a;b');
  saveBuildCost(s, 'Ford Fiesta', [{ mod: 'rear tint' }, { mod: 'bronze alloy wheels' }], buildTotal([
    { mod: 'rear tint', status: 'ready', products: [{ pricePence: 2000 }] },
    { mod: 'bronze alloy wheels', status: 'error' },
  ]), t0);
  const v = readBuildCost(s, 'ford fiesta', ['bronze alloy wheels', 'rear tint'], t0 + 1000);
  assert.equal(v.totalPence, 2000);
  assert.equal(v.priced, 1);
  assert.equal(v.of, 2);
  assert.equal(readBuildCost(s, 'ford fiesta', ['rear tint'], t0), null);
  assert.equal(readBuildCost(s, 'ford fiesta', ['bronze alloy wheels', 'rear tint'], t0 + 8 * 86400000), null);
  saveBuildCost(s, 'x', [], { totalPence: null, priced: [], missing: [] });   // nothing priced: nothing kept
  assert.equal(readBuildCost(s, 'x', []), null);
});

const CATS = [
  { id: 'wheels', any: true, opts: [['wheels_bronze'], ['wheels_gloss_black']] },
  { id: 'stance', opts: [['lowered']] },
  { id: 'front', opts: [['bumper_r_style']] },
];

test('a share link carries the car, shape, paint, mods, custom colours and cost, and reads back the same', () => {
  const build = { car: 'Ford Fiesta ST', shape: 'hatchback', paint: '#B4B8BD', picks: { wheels: 'custom', stance: 'lowered', front: null }, custom: { wheels: '#C8141B' }, costPence: 64000 };
  const url = shareUrl('https://moddiy.vercel.app/', build);
  assert.match(url, /^https:\/\/moddiy\.vercel\.app\/b\?shared=1&/);
  const back = readShare(new URL(url).searchParams, CATS);
  assert.deepEqual(back, { car: 'Ford Fiesta ST', shape: 'hatchback', demo: null, paint: '#b4b8bd', picks: { stance: 'lowered', wheels: 'custom' }, custom: { wheels: '#c8141b' }, costPence: 64000 });
  // one of our 3D cars instead of a stand-in
  const demo = readShare(shareParams({ car: 'VW Golf', demo: 0, picks: { front: 'bumper_r_style' } }), CATS);
  assert.equal(demo.demo, 0);
  assert.equal(demo.shape, null);
  assert.equal(demo.paint, null);
});

test('a hand-edited share link can only pick real options and sane values', () => {
  const q = new URLSearchParams({ shared: '1', car: '<script>alert(1)</script>' + 'x'.repeat(80), generic: 'tank', demo: '99', paint: 'red', mods: 'lowered,rocket_boosters', custom: 'stance:ff0000,wheels:zzzzzz,nope:00ff00', cost: '99999999999' });
  const s = readShare(q, CATS);
  assert.ok(!/[<>]/.test(s.car));
  assert.ok(s.car.length <= 60);
  assert.equal(s.shape, null);
  assert.equal(s.demo, null);
  assert.equal(s.paint, null);
  assert.deepEqual(s.picks, { stance: 'lowered' });   // stance has no colour picker, so no custom colour either
  assert.equal(s.costPence, null);
  assert.equal(readShare(new URLSearchParams('car=x'), CATS), null);     // not a shared link
});

test('a share link never carries a number plate field', () => {
  const q = shareParams({ car: 'Ford Fiesta', reg: 'AB12CDE', plate: 'AB12CDE', picks: {} });
  assert.ok(!q.toString().includes('AB12'));
});

test('the preview text of a shared link', () => {
  const s = shareSummary(new URLSearchParams({ shared: '1', car: 'Ford Fiesta', mods: 'lowered,wheels_bronze', cost: '64000' }), CATS);
  assert.deepEqual(s, { title: 'My Ford Fiesta build on ModDIY', description: '2 mods · £640 in parts. Spin it in 3D, then build your own.' });
});

test('GET /b serves the studio with the shared build in its title and preview tags, escaped', async (t) => {
  const server = createApp(await readCatalogue(), { providers: { chat: async () => ({}) }, regLookup: null }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }));
  const base = 'http://127.0.0.1:' + server.address().port;
  const r = await fetch(base + '/b?shared=1&car=' + encodeURIComponent('Ford "Fiesta" & co') + '&mods=lowered&cost=64000');
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<title>My Ford &quot;Fiesta&quot; &amp; co build on ModDIY<\/title>/);
  assert.match(html, /og:description" content="1 mod · £640 in parts\./);
  assert.match(html, /id="shareBtn"/);
  const plain = await (await fetch(base + '/b')).text();     // no shared build: the studio as it is
  assert.match(plain, /<title>ModDIY Build Studio<\/title>/);
});

test('number plate answers get a model list for common makes, and a clean title', () => {
  assert.ok(modelsFor('Volkswagen').includes('Golf'));
  assert.ok(modelsFor('MERCEDES-BENZ').length > 3);
  assert.ok(modelsFor('Land Rover').length > 3);
  assert.deepEqual(modelsFor('Unknown Motors'), []);
  assert.equal(carTitle({ year: 2012, make: 'Volkswagen' }, ' Golf '), '2012 Volkswagen Golf');
  assert.equal(carTitle({ year: null, make: 'BMW' }, ''), 'BMW');
  assert.ok(Object.keys(COLOUR_HEX).length > 10);
});

test('the funnel event names are the same in the page script, the server and the database', async () => {
  const site = await readFile(new URL('../public/site.js', import.meta.url), 'utf8');
  const fromPage = JSON.parse(/var EVENTS = (\[[^\]]+\])/.exec(site)[1].replace(/'/g, '"'));
  assert.deepEqual(fromPage, EVENT_NAMES);
  for (const n of ['reg_looked_up', 'build_priced', 'build_shared', 'share_opened']) assert.ok(EVENT_NAMES.includes(n), n);
  const sql = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../supabase/migrations/2026-12-09-share-cost-events.sql', import.meta.url), 'utf8');
  const lists = [...sql.matchAll(/name in \(([^)]+)\)/g), ...migration.matchAll(/name in \(([^)]+)\)/g)].map((m) => m[1].split(',').map((s) => s.trim().replace(/'/g, '')));
  assert.equal(lists.length, 3);
  for (const l of lists) assert.deepEqual(l, EVENT_NAMES);
});

test('the finder shows the build total above the results, and says which mods still need a price', async () => {
  const { buildResultsView } = await import('../public/views.js');
  const groups = [
    { mod: 'rear tint', status: 'ready', products: [] },
    { mod: 'bronze alloy wheels', status: 'error', error: 'x', products: [] },
  ];
  assert.ok(!buildResultsView(groups, []).includes('YOUR BUILD COST'));     // nothing priced: no total
  const html = buildResultsView(groups, [], { totalPence: 64000, priced: [{ mod: 'rear tint', pence: 64000, delivered: true, seller: 'Shop <A>' }], missing: ['bronze alloy wheels'], postageUnknown: false });
  assert.match(html, /£640\.00<\/strong> to get this look/);
  assert.match(html, /Cheapest offer for 1 of 2 modifications/);
  assert.match(html, /Shop &lt;A&gt;/);
});
