// When the paid search plan runs out: saved results still show, calls stop for a while,
// and visitors never see the name of the search or AI service.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readCatalogue } from '../lib/builds.mjs';
import { createFinder } from '../lib/finder.mjs';
import { createProviders, publicMessage, SEARCH_MESSAGES, WorkshopError } from '../lib/providers.mjs';
import { parsePage } from '../lib/sources.mjs';
import { createStore } from '../lib/store.mjs';

const catalogue = await readCatalogue();
const car = 'Volkswagen Golf Mk7 2016',
  mod = 'mirror caps';
const urls = ['https://www.example.co.uk/p/a', 'https://www.example.co.uk/p/b'];
const fitLine = 'Fits Volkswagen Golf Mk7 2013–2020.';
const page = (url) =>
  parsePage(
    `<html><head><title>Golf Mk7 mirror caps</title><script type="application/ld+json">${JSON.stringify({
      '@type': 'Product',
      name: 'Golf Mk7 mirror caps ' + url.slice(-1),
      sku: 'GC-' + url.slice(-1),
      offers: { price: '40.00', priceCurrency: 'GBP' },
    })}</script></head><body><main><h1>Golf Mk7 mirror caps ${url.slice(-1)}</h1><p>${fitLine}</p></main></body></html>`,
    url,
  );
const quota = () =>
  new WorkshopError(503, 'Tavily has reached its rate or usage limit. Try again after the limit resets.', 'quota', 'Tavily');
function setup() {
  let now = Date.UTC(2026, 11, 10, 12),
    down = false,
    searches = 0;
  const providers = {
    async refineQuery() {
      return '';
    },
    async search(q, n, o) {
      searches++;
      if (down) throw quota();
      return o.includeDomains ? [] : urls.map((url) => ({ url, title: 'Golf Mk7 mirror caps' }));
    },
    async extract() {
      return [];
    },
    async chat(p, data) {
      return {
        products: data.pages.map(({ index }) => ({
          index,
          variant: 'Gloss black',
          fitStatus: 'listed',
          fitQuote: fitLine,
          fitWhy: fitLine,
          priceQuote: 'Product offer £40.00',
        })),
      };
    },
  };
  const store = createStore();
  const make = (options = {}) =>
    createFinder(catalogue, providers, store, { now: () => now, loadPage: async (u) => page(u), ...options });
  return {
    make,
    tick: (ms) => (now += ms),
    down: (v) => (down = v),
    searches: () => searches,
  };
}

test('live search out of credits: the last saved listings show, dated, with no service name', async () => {
  const s = setup();
  const fresh = await s.make().search(car, mod);
  assert.equal(fresh.products.length, 2);
  s.down(true);
  s.tick(2 * 24 * 60 * 60 * 1000);
  const r = await s.make().search(car, mod);
  assert.equal(r.products.length, 2);
  assert.ok(r.savedAt);
  assert.match(r.notice, /listings we found on 10 Dec/);
  assert.doesNotMatch(JSON.stringify(r), /Tavily|Groq|rate or usage/);
});

test('saved listings older than a week are not shown; the plain busy message is', async () => {
  const s = setup();
  await s.make().search(car, mod);
  s.down(true);
  s.tick(8 * 24 * 60 * 60 * 1000);
  const r = await s.make().search(car, mod);
  assert.deepEqual(r.products, []);
  assert.match(r.notice, /busy right now/);
  assert.doesNotMatch(r.notice, /Tavily/);
  assert.equal(r.sources.filter((x) => x.searchUrl).length, 2, 'direct marketplace links remain');
});

test('with savedFreshMs, a repeat search on a new server instance spends no search credits', async () => {
  const s = setup();
  await s.make({ savedFreshMs: 6 * 60 * 60 * 1000 }).search(car, mod);
  const spent = s.searches();
  s.tick(60 * 60 * 1000);
  const r = await s.make({ savedFreshMs: 6 * 60 * 60 * 1000 }).search(car, mod);
  assert.equal(r.products.length, 2);
  assert.equal(s.searches(), spent);
  s.tick(6 * 60 * 60 * 1000);
  await s.make({ savedFreshMs: 6 * 60 * 60 * 1000 }).search(car, mod);
  assert.ok(s.searches() > spent, 'older than the window: searched live again');
});

