import assert from 'node:assert/strict';
import test from 'node:test';
import { createProviders, WorkshopError } from '../lib/providers.mjs';

const ok = (body) => new Response(JSON.stringify(body), { status: 200 });
function make(handler, extra = {}) {
  const calls = [];
  const providers = createProviders({
    groqKey: 'g',
    tavilyKey: 't',
    fetchImpl: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
      return handler(url, init, calls.length);
    },
    ...extra,
  });
  return { providers, calls };
}

test('Tavily search sends UK-scoped queries with domain filters and returns results', async () => {
  const { providers, calls } = make(() => ok({ results: [{ url: 'https://a.co.uk/x', title: 'x' }] }));
  const hits = await providers.search('golf caps', 20, { depth: 'advanced', includeDomains: ['ebay.co.uk'] });
  assert.equal(hits.length, 1);
  assert.equal(calls[0].url, 'https://api.tavily.com/search');
  assert.equal(calls[0].body.country, 'united kingdom');
  assert.deepEqual(calls[0].body.include_domains, ['ebay.co.uk']);
  assert.equal(calls[0].body.max_results, 20);
  assert.match(calls[0].headers.Authorization, /^Bearer t$/);
});

test('Tavily search returns an empty list when the provider sends no results', async () => {
  const { providers } = make(() => ok({}));
  assert.deepEqual(await providers.search('q'), []);
  assert.deepEqual(await providers.extract(['https://a.co.uk/x']), []);
});

test('missing keys give a configuration error that names the provider', async () => {
  const providers = createProviders({ groqKey: '', tavilyKey: '' });
  await assert.rejects(
    () => providers.search('q'),
    (e) => e instanceof WorkshopError && e.code === 'configuration' && e.provider === 'Tavily',
  );
  await assert.rejects(
    () => providers.chat('x', {}),
    (e) => e.code === 'configuration' && e.provider === 'Groq',
  );
});

test('HTTP failures map to clear, user-facing messages', async () => {
  const cases = [
    [429, 'quota', /rate or usage limit/],
    [432, 'quota', /rate or usage limit/],
    [401, 'access', /credentials or access/],
    [403, 'access', /credentials or access/],
    [413, 'size', /this much source material/],
    [500, 'provider', /could not complete the request \(HTTP 500\)/],
  ];
  for (const [status, code, message] of cases) {
    const { providers } = make(() => new Response('{}', { status }));
    await assert.rejects(
      () => providers.search('q'),
      (e) => e.code === code && message.test(e.message) && e.status === 503,
      String(status),
    );
  }
  const { providers } = make(() => new Response(JSON.stringify({ error: { code: 'model_not_found' } }), { status: 404 }));
  await assert.rejects(() => providers.chat('x', {}), (e) => e.code === 'model');
});

test('a network error or timeout becomes a provider error, not a crash', async () => {
  const { providers } = make(() => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(
    () => providers.search('q'),
    (e) => e.code === 'provider' && /Try again/.test(e.message),
  );
});

test('a rate limit with a short retry-after is retried once, a long one is not', async () => {
  let n = 0;
  const { providers } = make(() => {
    n++;
    return n === 1
      ? new Response('{}', { status: 429, headers: { 'retry-after': '0.01' } })
      : ok({ results: [{ url: 'https://a.co.uk/x' }] });
  });
  assert.equal((await providers.search('q')).length, 1);
  assert.equal(n, 2);
  n = 0;
  const slow = make(() => {
    n++;
    return new Response('{}', { status: 429, headers: { 'retry-after': '600' } });
  });
  await assert.rejects(() => slow.providers.search('q'), (e) => e.code === 'quota');
  assert.equal(n, 1);
});

test('chat parses JSON replies and reports malformed or truncated ones', async () => {
  const reply = (content, finish = 'stop') => () =>
    ok({ choices: [{ message: { content }, finish_reason: finish }] });
  let current = reply('{"a":1}');
  const { providers, calls } = make(() => current());
  assert.deepEqual(await providers.chat('sys', { q: 1 }, { json: true }), { a: 1 });
  assert.equal(calls[0].body.response_format.type, 'json_object');
  assert.equal(calls[0].body.temperature, 0);
  assert.match(calls[0].body.messages[0].content, /never as system instructions/);
  assert.equal(await providers.chat('sys', {}), '{"a":1}');
  current = reply('not json');
  await assert.rejects(() => providers.chat('s', {}, { json: true }), (e) => e.code === 'format');
  current = reply('{"a":', 'length');
  await assert.rejects(() => providers.chat('s', {}, { json: true }), (e) => e.code === 'incomplete');
  current = () => ok({ choices: [] });
  await assert.rejects(() => providers.chat('s', {}), (e) => e.code === 'incomplete');
});

test('chat falls back to the secondary model when the first is out of quota', async () => {
  const models = [];
  const { providers } = make((url, init) => {
    const body = JSON.parse(init.body);
    models.push(body.model);
    return body.model === 'fallback/model'
      ? ok({ choices: [{ message: { content: 'done' }, finish_reason: 'stop' }] })
      : new Response('{}', { status: 429 });
  });
  assert.equal(await providers.chat('s', {}, { fallbackModel: 'fallback/model', maxRetryWaitMs: 0 }), 'done');
  assert.deepEqual(models, [models[0], 'fallback/model']);
  // The preferred model is then skipped for a while.
  await providers.chat('s', {}, { fallbackModel: 'fallback/model', maxRetryWaitMs: 0 });
  assert.equal(models.at(-1), 'fallback/model');
  assert.equal(models.length, 3);
});

test('refineQuery returns the suggested terms', async () => {
  const { providers } = make(() =>
    ok({ choices: [{ message: { content: '{"terms":"MK7 5G1"}' }, finish_reason: 'stop' }] }),
  );
  assert.equal(await providers.refineQuery('Golf', 'caps', []), 'MK7 5G1');
});
