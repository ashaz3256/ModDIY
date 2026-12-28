// Public shop pages for mod fitters (docs/SHOP_PAGES.md): what the public sees, the shop's own editor, driver reviews
// and their abuse protection, and the owner's moderation. Mocked Supabase: no network, no cost.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createSiteApi } from '../lib/site/routes.mjs';
import { buildRow, filterShops, profilePatch, publicShop, ratingOf, reviewRow, slugFor, MAX_BUILDS } from '../lib/site/shops.mjs';
import { fixture } from './finder-fixture.mjs';
import { startSupabaseMock, ANON, SERVICE } from './supabase-mock.mjs';

const catalogue = await readCatalogue();
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// a tiny real JPEG header is enough for the checks: FF D8 FF E0
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]).toString('base64');

async function setup(t) {
  const sb = await startSupabaseMock();
  const site = createSiteApi({ env: { SUPABASE_URL: sb.url, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, OWNER_EMAILS: 'owner@example.com' }, notifier: { configured: true, shopsConfigured: false, send: async () => true } });
  const server = createApp(catalogue, { ...fixture(), site }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((r) => { server.close(r); server.closeAllConnections(); }); await sb.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let n = 1;
  const call = (path, { method = 'GET', body, token, ip, accept } = {}) => fetch(origin + path, {
    method,
    headers: { 'x-forwarded-for': ip || '10.3.0.' + n++, ...(accept ? { accept } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { sb, call };
}
const shop = (over = {}) => ({
  id: randomUUID(), created_at: '2026-11-01T00:00:00Z', slug: 'northern-wraps-ab12', business_name: 'Northern Wraps', contact_name: 'Jo Fitter',
  email: 'jo@northernwraps.example', phone: '0161 000 0000', link: '@northernwraps', postcode: 'M12 4AB', areas: ['M', 'SK4'],
  trades: ['wrap', 'tint'], notes: 'private note', owner_note: 'owner only', status: 'active', listed: true, show_phone: false, prices: {}, about: 'Wraps since 2015.', ...over,
});
const review = (over = {}) => ({ rating: 5, body: 'Full satin black wrap, booked in a week, clean edges.', car: 'Ford Fiesta ST', reviewer_name: 'Sam', elapsed: 9000, ...over });

test('slugs, the shop\'s own edits, and review checks', () => {
  assert.equal(slugFor('Northern Wraps & Tint Ltd.', 'ab12'), 'northern-wraps-tint-ltd-ab12');
  assert.equal(slugFor('!!!', 'ab12'), 'shop-ab12');
  assert.match(slugFor('X'), /^x-[0-9a-f]{4}$/);

  const f = shop();
  const { patch, errors } = profilePatch({ about: ' Call 0161 000 0000 or jo@northernwraps.example ', prices: { wrap: { from: '900', note: 'hatchbacks' }, tint: { from: '', note: '' }, tuning: { from: 300 } }, show_phone: true }, f);
  assert.deepEqual(errors, {});
  assert.equal(patch.about, 'Call 0161 000 0000 or jo@northernwraps.example');   // a shop may show its own contact
  assert.deepEqual(patch.prices, { wrap: { from: 900, note: 'hatchbacks' } });   // empty tint dropped, tuning not one of its trades
  assert.equal(patch.show_phone, true);
  assert.ok(profilePatch({ about: 'Just did AB12 CDE in satin red' }, f).errors.about);
  assert.ok(profilePatch({ prices: { wrap: { from: 'lots' } } }, f).errors.price_wrap);
  assert.ok(profilePatch({ link: 'javascript:alert(1)' }, f).errors.link);

  assert.deepEqual(reviewRow(review()).errors, {});
  const bad = reviewRow({ rating: 6, body: 'meh' }).errors;
  assert.deepEqual(Object.keys(bad).sort(), ['body', 'rating']);
  assert.ok(reviewRow(review({ body: 'Great job, text me on 07700 900123 any time.' })).errors.body);
  assert.ok(reviewRow(review({ car: 'Golf AB12 CDE' })).errors.car);
  assert.ok(reviewRow(review({ body: 'Brilliant, see https://spam.example for cheap wraps' })).errors.body);

  assert.ok(buildRow({ title: 'Wrap', image: 'data:image/png;base64,AAAA', confirm: true }, f).errors.image);
  assert.ok(buildRow({ title: 'Wrap', image: JPEG }, f).errors.confirm);
  assert.deepEqual(buildRow({ title: 'Satin black wrap', image: JPEG, confirm: true, trades: ['wrap', 'nope'] }, f).errors, {});

  assert.deepEqual(ratingOf([{ rating: 5 }, { rating: 4 }, { rating: 1, hidden: true }]), { count: 2, average: 4.5 });
  assert.deepEqual(ratingOf([]), { count: 0, average: null });
});

test('the public view never shows the contact name, email, full postcode or notes; the phone only when chosen', () => {
  const p = publicShop(shop());
  const s = JSON.stringify(p);
  for (const secret of ['Jo Fitter', 'jo@northernwraps.example', 'M12 4AB', 'private note', 'owner only', '0161']) assert.ok(!s.includes(secret), secret);
  assert.equal(p.district, 'M12');
  assert.deepEqual(p.link, { url: 'https://instagram.com/northernwraps', label: '@northernwraps' });
  assert.equal(publicShop(shop({ show_phone: true })).phone, '0161 000 0000');
});

test('search by trade and by postcode area, district or full postcode', () => {
  const list = [shop({ slug: 'a', areas: ['M'], trades: ['wrap'] }), shop({ slug: 'b', areas: ['SK4'], trades: ['tint'] }), shop({ slug: 'c', areas: ['OL'], trades: ['wrap', 'tint'] })];
  const slugs = (o) => filterShops(list, o).map((s) => s.slug);
  assert.deepEqual(slugs({}), ['a', 'b', 'c']);
  assert.deepEqual(slugs({ trade: 'tint' }), ['b', 'c']);
  assert.deepEqual(slugs({ near: 'm14' }), ['a']);
  assert.deepEqual(slugs({ near: 'SK4 2AB' }), ['b']);
  assert.deepEqual(slugs({ near: 'SK' }), []);       // a whole area only matches shops covering all of it
  assert.deepEqual(slugs({ near: 'OL1 1AA', trade: 'wrap' }), ['c']);
  assert.deepEqual(slugs({ near: '!!' }), []);
});

test('only active, listed shops have a page; the page carries the shop\'s name; the list hides private fields', async (t) => {
  const { sb, call } = await setup(t);
  sb.db.fitters.push(shop(), shop({ slug: 'pending-shop-1111', business_name: 'Pending', status: 'pending' }), shop({ slug: 'hidden-shop-2222', business_name: 'Hidden', listed: false }));
  const r = await call('/api/shops/northern-wraps-ab12');
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.shop.name, 'Northern Wraps');
  assert.ok(!JSON.stringify(j).includes('jo@northernwraps.example'));
  for (const slug of ['pending-shop-1111', 'hidden-shop-2222', 'nope', 'BAD_SLUG']) assert.equal((await call('/api/shops/' + slug)).status, 404, slug);

  const list = await (await call('/api/shops')).json();
  assert.deepEqual(list.shops.map((s) => s.name), ['Northern Wraps']);
  assert.ok(!('phone' in list.shops[0]) && !JSON.stringify(list).includes('jo@'));
  assert.equal((await (await call('/api/shops?near=OL1')).json()).shops.length, 0);

  const page = await call('/shops/northern-wraps-ab12', { accept: 'text/html' });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<title>Northern Wraps · [^<]*M12[^<]*<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/moddiy\.co\.uk\/shops\/northern-wraps-ab12">/);
  assert.equal((await call('/shops/pending-shop-1111', { accept: 'text/html' })).status, 404);
  // the page file is deployed with the server function on Vercel
  assert.match(read('vercel.json'), /public\/shop\.html/);
});

test('a new sign-up gets a page address', async (t) => {
  const { sb, call } = await setup(t);
  const r = await call('/api/fitters', { method: 'POST', body: { business_name: 'Tint Kings', contact_name: 'Al', email: 'al@tk.example', postcode: 'M1 1AE', trades: ['tint'], agreed: true, elapsed: 9000 } });
  assert.equal(r.status, 201);
  assert.match(sb.db.fitters[0].slug, /^tint-kings-[0-9a-f]{4}$/);
});

test('reviews: signed-in drivers only, not the shop itself, one each, verified when ModDIY passed the job', async (t) => {
  const { sb, call } = await setup(t);
  const f = shop(); sb.db.fitters.push(f);
  sb.addUser('sam', { email: 'sam@example.com' });
  sb.addUser('new', { email: 'new@example.com', email_confirmed_at: null });
  sb.addUser('jo', { email: 'jo@northernwraps.example' });
  const url = '/api/shops/' + f.slug + '/reviews';
  assert.equal((await call(url, { method: 'POST', body: review() })).status, 401);
  assert.equal((await call(url, { method: 'POST', body: review(), token: 'new' })).status, 403);
  assert.equal((await call(url, { method: 'POST', body: review(), token: 'jo' })).status, 403);
  // bots: hidden field or sent too fast are answered "ok" and nothing is kept
  assert.equal((await call(url, { method: 'POST', body: review({ website: 'x' }), token: 'sam' })).status, 200);
  assert.equal((await call(url, { method: 'POST', body: review({ elapsed: 800 }), token: 'sam' })).status, 200);
  assert.equal(sb.db.fitter_reviews.length, 0);
  const bad = await call(url, { method: 'POST', body: review({ body: 'Did AB12 CDE beautifully, really pleased' }), token: 'sam' });
  assert.equal(bad.status, 422);
  assert.ok((await bad.json()).fields.body);

  let r = await call(url, { method: 'POST', body: review(), token: 'sam' });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).verified, false);
  assert.equal(sb.db.fitter_reviews[0].user_id, 'u-sam');

  // ModDIY passed one of Sam's requests to this shop: writing again replaces the review and marks it verified
  sb.db.quote_requests.push({ id: 'q1', email: 'sam@example.com' });
  sb.db.fitter_leads.push({ id: 'l1', quote_id: 'q1', fitter_id: f.id });
  r = await call(url, { method: 'POST', body: review({ rating: 4, body: 'Updated: tint was also spot on, would use again.' }), token: 'sam' });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, verified: true, replaced: true });
  assert.equal(sb.db.fitter_reviews.length, 1);
  assert.equal(sb.db.fitter_reviews[0].rating, 4);

  const pub = await (await call('/api/shops/' + f.slug)).json();
  assert.deepEqual(pub.shop.rating, { count: 1, average: 4 });
  assert.equal(pub.reviews[0].name, 'Sam');
  assert.equal(pub.reviews[0].verified, true);
  assert.ok(!JSON.stringify(pub).includes('u-sam') && !JSON.stringify(pub).includes('sam@example.com'));

  // five a day per account
  for (let i = 0; i < 3; i++) assert.equal((await call(url, { method: 'POST', body: review(), token: 'sam' })).status, 200);
  assert.equal((await call(url, { method: 'POST', body: review(), token: 'sam' })).status, 429);
});

