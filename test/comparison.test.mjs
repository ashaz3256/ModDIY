import assert from 'node:assert/strict';
import test from 'node:test';
import { createFinder } from '../lib/finder.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createStore } from '../lib/store.mjs';
import { canonical, parsePage } from '../lib/sources.mjs';
import { describeOffer } from '../lib/offer-details.mjs';
import { compareGroups } from '../public/comparison.js';
import { resultsView } from '../public/views.js';
import { createProviders } from '../lib/providers.mjs';
import { comparisonFixture, car, mod } from './comparison-fixture.mjs';

const catalogue = await readCatalogue();
test('parallel source searches keep more than eight options and group only identical kits', async () => {
  const fx = comparisonFixture(),
    finder = createFinder(catalogue, fx.providers, createStore(), fx);
  const result = await finder.search(car, mod);
  assert.equal(fx.calls.search.length, 9);
  assert.equal(fx.calls.maxConcurrent, 9);
  assert.ok(fx.calls.search.every((c) => c.n === 20));
  assert.deepEqual(
    result.sources.map((s) => [s.id, s.candidates, s.usable]),
    [
      ['ebay', 3, 3],
      ['aliexpress', 1, 1],
      ['retailers', 8, 8],
    ],
  );
  assert.equal(result.products.length, 12);
  const groups = compareGroups(result.products);
  assert.equal(groups.length, 11);
  const grouped = groups.find((g) => g.offers.length === 2);
  assert.ok(grouped);
  assert.equal(grouped.offers[0].pricePence, 5000); // £50 free delivery beats £40 + £20.
  assert.equal(grouped.offers[0].deliveredPence, 5000);
  assert.equal(grouped.offers[1].deliveredPence, 6000);
  assert.notEqual(grouped.offers[0].id, grouped.offers[1].id);
  assert.ok(groups.some((g) => g.offers[0].kind === 'Full spoiler'));
  assert.ok(groups.some((g) => g.offers[0].variant === 'Matt Black'));
  assert.equal(compareGroups(result.products, 'ebay').length, 2);
  const sorted = compareGroups(result.products, 'all', 'delivered');
  assert.equal(sorted[0].offers[0].deliveredPence, 5000);
  assert.ok(sorted.slice(-2).every((g) => g.offers[0].deliveredPence === null));
  const html = resultsView(result.products, 'live', result.checked, null, result.sources);
  assert.equal((html.match(/class="kit-group"/g) || []).length, 8);
  assert.match(html, /Show more/);
  assert.match(html, /Compare sellers \(2\)/);
  assert.match(html, /99.7% positive · 12,345 seller feedback ratings/);
  assert.match(html, /Returns accepted within 30 days/);
  assert.match(html, /Manufacturer warranty 12 months/);
});

test('marketplace price requires an exact selected finish and pack, not a from price or another variant', async () => {
  const url = 'https://www.aliexpress.com/item/1005000000000002.html';
  const page = parsePage(
    '<main><h1>Audi A3 8V spoiler</h1><p>Fits Audi A3 8V Sportback 2013-2020.</p><p>From £4.00 for Unpainted 1 piece</p><p>Gloss Black 2 pieces £42.00</p><p>Gloss Black 1 piece £25.00</p></main>',
    url,
  );
  const base = {
    index: 0,
    variant: 'Gloss Black',
    pack: '1 piece',
    packQuote: 'Gloss Black 1 piece £25.00',
    fitStatus: 'listed',
    fitQuote: 'Fits Audi A3 8V Sportback 2013-2020.',
  };
  const get = async (claim) => {
    const f = createFinder(
      catalogue,
      {
        search: async () => [{ url }],
        chat: async () => ({ products: [{ ...base, ...claim }] }),
      },
      createStore(),
      { loadPage: async () => page },
    );
    return (await f.search(car, mod)).products[0];
  };
  assert.equal(
    (
      await get({
        priceQuote: '£4.00',
        variantPriceQuote: 'From £4.00 for Unpainted 1 piece',
      })
    ).pricePence,
    null,
  );
  assert.equal(
    (
      await get({
        priceQuote: '£42.00',
        variantPriceQuote: 'Gloss Black 2 pieces £42.00',
      })
    ).pricePence,
    null,
  );
  assert.equal(
    (
      await get({
        priceQuote: '£25.00',
        variantPriceQuote: 'Gloss Black 1 piece £25.00',
      })
    ).pricePence,
    2500,
  );
});

