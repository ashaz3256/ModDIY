import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { affiliateRules, affiliateUrl, parseAffiliateConfig } from '../lib/affiliate.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createFinder, productCard } from '../lib/finder.mjs';
import { parsePage } from '../lib/sources.mjs';
import { createStore } from '../lib/store.mjs';
import { productView } from '../public/views.js';

const rules = (config) => parseAffiliateConfig(JSON.stringify(config));
const listing = 'https://www.maxtondesign.co.uk/body-kits/cap?utm_source=x';

test('off by default: no setting means no tagged link', () => {
  assert.equal(affiliateRules({}).size, 0);
  assert.equal(affiliateUrl(affiliateRules({}), listing), null);
  assert.equal(affiliateUrl(undefined, listing), null);
});

test('a host template wraps the encoded listing URL and tag', () => {
  const r = rules({
    'maxtondesign.co.uk': { template: 'https://network.example/click?id={tag}&to={url}', tag: 'TEST TAG' },
  });
  const out = new URL(affiliateUrl(r, listing));
  assert.equal(out.hostname, 'network.example');
  assert.equal(out.searchParams.get('id'), 'TEST TAG');
  assert.equal(out.searchParams.get('to'), listing);
});

test('a parameter rule adds one query parameter and keeps the rest of the link', () => {
  const r = rules({ 'maxtondesign.co.uk': { param: 'aff', value: 'abc' } });
  const out = new URL(affiliateUrl(r, listing));
  assert.equal(out.hostname, 'www.maxtondesign.co.uk');
  assert.equal(out.searchParams.get('aff'), 'abc');
  assert.equal(out.searchParams.get('utm_source'), 'x');
});

test('a params rule adds every eBay Partner Network parameter and keeps the variation id', () => {
  const r = rules({
    ebay: { params: { mkevt: '1', mkcid: '1', mkrid: '710-53481-19255-0', campid: '5338000000', toolid: '10001', customid: 'moddiy' } },
  });
  for (const item of ['https://www.ebay.co.uk/itm/123456789012', 'https://www.ebay.co.uk/itm/123456789012?var=42']) {
    const out = new URL(affiliateUrl(r, item));
    assert.equal(out.hostname, 'www.ebay.co.uk');
    assert.equal(out.pathname, '/itm/123456789012');
    assert.equal(out.searchParams.get('mkevt'), '1');
    assert.equal(out.searchParams.get('mkcid'), '1');
    assert.equal(out.searchParams.get('mkrid'), '710-53481-19255-0');
    assert.equal(out.searchParams.get('campid'), '5338000000');
    assert.equal(out.searchParams.get('toolid'), '10001');
    assert.equal(out.searchParams.get('customid'), 'moddiy');
    if (item.includes('var=')) assert.equal(out.searchParams.get('var'), '42');
  }
});

test('a params rule with any bad entry is dropped whole', () => {
  for (const params of [{}, [], { campid: '' }, { campid: 5 }, { 'bad name': '1', campid: '2' }, { campid: '1', mkevt: null }])
    assert.equal(parseAffiliateConfig(JSON.stringify({ ebay: { params } })).size, 0, JSON.stringify(params));
  const many = Object.fromEntries(Array.from({ length: 13 }, (_, i) => ['p' + i, 'v']));
  assert.equal(parseAffiliateConfig(JSON.stringify({ ebay: { params: many } })).size, 0, 'too many parameters');
});

test('lane ids match marketplaces, hosts match their subdomains, and a host beats a lane', () => {
  const r = rules({
    ebay: 'https://network.example/ebay?to={url}',
    'example.co.uk': { param: 'ref', value: 'r' },
    'shop.example.co.uk': { param: 'ref', value: 'specific' },
  });
  assert.match(affiliateUrl(r, 'https://www.ebay.co.uk/itm/123'), /^https:\/\/network\.example\/ebay\?to=/);
  assert.equal(new URL(affiliateUrl(r, 'https://www.example.co.uk/p')).searchParams.get('ref'), 'r');
  assert.equal(new URL(affiliateUrl(r, 'https://shop.example.co.uk/p')).searchParams.get('ref'), 'specific');
  assert.equal(affiliateUrl(r, 'https://www.aliexpress.com/item/1.html'), null, 'no rule for AliExpress');
  assert.equal(affiliateUrl(r, 'https://other.co.uk/p'), null);
});