test('three reports from different connections hide a review; the owner can show it again for good', async (t) => {
  const { sb, call } = await setup(t);
  const f = shop(); sb.db.fitters.push(f);
  const id = randomUUID();
  sb.db.fitter_reviews.push({ id, fitter_id: f.id, user_id: 'u-x', rating: 1, body: 'Terrible, never again, they ruined my car.', reports: 0, hidden: false, hidden_by: null, created_at: '2026-12-10T00:00:00Z' });
  const report = (ip) => call('/api/shop-reviews/' + id + '/report', { method: 'POST', ip });
  await report('1.1.1.1'); await report('1.1.1.1'); await report('2.2.2.2');
  assert.equal(sb.db.fitter_reviews[0].reports, 2);     // the same connection counts once
  assert.equal(sb.db.fitter_reviews[0].hidden, false);
  await report('3.3.3.3');
  assert.equal(sb.db.fitter_reviews[0].hidden, true);
  assert.equal(sb.db.fitter_reviews[0].hidden_by, 'reports');
  assert.equal((await (await call('/api/shops/' + f.slug)).json()).reviews.length, 0);

  sb.addUser('owner', { email: 'owner@example.com' });
  sb.addUser('sam', {});
  assert.equal((await call('/api/shop-reviews', { token: 'sam' })).status, 403);
  const list = await (await call('/api/shop-reviews', { token: 'owner' })).json();
  assert.equal(list.reviews[0].hidden_by, 'reports');
  assert.equal(list.reviews[0].shop, 'Northern Wraps');
  assert.equal((await call('/api/shop-reviews/' + id, { method: 'PATCH', body: { hidden: false }, token: 'sam' })).status, 403);
  assert.equal((await call('/api/shop-reviews/' + id, { method: 'PATCH', body: { hidden: false }, token: 'owner' })).status, 200);
  assert.equal(sb.db.fitter_reviews[0].hidden_by, 'cleared');
  for (const ip of ['4.4.4.4', '5.5.5.5', '6.6.6.6']) await report(ip);
  assert.equal(sb.db.fitter_reviews[0].hidden, false);   // cleared by the owner: more reports don't hide it again
  assert.equal((await call('/api/shop-reviews/' + id, { method: 'PATCH', body: { hidden: true }, token: 'owner' })).status, 200);
  assert.equal(sb.db.fitter_reviews[0].hidden_by, 'owner');
});

