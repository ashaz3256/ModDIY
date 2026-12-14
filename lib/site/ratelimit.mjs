// Rate limits that live in Supabase (table rate_limits + function rate_limit_hit, see supabase/schema.sql), so they
// hold across serverless instances and restarts. If Supabase is not set up the limiter falls back to this process's
// memory, which still blunts a script on one server but resets on every cold start.
//
//   const limiter = createRateLimiter(supabase);
//   const r = await limiter.hit('loi:' + clientId(req), { limit: 5, windowSec: 3600 });
//   if (!r.ok) fail(429, 'Too many tries. Wait ' + r.retryAfter + ' seconds.');
//
// Keys are free text: use a short prefix per action, then the client id or email. Fixed windows.
import { createHash } from 'node:crypto';

export function clientId(req, salt = process.env.RATE_LIMIT_SALT || 'moddiy') {
  const h = req.headers || {};
  const ip = String(h['x-vercel-forwarded-for'] || h['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  return createHash('sha256').update(salt + '|' + ip).digest('hex').slice(0, 24);
}

export function createRateLimiter(supabase, { now = () => Date.now() } = {}) {
  const memory = new Map();
  function local(key, limit, windowSec) {
    const t = now(), w = Math.floor(t / 1000 / windowSec);
    const entry = memory.get(key);
    const hits = entry && entry.w === w ? entry.hits + 1 : 1;
    memory.set(key, { w, hits });
    if (memory.size > 5000) for (const [k, v] of memory) if (v.w < w) memory.delete(k);
    return { ok: hits <= limit, hits, retryAfter: Math.max(1, Math.ceil((w + 1) * windowSec - t / 1000)) };
  }
  return {
    async hit(key, { limit, windowSec }) {
      if (supabase?.hasService) {
        const r = await supabase.rpc('rate_limit_hit', { p_key: key, p_limit: limit, p_window_seconds: windowSec });
        const row = Array.isArray(r.data) ? r.data[0] : r.data;
        if (r.ok && row && typeof row.ok === 'boolean') return { ok: row.ok, hits: row.n, retryAfter: row.retry_after };
      }
      return local(key, limit, windowSec);
    },
  };
}
