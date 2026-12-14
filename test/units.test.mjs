import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  canonical,
  clean,
  fold,
  fingerprint,
  fromExtraction,
  hasQuote,
  inclusivePrice,
  parsePage,
} from '../lib/sources.mjs';
import {
  conflictsWithCar,
  exclude,
  marketplaceSearch,
  relevance,
  searchQueries,
  searchWords,
  sourceOf,
  synonyms,
} from '../lib/discovery.mjs';
import { deliveryCautions, itemLabel, describeOffer } from '../lib/offer-details.mjs';
import { publicUrl, WorkshopError } from '../lib/providers.mjs';
import { validPhoto } from '../lib/fit-help.mjs';
import { createStore } from '../lib/store.mjs';
import { guideInfo, matchBuild, buildSheet, readCatalogue } from '../lib/builds.mjs';
import { estimate, parsePence } from '../public/costs.js';

test('clean, fold, fingerprint and hasQuote normalise text safely', () => {
  assert.equal(clean('  a \n\t b  '), 'a b');
  assert.equal(clean(null), '');
  assert.equal(clean(42), '');
  assert.equal(fold('Gloss–Black ’X’'), "gloss-black 'x'");
  assert.equal(fingerprint('x').length, 32);
  assert.equal(fingerprint('x'), fingerprint('x'));
  assert.notEqual(fingerprint('x'), fingerprint('y'));
  assert.equal(hasQuote('Fits  Golf Mk7 GTI', 'golf mk7'), true);
  assert.equal(hasQuote('Fits Golf Mk7', 'Golf Mk6'), false);
  // Quotes shorter than three characters never count as evidence.
  assert.equal(hasQuote('Fits Golf Mk7', 'Go'), false);
  assert.equal(hasQuote('Fits Golf Mk7', ''), false);
  assert.equal(hasQuote('Fits Golf Mk7', undefined), false);
});

test('canonical strips tracking and reduces eBay and AliExpress listings to their id', () => {
  assert.equal(
    canonical('https://www.ebay.co.uk/itm/Some-Title/1234567890?hash=abc&utm_source=x#top'),
    'https://www.ebay.co.uk/itm/1234567890',
  );
  assert.equal(
    canonical('https://www.ebay.co.uk/itm/1234567890?var=55&mkevt=1'),
    'https://www.ebay.co.uk/itm/1234567890?var=55',
  );
  assert.equal(
    canonical('https://www.aliexpress.com/item/100500.html?spm=a&sku_id=9&gatewayAdapt=glo2'),
    'https://www.aliexpress.com/item/100500.html?sku_id=9',
  );
  assert.equal(
    canonical('https://shop.example.co.uk/p?b=2&a=1&gclid=zzz&fbclid=1&srsltid=2'),
    'https://shop.example.co.uk/p?a=1&b=2',
  );
});

test('inclusivePrice only returns a single unambiguous VAT-inclusive price line', () => {
  assert.equal(inclusivePrice('Title\n£135.60 (inc. VAT)\nmore'), '£135.60 (inc. VAT)');
  assert.equal(inclusivePrice('£1,135.60 including VAT'), '£1,135.60 including VAT');
  assert.equal(inclusivePrice('£10.00 inc VAT\n£12.00 inc VAT'), '');
  assert.equal(inclusivePrice('£10.00 ex VAT'), '');
  assert.equal(inclusivePrice('no prices here'), '');
});

test('parsePage reads schema.org product data, rejects collections and finds manual links', () => {
  const ld = {
    '@type': 'Product',
    name: 'Spoiler Cap V.1',
    sku: 'ABC-1',
    mpn: 'MPN-1',
    brand: { name: 'Maxton' },
    offers: {
      price: '129.00',
      priceCurrency: 'GBP',
      seller: { name: 'Maxton Design' },
      hasMerchantReturnPolicy: { applicableCountry: 'GB', merchantReturnDays: 30 },
      shippingDetails: {
        shippingDestination: { addressCountry: 'GB' },
        shippingRate: { currency: 'GBP', value: '5.00' },
      },
    },
  };
  const html = `<html><head><title>Spoiler Cap V.1 | Maxton</title>
    <script type="application/ld+json">${JSON.stringify(ld)}</script></head>
    <body><main><h1>Spoiler Cap V.1</h1><p>Fits Ford Fiesta ST Mk8.</p>
    <a href="/pdf/manual.pdf">Fitting manual</a><a href="/about">About</a></main></body></html>`;
  const page = parsePage(html, 'https://shop.example.co.uk/products/cap?utm_source=a');
  assert.equal(page.url, 'https://shop.example.co.uk/products/cap');
  assert.equal(page.title, 'Spoiler Cap V.1');
  assert.equal(page.manufacturer, 'Maxton');
  assert.equal(page.partNumber, 'MPN-1');
  assert.equal(page.listingEligible, true);
  assert.equal(page.variantCount, 1);
  assert.match(page.evidence, /Product offer £129\.00/);
  assert.match(page.evidence, /UK listed delivery £5\.00/);
  assert.match(page.evidence, /UK returns within 30 days/);
  assert.match(page.evidence, /Seller Maxton Design/);
  assert.deepEqual(
    page.links.map((l) => l.url),
    ['https://shop.example.co.uk/pdf/manual.pdf'],
  );

  const collection = parsePage(
    '<html><head><title>All caps</title></head><body><main><h1>Caps</h1></main></body></html>',
    'https://shop.example.co.uk/collections/caps',
  );
  assert.equal(collection.listingEligible, false);
});