test('a shop edits its own page after logging in with its sign-up email', async (t) => {
  const { sb, call } = await setup(t);
  const f = shop(); sb.db.fitters.push(f, shop({ id: randomUUID(), slug: 'other-1111', email: 'other@shop.example' }));
  sb.addUser('jo', { email: 'Jo@NorthernWraps.example' });
  sb.addUser('stranger', {});
  assert.equal((await call('/api/my-shop')).status, 401);
  assert.equal((await call('/api/my-shop', { token: 'stranger' })).status, 404);

  let me = await (await call('/api/my-shop', { token: 'jo' })).json();
  assert.equal(me.shop.name, 'Northern Wraps');
  assert.equal(me.shop.live, true);
  assert.deepEqual(Object.keys(me.trades), ['wrap', 'tint']);

  const bad = await call('/api/my-shop', { method: 'PATCH', token: 'jo', body: { prices: { wrap: { from: 'lots' } } } });
  assert.equal(bad.status, 422);
  assert.equal((await call('/api/my-shop', { method: 'PATCH', token: 'jo', body: { about: 'Specialists in satin wraps.', prices: { wrap: { from: 950 } }, show_phone: true } })).status, 200);
  assert.equal(f.about, 'Specialists in satin wraps.');
  assert.equal(sb.db.fitters[1].about, 'Wraps since 2015.');   // the other shop is untouched
  const pub = await (await call('/api/shops/' + f.slug)).json();
  assert.equal(pub.shop.trades.find((x) => x.key === 'wrap').from, 950);
  assert.equal(pub.shop.phone, '0161 000 0000');

  // finished builds: add, see in public with the photo served as a JPEG, delete
  assert.equal((await call('/api/my-shop/builds', { method: 'POST', token: 'jo', body: { title: 'Satin black wrap', image: JPEG } })).status, 422);
  assert.equal((await call('/api/my-shop/builds', { method: 'POST', token: 'jo', body: { title: 'Satin black wrap', car: 'VW Golf', image: JPEG, confirm: true, trades: ['wrap'] } })).status, 201);
  const bid = randomUUID(); Object.assign(sb.db.fitter_builds[0], { id: bid, hidden: false });   // the database fills these in
  const pb = (await (await call('/api/shops/' + f.slug)).json()).builds;
  assert.deepEqual(pb.map((b) => b.title), ['Satin black wrap']);
  const img = await call(pb[0].image);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.equal((await img.arrayBuffer()).byteLength, 12);
  for (let i = 1; i < MAX_BUILDS; i++) sb.db.fitter_builds.push({ id: randomUUID(), fitter_id: f.id, title: 'x', image: JPEG, hidden: false });
  assert.equal((await call('/api/my-shop/builds', { method: 'POST', token: 'jo', body: { title: 'One more', image: JPEG, confirm: true } })).status, 409);
  assert.equal((await call('/api/my-shop/builds/' + bid, { method: 'DELETE', token: 'stranger' })).status, 404);
  assert.equal((await call('/api/my-shop/builds/' + bid, { method: 'DELETE', token: 'jo' })).status, 200);
  assert.ok(!sb.db.fitter_builds.some((b) => b.id === bid));

  // one public reply per review; only to its own reviews
  const rid = randomUUID(), other = randomUUID();
  sb.db.fitter_reviews.push({ id: rid, fitter_id: f.id, user_id: 'u-a', rating: 5, body: 'Great work on my wrap, thanks!', hidden: false }, { id: other, fitter_id: sb.db.fitters[1].id, user_id: 'u-b', rating: 2, body: 'Slow and a bit messy overall.', hidden: false });
  assert.equal((await call('/api/my-shop/reviews/' + rid + '/reply', { method: 'POST', token: 'jo', body: { reply: 'Thanks Sam, enjoy it!' } })).status, 200);
  assert.equal((await call('/api/my-shop/reviews/' + other + '/reply', { method: 'POST', token: 'jo', body: { reply: 'Not true' } })).status, 404);
  assert.equal(sb.db.fitter_reviews[1].reply, undefined);
  me = await (await call('/api/my-shop', { token: 'jo' })).json();
  assert.equal(me.reviews[0].reply, 'Thanks Sam, enjoy it!');

  // unlisting hides the page but keeps the shop
  assert.equal((await call('/api/my-shop', { method: 'PATCH', token: 'jo', body: { listed: false } })).status, 200);
  assert.equal((await call('/api/shops/' + f.slug)).status, 404);
});