test('feedback needs percentage and count from seller evidence, and shipping thresholds stay unknown', async () => {
  const fx = comparisonFixture(),
    item = fx.items[0];
  const finder = createFinder(catalogue, fx.providers, createStore(), fx);
  const p = await finder.product((await finder.search(car, mod)).products[0].id);
  assert.equal(
    describeOffer(
      item.page,
      {
        ...item.claim,
        sellerFeedback: {
          positivePercent: 99.7,
          quote: item.claim.sellerFeedback.quote,
        },
      },
      p,
    ).sellerFeedback,
    null,
  );
  const page = {
    ...item.page,
    evidence: item.page.evidence + '\nProduct reviews 99.7% positive, 12,345 ratings.',
  };
  assert.equal(
    describeOffer(
      page,
      {
        ...item.claim,
        sellerFeedback: {
          positivePercent: 99.7,
          count: 12345,
          quote: 'Product reviews 99.7% positive, 12,345 ratings.',
        },
      },
      p,
    ).sellerFeedback,
    null,
  );
  item.page.evidence += '\nFree UK delivery on orders over £100.';
  item.claim.deliveryQuote = 'Free UK delivery on orders over £100.';
  const other = createFinder(catalogue, fx.providers, createStore(), fx);
  const result = await other.search(car, mod);
  assert.equal(result.products.find((p) => p.url === item.url).deliveryPence, null);
  item.claim.deliveryQuote = 'UK delivery £20.00.';
  const conflict = createFinder(catalogue, fx.providers, createStore(), fx);
  const uncertain = (await conflict.search(car, mod)).products.find((p) => p.url === item.url);
  assert.equal(uncertain.deliveredPence, null);
  assert.match(uncertain.deliveryNote, /orders over £100/);
});

test('unread marketplaces remain direct searches and never verified product cards', async () => {
  const fx = comparisonFixture();
  const f = createFinder(catalogue, fx.providers, createStore(), {
    loadPage: async (url) => {
      if (/ebay|aliexpress/.test(url)) throw new Error('Access denied');
      return fx.loadPage(url);
    },
  });
  const r = await f.search(car, mod);
  assert.ok(r.products.every((p) => p.source === 'retailers'));
  assert.deepEqual(
    r.sources.slice(0, 2).map((s) => s.exclusions['page blocked or unreadable']),
    [3, 1],
  );
  const html = resultsView(r.products, 'live', r.checked, null, r.sources);
  assert.match(html, /Search on eBay UK/);
  assert.match(html, /Search on AliExpress/);
  assert.match(html, /listings there have not been verified/);
  assert.match(new URL(r.sources[0].searchUrl).searchParams.get('_nkw'), /Audi A3 8V/);
});

test('marketplace tracking deduplicates the same listing without merging different variants', () => {
  assert.equal(
    canonical('https://www.ebay.co.uk/itm/some-spoiler/123456?hash=abc&var=22'),
    'https://www.ebay.co.uk/itm/123456?var=22',
  );
  assert.notEqual(
    canonical('https://www.ebay.co.uk/itm/123456?var=22'),
    canonical('https://www.ebay.co.uk/itm/123456?var=23'),
  );
  assert.equal(
    canonical('https://www.aliexpress.com/item/12345.html?sku_id=8&spm=foo'),
    'https://www.aliexpress.com/item/12345.html?sku_id=8',
  );
});

test('explicit full-spoiler and gloss-finish requests reject conflicting offers', async () => {
  const fx = comparisonFixture();
  const f = createFinder(catalogue, fx.providers, createStore(), fx);
  const full = await f.search(car, 'full gloss black spoiler');
  assert.equal(full.products.length, 1);
  assert.equal(full.products[0].kind, 'Full spoiler');
  const glossy = await f.search(car, 'gloss black spoiler');
  assert.ok(glossy.products.every((p) => p.variant !== 'Matt Black'));
});

test('Groq rate delays in the response body are honoured when Retry-After is absent', async () => {
  let attempts = 0;
  const p = createProviders({
    groqKey: 'fixture-key',
    fetchImpl: async () => {
      attempts++;
      if (attempts === 1)
        return new Response(
          JSON.stringify({
            error: { message: 'Token rate limit. Please try again in 0.001s.' },
          }),
          { status: 429 },
        );
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"products":[]}' }, finish_reason: 'stop' }],
        }),
        { status: 200 },
      );
    },
  });
  assert.deepEqual(await p.chat('Return JSON.', {}, { json: true }), {
    products: [],
  });
  assert.equal(attempts, 2);
});

