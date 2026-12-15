// Wheel fitment check (lib/wheel-fit.mjs, docs/FITMENT_CHECK.md): car figures come only from the sourced car notes,
// unknown cars and silent listings say "check yours", and a wrong bolt pattern never reaches the buy link. No network.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readCatalogue } from '../lib/builds.mjs';
import { createFinder } from '../lib/finder.mjs';
import { CARS } from '../lib/ideas.mjs';
import { CAR_NOTES } from '../lib/ideas-car-notes.mjs';
import { parsePage } from '../lib/sources.mjs';
import { createStore } from '../lib/store.mjs';
import { carWheelSpec, checkWheelFit, isWheelSearch, listingWheelSpec } from '../lib/wheel-fit.mjs';
import { productView } from '../public/views.js';

test('every car on the site resolves to its sourced wheel figures', () => {
  for (const car of CARS) {
    const spec = carWheelSpec(car.finder + ' ' + car.slug.split('-').pop());
    assert.ok(spec, car.slug);
    assert.equal(spec.pcd, CAR_NOTES[car.slug].wheels.pcd, car.slug);
    assert.ok(CAR_NOTES[car.slug].wheels.bore.startsWith(String(spec.bore)), car.slug);
    assert.ok(spec.sources.length && spec.sources.every((s) => /^https:\/\/www\.wheel-size\.com\//.test(s.url)), car.slug);
  }
});

test('cars are matched by generation or an unambiguous year, never guessed', () => {
  assert.equal(carWheelSpec('2016 VW Golf GTI, five-door').name, 'Golf Mk7');
  assert.equal(carWheelSpec('2012 Golf').pcd, '5x112', 'Mk6 and Mk7 both 5x112');
  assert.equal(carWheelSpec('BMW 118d F20 M Sport').pcd, '5x120');
  assert.equal(carWheelSpec('Ford Focus Mk3 ST').pcd, '5x108');
  for (const car of ['VW Golf', 'Golf Mk8 2021', 'Golf Mk5', '2019 Golf', '2008 Golf', 'Fiesta', 'Honda Civic', 'MINI Clubman 2010', 'Ford Focus Mk4'])
    assert.equal(carWheelSpec(car), null, car);
});

test('variants on another fitment use it, as the car notes say', () => {
  const cdti = carWheelSpec('Vauxhall Corsa D 1.7 CDTi');
  assert.equal(cdti.pcd, '5x110');
  assert.equal(cdti.bore, 65.1);
  assert.equal(carWheelSpec('Vauxhall Corsa D 1.2').pcd, '4x100');
  assert.equal(checkWheelFit('Vauxhall Corsa D', '5x110 CB 65.1').status, 'check');
});

test('listing figures: bolt patterns, multi-drilled wheels, bores, and rim sizes are not PCDs', () => {
  assert.deepEqual(listingWheelSpec('18" alloy 8x18 ET45 5x112 CB 57.1'), { pcds: ['5x112'], bore: 57.1, threads: [] });
  assert.deepEqual(listingWheelSpec('4x100/108 8Jx17 ET35 centre bore 73.1mm').pcds, ['4x100', '4x108']);
  assert.deepEqual(listingWheelSpec('PCD: 5 x 120 Centre Bore: 72.6').pcds, ['5x120']);
  assert.equal(listingWheelSpec('5x100 & 5x112, 72.6mm centre bore').bore, 72.6);
  assert.deepEqual(listingWheelSpec('Tyres 225/40 R18, wheel 7.5x18').pcds, []);
});

test('check results', () => {
  const golf = 'Volkswagen Golf Mk7 GTI';
  assert.equal(checkWheelFit(golf, '5x112 ET45 CB 57.1').status, 'match');
  const rings = checkWheelFit(golf, '5x112 ET45 CB 66.6');
  assert.equal(rings.status, 'rings');
  assert.match(rings.lines.join(' '), /66\.6 mm outside and 57\.1 mm inside/);
  assert.equal(checkWheelFit(golf, '5x112 CB 56.1').status, 'wont-fit', 'bore smaller than the hub');
  assert.equal(checkWheelFit(golf, '5x100 CB 57.1').status, 'wont-fit');
  assert.equal(checkWheelFit(golf, '4x100/5x112').status, 'match');
  assert.equal(checkWheelFit(golf, '18 inch gloss black').status, 'check');
  assert.match(checkWheelFit(golf, '5x112 CB 57.1').lines.join(' '), /offset \(ET\)/, 'never a confirmed fit');
  assert.match(checkWheelFit('Ford Fiesta Mk7', '4x108 CB 63.4 with M14x1.5 bolts').lines.join(' '), /M12 x 1\.5/);
  const unknown = checkWheelFit('Honda Civic 2018', '5x114.3');
  assert.equal(unknown.status, 'unknown-car');
  assert.match(unknown.headline, /^Check yours/);
});

test('only road wheel searches are checked', () => {
  for (const m of ['gloss black alloy wheels', '18 inch alloys', 'bronze wheels']) assert.ok(isWheelSearch(m), m);
  for (const m of ['alloy wheel refurb', 'wheel spacers', 'steering wheel', 'locking wheel nuts', 'wheel centre caps', 'red caliper paint'])
    assert.ok(!isWheelSearch(m), m);
});

// Full finder search with one fixture wheel listing; the (untrusted) model claims nothing about fit.
async function search(car, lines, mod = 'gloss black alloy wheels') {
  const shop = 'https://wheels-shop.co.uk/products/w1';
  const title = 'Gloss black 18 inch alloy wheels set of 4';
  const ld = { '@type': 'Product', name: title, sku: 'W-1', offers: { price: '480.00', priceCurrency: 'GBP' } };
  const page = parsePage(
    `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><main><h1>${title}</h1>${lines.map((l) => `<p>${l}</p>`).join('')}<p>Gloss black finish.</p></main></body></html>`,
    shop,
  );
  const providers = {
    async refineQuery() { return ''; },
    async search(q, n, options) { return options.includeDomains ? [] : [{ url: shop, title }]; },
    async extract() { return []; },
    async chat(prompt, data) {
      return { products: data.pages.map(({ index }) => ({ index, variant: 'Gloss black', fitStatus: 'unconfirmed', fitWhy: '', priceQuote: 'Product offer £480.00' })) };
    },
  };
  const catalogue = await readCatalogue();
  const finder = createFinder(catalogue, providers, createStore(), { loadPage: async () => page });
  return (await finder.search(car, mod)).products[0] || null;
}

test('finder: a matching bolt pattern is offered with the check; a wrong one never reaches a buy link', async () => {
  const ok = await search('2016 Volkswagen Golf Mk7 GTI', ['Fitment: PCD 5x112, ET45, centre bore 57.1mm']);
  assert.ok(ok, 'shown');
  assert.equal(ok.fit.status, 'conditional', 'not "listed": width and offset unchecked');
  assert.equal(ok.wheelFit.status, 'match');
  const html = productView(ok);
  assert.match(html, /Bolt pattern 5x112 matches your Golf Mk7/);
  assert.match(html, /wheel-size\.com/);
  assert.equal(await search('2016 Volkswagen Golf Mk7 GTI', ['Fitment: PCD 5x100, ET45, centre bore 57.1mm']), null);
  const polo = await search('Volkswagen Polo 6R', ['Fitment: PCD 5x100, ET35, centre bore 57.1mm']);
  assert.equal(polo.wheelFit.status, 'match');
});