test('deleting an account deletes that driver\'s reviews; the schema and migration hold the new tables', async (t) => {
  const { sb, call } = await setup(t);
  sb.addUser('sam', { email: 'sam@example.com' });
  sb.db.fitter_reviews.push({ id: randomUUID(), fitter_id: 'f', user_id: 'u-sam', rating: 5, body: 'x'.repeat(30) }, { id: randomUUID(), fitter_id: 'f', user_id: 'u-other', rating: 5, body: 'x'.repeat(30) });
  assert.equal((await call('/api/account/delete', { method: 'POST', token: 'sam', body: { confirm: 'DELETE' } })).status, 200);
  assert.deepEqual(sb.db.fitter_reviews.map((r) => r.user_id), ['u-other']);
  for (const file of ['supabase/schema.sql', 'supabase/migrations/2026-12-15-shop-pages.sql']) {
    const sql = read(file);
    for (const bit of ['create table if not exists public.fitter_builds', 'create table if not exists public.fitter_reviews', 'unique (fitter_id, user_id)', 'add column if not exists slug', 'fitters_slug_idx', 'alter table public.fitter_reviews enable row level security']) assert.ok(sql.includes(bit), file + ': ' + bit);
  }
  // shop pages add no event names, so they cannot clash with other migrations' event lists
  assert.ok(!/site_events/.test(read('supabase/migrations/2026-12-15-shop-pages.sql')));
});