test('finder extraction can use an available fallback after the primary model reaches its daily allowance', async () => {
  const models = [];
  const p = createProviders({
    groqKey: 'fixture-key',
    textModel: 'primary',
    fetchImpl: async (url, options) => {
      const request = JSON.parse(options.body);
      models.push(request.model);
      if (request.model === 'primary')
        return new Response(
          JSON.stringify({
            error: {
              message: 'Tokens per day limit. Please try again in 10m.',
            },
          }),
          { status: 429 },
        );
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"products":[]}' }, finish_reason: 'stop' }],
        }),
        { status: 200 },
      );
    },
  });
  const options = { json: true, fallbackModel: 'openai/gpt-oss-20b' };
  assert.deepEqual(await p.chat('Extract source facts.', {}, options), {
    products: [],
  });
  await p.chat('Extract more source facts.', {}, options);
  assert.deepEqual(models, ['primary', 'openai/gpt-oss-20b', 'openai/gpt-oss-20b']);
});

test('slash and tracking aliases of one listing do not create duplicate offers', async () => {
  const fx = comparisonFixture(),
    original = fx.providers.search;
  fx.providers.search = async (...args) => {
    const hits = await original(...args);
    return hits.flatMap((h) => [
      h,
      { ...h, url: h.url + '/' },
      { ...h, url: h.url + '?utm_source=duplicate' },
    ]);
  };
  const f = createFinder(catalogue, fx.providers, createStore(), fx);
  const r = await f.search(car, mod);
  assert.equal(r.products.length, 12);
  assert.equal(
    r.sources.reduce((n, s) => n + s.candidates, 0),
    12,
  );
});

test('numbered source lines preserve exact fitment and prices without rewritten quotes', async () => {
  const fx = comparisonFixture();
  fx.providers.chat = async (_, input) => ({
    products: input.pages.map((page) => {
      const original = fx.items.find((i) => i.url === page.url).claim;
      const fitLine = page.lines.find(
        ([, s]) => s === 'Fits Audi A3 8V Sportback 5-door 2013-2020.',
      )?.[0];
      const priceLine = page.lines.find(([, s]) => s.startsWith('Product offer £'))?.[0];
      return {
        ...original,
        index: page.index,
        fitQuote: undefined,
        priceQuote: undefined,
        fitLine,
        priceLine,
      };
    }),
  });
  const f = createFinder(catalogue, fx.providers, createStore(), fx);
  const r = await f.search(car, mod);
  assert.equal(r.products.length, 12);
  assert.equal(r.products.find((p) => p.url === fx.items[0].url).pricePence, 4000);
  assert.ok(
    r.products.every((p) => p.fit.evidence === 'Fits Audi A3 8V Sportback 5-door 2013-2020.'),
  );
});

test('S-Line requirements stay conditional until trim is known, and carbon-look pages do not supply plain gloss-black prices', async () => {
  const fx = comparisonFixture(),
    item = fx.items[0];
  item.page.evidence += '\nFits Audi A3 S-Line Sportback 8V 2013-2020.';
  item.claim.fitQuote = 'Fits Audi A3 S-Line Sportback 8V 2013-2020.';
  const f = createFinder(catalogue, fx.providers, createStore(), fx);
  const r = await f.search(car, mod);
  assert.equal(r.products.find((p) => p.url === item.url).fit.status, 'conditional');
  assert.match(r.products.find((p) => p.url === item.url).fit.question, /S-Line/);
  item.page.title = 'Audi A3 8V Carbon Fibre Look Spoiler';
  const changed = createFinder(catalogue, fx.providers, createStore(), fx);
  assert.ok(
    !(await changed.search(car, 'gloss black spoiler')).products.some((p) => p.url === item.url),
  );
});

test('listing headings and product descriptions are not presented as box contents or postage', async () => {
  const fx = comparisonFixture(),
    item = fx.items[4];
  item.page.evidence += '\nFinish\nPackage Includes\nKey Features';
  item.claim.contents = [
    { label: 'Finish', quote: 'Finish' },
    { label: 'Package Includes', quote: 'Package Includes' },
    { label: 'Adhesive', quote: 'Key Features' },
  ];
  item.claim.deliveryQuote = item.page.title;
  item.claim.deliveryTimeQuote = item.page.title;
  item.page.evidence +=
    '\nEnhance the rear styling, delivering an exquisite visual upgrade exclusively for this hatchback.';
  item.page.retailer = 'Independent retailer';
  item.claim.seller = 'Comparison Works';
  item.claim.sellerQuote = 'Manufacturer Comparison Works';
  const f = createFinder(catalogue, fx.providers, createStore(), fx);
  const result = (await f.search(car, mod)).products.find((p) => p.url === item.url);
  const p = await f.product(result.id);
  assert.deepEqual(p.contents, []);
  assert.doesNotMatch(result.whyChoose, /Included/);
  assert.equal(result.deliveryNote, '');
  assert.equal(result.deliveryTime, '');
  assert.equal(result.seller, 'Independent retailer');
});
