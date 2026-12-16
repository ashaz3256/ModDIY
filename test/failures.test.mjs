import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createFinder } from '../lib/finder.mjs';
import { WorkshopError } from '../lib/providers.mjs';
import { parsePage } from '../lib/sources.mjs';
import { createStore } from '../lib/store.mjs';

const catalogue = await readCatalogue();
const car = '2016 Volkswagen Golf Mk7 GTI',
  mod = 'gloss black mirror caps';
const shop = 'https://failure-parts.co.uk';
const urls = [1, 2, 3].map((n) => shop + '/products/golf-mk7-mirror-caps-' + n);
const fitLine = 'Fits Volkswagen Golf Mk7 GTI 2013-2017';
const page = (url) =>
  parsePage(
    `<html><head><script type="application/ld+json">${JSON.stringify({
      '@type': 'Product',
      name: 'Golf Mk7 mirror caps ' + url.slice(-1),
      sku: 'GC-' + url.slice(-1),
      offers: { price: '40.00', priceCurrency: 'GBP' },
    })}</script></head><body><main><h1>Golf Mk7 mirror caps ${url.slice(-1)}</h1><p>${fitLine}</p><p>Gloss black.</p></main></body></html>`,
    url,
  );
const good = (data) => ({
  products: data.pages.map(({ index }) => ({
    index,
    variant: 'Gloss black',
    fitStatus: 'listed',
    fitQuote: fitLine,
    fitWhy: fitLine,
    priceQuote: 'Product offer £40.00',
  })),
});
const base = (over = {}) => ({
  async refineQuery() {
    return '';
  },
  async search(q, n, o) {
    return o.includeDomains ? [] : urls.map((url) => ({ url, title: 'Golf Mk7 mirror caps ' + url.slice(-1) }));
  },
  async extract() {
    return [];
  },
  async chat(p, data) {
    return good(data);
  },
  ...over,
});
const finderWith = (providers, options = {}) =>
  createFinder(catalogue, providers, createStore(), { loadPage: async (u) => page(u), ...options });
const quota = (name) => new WorkshopError(503, name + ' has reached its rate or usage limit. Try again after the limit resets.', 'quota', name);

test('baseline: the fixture search finds three offers', async () => {
  const r = await finderWith(base()).search(car, mod);
  assert.equal(r.products.length, 3);
  assert.equal(r.notice, undefined);
  assert.ok(r.sources.every((s) => s.status === 'ok'));
});

test('every search provider down: no products, every lane says why, nothing throws', async () => {
  const r = await finderWith(
    base({
      async search() {
        throw quota('Tavily');
      },
    }),
  ).search(car, mod);
  assert.deepEqual(r.products, []);
  assert.equal(r.sources.length, 3);
  assert.ok(r.sources.every((s) => s.status === 'unavailable' && /busy right now/.test(s.message) && !/Tavily|Groq/.test(s.message)));
  // Same reason everywhere: said once, not once per shop.
  assert.equal(r.notice.match(/busy right now/g).length, 1);
  assert.ok(r.sources.filter((s) => s.searchUrl).length === 2, 'direct marketplace links remain');
});

test('one lane down: the others still return offers and the notice names the lane', async () => {
  const r = await finderWith(
    base({
      async search(q, n, o) {
        if (o.includeDomains?.includes('ebay.co.uk')) throw quota('Tavily');
        return o.includeDomains ? [] : urls.map((url) => ({ url, title: 'Golf Mk7 mirror caps' }));
      },
    }),
  ).search(car, mod);
  assert.equal(r.products.length, 3);
  assert.equal(r.sources.find((s) => s.id === 'ebay').status, 'unavailable');
  assert.match(r.notice, /^eBay UK — /);
});

