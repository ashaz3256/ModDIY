// A cache that survives serverless cold starts, behind the same { get, put } interface as lib/store.mjs.
// It talks to Supabase's REST API (PostgREST) with the server-side service-role key.
//
// createSupabaseStore  - the remote store on its own
// createLayeredStore   - local store first, remote store behind it, remote failures never reach the caller
// createConfiguredStore - picks one from the environment: layered when Supabase is configured, local otherwise

import { createStore } from './store.mjs';

const idOK = (id) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
const kindOK = (kind) => typeof kind === 'string' && /^[a-z0-9-]{1,40}$/.test(kind);
const hour = 60 * 60 * 1000;
// How long each kind of record stays valid remotely. Matches how the finder uses them.
export const ttls = {
  product: 7 * 24 * hour,
  guide: 7 * 24 * hour,
  'guide-index-v4': 2 * 24 * hour,
  'search-sources-v2': 2 * 24 * hour,
  'search-v1': 7 * 24 * hour,
};
// Booklets are whole PDFs (up to 12 MB). They stay on the local disk only.
export const localOnly = new Set(['booklet']);
const maxValueBytes = 900 * 1024;

export function createSupabaseStore({
  url,
  key,
  table = 'finder_cache',
  fetchImpl = fetch,
  now = Date.now,
  timeoutMs = 4000,
} = {}) {
  if (!url || !key) throw new Error('Supabase URL and service-role key are required.');
  const base = new URL('/rest/v1/' + table, url).href;
  const headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  const call = (target, init) =>
    fetchImpl(target, { ...init, headers: { ...headers, ...init?.headers }, signal: AbortSignal.timeout(timeoutMs) });
  return {
    remote: true,
    async put(kind, id, data) {
      if (!kindOK(kind) || !idOK(id)) throw new Error('Invalid record ID');
      if (localOnly.has(kind)) return data;
      const value = JSON.stringify(data);
      if (Buffer.byteLength(value) > maxValueBytes) return data;
      const row = {
        kind,
        id,
        value: data,
        expires_at: new Date(now() + (ttls[kind] ?? 24 * hour)).toISOString(),
        updated_at: new Date(now()).toISOString(),
      };
      const r = await call(base + '?on_conflict=kind,id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(row),
      });
      if (!r.ok) throw new Error('Cache write failed (HTTP ' + r.status + ')');
      return data;
    },
    async get(kind, id) {
      if (!kindOK(kind) || !idOK(id) || localOnly.has(kind)) return null;
      const query = new URLSearchParams({
        kind: 'eq.' + kind,
        id: 'eq.' + id,
        expires_at: 'gt.' + new Date(now()).toISOString(),
        select: 'value',
        limit: '1',
      });
      const r = await call(base + '?' + query);
      if (!r.ok) throw new Error('Cache read failed (HTTP ' + r.status + ')');
      const rows = await r.json();
      return Array.isArray(rows) && rows[0] ? rows[0].value : null;
    },
  };
}

// After this many failures in a row the remote store is skipped for a minute, so an outage costs one slow
// request, not one per cache access.
export function createLayeredStore(local, remote, { now = Date.now, failures = 3, pauseMs = 60000, onError } = {}) {
  let bad = 0,
    pausedUntil = 0;
  const available = () => now() >= pausedUntil;
  function failed(error) {
    bad++;
    if (bad >= failures) {
      pausedUntil = now() + pauseMs;
      bad = 0;
    }
    onError?.(error);
  }
  return {
    layered: true,
    async put(kind, id, data) {
      const result = await local.put(kind, id, data); // an invalid id throws here, as before
      if (!localOnly.has(kind) && available()) {
        try {
          await remote.put(kind, id, data);
          bad = 0;
        } catch (error) {
          failed(error);
        }
      }
      return result;
    },
    async get(kind, id) {
      const hit = await local.get(kind, id);
      if (hit != null || localOnly.has(kind) || !available()) return hit;
      try {
        const found = await remote.get(kind, id);
        bad = 0;
        if (found != null) await local.put(kind, id, found).catch(() => {});
        return found;
      } catch (error) {
        failed(error);
        return null;
      }
    },
  };
}

export function createConfiguredStore(directory, env = process.env, options = {}) {
  const local = createStore(directory);
  const url = env.SUPABASE_URL,
    key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return local;
  return createLayeredStore(local, createSupabaseStore({ url, key, ...options.remote }), {
    // Shows in Vercel runtime logs, e.g. HTTP 404 when supabase/schema.sql (finder_cache) has not been run.
    onError: (error) => console.error('finder cache', error.message),
    ...options.layered,
  });
}
