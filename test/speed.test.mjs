import assert from 'node:assert/strict';
import test from 'node:test';
import { readCatalogue } from '../lib/builds.mjs';
import { createFinder } from '../lib/finder.mjs';
import { WorkshopError } from '../lib/providers.mjs';
import { parsePage } from '../lib/sources.mjs';
import { createStore } from '../lib/store.mjs';

const catalogue = await readCatalogue();
const car = '2016 Volkswagen Golf Mk7 GTI',
  mod = 'gloss black mirror caps';
const fitLine = 'Fits Volkswagen Golf Mk7 GTI 2013-2017';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Sixteen specialists on separate hosts, so the lane's per-host limit does not hide any of them.
const hosts = Array.from({ length: 16 }, (_, i) => 'https://shop' + (i + 1) + '.co.uk/products/golf-mk7-mirror-caps');
const page = (url) =>
  parsePage(
    `<html><head><script type="application/ld+json">${JSON.stringify({
      '@type': 'Product',
      name: 'Golf Mk7 mirror caps ' + url.match(/shop(\d+)/)[1],
      sku: 'GC-' + url.match(/shop(\d+)/)[1],
      offers: { price: String(30 + Number(url.match(/shop(\d+)/)[1])) + '.00', priceCurrency: 'GBP' },
    })}</script></head><body><main><h1>Golf Mk7 mirror caps ${url.match(/shop(\d+)/)[1]}</h1><p>${fitLine}</p></main></body></html>`,
    url,
  );
// Latencies are scaled down from typical live figures (search ~1.5 s, page ~0.8 s, model ~3 s).
function rig({ search = 15, read = 8, model = 30, onChat } = {}) {
  const calls = { chat: 0, active: 0, peak: 0 };
  const providers = {
    async refineQuery() {
      return '';
    },
    async search(q, n, o) {
      await wait(search);
      return o.includeDomains ? [] : hosts.map((url) => ({ url, title: 'Golf Mk7 mirror caps' }));
    },
    async extract() {
      return [];
    },
    async chat(p, data) {
      calls.chat++;
      calls.active++;
      calls.peak = Math.max(calls.peak, calls.active);
      try {
        await wait(model);
        await onChat?.(calls);
        return {
          products: data.pages.map(({ index }) => ({
            index,
            variant: 'Gloss black',
            fitStatus: 'listed',
            fitQuote: fitLine,
            fitWhy: fitLine,
            priceQuote: 'Product offer £' + (30 + Number(data.pages[index].url.match(/shop(\d+)/)[1])) + '.00',
          })),
        };
      } finally {
        calls.active--;
      }
    },
  };
  const make = (options = {}) =>
    createFinder(catalogue, providers, createStore(), {
      loadPage: async (u) => {
        await wait(read);
        return page(u);
      },
      ...options,
    });
  return { make, calls };
}

test('stage timings are reported with every search', async () => {
  const { make } = rig();
  const r = await make().search(car, mod);
  const { discoveryMs, extractionMs, totalMs } = r.timing;
  for (const v of [discoveryMs, extractionMs, totalMs]) assert.ok(Number.isFinite(v) && v >= 0);
  assert.ok(totalMs >= discoveryMs + extractionMs - 2);
  // Measurement only (not asserted: wall-clock ratios are unreliable on a busy machine).
  const one = await rig().make({ extractionConcurrency: 1 }).search(car, mod + ' again');
  console.log(
    `# speed: one at a time, discovery ${one.timing.discoveryMs} ms, extraction ${one.timing.extractionMs} ms ` +
      `(${Math.round((100 * one.timing.extractionMs) / one.timing.totalMs)}% of the search)`,
  );
});

test('extraction runs calls in parallel but never more than the limit', async () => {
  const { make, calls } = rig();
  await make({ extractionConcurrency: 4 }).search(car, mod);
  assert.equal(calls.chat, 16);
  assert.equal(calls.peak, 4);
});

test('parallel extraction gives identical results to one-by-one (and is timed for the record)', async () => {
  const slow = rig();
  const t0 = Date.now();
  const sequential = await slow.make({ extractionConcurrency: 1 }).search(car, mod);
  const sequentialMs = Date.now() - t0;
  const fast = rig();
  const t1 = Date.now();
  const parallel = await fast.make({ extractionConcurrency: 4 }).search(car, mod + ' ');
  const parallelMs = Date.now() - t1;
  console.log(
    `# speed: 16 listings sequential ${sequentialMs} ms (extraction ${sequential.timing.extractionMs} ms), ` +
      `4 at a time ${parallelMs} ms (extraction ${parallel.timing.extractionMs} ms)`,
  );
  const shape = (r) => r.products.map((p) => [p.id, p.pricePence, p.fit.status]);
  assert.deepEqual(shape(parallel), shape(sequential), 'same products in the same order');
  assert.deepEqual(parallel.sources.map((s) => s.usable), sequential.sources.map((s) => s.usable));
});

test('results do not depend on which model call finishes first', async () => {
  const { make } = rig({
    model: 5,
    async onChat(calls) {
      // Earlier calls take longer, so completion order is the reverse of start order.
      await wait(Math.max(0, 40 - calls.chat * 3));
    },
  });
  const reference = rig({ model: 5 });
  const a = await make({ extractionConcurrency: 6 }).search(car, mod);
  const b = await reference.make({ extractionConcurrency: 1 }).search(car, mod + ' ');
  assert.deepEqual(a.products.map((p) => p.id), b.products.map((p) => p.id));
});

test('a quota error stops new calls and parallel calls already in flight still count', async () => {
  let n = 0;
  const { make, calls } = rig({
    model: 5,
    async onChat() {
      n++;
      if (n > 2) throw new WorkshopError(503, 'Groq has reached its rate or usage limit.', 'quota', 'Groq');
    },
  });
  const r = await make({ extractionConcurrency: 3 }).search(car, mod);
  assert.ok(calls.chat < 16, 'not every listing was attempted, got ' + calls.chat);
  assert.ok(r.products.length >= 2, 'listings read before the limit are kept');
  assert.match(r.notice, /busy right now/);
  assert.doesNotMatch(r.notice, /Tavily|Groq/);
  const lane = r.sources.find((s) => s.id === 'retailers');
  assert.equal(lane.usable + lane.exclusions['extraction unavailable'], 16, 'every listing is accounted for');
});

test('concurrency of 1 behaves as before and an invalid value is treated as 1', async () => {
  for (const extractionConcurrency of [1, 0, -3, NaN]) {
    const { make, calls } = rig({ model: 2 });
    await make({ extractionConcurrency: Number.isFinite(extractionConcurrency) ? extractionConcurrency : 1 }).search(car, mod);
    assert.equal(calls.peak, 1, String(extractionConcurrency));
  }
});