test('an internal error message never reaches the user-facing notice', async () => {
  const r = await finderWith(
    base({
      async search() {
        throw new TypeError("Cannot read properties of undefined (reading 'secret-internal')");
      },
    }),
  ).search(car, mod);
  assert.doesNotMatch(JSON.stringify(r), /secret-internal|Cannot read/);
  assert.match(r.notice, /could not be searched just now/);
});

test('empty results everywhere still return an explanation', async () => {
  const r = await finderWith(base({ async search() { return []; } })).search(car, mod);
  assert.deepEqual(r.products, []);
  assert.match(r.notice, /No verified listings were found/);
  assert.ok(r.sources.every((s) => s.status === 'ok'));
});

test('malformed pages (null, empty object, wrong types) are skipped, not fatal', async () => {
  const bad = [null, undefined, {}, 'html', { url: 5, evidence: 'x' }, { url: urls[0], evidence: 12 }];
  for (const value of bad) {
    const r = await finderWith(base(), { loadPage: async () => value }).search(car + ' ' + String(typeof value), mod);
    assert.deepEqual(r.products, [], String(value));
    assert.ok(Array.isArray(r.sources), String(value));
  }
});

test('a page reader that throws is treated as an unreadable page', async () => {
  const r = await finderWith(base(), {
    loadPage: async () => {
      throw new WorkshopError(422, 'The source could not be read.');
    },
  }).search(car, mod);
  assert.deepEqual(r.products, []);
  assert.equal(r.sources.find((s) => s.id === 'retailers').exclusions['page blocked or unreadable'], 3);
});

test('a page that is HTML garbage still yields a safe result', async () => {
  const r = await finderWith(base(), {
    loadPage: async (u) => parsePage('<<<>>><html><body><h1>' + '\u0000'.repeat(3) + '</h1>', u),
  }).search(car, mod);
  assert.deepEqual(r.products, []);
});

test('extraction quota exhaustion stops spending calls and reports it', async () => {
  let calls = 0;
  const r = await finderWith(
    base({
      async chat() {
        calls++;
        throw quota('Groq');
      },
    }),
  ).search(car, mod);
  assert.ok(calls <= 3, 'at most the calls already in flight were spent, got ' + calls);
  assert.deepEqual(r.products, []);
  assert.match(r.notice, /busy right now/);
  assert.doesNotMatch(r.notice, /Tavily|Groq/);
  assert.ok(r.sources.some((s) => s.exclusions['extraction unavailable'] >= 1));
});

test('a malformed model answer for one page does not lose the other pages', async () => {
  let n = 0;
  const r = await finderWith(
    base({
      async chat(p, data) {
        n++;
        if (n === 1) return 'not an object';
        if (n === 2) return { nonsense: true };
        return good(data);
      },
    }),
  ).search(car, mod);
  assert.ok(r.products.length >= 1);
});

test('a model that invents indexes, prices or fields cannot create a product', async () => {
  const r = await finderWith(
    base({
      async chat() {
        return { products: [{ index: 99, priceQuote: '£1' }, { index: -1 }, null, 'x', { index: 0 }] };
      },
    }),
  ).search(car, mod);
  assert.deepEqual(r.products, []);
});

test('the search time limit returns what was matched and says the rest was not checked', async () => {
  let clock = 0;
  const r = await finderWith(
    base({
      async chat(p, data) {
        clock += 100;
        return good(data);
      },
    }),
    { now: () => clock, searchBudgetMs: 150 },
  ).search(car, mod);
  assert.equal(r.products.length, 2, 'two pages fit inside the budget');
  const lane = r.sources.find((s) => s.id === 'retailers');
  assert.equal(lane.status, 'partial');
  assert.equal(lane.exclusions['not checked: search time limit'], 1);
  assert.match(r.notice, /time limit/);
});

test('product records that expired with the cache give a plain 404 message', async () => {
  const f = finderWith(base());
  await assert.rejects(
    () => f.product('a'.repeat(32)),
    (e) => e.status === 404 && /Run the search again/.test(e.message),
  );
});

