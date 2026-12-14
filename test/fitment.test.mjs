import assert from 'node:assert/strict';
import test from 'node:test';
import { readCatalogue } from '../lib/builds.mjs';
import { createFinder } from '../lib/finder.mjs';
import { conflictsWithCar } from '../lib/discovery.mjs';
import { parsePage } from '../lib/sources.mjs';
import { createStore } from '../lib/store.mjs';

const catalogue = await readCatalogue();
const shop = 'https://fitment-parts.co.uk/products/cap';

// Runs a full search against one fixture listing whose only fitment evidence is `fitLine`
// and where the (untrusted) model claims the part is a confirmed fit.
async function fitFor(car, fitLine, { title = 'Gloss black mirror caps', claimed = 'listed' } = {}) {
  const ld = { '@type': 'Product', name: title, sku: 'CAP-1', offers: { price: '40.00', priceCurrency: 'GBP' } };
  const page = parsePage(
    `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><main><h1>${title}</h1><p>${fitLine}</p><p>Gloss black finish.</p></main></body></html>`,
    shop,
  );
  const providers = {
    async refineQuery() {
      return '';
    },
    async search(q, n, options) {
      return options.includeDomains ? [] : [{ url: shop, title }];
    },
    async extract() {
      return [];
    },
    async chat(prompt, data) {
      return {
        products: data.pages.map(({ index }) => ({
          index,
          variant: 'Gloss black',
          fitStatus: claimed,
          fitQuote: fitLine,
          fitWhy: fitLine,
          priceQuote: 'Product offer £40.00',
        })),
      };
    },
  };
  const finder = createFinder(catalogue, providers, createStore(), { loadPage: async () => page });
  const result = await finder.search(car, 'gloss black mirror caps');
  return result.products[0] || null;
}

const shown = (p) => p && p.fit.status;

test('Golf Mk6 is never confirmed by a Mk7 listing, with or without a year', async () => {
  assert.notEqual(shown(await fitFor('Volkswagen Golf Mk6 GTI', 'Fits Volkswagen Golf Mk7 GTI')), 'listed');
  assert.equal(await fitFor('Volkswagen Golf Mk6 GTI', 'Fits Volkswagen Golf Mk7 GTI'), null, 'rejected outright');
  assert.equal(await fitFor('2010 Volkswagen Golf Mk6 GTI', 'Fits Volkswagen Golf Mk7 2013-2020'), null);
  assert.equal(await fitFor('Volkswagen Golf Mk7 GTI', 'Fits Volkswagen Golf Mk6 GTI'), null);
});

test('Golf Mk7 is confirmed by an explicit Mk7 listing', async () => {
  assert.equal(shown(await fitFor('2016 Volkswagen Golf Mk7 GTI', 'Fits Volkswagen Golf Mk7 GTI 2013-2017')), 'listed');
});

test('a listing that names the model but no generation cannot confirm a car with a stated generation', async () => {
  const p = await fitFor('Volkswagen Golf Mk7 GTI', 'Fits Volkswagen Golf GTI');
  assert.equal(shown(p), 'conditional');
  assert.match(p.fit.question, /generation|Mk7/i);
});

test('a year window can stand in for the generation, but only if it covers the car', async () => {
  assert.equal(shown(await fitFor('2015 Volkswagen Golf Mk7', 'Fits Volkswagen Golf 2013-2017')), 'listed');
  assert.equal(await fitFor('2019 Volkswagen Golf Mk7', 'Fits Volkswagen Golf 2013-2017'), null);
});

test('three-door and five-door bodies are never mixed up', async () => {
  assert.equal(await fitFor('2016 VW Golf Mk7 3 door', 'Fits Volkswagen Golf Mk7 5 door hatchback'), null);
  assert.equal(await fitFor('2016 VW Golf Mk7 5 door', 'Fits Volkswagen Golf Mk7 3 door only'), null);
  assert.equal(await fitFor('2016 VW Golf Mk7 five door', 'Fits Volkswagen Golf Mk7 three door'), null);
  assert.equal(shown(await fitFor('2016 VW Golf Mk7 3 door', 'Fits Volkswagen Golf Mk7 3 door')), 'listed');
  assert.equal(shown(await fitFor('2016 VW Golf Mk7 5 door', 'Fits Volkswagen Golf Mk7 3/5 door')), 'listed');
});