test('bad settings switch tagging off instead of breaking links', () => {
  for (const text of ['', 'not json', '[]', '"x"', '{"a":1}', '{"x.co.uk":{"param":"a b","value":"1"}}', '{"x.co.uk":{"template":5}}'])
    assert.equal(parseAffiliateConfig(text).size, 0, text);
  // A template that produces something unsafe or non-https is refused at use time.
  assert.equal(affiliateUrl(rules({ 'x.co.uk': 'http://network.example/?u={url}' }), 'https://x.co.uk/p'), null);
  assert.equal(affiliateUrl(rules({ 'x.co.uk': 'https://127.0.0.1/?u={url}' }), 'https://x.co.uk/p'), null);
  assert.equal(affiliateUrl(rules({ 'x.co.uk': 'javascript:alert(1)//{url}' }), 'https://x.co.uk/p'), null);
  assert.equal(affiliateUrl(rules({ 'x.co.uk': { param: 'a', value: 'b' } }), 'http://localhost/p'), null);
});

test('a card carries the tagged link separately and never alters the real URL', () => {
  const r = rules({ 'fixture.co.uk': { param: 'aff', value: 'zz' } });
  const product = { id: 'a'.repeat(32), url: 'https://fixture.co.uk/p', evidence: 'x', links: [], costs: [], fit: { status: 'listed' } };
  const tagged = productCard(product, r);
  assert.equal(tagged.url, 'https://fixture.co.uk/p');
  assert.equal(tagged.outboundUrl, 'https://fixture.co.uk/p?aff=zz');
  assert.equal(tagged.affiliate, true);
  const plain = productCard(product);
  assert.equal('outboundUrl' in plain, false);
  assert.equal('affiliate' in plain, false);
});

const catalogue = await readCatalogue();
const url = 'https://fixture.co.uk/products/golf-mk7-mirror-caps';
const fitLine = 'Fits Volkswagen Golf Mk7 GTI 2013-2017';
const page = parsePage(
  `<html><head><script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'Golf Mk7 mirror caps', sku: 'GC-1', offers: { price: '40.00', priceCurrency: 'GBP' } })}</script></head><body><main><h1>Golf Mk7 mirror caps</h1><p>${fitLine}</p></main></body></html>`,
  url,
);
const providers = {
  async refineQuery() {
    return '';
  },
  async search(q, n, o) {
    return o.includeDomains ? [] : [{ url, title: 'Golf Mk7 mirror caps' }];
  },
  async extract() {
    return [];
  },
  async chat(p, data) {
    return {
      products: data.pages.map(({ index }) => ({ index, variant: 'Gloss black', fitStatus: 'listed', fitQuote: fitLine, fitWhy: fitLine, priceQuote: 'Product offer £40.00' })),
    };
  },
};
const car = '2016 Volkswagen Golf Mk7 GTI',
  mod = 'mirror caps';

test('search results: tagging does not change product identity, and the page marks the link as sponsored', async () => {
  const plainFinder = createFinder(catalogue, providers, createStore(), { loadPage: async () => page, affiliate: new Map() });
  const taggedFinder = createFinder(catalogue, providers, createStore(), {
    loadPage: async () => page,
    affiliate: rules({ 'fixture.co.uk': { param: 'aff', value: 'zz' } }),
  });
  const [plain] = (await plainFinder.search(car, mod)).products;
  const [tagged] = (await taggedFinder.search(car, mod)).products;
  assert.equal(tagged.id, plain.id, 'same product id with or without a tag');
  assert.equal(tagged.url, plain.url);
  assert.equal(plain.outboundUrl, undefined);
  assert.equal(tagged.outboundUrl, url + '?aff=zz');
  const html = productView(tagged);
  assert.match(html, /rel="sponsored noopener noreferrer" href="https:\/\/fixture\.co\.uk\/products\/golf-mk7-mirror-caps\?aff=zz"/);
  assert.match(html, /Affiliate link/);
  const clean = productView(plain);
  assert.doesNotMatch(clean, /sponsored|Affiliate link|aff=zz/);
  assert.match(clean, new RegExp('href="' + url.replaceAll('.', '\\.') + '"'));
});