test('parsePage survives malformed markup, bad JSON-LD and empty documents', () => {
  const bad = parsePage(
    '<html><head><script type="application/ld+json">{not json</script></head><body><h1>Cap</h1><div>unclosed',
    'https://shop.example.co.uk/products/x',
  );
  assert.equal(bad.title, 'Cap');
  assert.equal(bad.variantCount, 0);
  const empty = parsePage('', 'https://shop.example.co.uk/products/x');
  assert.equal(empty.title, '');
  assert.equal(typeof empty.evidence, 'string');
});

test('fromExtraction rejects thin or untitled content and keeps manual links', () => {
  assert.equal(fromExtraction({ url: 'https://shop.example.co.uk/p', raw_content: 'short' }, 'x'), null);
  assert.equal(fromExtraction({ url: 'http://localhost/p', raw_content: 'x'.repeat(200) }, 'x'), null);
  assert.equal(
    fromExtraction({ url: 'https://shop.example.co.uk/p', raw_content: 'y'.repeat(200) }, 'No title here'),
    null,
  );
  const raw =
    '# Gloss Black Mirror Caps\n£45.00\nFits Golf Mk7 2013-2017\n[Fitting manual](https://shop.example.co.uk/manual.pdf)\n' +
    'padding '.repeat(30);
  const page = fromExtraction({ url: 'https://www.shop.example.co.uk/p', raw_content: raw }, 'ignored');
  assert.equal(page.title, 'Gloss Black Mirror Caps');
  assert.equal(page.retailer, 'shop.example.co.uk');
  assert.equal(page.links[0].url, 'https://shop.example.co.uk/manual.pdf');
  assert.match(page.evidence, /£45\.00/);
});

test('sourceOf routes hosts to their lane', () => {
  assert.equal(sourceOf('https://www.ebay.co.uk/itm/1'), 'ebay');
  assert.equal(sourceOf('https://ebay.com/itm/1'), 'ebay');
  assert.equal(sourceOf('https://www.aliexpress.com/item/1.html'), 'aliexpress');
  assert.equal(sourceOf('https://fr.aliexpress.com/item/1.html'), 'aliexpress');
  assert.equal(sourceOf('https://notebay.co.uk/x'), 'retailers');
  assert.equal(sourceOf('https://shop.example.co.uk/x'), 'retailers');
});

test('search words and queries normalise doors, dedupe words and add synonyms', () => {
  assert.equal(searchWords('2019 VW Golf 5 door, GTI', 'mirror caps'), '2019 VW Golf 5-door GTI mirror caps');
  assert.equal(searchWords('Golf Golf', 'golf caps'), 'Golf caps');
  assert.equal(synonyms('gloss black roof spoiler'), 'rear roof spoiler wing');
  assert.equal(synonyms('spoiler lip'), 'spoiler extension lip cap');
  assert.equal(synonyms('mirror caps'), 'wing mirror caps covers');
  assert.equal(synonyms('front splitter'), 'front splitter lip');
  assert.equal(synonyms('wheels'), '');
  const q = searchQueries('2016 VW Golf Mk7 GTI hatchback', 'gloss black mirror caps');
  assert.ok(q.length >= 2 && q.length <= 3);
  assert.equal(new Set(q).size, q.length, 'queries are distinct');
  // With a generation code the year is dropped from the concise query.
  assert.doesNotMatch(q[0], /2016/);
  const noGen = searchQueries('2016 Skoda Fabia', 'spoiler');
  assert.match(noGen[0], /2016/);
});

test('marketplaceSearch builds labelled direct search links', () => {
  const ebay = new URL(marketplaceSearch('ebay', 'golf mk7 caps'));
  assert.equal(ebay.hostname, 'www.ebay.co.uk');
  assert.equal(ebay.searchParams.get('_nkw'), 'golf mk7 caps');
  const ali = new URL(marketplaceSearch('aliexpress', 'golf mk7 caps'));
  assert.equal(ali.searchParams.get('SearchText'), 'golf mk7 caps');
});