test('a car with a stated body style needs that body style in the evidence before the part is shown as fitting', async () => {
  const p = await fitFor('2016 VW Golf Mk7 3 door', 'Fits Volkswagen Golf Mk7');
  assert.equal(shown(p), 'conditional');
  assert.match(p.fit.question, /3-door|body/i);
});

test('facelift and pre-facelift are never mixed up when the car says which it is', async () => {
  assert.equal(await fitFor('2018 BMW 1 Series F20 5 door LCI', 'Fits BMW 1 Series F20 5 door Pre LCI 2011-2014'), null);
  assert.equal(await fitFor('2012 BMW 1 Series F20 5 door pre-facelift', 'Fits BMW 1 Series F20 5 door facelift LCI 2015-2019'), null);
  assert.equal(shown(await fitFor('2018 BMW 1 Series F20 5 door LCI', 'Fits BMW 1 Series F20 5 door LCI facelift')), 'listed');
});

test('an unspecified facelift state is a question, not a confirmation', async () => {
  const p = await fitFor('BMW 1 Series F20 5 door', 'Fits BMW 1 Series F20 5 door facelift LCI');
  assert.equal(shown(p), 'conditional');
  assert.match(p.fit.question, /facelift|LCI/i);
});

test('different model families and years are rejected', async () => {
  assert.equal(await fitFor('2014 BMW 1 Series F20 5 door', 'Fits BMW 3 Series F30'), null);
  assert.equal(await fitFor('2021 BMW 1 Series F20 5 door', 'Fits BMW 1 Series F20 5 door 2011-2014'), null);
});

test('a confident model with a made-up quote is never shown as fitting', async () => {
  const ld = { '@type': 'Product', name: 'Mirror caps', sku: 'CAP-1' };
  const page = parsePage(
    `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><main><h1>Mirror caps</h1><p>Universal gloss black caps.</p></main></body></html>`,
    shop,
  );
  const providers = {
    async refineQuery() {
      return '';
    },
    async search(q, n, o) {
      return o.includeDomains ? [] : [{ url: shop, title: 'Mirror caps' }];
    },
    async extract() {
      return [];
    },
    async chat(p, data) {
      return {
        products: data.pages.map(({ index }) => ({
          index,
          fitStatus: 'listed',
          fitQuote: 'Fits Volkswagen Golf Mk7 GTI perfectly',
        })),
      };
    },
  };
  const finder = createFinder(catalogue, providers, createStore(), { loadPage: async () => page });
  const { products } = await finder.search('Volkswagen Golf Mk7 GTI', 'gloss black mirror caps');
  assert.equal(products.length, 0, 'no verified fitment evidence means the offer is not shown');
});

test('conflictsWithCar, direct cases', () => {
  const yes = (car, label) => assert.equal(conflictsWithCar(car, label), true, car + ' vs ' + label);
  const no = (car, label) => assert.equal(conflictsWithCar(car, label), false, car + ' vs ' + label);
  yes('Golf Mk6', 'Golf Mk7');
  yes('Golf Mk7', 'Golf Mk6 GTI');
  yes('BMW F20', 'BMW G20');
  yes('Golf 3 door', 'Golf 5 door');
  yes('Golf five door', 'Golf three door');
  yes('Audi A3 5 door', 'Audi A3 saloon');
  no('Golf Mk7', 'Golf Mk7');
  no('Golf Mk7', 'Golf Mk6/Mk7');
  no('Golf', 'Golf Mk7');
  no('Golf Mk7', 'Golf');
  no('Golf Mk7', 'fits all Golf except Mk6');
  no('Golf 5 door', 'Golf 3/5 door');
  no('Golf 3 door', 'Golf 3 & 5 door');
});