test('after the plan says it is out of credits, no more search calls are sent for a while', async () => {
  let calls = 0;
  const providers = createProviders({
    groqKey: 'g',
    tavilyKey: 't',
    fetchImpl: async () => {
      calls++;
      return new Response('{}', { status: 432 });
    },
  });
  await assert.rejects(() => providers.search('q'), (e) => e.code === 'quota');
  await assert.rejects(() => providers.search('q2'), (e) => e.code === 'quota');
  await assert.rejects(() => providers.extract(['https://example.co.uk/a']), (e) => e.code === 'quota');
  assert.equal(calls, 1);
  const short = createProviders({
    groqKey: 'g',
    tavilyKey: 't',
    searchQuotaPauseMs: 0,
    fetchImpl: async () => {
      calls++;
      return new Response('{}', { status: 432 });
    },
  });
  await assert.rejects(() => short.search('q'));
  await assert.rejects(() => short.search('q'));
  assert.equal(calls, 3, 'pause can be switched off');
});

test('public messages never name the service behind them', () => {
  const e = quota();
  assert.doesNotMatch(publicMessage(e), /Tavily/);
  assert.match(publicMessage(e, undefined, SEARCH_MESSAGES), /direct search links/);
  assert.equal(publicMessage(new WorkshopError(400, 'Enter your car.')), 'Enter your car.');
  assert.equal(publicMessage(new Error('secret stack'), 'Try again.'), 'Try again.');
});

test('Tavily out of credits: the backup Claude web search finds the links, limited to the shop and the UK', async () => {
  const sent = [];
  const providers = createProviders({
    groqKey: '',
    tavilyKey: 't',
    anthropicKey: 'a',
    searchModel: 'claude-haiku-5-5',
    fetchImpl: async (url, init) => {
      const u = String(url);
      if (u.includes('tavily')) return new Response('{}', { status: 432 });
      sent.push(JSON.parse(init.body));
      return new Response(
        JSON.stringify({
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-haiku-5-5',
          stop_reason: 'end_turn',
          content: [
            { type: 'server_tool_use', id: 'srv_1', name: 'web_search', input: { query: 'golf wiper blades' } },
            {
              type: 'web_search_tool_result',
              tool_use_id: 'srv_1',
              content: [
                { type: 'web_search_result', url: 'https://www.ebay.co.uk/itm/1', title: 'Wiper blades Golf Mk6', encrypted_content: 'x', page_age: null },
                { type: 'web_search_result', url: 'https://www.ebay.co.uk/itm/2', title: 'Bosch wipers', encrypted_content: 'y', page_age: null },
              ],
            },
            { type: 'text', text: 'done' },
          ],
          usage: { input_tokens: 10, output_tokens: 2 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    },
  });
  const hits = await providers.search('golf wiper blades', 1, { includeDomains: ['ebay.co.uk'] });
  assert.deepEqual(hits, [{ url: 'https://www.ebay.co.uk/itm/1', title: 'Wiper blades Golf Mk6', content: '' }]);
  assert.equal(sent[0].model, 'claude-haiku-5-5');
  assert.deepEqual(sent[0].tools[0].allowed_domains, ['ebay.co.uk']);
  assert.equal(sent[0].tools[0].max_uses, 1);
  assert.equal(sent[0].tools[0].user_location.country, 'GB');
  assert.equal(sent[0].messages[0].content, 'golf wiper blades');
});

test('the backup search stops at its daily cap and can be switched off', async () => {
  let claudeCalls = 0;
  const fetchImpl = async (url) => {
    if (String(url).includes('tavily')) return new Response('{}', { status: 432 });
    claudeCalls++;
    return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', content: [], usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const capped = createProviders({ groqKey: '', tavilyKey: 't', anthropicKey: 'a', searchFallbackPerDay: 1, fetchImpl });
  assert.deepEqual(await capped.search('q'), []);
  await assert.rejects(() => capped.search('q'), (e) => e.code === 'quota' && !/Tavily|Claude/.test(publicMessage(e)));
  assert.equal(claudeCalls, 1);
  const off = createProviders({ groqKey: '', tavilyKey: 't', anthropicKey: 'a', searchFallback: 'off', fetchImpl });
  await assert.rejects(() => off.search('q'), (e) => e.code === 'quota');
  assert.equal(claudeCalls, 1);
});