test('relevance rewards the modification and car words in the title and path', () => {
  const page = (title, path, extra = {}) => ({
    title,
    url: 'https://shop.example.co.uk' + path,
    ...extra,
  });
  const good = relevance(page('Golf Mk7 mirror caps', '/products/golf-mk7-mirror-caps'), 'Golf Mk7', 'mirror caps');
  const bad = relevance(page('Floor mats', '/products/mats'), 'Golf Mk7', 'mirror caps');
  assert.ok(good > bad);
  const withExtras = relevance(page('Mats', '/p', { partNumber: 'X1', image: 'i' }), 'Golf', 'mirror');
  assert.equal(withExtras, 2);
});

test('exclude counts reasons', () => {
  const stat = { exclusions: {} };
  exclude(stat, 'duplicate listing');
  exclude(stat, 'duplicate listing');
  exclude(stat, 'page blocked or unreadable', 3);
  assert.deepEqual(stat.exclusions, { 'duplicate listing': 2, 'page blocked or unreadable': 3 });
});

test('item labels reject bare headings', () => {
  assert.equal(itemLabel('Delivery'), false);
  assert.equal(itemLabel('What’s included:'), false);
  assert.equal(itemLabel('Product description'), false);
  assert.equal(itemLabel('Pair of mirror caps'), true);
  assert.equal(itemLabel('Cleaning pad'), true);
});

test('deliveryCautions flags thresholds, regions and checkout-calculated postage', () => {
  const page = (evidence) => ({ evidence });
  assert.equal(deliveryCautions(page('Free UK delivery')).length, 0);
  assert.equal(deliveryCautions(page('Free delivery on orders over £50')).length, 1);
  assert.equal(deliveryCautions(page('Shipping calculated at checkout')).length, 1);
  assert.equal(deliveryCautions(page('Highlands and islands surcharge £10 delivery')).length, 1);
  assert.equal(deliveryCautions(page('Delivery to some postcodes is excluded')).length, 1);
});

test('describeOffer groups identical kits and never invents pack, feedback or delivery', () => {
  const page = {
    url: 'https://shop.example.co.uk/products/a',
    evidence: 'Gloss cap\nSeller feedback 99.5% positive (1,204 ratings)\nPair of caps',
    description: 'Made of ABS plastic.',
    makerPartNumber: 'MPN9',
  };
  const product = {
    id: 'p1',
    car: 'Golf',
    manufacturer: 'Maxton',
    variant: 'Gloss Black',
    partNumber: 'MPN9',
    retailer: 'Shop',
    pricePence: 1000,
    method: '',
    contents: [],
    links: [],
    fit: { status: 'listed', evidence: 'x' },
    costs: [{ group: 'delivery', unitPence: 500 }],
  };
  const claim = {
    pack: 'Pair of caps',
    packQuote: 'Pair of caps',
    sellerFeedback: {
      quote: 'Seller feedback 99.5% positive (1,204 ratings)',
      positivePercent: 99.5,
      count: 1204,
    },
  };
  const d = describeOffer(page, claim, product);
  assert.equal(d.packUnits, 2);
  assert.equal(d.deliveredPence, 1500);
  assert.equal(d.material, 'ABS plastic');
  assert.deepEqual(d.sellerFeedback, { positivePercent: 99.5, count: 1204, evidence: claim.sellerFeedback.quote });
  assert.notEqual(d.kitKey, product.id, 'complete identity yields a shared kit key');

  const wrong = describeOffer(
    page,
    { sellerFeedback: { ...claim.sellerFeedback, count: 5 } },
    { ...product, costs: [{ group: 'delivery', unitPence: null }] },
  );
  assert.equal(wrong.sellerFeedback, null, 'feedback count must appear in the quote');
  assert.equal(wrong.deliveredPence, null);
  assert.equal(wrong.pack, 'Pack contents to confirm');
  assert.equal(wrong.kitKey, product.id);
});

test('publicUrl accepts only public http(s) addresses', () => {
  assert.equal(publicUrl('https://shop.example.co.uk/a?b=1'), 'https://shop.example.co.uk/a?b=1');
  assert.equal(publicUrl('/x', 'https://shop.example.co.uk/y'), 'https://shop.example.co.uk/x');
  for (const bad of [
    'ftp://example.com/a',
    'file:///etc/passwd',
    'http://localhost/a',
    'http://intranet/a',
    'http://127.0.0.1/a',
    'http://10.0.0.5/a',
    'http://192.168.1.1/a',
    'http://169.254.169.254/latest',
    'http://[::1]/a',
    'http://[fe80::1]/a',
    'https://user:pw@example.com/a',
    'https://example.com:8443/a',
    'https://thing.internal/a',
    '',
    '   ',
    null,
    undefined,
    42,
    'not a url',
  ])
    assert.equal(publicUrl(bad), null, String(bad));
});

