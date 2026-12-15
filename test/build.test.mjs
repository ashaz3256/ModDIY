import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createFinder, costSheet, savedProduct } from '../lib/finder.mjs';
import { createStore } from '../lib/store.mjs';
import { createProviders, publicUrl } from '../lib/providers.mjs';
import { fromExtraction, parsePage } from '../lib/sources.mjs';
import { estimate, parsePence } from '../public/costs.js';
import { fixture, booklet, manualURL, car, mod, items } from './finder-fixture.mjs';

const catalogue = await readCatalogue();
const selection = new URLSearchParams(catalogue.demo);
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7L8AAAAASUVORK5CYII=';
async function serve(t, options = fixture(), data = catalogue) {
  const server = createApp(data, options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  const origin = 'http://127.0.0.1:' + server.address().port;
  function get(path) {
    return fetch(origin + '/api/' + path);
  }
  function post(path, body) {
    return fetch(origin + '/api/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
  return {
    get,
    post,
    async json(path, body) {
      const r = body ? await post(path, body) : await get(path);
      assert.equal(r.status, 200);
      return r.json();
    },
  };
}

test('saved Golf routes remain available, and unsupported combinations never receive the example', async (t) => {
  const api = await serve(t);
  const demo = await api.json('example');
  assert.equal(demo.partNumber, '5G0072530A');
  assert.equal(demo.saved, true);
  assert.deepEqual(await api.json('example?' + selection), demo);
  assert.equal((await api.json('build?' + selection)).kit.partNumber, demo.partNumber);
  const g = await api.json('guide', { productId: demo.id });
  assert.equal(g.steps.length, 6);
  assert.match(g.cautions.join(' '), /qualified workshop/);
  const old = await api.json('guide?' + selection + '&kit_id=' + catalogue.kits[0].id);
  assert.equal(old.steps[0].id, g.steps[0].id);
  for (const params of ['finish=unsupported', 'vehicle_id=vw-golf-gti-mk7-2016'])
    assert.equal((await api.get('example?' + params)).status, 404);
  assert.equal(
    (await api.json('search', { car: 'Different make', mod: 'no matches' })).products.length,
    0,
  );
});

test('search reads actual pages, coalesces equal searches, expires the cache and preserves car-specific product identities', async () => {
  const fx = fixture();
  let now = 0;
  const finder = createFinder(catalogue, fx.providers, createStore(), {
    loadPage: fx.loadPage,
    now: () => now,
  });
  const [a, b] = await Promise.all([finder.search(car, mod), finder.search(car, mod)]);
  assert.deepEqual(a, b);
  assert.equal(a.products.length, 2);
  assert.equal(fx.calls.search.length, 9);
  const [cover, replacement] = a.products;
  assert.equal(cover.pricePence, 4000);
  assert.equal(replacement.pricePence, null);
  assert.notEqual(cover.id, replacement.id);
  assert.match(cover.method, /Bonds over/);
  assert.match(replacement.method, /Replaces/);
  assert.ok(
    fx.calls.products[0].pages[0].lines.some(([, text]) => text.includes('Product offer £40.00')),
  );
  assert.doesNotMatch(JSON.stringify(fx.calls.products), /Snippet deliberately/);
  await finder.search(' ' + car.toUpperCase() + ' ', mod);
  assert.equal(fx.calls.search.length, 9);
  now += 9 * 60 * 1000;
  assert.equal((await finder.search(car, mod)).products[0].id, cover.id);
  assert.equal(fx.calls.search.length, 18);
  assert.notEqual((await finder.search('2019 MINI Cooper F56', mod)).products[0].id, cover.id);
});

test('Node totals handle included items, missing prices, ownership, quantities and zero separately', async (t) => {
  const api = await serve(t);
  const [cover, replacement] = (await api.json('search', { car, mod })).products;
  const sheet = await api.json('costs', { productId: cover.id });
  assert.equal(sheet.contents.length, 2);
  assert.equal(sheet.rows.filter((r) => r.label === 'Cleaning pad').length, 0);
  const tool = sheet.rows.find((r) => r.group === 'tools');
  const priced = await api.json('costs', {
    productId: cover.id,
    owned: [tool.id, 'kit'],
    prices: { [tool.id]: 900, delivery: 399 },
  });
  assert.equal(priced.knownTotal, 4399);
  assert.equal(priced.rows.find((r) => r.id === tool.id).amount, 0);
  assert.equal(priced.complete, false);
  assert.equal((await api.json('costs', { productId: replacement.id })).knownTotal, null);
  assert.deepEqual(estimate([{ id: 'kit', quantity: 2, unitPence: 1299 }]).knownTotal, 2598);
  const noPrice = structuredClone(catalogue);
  noPrice.kits[0].costs[0].unitPence = null;
  const p = savedProduct(noPrice);
  assert.equal(p.priceEvidence, '');
  assert.equal(costSheet(p).knownTotal, 14468);
  assert.equal(estimate([{ id: 'free', quantity: 1, unitPence: 0 }]).knownTotal, 0);
  assert.equal(parsePence('2,50'), 250);
  assert.equal(parsePence(''), null);
  for (const bad of ['free', '-1', '1.234', '1e3']) assert.throws(() => parsePence(bad));
});

test('clarifications evaluate a single listed variant without re-running discovery', async (t) => {
  const fx = fixture(),
    api = await serve(t, fx);
  const [p] = (await api.json('search', { car, mod })).products;
  assert.equal(p.fit.status, 'conditional');
  const resolved = await api.json('fitment', {
    productId: p.id,
    answer: 'round',
  });
  assert.equal(resolved.status, 'listed');
  assert.equal(fx.calls.search.length, 9);
  assert.equal(fx.calls.fit[0].partNumber, p.partNumber);
  const saved = await api.json('example');
  assert.equal(
    (await api.json('fitment', { productId: saved.id, answer: '7Y1' })).status,
    'incompatible',
  );
});

test('each product opens its own source in order, caches it, and can only send help about its own manual', async (t) => {
  const fx = fixture(),
    api = await serve(t, fx);
  const [a, b] = (await api.json('search', { car, mod })).products;
  const [ga, gb] = await Promise.all([a, b].map((p) => api.json('guide', { productId: p.id })));
  assert.deepEqual(fx.calls.reads, [manualURL(items[0]), manualURL(items[1])]);
  assert.equal(fx.calls.search.length, 9);
  assert.equal(ga.steps[0].body, items[0].first);
  assert.equal(gb.steps[0].body, items[1].first);
  assert.equal(gb.steps[1].sourceUrl, manualURL(items[1]) + '#page=2');
  assert.match(gb.cautions[0], /eye protection/);
  assert.deepEqual(await api.json('guide', { productId: a.id }), ga);
  assert.deepEqual(await api.json('guide', { productId: a.id, guideId: ga.id }), ga);
  assert.equal(fx.calls.guides.length, 2);
  const priced = await api.json('costs', { productId: a.id });
  assert.equal(
    priced.rows.find((row) => row.label === 'eye protection').url,
    manualURL(items[0]) + '#page=1',
  );
  assert.equal((await api.post('guide', { productId: a.id, guideId: gb.id })).status, 404);
  const req = {
    productId: a.id,
    guideId: ga.id,
    stepId: ga.steps[1].id,
    question: 'What should I compare?',
    photo: png,
  };
  assert.equal((await api.post('help', { ...req, guideId: gb.id })).status, 404);
  assert.equal(
    (
      await api.post('help', {
        ...req,
        photo: 'data:image/png;base64,YWJjZGVm',
      })
    ).status,
    400,
  );
  const good = {
    ...req,
    history: [
      {
        productId: a.id,
        guideId: ga.id,
        stepId: ga.steps[0].id,
        question: 'About the pad',
        answer: 'Read the label.',
      },
      {
        productId: b.id,
        guideId: gb.id,
        question: 'This must stay private',
        answer: 'other kit',
      },
    ],
  };
  const answer = await api.json('help', good);
  assert.equal(answer.mode, 'groq');
  const { data, options } = fx.calls.help[0];
  assert.equal(data.car, car);
  assert.equal(data.product.id, a.id);
  assert.equal(data.manual.section, items[0].second);
  assert.deepEqual(
    data.recent.map((t) => t.question),
    ['About the pad'],
  );
  assert.equal(options.photo, png);
  assert.doesNotMatch(
    JSON.stringify(data),
    /This must stay private|Compare the marked replacement shell/,
  );
});

test('missing and mismatched manuals allow an exact link or original PDF with real page numbers', async (t) => {
  const fx = fixture(),
    api = await serve(t, fx),
    [p] = (await api.json('search', { car, mod: 'booklet only' })).products;
  let g = await api.json('guide', { productId: p.id });
  assert.equal(g.available, false);
  assert.match(g.check, /MC-UNM-3/);
  const wrong = await api.json('guide', {
    productId: p.id,
    manualUrl: manualURL(items[0]),
  });
  assert.equal(wrong.available, false);
  const manual = await api.json('guide', {
    productId: p.id,
    manualUrl: manualURL(items[2]),
  });
  assert.equal(manual.steps[1].page, 2);
  const upload = booklet(items[2]);
  g = await api.json('guide', {
    productId: p.id,
    booklet: 'data:application/pdf;base64,' + upload.toString('base64'),
  });
  assert.equal(g.available, true);
  assert.match(g.steps[0].sourceUrl, /^\/api\/booklets\/.+#page=1$/);
  assert.equal(g.steps[1].body, items[2].second);
  assert.deepEqual(Buffer.from(await (await api.get(g.url.slice(5))).arrayBuffer()), upload);
  assert.equal((await api.json('guide', { productId: p.id })).available, false);
  assert.equal(
    (
      await api.post('guide', {
        productId: p.id,
        manualUrl: 'http://127.0.0.1/private',
      })
    ).status,
    400,
  );
});

test('unavailable providers give actionable errors and saved steps and contextual help still work offline', async (t) => {
  const api = await serve(t, {
    providers: createProviders({ groqKey: '', tavilyKey: '' }),
  });
  const denied = await api.post('search', { car, mod });
  assert.equal(denied.status, 200);
  const unavailable = await denied.json();
  assert.ok(unavailable.sources.every((s) => s.status === 'unavailable'));
  assert.match(unavailable.notice, /not set up/);
  assert.doesNotMatch(JSON.stringify(unavailable), /Tavily|Groq|Claude/);
  assert.equal(unavailable.sources.filter((s) => s.searchUrl).length, 2);
  const p = await api.json('example'),
    g = await api.json('guide', { productId: p.id });
  const r = await api.json('help', {
    productId: p.id,
    guideId: g.id,
    stepId: 'disconnect-heater',
    question: 'There is an extra connector. What is it?',
    photo: png,
  });
  assert.equal(r.mode, 'source');
  assert.match(r.notice, /not set up/);
  assert.doesNotMatch(r.notice, /Tavily|Groq|Claude/);
  assert.match(r.answer, /extra connector/);
  assert.match(r.answer, /photo could not be analysed/i);
  const bad = await serve(t);
  const quota = await bad.post('search', { car, mod: 'quota' });
  assert.equal(quota.status, 200);
  const quotaBody = await quota.json();
  assert.match(quotaBody.notice, /busy right now/);
  assert.doesNotMatch(JSON.stringify(quotaBody), /Tavily|Groq|Claude/);
});

test('retailer parsing keeps the tax-inclusive price, ignores tracking and uses full page extraction only', () => {
  const url = 'https://parts.co.uk/item?utm_source=search';
  const html =
    '<head><meta property="og:title" content="Gloss black cap"><script type="application/ld+json">' +
    JSON.stringify({
      '@type': 'Product',
      name: 'Gloss black cap',
      offers: { price: '113.00', priceCurrency: 'GBP' },
    }) +
    '</script></head><body><main><h1>Gloss black cap</h1><p>£135.60 (inc.VAT)</p><p>£113.00 (ex.VAT)</p><a href="/manual.pdf">Fitting manual</a></main></body>';
  const p = parsePage(html, url);
  assert.equal(p.url, 'https://parts.co.uk/item');
  assert.equal(p.vatQuote, '£135.60 (inc.VAT)');
  assert.equal(p.image, null);
  assert.ok(p.evidence.includes(p.vatQuote));
  assert.equal(p.links[0].url, 'https://parts.co.uk/manual.pdf');
  assert.equal(fromExtraction({ url, content: 'Supplier search snippet' }, 'title'), null);
  assert.equal(publicUrl(undefined, url), null);
  assert.equal(publicUrl('http://[::1]'), null);
  assert.equal(publicUrl('https://parts.co.uk/item'), 'https://parts.co.uk/item');
});

test('Groq uses configurable vision and passes the image to its server-side chat endpoint', async () => {
  let seen;
  const provider = createProviders({
    groqKey: 'fixture-key',
    visionModel: 'fixture-vision',
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
      seen = JSON.parse(init.body);
      return Response.json({
        choices: [{ finish_reason: 'stop', message: { content: 'See page 2.' } }],
      });
    },
  });
  assert.equal(
    await provider.chat('Use the manual.', { question: 'Which clip?' }, { photo: png }),
    'See page 2.',
  );
  assert.equal(seen.model, 'fixture-vision');
  assert.equal(seen.messages[1].content[1].image_url.url, png);
});

test('a finish surcharge must be backed by the retailer’s option and counted exactly once', async () => {
  const fx = fixture();
  const url = 'https://trim-parts.co.uk/product/mirror-covers';
  const page = parsePage(
    '<main><h1>F56 Mirror Covers</h1><p>Fits MINI Cooper F56 2015-2020.</p><p>Base price £119.00</p><select><option>Gloss Black +£13.00</option></select><p>Mirror cover for original factory housings, supplied as a pair.</p></main>',
    url,
  );
  const claim = {
    index: 0,
    variant: 'Gloss Black',
    fitStatus: 'listed',
    fitQuote: 'Fits MINI Cooper F56 2015-2020.',
    fitWhy: 'Listed model and years match.',
    priceQuote: 'Base price £119.00',
    surchargeQuote: 'Gloss Black +£13.00',
  };
  const price = async (c) => {
    const providers = {
      ...fx.providers,
      search: async () => [{ url }],
      chat: async () => ({ products: [c] }),
    };
    const finder = createFinder(catalogue, providers, createStore(), {
      loadPage: async () => page,
    });
    return (await finder.search(car, mod)).products[0].pricePence;
  };
  assert.equal(await price(claim), 13200);
  assert.equal(await price({ ...claim, surchargeQuote: null }), null);
  assert.equal(await price({ ...claim, priceQuote: 'Snippet price £1.00' }), null);
});

test('a malformed extraction gets one retry and an explicit empty result stays empty', async () => {
  const fx = fixture();
  let attempts = 0;
  const providers = {
    ...fx.providers,
    chat: async () => (++attempts === 1 ? { summary: 'Incomplete response' } : { products: [] }),
  };
  const f = createFinder(catalogue, providers, createStore(), {
    loadPage: fx.loadPage,
  });
  const result = await f.search(car, mod);
  assert.deepEqual(result.products, []);
  assert.equal(result.checked, 2);
  assert.equal(
    result.sources.find((s) => s.id === 'retailers').exclusions['insufficient listing evidence'],
    2,
  );
  assert.equal(attempts, 3);
});

test('slow searches send JSON heartbeats and preserve the final result', async (t) => {
  const options = fixture();
  const search = options.providers.search;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  options.providers.search = async (...args) => { await gate; return search(...args); };
  const { post } = await serve(t, { ...options, searchHeartbeatMs: 10 });
  const response = await post('search', { car, mod });
  const reader = response.body.getReader();
  const first = await reader.read();
  assert.equal(new TextDecoder().decode(first.value).trim(), '');
  release();
  let body = '';
  for (;;) { const next = await reader.read(); if (next.done) break; body += new TextDecoder().decode(next.value); }
  assert.ok(JSON.parse(body).products.length > 0);
});

test('a search failure after a heartbeat returns a readable JSON error', async (t) => {
  const options = fixture();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const { post } = await serve(t, { ...options, searchHeartbeatMs: 10, store: {
    async get() { await gate; throw new Error('disk failure'); },
  } });
  const response = await post('search', { car, mod });
  const reader = response.body.getReader();
  await reader.read(); release();
  let body = '';
  for (;;) { const next = await reader.read(); if (next.done) break; body += new TextDecoder().decode(next.value); }
  assert.match(JSON.parse(body).error, /Search could not finish/);
});

test('finder quota retries do not wait through long provider reset windows', async () => {
  const models = [];
  const providers = createProviders({ groqKey: 'test', fetchImpl: async (url, options) => {
    models.push(JSON.parse(options.body).model);
    return new Response(JSON.stringify({ error: { code: 'rate_limit_exceeded' } }), { status: 429, headers: { 'retry-after': '30', 'content-type': 'application/json' } });
  } });
  await assert.rejects(providers.chat('extract', {}, { fallbackModel: 'fallback-test', maxRetryWaitMs: 0 }), e => e.code === 'quota');
  assert.equal(models.length, 2);
  assert.equal(models[1], 'fallback-test');
});