test('the product endpoint returns the tagged link too', async (t) => {
  const server = createApp(catalogue, {
    providers,
    loadPage: async () => page,
    affiliate: rules({ 'fixture.co.uk': { param: 'aff', value: 'zz' } }),
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const search = await (await fetch(origin + '/api/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ car, mod }) })).json();
  const item = await (await fetch(origin + '/api/products/' + search.products[0].id)).json();
  assert.equal(item.outboundUrl, url + '?aff=zz');
  assert.equal(item.url, url);
});

test('no affiliate id is committed to the repository', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../lib/affiliate.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /campid|tag=|partnerId|awin|amzn/i);
});

test('programme IDs switch on ready-made eBay and Awin rules, and nothing else', async () => {
  const { programmeConfig } = await import('../lib/affiliate-programmes.mjs');
  assert.deepEqual(programmeConfig({}), {});
  const env = { EBAY_CAMPAIGN_ID: ' 5338000000 ', AWIN_PUBLISHER_ID: '123456', AWIN_PROGRAMMES: 'AliExpress, eurocarparts, unknown' };
  const r = affiliateRules(env);
  assert.deepEqual([...r.keys()].sort(), ['aliexpress', 'ebay', 'eurocarparts.com']);

  const ebay = new URL(affiliateUrl(r, 'https://www.ebay.co.uk/itm/123456789012?var=7'));
  assert.equal(ebay.hostname, 'www.ebay.co.uk');
  assert.equal(ebay.searchParams.get('campid'), '5338000000');
  assert.equal(ebay.searchParams.get('mkrid'), '710-53481-19255-0');
  assert.equal(ebay.searchParams.get('var'), '7');

  const item = 'https://www.aliexpress.com/item/1005001234567890.html';
  const ali = new URL(affiliateUrl(r, item));
  assert.equal(ali.hostname, 'www.awin1.com');
  assert.equal(ali.searchParams.get('awinmid'), '7035');
  assert.equal(ali.searchParams.get('awinaffid'), '123456');
  assert.equal(ali.searchParams.get('ued'), item);
  assert.equal(new URL(affiliateUrl(r, 'https://www.eurocarparts.com/p/brake-pads')).searchParams.get('awinmid'), '3997');
  assert.equal(affiliateUrl(r, 'https://www.demon-tweeks.com/p'), null, 'Demon Tweeks not listed as approved');
});

test('programme IDs must be digits, Awin needs approved advertisers, and AFFILIATE_LINKS wins', () => {
  assert.equal(affiliateRules({ EBAY_CAMPAIGN_ID: 'abc' }).size, 0);
  assert.equal(affiliateRules({ EBAY_CAMPAIGN_ID: '12&x=1' }).size, 0);
  assert.equal(affiliateRules({ AWIN_PUBLISHER_ID: '123456' }).size, 0, 'no advertiser listed');
  assert.equal(affiliateRules({ AWIN_PUBLISHER_ID: 'x', AWIN_PROGRAMMES: 'aliexpress' }).size, 0);
  const r = affiliateRules({
    EBAY_CAMPAIGN_ID: '5338000000',
    AFFILIATE_LINKS: JSON.stringify({ ebay: { param: 'ref', value: 'override' } }),
  });
  assert.equal(new URL(affiliateUrl(r, 'https://www.ebay.co.uk/itm/1')).searchParams.get('ref'), 'override');
  assert.equal(new URL(affiliateUrl(r, 'https://www.ebay.co.uk/itm/1')).searchParams.get('campid'), null);
});

test('the programme presets hold advertiser IDs only, never the owner\'s own IDs', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../lib/affiliate-programmes.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /awinaffid=\d|campid: '\d|campid=\d|tag: '\d/i);
});
