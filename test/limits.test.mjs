// What one visitor, and the whole site, may use of the parts that cost money (docs/RATE_LIMITS.md), and what happens to a page, a
// photo or a link that is far bigger or odder than a real one. Stand-in services only: no network, no cost.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { createApp, sharedStudio } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createGuideHelpApi } from '../lib/guide-help.mjs';
import { htmlSections } from '../lib/guides.mjs';
import { decodePhoto } from '../lib/scan/analyse.mjs';
import { mockLookup } from '../lib/scan/reg.mjs';
import { shopMeta } from '../lib/site/shops.mjs';
import { loadPage, parsePage } from '../lib/sources.mjs';
import { car, fixture, mod } from './finder-fixture.mjs';

const catalogue = await readCatalogue();
async function site(t, options = {}) {
  const f = fixture(), server = createApp(catalogue, { ...f, ...options }).listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise((ok) => { server.close(ok); server.closeAllConnections(); })); const port = server.address().port;
  const post = (path, body, from = '10.9.0.1') => fetch('http://127.0.0.1:' + port + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': from }, body: JSON.stringify(body) });
  return { ...f, post, port };
}
const setEnv = (t, name, value) => { const old = process.env[name]; process.env[name] = value; t.after(() => { if (old === undefined) delete process.env[name]; else process.env[name] = old; }); };

test('live searches: 40 an hour for one visitor; a saved answer is free', async (t) => {
  const { post } = await site(t), codes = [];
  for (let i = 0; i < 42; i++) codes.push((await post('/api/search', { car, mod: 'no matches ' + i })).status);
  assert.deepEqual(codes, [...Array(40).fill(200), 429, 429]);
  const other = '10.9.0.2'; for (let i = 0; i < 45; i++) assert.equal((await post('/api/search', { car, mod }, other)).status, 200, 'the same search again costs nothing');
});

