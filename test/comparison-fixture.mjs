import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { parsePage } from '../lib/sources.mjs';

export const car = '2018 Audi A3 8V Sportback 5-door',
  mod = 'black rear spoiler';
const fitQuote = 'Fits Audi A3 8V Sportback 5-door 2013-2020.';
export function comparisonFixture() {
  const calls = { search: [], maxConcurrent: 0, active: 0 };
  const items = Array.from({ length: 12 }, (_, i) => {
    const source = i < 3 ? 'ebay' : i === 3 ? 'aliexpress' : 'retailers';
    const url =
      source === 'ebay'
        ? 'https://www.ebay.co.uk/itm/' + (123456780001 + i)
        : source === 'aliexpress'
          ? 'https://www.aliexpress.com/item/1005000000000001.html'
          : 'https://supplier-' + (i % 3) + '.co.uk/products/spoiler-' + i;
    const mpn = i < 2 ? 'CAP-1' : 'CAP-' + i;
    const variant = i === 2 ? 'Matt Black' : 'Gloss Black';
    const price = i === 3 ? null : (40 + i * 10).toFixed(2);
    const postage = i === 0 ? 20 : i === 1 ? 0 : i === 5 ? null : 5;
    const kind = i === 8 ? 'Full spoiler' : 'Spoiler extension';
    const name = 'Comparison Works ' + variant + ' ' + kind + ' ' + mpn;
    const seller =
      source === 'ebay'
        ? 'Seller ' + (i + 1)
        : source === 'aliexpress'
          ? 'Ali Parts'
          : 'Supplier ' + (i % 3);
    const pack = '1 piece';
    const shipping =
      postage == null
        ? 'Delivery calculated at checkout.'
        : postage === 0
          ? 'Free UK delivery.'
          : 'UK delivery £' + postage.toFixed(2) + '.';
    const text = [
      fitQuote,
      variant,
      kind,
      'Pack 1 piece.',
      'ABS plastic.',
      'Mounts with supplied adhesive tape.',
      'Includes adhesive tape.',
      shipping,
      'Dispatch within 2 working days.',
      'Returns accepted within 30 days.',
      'Manufacturer warranty 12 months.',
      'Seller ' + seller + '. Seller feedback 99.7% positive, 12,345 ratings.',
      ...(i === 3 ? ['From £4.00 for unpainted 1 piece. Gloss Black pack price unavailable.'] : []),
    ];
    const ld = {
      '@type': 'Product',
      name,
      brand: 'Comparison Works',
      sku: mpn,
      mpn,
      offers: price ? { price, priceCurrency: 'GBP' } : undefined,
    };
    const page = parsePage(
      '<head><script type="application/ld+json">' +
        JSON.stringify(ld) +
        '</script></head><main><h1>' +
        name +
        '</h1>' +
        text.map((t) => '<p>' + t + '</p>').join('') +
        '</main>',
      url,
    );
    const claim = {
      manufacturer: 'Comparison Works',
      partNumber: mpn,
      mpn,
      mpnQuote: 'Manufacturer part number ' + mpn,
      variant,
      kind,
      kindQuote: kind,
      fitStatus: 'listed',
      fitQuote,
      fitWhy: fitQuote,
      pack,
      packQuote: 'Pack 1 piece.',
      material: 'ABS plastic',
      materialQuote: 'ABS plastic.',
      method: 'Mounts with supplied adhesive tape.',
      methodQuote: 'Mounts with supplied adhesive tape.',
      priceQuote: price ? 'Product offer £' + price : null,
      contents: [{ label: 'Adhesive tape', quote: 'Includes adhesive tape.' }],
      deliveryQuote: shipping,
      deliveryTimeQuote: 'Dispatch within 2 working days.',
      seller,
      sellerQuote: 'Seller ' + seller + '.',
      sellerFeedback: {
        positivePercent: 99.7,
        count: 12345,
        quote: 'Seller feedback 99.7% positive, 12,345 ratings.',
      },
      returnsQuote: 'Returns accepted within 30 days.',
      warrantyQuote: 'Manufacturer warranty 12 months.',
    };
    return { source, url, page, claim };
  });
  const providers = {
    async search(query, n, options = {}) {
      calls.search.push({ query, n, options });
      calls.active++;
      calls.maxConcurrent = Math.max(calls.maxConcurrent, calls.active);
      await new Promise((r) => setTimeout(r, 5));
      calls.active--;
      if (/manufacturer fitting/i.test(query)) return [];
      const source = options.includeDomains?.includes('ebay.co.uk')
        ? 'ebay'
        : options.includeDomains
          ? 'aliexpress'
          : 'retailers';
      return items
        .filter((i) => i.source === source)
        .map((i) => ({ url: i.url, title: i.page.title }));
    },
    async chat(_, input) {
      if (input.mod)
        return {
          products: input.pages.map((p) => ({
            ...items.find((i) => i.url === p.url).claim,
            index: p.index,
          })),
        };
      return { match: false };
    },
    async extract() {
      return [];
    },
  };
  return {
    calls,
    items,
    providers,
    loadPage: async (url) => items.find((i) => i.url === url).page,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const server = createApp(await readCatalogue(), comparisonFixture()).listen(0, '127.0.0.1', () =>
    console.log('http://127.0.0.1:' + server.address().port),
  );
}
