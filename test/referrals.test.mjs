import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { claimProblem, codeFromRef, createReferralApi, inviteLink, memoryReferralStore, newCode, CODE } from '../lib/referrals.mjs';
import { refTable } from '../lib/site/routes.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const DAY = 86400000;

test('invite codes are 8 easy-to-read characters and only f-<code> refs count as invites', () => {
  for (let i = 0; i < 50; i++) assert.match(newCode(), CODE);
  assert.doesNotMatch(newCode(), /[01oli]/);
  assert.equal(codeFromRef('f-abcd2345'), 'abcd2345');
  assert.equal(codeFromRef('F-ABCD2345'), 'abcd2345');
  assert.equal(codeFromRef('tiktok'), null);
  assert.equal(codeFromRef('f-abc'), null);
  assert.equal(codeFromRef('f-abcd2345; drop table'), null);
  assert.equal(inviteLink('https://moddiy.vercel.app/', 'abcd2345'), 'https://moddiy.vercel.app/?ref=f-abcd2345');
});

test('only a new account, not your own code, and only once', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  const fresh = { id: 'b', created_at: new Date(now - DAY).toISOString() };
  assert.equal(claimProblem({ user: fresh, code: 'abcd2345', owner: 'a', already: null, now }), null);
  assert.equal(claimProblem({ user: fresh, code: null, owner: null, now }), 'bad-code');
  assert.equal(claimProblem({ user: fresh, code: 'abcd2345', owner: null, now }), 'unknown-code');
  assert.equal(claimProblem({ user: fresh, code: 'abcd2345', owner: 'b', now }), 'own-code');
  assert.equal(claimProblem({ user: fresh, code: 'abcd2345', owner: 'a', already: 'c', now }), 'already-credited');
  assert.equal(claimProblem({ user: { id: 'b', created_at: new Date(now - 8 * DAY).toISOString() }, code: 'abcd2345', owner: 'a', now }), 'old-account');
});

function harness() {
  const users = { tokA: { id: 'a', created_at: '2026-01-01T00:00:00Z' }, tokB: { id: 'b', created_at: new Date().toISOString() } };
  const supabase = { configured: true, user: async (t) => users[t] || null };
  const api = createReferralApi({ store: memoryReferralStore(), supabase, limit: async () => {} });
  async function call(method, path, token, body) {
    let out;
    const req = { method, headers: { authorization: token ? 'Bearer ' + token : '', host: 'moddiy.test' } };
    const res = {};
    const json = (_r, status, data) => { out = { status, data }; };
    try { await api(req, res, new URL('http://x' + path), { json, readBody: async () => body }); }
    catch (e) { out = { status: e.status, data: { error: e.message } }; }
    return out;
  }
  return call;
}

test('GET /api/invite gives a stable code and counts friends who joined; claims credit once', async () => {
  const call = harness();
  assert.equal((await call('GET', '/api/invite', '')).status, 401);
  const a1 = await call('GET', '/api/invite', 'tokA');
  assert.equal(a1.status, 200);
  assert.match(a1.data.code, CODE);
  assert.equal(a1.data.link, 'https://moddiy.test/?ref=f-' + a1.data.code);
  assert.equal(a1.data.joined, 0);
  assert.equal((await call('GET', '/api/invite', 'tokA')).data.code, a1.data.code);

  const ref = 'f-' + a1.data.code;
  assert.deepEqual((await call('POST', '/api/invite/claim', 'tokA', { ref })).data, { credited: false, reason: 'own-code' });
  assert.deepEqual((await call('POST', '/api/invite/claim', 'tokB', { ref: 'f-zzzzzzzz' })).data, { credited: false, reason: 'unknown-code' });
  assert.deepEqual((await call('POST', '/api/invite/claim', 'tokB', { ref })).data, { credited: true });
  assert.deepEqual((await call('POST', '/api/invite/claim', 'tokB', { ref })).data, { credited: false, reason: 'already-credited' });
  assert.equal((await call('GET', '/api/invite', 'tokA')).data.joined, 1);
});

test('an older account cannot be credited to a link', async () => {
  const call = harness();
  const b = await call('GET', '/api/invite', 'tokB');
  assert.deepEqual((await call('POST', '/api/invite/claim', 'tokA', { ref: 'f-' + b.data.code })).data, { credited: false, reason: 'old-account' });
});

test('/stats adds every personal invite link up as one "friend invites" row', () => {
  const t = refTable([
    { ref: 'f-abcd2345', name: 'visit', events: 3, visitors: 3 }, { ref: 'f-wxyz6789', name: 'visit', events: 2, visitors: 2 },
    { ref: 'f-wxyz6789', name: 'build_started', events: 1 }, { ref: 'tiktok', name: 'visit', events: 1, visitors: 1 },
  ]);
  assert.deepEqual(t, [
    { ref: 'friend invites', visits: 5, visitors: 5, builds: 1, shared: 0 },
    { ref: 'tiktok', visits: 1, visitors: 1, builds: 0, shared: 0 },
  ]);
});

test('pages keep the invite, claim it after sign-in, show the link, and the SQL makes both tables', () => {
  assert.match(read('public/site.js'), /localStorage\.setItem\('moddiy:invite'/);
  assert.match(read('public/auth.js'), /\/api\/invite\/claim/);
  assert.match(read('public/profile.html'), /id="inviteLink"/);
  assert.match(read('public/studio.html'), /inviteRef\(\)/);
  assert.match(read('public/studio.html'), /&ref=tiktok/);
  for (const f of ['supabase/schema.sql', 'supabase/migrations/2026-12-15-referrals.sql']) {
    const sql = read(f);
    assert.match(sql, /create table if not exists public\.referral_codes/);
    assert.match(sql, /create table if not exists public\.referrals \(/);
    assert.match(sql, /referred_id uuid primary key references auth\.users \(id\) on delete cascade/);
  }
  // the service role grants stay the last block of schema.sql
  const s = read('supabase/schema.sql');
  assert.ok(s.indexOf('public.referrals (') < s.indexOf("Rights for the server's service role key"));
});