test('live searches: a daily number for the whole site, set by the owner', async (t) => {
  setEnv(t, 'SEARCH_DAILY_MAX', '3'); const { post } = await site(t), codes = [];
  for (let i = 0; i < 5; i++) codes.push((await post('/api/search', { car, mod: 'no matches ' + i }, '10.9.1.' + i)).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
});

test('fit checks, guides and step help share one limit, for a visitor and for the site', async (t) => {
  const paths = ['/api/fitment', '/api/guide', '/api/help'], { post } = await site(t), codes = [];
  for (let i = 0; i < 32; i++) codes.push((await post(paths[i % 3], { productId: 'nothing' })).status);
  assert.ok(codes.slice(0, 30).every((c) => c === 404), codes.join()); assert.deepEqual(codes.slice(30), [429, 429]);
  setEnv(t, 'FINDER_AI_DAILY_MAX', '2'); const two = await site(t), all = []; for (let i = 0; i < 4; i++) all.push((await two.post('/api/help', { productId: 'x' }, '10.9.2.' + i)).status);
  assert.deepEqual(all, [404, 404, 429, 429]);
});

test('the scan’s number plate box has the same limit as the quote checker’s, counted together', async (t) => {
  let asked = 0; const real = mockLookup(), regLookup = { ...real, lookup: (r) => { asked++; return real.lookup(r); }, lookupMot: (r) => { asked++; return real.lookupMot(r); } };
  const { post } = await site(t, { regLookup }), codes = [];
  for (let i = 0; i < 62; i++) codes.push((await post(i % 2 ? '/api/scan/reg' : '/api/quote-check/car', { reg: 'AB12CDE' })).status);
  assert.deepEqual(codes, [...Array(60).fill(200), 429, 429]); assert.equal(asked, 60);
});

test('the guide helper counts the whole site as well as the visitor', async () => {
  const hits = [], api = createGuideHelpApi({ providers: { chat: async () => 'Yes.' }, limit: async (req, ...rest) => { hits.push(rest); } }), { GUIDES } = await import('../lib/guide-help.mjs');
  const guide = GUIDES[0].key || GUIDES[0].slug || GUIDES[0].id; await api({ method: 'POST' }, {}, new URL('http://x/api/guide-help'), { json: () => {}, readBody: async () => ({ guide, question: 'Which way round does it go?' }) });
  assert.deepEqual(hits, [['guide-help', 20, 3600], ['guide-help-site', 500, 86400, 'all']]);
});

test('a page from another site is read quickly or refused, whatever shape it is', () => {
  const url = 'https://shop.example/products/x', refused = (html) => { for (const read of [(h) => parsePage(h, url), htmlSections]) { const at = Date.now(); assert.throws(() => read(html), (e) => e.status === 422); assert.ok(Date.now() - at < 3000); } };
  refused('<blockquote>'.repeat(290) + 'x'.repeat(1000)); refused('<p>a</p>'.repeat(2500)); refused('<ul>' + '<li><b>a</b></li>'.repeat(1500) + '</ul>' + ('<ol>' + '<li><b>a</b></li>'.repeat(1500) + '</ol>').repeat(5)); refused('x'.repeat(2 * 1024 * 1024 + 1));
  // the slowest things still allowed
  const deep = '<main>' + '<li>'.repeat(3) + ('<blockquote>'.repeat(80) + 'fit it. '.repeat(20000) + '</blockquote>'.repeat(80)) + '</main>'; let at = Date.now(); assert.ok(htmlSections(deep).length); assert.ok(Date.now() - at < 3000, 'nested text');
  const offers = Array.from({ length: 25000 }, (_, i) => ({ price: '1.00', priceCurrency: 'GBP', seller: { name: 'Shop ' + i } })); at = Date.now(); parsePage('<h1>Kit</h1><script type="application/ld+json">' + JSON.stringify({ '@type': 'Product', name: 'Kit', offers }) + '</script>', url); assert.ok(Date.now() - at < 3000, 'many offers');
  // and an ordinary guide reads as it always did: each line once, under its own heading
  assert.deepEqual(htmlSections('<main><h2>Remove the <b>cap</b></h2><ul><li>Turn it <b>left</b></li><li><p>Pull</p></li></ul><h2>Fit</h2><p>Push it on.</p></main>').map((s) => [s.label, s.lines.map((l) => (Array.isArray(l) ? l.at(-1) : l.text || l))]), [['Remove the cap', ['Turn it left', 'Pull']], ['Fit', ['Push it on.']]]);
  assert.equal(loadPage('<h1>ok</h1>')('h1').text(), 'ok');
});

test('a scan photo is an ordinary photo: not too big, not made of hundreds of passes', () => {
  const photo = (w, h) => jpeg.encode({ width: w, height: h, data: Buffer.alloc(w * h * 4, 120) }, 60).data, url = (b) => 'data:image/jpeg;base64,' + b.toString('base64');
  assert.equal(decodePhoto(url(photo(1600, 1200))).width, 1600); assert.throws(() => decodePhoto(url(photo(4000, 2500))), (e) => e.status === 400);
  const one = photo(64, 64), sos = one.indexOf('ffda', 0, 'hex'), many = Buffer.concat([one.subarray(0, -2), ...Array(30).fill(one.subarray(sos, -2)), one.subarray(-2)]); assert.throws(() => decodePhoto(url(many)), (e) => e.status === 400);
});

test('a car or shop name with $ signs in it stays text in the page’s title', async () => {
  const page = Buffer.from('<head><title>Old</title></head><body>SECRET BODY</body>'), odd = "A$&B$`C$'D";
  for (const html of [await sharedStudio(page, new URLSearchParams({ shared: '1', car: odd, mods: 'lowered' })), shopMeta(page, { slug: 'x', business_name: odd, trades: [], postcode: 'M1 1AA', areas: [], prices: {} })]) { const s = html.toString(); assert.equal(s.split('SECRET BODY').length, 2); assert.equal(s.split('<title>').length, 2); assert.ok(s.includes("A$&amp;B$`C$&#39;D"), s.slice(0, 200)); }
});

test('with the private cars on, the site answers to this computer’s own name only; the public site to any', async (t) => {
  const ask = (port, host, path = '/api/cars') => new Promise((ok, no) => request({ host: '127.0.0.1', port, path, headers: { host } }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no).end());
  const mine = await site(t, { privateCars: async () => [] }), open = await site(t);
  for (const host of ['localhost:3000', '127.0.0.1:' + mine.port, '[::1]:3000', 'localhost']) assert.equal(await ask(mine.port, host), 200, host);
  for (const host of ['rebind.example:3000', 'localhost.evil.example', '127.0.0.1.evil.example', 'user@localhost', 'localhost:3000.evil.example']) for (const path of ['/api/cars', '/', '/api/config']) assert.equal(await ask(mine.port, host, path), 403, host + path);
  assert.equal(await ask(open.port, 'moddiy.example'), 200);
});

test('every limit in the code is in docs/RATE_LIMITS.md, and its settings in .env.example', () => {
  const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'), docs = read('docs/RATE_LIMITS.md'), env = read('.env.example');
  for (const name of ['SEARCH_DAILY_MAX', 'FINDER_AI_DAILY_MAX', 'SCAN_SITE_DAILY_MAX']) { assert.ok(docs.includes(name), name); assert.match(env, new RegExp('^' + name + '=$', 'm')); }
  for (const route of ['/api/search', '/api/fitment', '/api/guide', '/api/help', '/api/guide-help', '/api/scan/reg', '/api/scan/analyse', '/api/builds', '/api/build-emails']) assert.ok(docs.includes(route), route);
});
