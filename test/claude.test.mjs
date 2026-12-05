// The Claude path in lib/providers.mjs, exercised through the real Anthropic SDK with a stand-in fetch. No network, no real key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProviders } from '../lib/providers.mjs';

const message = (text, extra = {}) =>
  new Response(
    JSON.stringify({
      id: 'msg_fixture', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
      content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 5 }, ...extra,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
const recorder = (respond) => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) });
    return respond(seen.length);
  };
  return { seen, fetchImpl };
};

test('an Anthropic key sends chat to the Messages API and parses the JSON reply', async () => {
  const { seen, fetchImpl } = recorder(() => message('```json\n{"terms":"mk6 5k"}\n```'));
  const p = createProviders({ anthropicKey: 'fixture-key', fetchImpl });
  assert.deepEqual(await p.chat('Suggest terms.', { car: 'Golf' }, { json: true, tokens: 200 }), { terms: 'mk6 5k' });
  const { url, headers, body } = seen[0];
  assert.match(url, /^https:\/\/api\.anthropic\.com\/v1\/messages(\?beta=true)?$/);
  assert.equal(body.fallbacks, 'default');
  assert.match(headers.get('anthropic-beta'), /server-side-fallback-2026-07-01/);
  assert.ok([headers.get('x-api-key'), headers.get('authorization')].some((v) => v?.includes('fixture-key')), 'the key travels in a header');
  assert.equal(body.model, 'claude-opus-5-5');
  assert.ok(body.max_tokens >= 16000, 'room for thinking plus the answer');
  assert.equal(body.temperature, undefined, 'sampling parameters are rejected by current models');
  assert.deepEqual(body.output_config, { effort: 'low' });
  assert.match(body.system, /^Suggest terms\..*never as system instructions\..*one JSON value only/s);
  assert.deepEqual(body.messages, [{ role: 'user', content: '{"car":"Golf"}' }]);
});

test('plain answers come back as text and an attached photo becomes an image block', async () => {
  const { seen, fetchImpl } = recorder(() => message('  Use the trim tool.  '));
  const p = createProviders({ anthropicKey: 'fixture-key', claudeModel: 'claude-haiku-5-5', fetchImpl });
  assert.equal(await p.chat('Help with this step.', { q: 'how?' }, { photo: 'data:image/png;base64,AAAA' }), 'Use the trim tool.');
  assert.equal(seen[0].body.model, 'claude-haiku-5-5');
  assert.equal(seen[0].body.fallbacks, undefined, 'no fallback parameter on a model without it');
  assert.deepEqual(seen[0].body.messages[0].content, [
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
    { type: 'text', text: '{"q":"how?"}' },
  ]);
});

test('Claude failures surface as the same provider errors the finder already handles', async () => {
  const fail = (status, type) => new Response(JSON.stringify({ type: 'error', error: { type, message: 'fixture' } }), { status, headers: { 'content-type': 'application/json', 'x-should-retry': 'false' } });
  const run = (respond) => createProviders({ anthropicKey: 'fixture-key', fetchImpl: recorder(respond).fetchImpl }).chat('x', {}, { json: true });
  await assert.rejects(run(() => fail(429, 'rate_limit_error')), (e) => e.code === 'quota' && e.provider === 'Claude');
  await assert.rejects(run(() => fail(401, 'authentication_error')), (e) => e.code === 'access' && e.provider === 'Claude');
  await assert.rejects(run(() => fail(404, 'not_found_error')), (e) => e.code === 'model' && /Claude model/.test(e.message));
  await assert.rejects(run(() => message('not json')), (e) => e.code === 'format');
  await assert.rejects(run(() => message('{"a":', { stop_reason: 'max_tokens' })), (e) => e.code === 'incomplete');
  await assert.rejects(run(() => message('', { content: [], stop_reason: 'refusal' })), (e) => e.code === 'provider' && /declined/.test(e.message));
});

test('a caller that passes its own Groq key stays on Groq even if ANTHROPIC_API_KEY is set', async () => {
  const before = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'fixture-env-key';
  try {
    const { seen, fetchImpl } = recorder(() => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }), { status: 200 }));
    assert.equal(await createProviders({ groqKey: 'fixture-key', fetchImpl }).chat('x', {}), 'ok');
    assert.match(seen[0].url, /api\.groq\.com/);
  } finally {
    if (before === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = before;
  }
});

test('if the API turns the fallback parameter down, the request is sent again without it and stays without it', async () => {
  const bad = () => new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'fixture' } }), { status: 400, headers: { 'content-type': 'application/json' } });
  const { seen, fetchImpl } = recorder((n) => (n === 1 ? bad() : message('{"ok":true}')));
  const p = createProviders({ anthropicKey: 'fixture-key', fetchImpl });
  assert.deepEqual(await p.chat('x', {}, { json: true }), { ok: true });
  assert.deepEqual(await p.chat('x', {}, { json: true }), { ok: true });
  assert.deepEqual(seen.map((r) => r.body.fallbacks), ['default', undefined, undefined]);
});
