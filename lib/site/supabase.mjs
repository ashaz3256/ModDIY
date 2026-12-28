// Tiny Supabase REST client for the site's own server routes (no SDK, so tests can point it at a mock).
// SUPABASE_URL and SUPABASE_ANON_KEY are public. SUPABASE_SERVICE_ROLE_KEY is secret: server only, never sent to a browser.
export function createSupabase(env = process.env, fetchImpl = globalThis.fetch) {
  const url = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const anon = env.SUPABASE_ANON_KEY || '';
  const service = env.SUPABASE_SERVICE_ROLE_KEY || '';
  const configured = Boolean(url && anon);
  async function call(path, { method = 'GET', body, key = service || anon, token, headers = {} } = {}) {
    let res;
    try {
      res = await fetchImpl(url + path, {
        method,
        headers: {
          apikey: key,
          authorization: 'Bearer ' + (token || key),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      return { ok: false, status: 0, data: null };
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    // log failures (status and Supabase's own code/message, never keys or row data) so Vercel logs show why
    if (!res.ok && path !== '/auth/v1/user') console.error('supabase', key === service && service ? 'service' : 'anon', method, path.split('?')[0], res.status, data?.code || '', String(data?.message || '').slice(0, 200));
    // total: how many rows matched, when the caller asked with { headers: { prefer: 'count=exact' } }
    return { ok: res.ok, status: res.status, data, total: Number(res.headers?.get?.('content-range')?.split('/')[1]) || 0 };
  }
  return {
    configured,
    hasService: Boolean(url && service),
    // table access: uses the service key when there is one, otherwise the anon key (row-level security still applies)
    rest: (table, opts = {}) => call('/rest/v1/' + table + (opts.query || ''), opts),
    rpc: (name, args = {}, opts = {}) => call('/rest/v1/rpc/' + name, { method: 'POST', body: args, ...opts }),
    // who owns this login token? Returns the Supabase user or null.
    async user(token) {
      if (!configured || !token) return null;
      const r = await call('/auth/v1/user', { key: anon, token });
      return r.ok && r.data?.id ? r.data : null;
    },
    deleteAuthUser: (id) => call('/auth/v1/admin/users/' + encodeURIComponent(id), { method: 'DELETE', key: service }),
  };
}