test('WorkshopError carries status, code and provider', () => {
  const e = new WorkshopError(503, 'down', 'quota', 'Tavily');
  assert.equal(e.message, 'down');
  assert.equal(e.status, 503);
  assert.equal(e.code, 'quota');
  assert.equal(e.provider, 'Tavily');
  assert.equal(new WorkshopError(400, 'x').code, 'request');
});

test('validPhoto accepts small genuine images and nothing else', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7L8AAAAASUVORK5CYII=';
  assert.equal(validPhoto(undefined), true);
  assert.equal(validPhoto(null), true);
  assert.equal(validPhoto(png), true);
  assert.equal(validPhoto(png.replace('image/png', 'image/jpeg')), false, 'wrong magic bytes');
  assert.equal(validPhoto('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), false);
  assert.equal(validPhoto('data:image/png;base64,@@@@'), false);
  assert.equal(validPhoto(12), false);
  assert.equal(validPhoto('data:image/png;base64,' + 'A'.repeat(5 * 1024 * 1024)), false);
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]).toString('base64');
  assert.equal(validPhoto(jpeg), true);
  const webp = 'data:image/webp;base64,' + Buffer.from('RIFF\0\0\0\0WEBPVP8 ').toString('base64');
  assert.equal(validPhoto(webp), true);
});

test('store keeps records in memory, on disk, and rejects unsafe ids', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'finder-store-'));
  try {
    const id = 'a'.repeat(32);
    const store = createStore(dir);
    await store.put('product', id, { n: 1 });
    await store.put('booklet', id, Buffer.from('%PDF-1'));
    assert.deepEqual(await store.get('product', id), { n: 1 });
    // A second store with an empty memory reads the files back.
    const fresh = createStore(dir);
    assert.deepEqual(await fresh.get('product', id), { n: 1 });
    assert.equal((await fresh.get('booklet', id)).toString(), '%PDF-1');
    assert.equal(await fresh.get('product', 'b'.repeat(32)), null);
    assert.equal(await fresh.get('product', '../../etc/passwd'), null);
    await assert.rejects(() => store.put('product', '../x', {}), /Invalid record ID/);
    assert.deepEqual((await readdir(dir)).sort(), [`booklet-${id}.pdf`, `product-${id}.json`]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('memory-only store evicts the oldest record past its limit', async () => {
  const store = createStore();
  const ids = Array.from({ length: 222 }, (_, i) => String(i).padStart(32, '0'));
  for (const id of ids) await store.put('product', id, { id });
  assert.equal(await store.get('product', ids[0]), null);
  assert.deepEqual(await store.get('product', ids.at(-1)), { id: ids.at(-1) });
});

test('build helpers match saved kits only on all three selection keys', async () => {
  const catalogue = await readCatalogue();
  const selection = catalogue.demo;
  const found = matchBuild(catalogue, selection);
  assert.ok(found?.kit && found.vehicle);
  assert.equal(matchBuild(catalogue, null), null);
  assert.equal(matchBuild(catalogue, { ...selection, finish: 'nope' }), null);
  assert.equal(matchBuild(catalogue, { ...selection, mod_id: '' }), null);
  const sheet = buildSheet(found);
  assert.equal(typeof sheet.kit.guide.available, 'boolean');
  assert.equal(guideInfo(undefined).available, false);
  assert.equal(guideInfo({ status: 'matched', url: 'u', steps: [1], sourceNotes: [] }).available, false);
  assert.equal(guideInfo({ status: 'matched', url: 'u', steps: [1], sourceNotes: [1] }).stepCount, 1);
});

test('conflictsWithCar passes plain matches and rejects clear mismatches', () => {
  assert.equal(conflictsWithCar('2016 VW Golf Mk7', ''), false);
  assert.equal(conflictsWithCar('2016 VW Golf Mk7', 'Golf Mk7 2013-2017'), false);
  assert.equal(conflictsWithCar('2020 Golf Mk7', 'Golf Mk7 2013-2017'), true);
  assert.equal(conflictsWithCar('2016 Golf Mk7', 'Fits all except 2010 models'), false);
});

test('costs helpers: estimate and parsePence', () => {
  assert.equal(estimate([]).knownTotal, null);
  assert.equal(parsePence(' 12.5 '), 1250);
  assert.equal(parsePence('0'), 0);
  assert.equal(parsePence(''), null);
  for (const bad of ['-1', '1.234', 'abc', '1e3', '1234567']) assert.throws(() => parsePence(bad), bad);
});