test('a review hidden by reports stays hidden when it is written again, until the owner has looked', async (t) => {
  const { sb, call } = await setup(t); const f = shop(); sb.db.fitters.push(f); const id = randomUUID(), me = sb.addUser('sam', {});
  sb.db.fitter_reviews.push({ id, fitter_id: f.id, user_id: me.id, rating: 1, body: 'Terrible, never again, they ruined my car.', reports: 3, hidden: true, hidden_by: 'reports' });
  assert.equal((await call('/api/shops/' + f.slug + '/reviews', { method: 'POST', token: 'sam', body: review() })).status, 200);
  assert.equal(sb.db.fitter_reviews[0].hidden, true); assert.equal(sb.db.fitter_reviews[0].hidden_by, 'reports');
});

test('a shop that is live is found by its login even when the same address has signed up again', async (t) => {
  const { sb, call } = await setup(t); sb.addUser('jo', { email: 'jo@northernwraps.example' }); sb.db.fitters.push(shop());
  await call('/api/my-shop', { token: 'jo' }); const asked = sb.log.filter((l) => l.path === '/rest/v1/fitters' && /email=eq/.test(l.search)).at(-1);
  assert.match(asked.search, /order=status\.asc,created_at\.asc/); assert.deepEqual(['pending', 'active', 'paused'].sort()[0], 'active');
});
