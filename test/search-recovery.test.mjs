import assert from 'node:assert/strict';
import test from 'node:test';
import { readCatalogue } from '../lib/builds.mjs';
import { createFinder } from '../lib/finder.mjs';
import { parsePage } from '../lib/sources.mjs';
import { createStore } from '../lib/store.mjs';

const catalogue = await readCatalogue();
const car = '2014 BMW 1 series, 5 door',
  mod = 'rear spoiler';
const shop = 'https://test-supplier.co.uk';
const offer = shop + '/products/f20-five-door-spoiler';
const fitQuote = 'BMW 1 Series F20 5 Door Hatchback Pre LCI (2012 - 2014)';
const name = 'Gloss black rear spoiler for BMW 1 Series';
function listing(url, title, price) {
  const product = {
    '@type': 'Product',
    name: title,
    sku: 'VK04',
    offers: price ? { price, priceCurrency: 'GBP' } : undefined,
  };
  return parsePage(
    `<html><head><script type="application/ld+json">${JSON.stringify(product)}</script></head><body><main><h1>${title}</h1><p>${fitQuote}</p><p>This gloss black spoiler is supplied as a single part.</p></main></body></html>`,
    url,
  );
}
function claim(index, price) {
  return {
    index,
    fitStatus: 'listed',
    fitQuote,
    fitWhy: fitQuote,
    variant: 'gloss black',
    priceQuote: price ? 'Product offer £' + price : null,
  };
}

test('the exact five-door search recovers a retailer product after unrelated models and access checks', async () => {
  const gate = 'https://www.ebay.co.uk/itm/100',
    collection = shop + '/collections/f20-spoilers';
  const wrong = shop + '/products/other-series',
    facelift = shop + '/products/facelift-only';
  const sources = new Map([
    [
      gate,
      parsePage(
        '<title>Checking your browser before you access eBay.</title><main>Confirm you are human.</main>',
        'https://www.ebay.co.uk/splashui/challenge',
      ),
    ],
    [wrong, listing(wrong, 'Rear spoiler for BMW 5 Series G30', '18.99')],
    [facelift, listing(facelift, 'BMW 1 Series F20 rear spoiler 2015–2019', '15.99')],
    [
      collection,
      parsePage(
        `<main><h1>BMW spoilers from £10</h1><a href="${offer}">${name}</a><a href="https://other.co.uk/products/1">Other</a></main>`,
        collection,
      ),
    ],
    [offer, listing(offer, name, '94.95')],
  ]);
  const lookups = [],
    reads = [],
    batches = [];
  const providers = {
    async refineQuery() {
      return 'F20';
    },
    async search(q, n, options) {
      lookups.push({ q, options });
      if (options.includeDomains?.includes('aliexpress.com')) return [];
      return !options.includeDomains
        ? [
            { url: collection, title: 'BMW F20 spoilers' },
            { url: facelift, title: 'BMW 1 Series facelift spoilers' },
          ]
        : [
            { url: gate, title: 'BMW 1 Series F20 spoilers' },
            {
              url: 'https://www.ebay.co.uk/b/bn_5',
              title: 'Rear spoilers for BMW 1 Series F20',
            },
            { url: wrong, title: 'BMW 5 Series G30 rear spoiler' },
          ];
    },
    async extract(urls) {
      assert.deepEqual(urls, [gate]);
      return [
        {
          url: gate,
          raw_content:
            '# Checking your browser before you access eBay.\n' + 'Access check. '.repeat(18),
        },
      ];
    },
    async chat(_, input) {
      assert.equal(input.car, car);
      batches.push(input.pages);
      return { products: [claim(0, '94.95')] };
    },
  };
  const f = createFinder(catalogue, providers, createStore(), {
    loadPage: async (u) => {
      reads.push(u);
      return sources.get(u);
    },
  });
  const { products, checked } = await f.search(car, mod);
  assert.equal(lookups.length, 9);
  assert.match(lookups[0].q, /1 series.*F20/i);
  assert.match(lookups[1].q, /F20/);
  assert.equal(lookups[6].options.excludeDomains, undefined);
  assert.deepEqual(
    batches.flat().map((p) => p.url),
    [offer],
  );
  assert.equal(checked, 1);
  assert.equal(products[0].pricePence, 9495);
  assert.equal(products[0].fit.evidence, fitQuote);
  assert.equal(products[0].url, offer);
  assert.ok(!reads.some((u) => u.includes('other.co.uk')));
});

test('a fitment-only result is kept while the finder looks for a priced option', async () => {
  const quoteURL = shop + '/products/quote';
  const sources = new Map([
    [quoteURL, listing(quoteURL, name + ' made to order', null)],
    [offer, listing(offer, name, '94.95')],
  ]);
  let searches = 0;
  const providers = {
    async search(q, n, options) {
      searches++;
      return options.includeDomains
        ? []
        : [
            { url: quoteURL, title: name },
            { url: offer, title: name },
          ];
    },
    async chat(_, input) {
      return {
        products: input.pages.map((p, i) => claim(i, p.url === offer ? '94.95' : null)),
      };
    },
  };
  const f = createFinder(catalogue, providers, createStore(), {
    loadPage: async (u) => sources.get(u),
  });
  const r = await f.search(car, mod);
  assert.equal(searches, 9);
  assert.deepEqual(
    r.products.map((p) => p.pricePence),
    [9495, null],
  );
});

test('a blocked retailer is reported as unread and transient empty results expire promptly', async () => {
  let searches = 0,
    time = 0,
    blocked = false;
  const providers = {
    async search(q, n, options) {
      searches++;
      if (options.includeDomains) return [];
      return blocked ? [{ url: offer, title: name }] : [];
    },
    async extract() {
      return [];
    },
  };
  const f = createFinder(catalogue, providers, createStore(), {
    now: () => time,
    loadPage: async () => parsePage('<h1>Just a moment...</h1>', offer),
  });
  const empty = await f.search(car, mod);
  assert.deepEqual(empty.products, []);
  assert.equal(empty.checked, 0);
  assert.equal(searches, 9);
  await f.search(car, mod);
  assert.equal(searches, 9);
  time += 21000;
  blocked = true;
  const unread = await f.search(car, mod);
  assert.equal(
    unread.sources.find((s) => s.id === 'retailers').exclusions['page blocked or unreadable'],
    1,
  );
  assert.equal(unread.products.length, 0);
  assert.equal(searches, 18);
});

test('repeat searches can rediscover known URLs but must recheck current fitment and price', async () => {
  const store = createStore();
  let now = 0,
    price = '94.95',
    title = name;
  const makeFinder = () =>
    createFinder(
      catalogue,
      {
        async search() {
          return now === 0 ? [{ url: offer, title: name }] : [];
        },
        async chat(_, input) {
          return { products: input.pages.map((p, i) => claim(i, price)) };
        },
      },
      store,
      { now: () => now, loadPage: async (u) => listing(u, title, price) },
    );
  assert.equal((await makeFinder().search(car, mod)).products[0].pricePence, 9495);
  price = '99.50';
  now += 9 * 60 * 1000;
  assert.equal((await makeFinder().search(car, mod)).products[0].pricePence, 9950);
  title = 'BMW 1 Series rear spoiler 2015–2019';
  now += 9 * 60 * 1000;
  assert.equal((await makeFinder().search(car, mod)).products.length, 0);
});