async function serve(t, options) {
  const server = createApp(catalogue, { searchHeartbeatMs: 30, ...options }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  const origin = 'http://127.0.0.1:' + server.address().port;
  return (path, body, init = {}) =>
    fetch(origin + path, body === undefined ? init : { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body), ...init });
}

test('HTTP: every failure is a JSON message with the right status, never an empty body', async (t) => {
  const call = await serve(t, { providers: base(), loadPage: async (u) => page(u) });
  const cases = [
    [() => call('/api/search', '{not json'), 400, /Invalid JSON/],
    [() => call('/api/search', '[]'), 400, /JSON object/],
    [() => call('/api/search', { car: '', mod: '' }), 400, /Enter your car/],
    [() => call('/api/search', { car: 'x'.repeat(200), mod }), 400, /180 characters/],
    [() => call('/api/costs', { productId: 'f'.repeat(32) }), 404, /unavailable/],
    [() => call('/api/costs', { productId: 'nope' }), 404, /unavailable/],
    [() => call('/api/guide', { productId: 'f'.repeat(32) }), 404, /unavailable/],
    [() => call('/api/nothing'), 404, /Unknown API/],
    [() => call('/api/products/zzz'), 404, /Unknown API|unavailable/],
    [() => call('/api/example?vehicle_id=x&mod_id=y&finish=z'), 404, /unavailable/],
  ];
  for (const [run, status, message] of cases) {
    const r = await run();
    const text = await r.text();
    assert.equal(r.status, status, text);
    assert.match(JSON.parse(text).error, message);
  }
});

test('HTTP: a provider outage during a search is a 200 with an explanatory notice', async (t) => {
  const call = await serve(t, {
    providers: base({
      async search() {
        throw quota('Tavily');
      },
    }),
    loadPage: async (u) => page(u),
  });
  const r = await call('/api/search', { car, mod });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.deepEqual(body.products, []);
  assert.match(body.notice, /busy right now/);
  assert.doesNotMatch(JSON.stringify(body), /Tavily|Groq/);
});

test('HTTP: an unexpected crash is a JSON 500 with a safe message', async (t) => {
  const call = await serve(t, {
    providers: base(),
    loadPage: async (u) => page(u),
    store: {
      async get() {
        throw new Error('disk exploded: /secret/path');
      },
      async put() {},
    },
  });
  const r = await call('/api/costs', { productId: 'f'.repeat(32) });
  assert.equal(r.status, 500);
  const text = await r.text();
  assert.doesNotMatch(text, /secret|disk exploded/);
  assert.match(JSON.parse(text).error, /Try again/);
});

test('HTTP: a slow search keeps the connection alive and ends with valid JSON', async (t) => {
  const call = await serve(t, {
    providers: base({
      async search(q, n, o) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        return o.includeDomains ? [] : urls.map((url) => ({ url, title: 'Golf Mk7 mirror caps' }));
      },
    }),
    loadPage: async (u) => page(u),
  });
  const r = await call('/api/search', { car: car + ' slow', mod });
  const text = await r.text();
  assert.match(text, /^\s+\{/, 'heartbeat whitespace precedes the JSON');
  assert.equal(JSON.parse(text).products.length, 3);
});

test('HTTP: a failure after the heartbeat starts is still reported as JSON', async (t) => {
  const call = await serve(t, {
    providers: base({
      async refineQuery() {
        await new Promise((resolve) => setTimeout(resolve, 100));
        throw new WorkshopError(503, 'unused', 'provider', 'Groq');
      },
    }),
    loadPage: async (u) => page(u),
    store: {
      async get() {
        await new Promise((resolve) => setTimeout(resolve, 100));
        throw new Error('internal detail');
      },
      async put() {},
    },
  });
  const r = await call('/api/search', { car: 'Skoda Fabia', mod });
  const body = JSON.parse(await r.text());
  assert.ok(body.error, 'an error message is present');
  assert.doesNotMatch(body.error, /internal detail/);
});
