// Refer a friend: every signed-in driver gets a personal invite link (https://<site>/?ref=f-<code>). A visit through it
// is counted under that ref on /stats like ?ref=tiktok, and when the visitor makes an account within a week, the
// account is credited to whoever's link brought them in. Tables: referral_codes and referrals in supabase/schema.sql
// (also supabase/migrations/2026-12-15-referrals.sql). Docs: docs/REFERRALS.md.
//
// Privacy: the code is random (not the user id), and nobody is told who joined through their link, only how many.
// Rewards are not automatic: the owner sees the counts on /stats and decides any thank-you by hand.
import { randomBytes } from 'node:crypto';
import { WorkshopError } from './providers.mjs';

const fail = (status, message) => { throw new WorkshopError(status, message); };
export const CODE = /^[a-z0-9]{8}$/;
export const REF_PREFIX = 'f-';
export const CLAIM_DAYS = 7;   // an account older than this was not brought in by today's link
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';   // no 0/o, 1/l/i: easy to read out

export function newCode(bytes = randomBytes(8)) {
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s;
}

// '?ref=f-abcd2345' (or the bare code) -> 'abcd2345', anything else -> null
export function codeFromRef(ref) {
  const s = String(ref || '').trim().toLowerCase();
  const code = s.startsWith(REF_PREFIX) ? s.slice(REF_PREFIX.length) : s;
  return CODE.test(code) ? code : null;
}

export const inviteLink = (origin, code) => String(origin).replace(/\/$/, '') + '/?ref=' + REF_PREFIX + code;

// Can this account be credited to that code? Returns null when yes, else the reason (for tests and logs).
export function claimProblem({ user, code, owner, already, now = Date.now() }) {
  if (!code) return 'bad-code';
  if (!owner) return 'unknown-code';
  if (owner === user.id) return 'own-code';
  if (already) return 'already-credited';
  const made = Date.parse(user.created_at || '');
  if (!Number.isFinite(made) || now - made > CLAIM_DAYS * 86400000) return 'old-account';
  return null;
}

export function memoryReferralStore() {
  const codes = new Map(), refs = new Map();   // user -> code; referred user -> { referrer_id, code }
  return {
    kind: 'memory',
    async codeFor(user) { return codes.get(user) || null; },
    async saveCode(user, code) { if (![...codes.values()].includes(code) && !codes.has(user)) codes.set(user, code); return codes.get(user); },
    async ownerOf(code) { for (const [u, c] of codes) if (c === code) return u; return null; },
    async creditedTo(user) { return refs.get(user)?.referrer_id || null; },
    async credit(user, referrer, code) { if (!refs.has(user)) refs.set(user, { referrer_id: referrer, code }); return true; },
    async count(referrer) { return [...refs.values()].filter((r) => r.referrer_id === referrer).length; },
  };
}

export function supabaseReferralStore(supabase) {
  const q = encodeURIComponent;
  async function rest(table, opts) {
    const r = await supabase.rest(table, opts);
    if (!r.ok && r.status !== 409) fail(r.status === 0 ? 503 : 502, 'Invites could not reach the database. Try again in a minute.');
    return r.ok ? r.data : null;
  }
  return {
    kind: 'supabase',
    async codeFor(user) { return (await rest('referral_codes', { query: '?select=code&user_id=eq.' + q(user) }))?.[0]?.code || null; },
    // a clash (same user twice, or a code someone has) returns 409: read back whatever is stored
    async saveCode(user, code) {
      await rest('referral_codes', { method: 'POST', body: { user_id: user, code }, headers: { Prefer: 'return=minimal' } });
      return this.codeFor(user);
    },
    async ownerOf(code) { return (await rest('referral_codes', { query: '?select=user_id&code=eq.' + q(code) }))?.[0]?.user_id || null; },
    async creditedTo(user) { return (await rest('referrals', { query: '?select=referrer_id&referred_id=eq.' + q(user) }))?.[0]?.referrer_id || null; },
    async credit(user, referrer, code) {
      await rest('referrals', { method: 'POST', body: { referred_id: user, referrer_id: referrer, code }, headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } });
      return true;
    },
    async count(referrer) {
      const r = await supabase.rest('referrals', { query: '?select=referred_id&referrer_id=eq.' + q(referrer) + '&limit=10000' });
      return Array.isArray(r.data) ? r.data.length : 0;
    },
  };
}

// GET /api/invite: { code, link, joined }   POST /api/invite/claim { ref }: { credited, reason? }
export function createReferralApi({ store, supabase, limit, origin = () => '', localUser = null, now = () => Date.now() }) {
  async function who(req, what) {
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
    if (!supabase?.configured) { if (localUser) return localUser; fail(503, 'Accounts are not switched on yet.'); }
    const user = token ? await supabase.user(token) : null;
    if (!user) fail(401, 'Log in to ' + what + '.');
    return user;
  }
  async function myCode(userId) {
    let code = await store.codeFor(userId);
    for (let i = 0; !code && i < 3; i++) code = await store.saveCode(userId, newCode());
    if (!code) fail(503, 'Your invite link could not be made. Try again in a minute.');
    return code;
  }
  return async function handle(req, res, u, { json, readBody }) {
    const path = u.pathname, method = req.method;
    if (path !== '/api/invite' && path !== '/api/invite/claim') return false;
    const sent = (status, data) => { json(res, status, data); return true; };
    if (method === 'GET' && path === '/api/invite') {
      const user = await who(req, 'get your invite link');
      const code = await myCode(user.id);
      const host = origin(req) || ('https://' + (req.headers.host || 'moddiy.vercel.app'));
      return sent(200, { code, link: inviteLink(host, code), joined: await store.count(user.id) });
    }
    if (method === 'POST' && path === '/api/invite/claim') {
      const user = await who(req, 'use an invite link');
      await limit(req, 'invite-claim', 10, 3600, user.id);
      const b = await readBody(req, 1000);
      const code = codeFromRef(b?.ref);
      const owner = code ? await store.ownerOf(code) : null;
      const already = owner && owner !== user.id ? await store.creditedTo(user.id) : null;
      const reason = claimProblem({ user, code, owner, already, now: now() });
      if (reason) return sent(200, { credited: false, reason });
      await store.credit(user.id, owner, code);
      return sent(200, { credited: true });
    }
    fail(405, 'Use GET /api/invite or POST /api/invite/claim.');
  };
}
