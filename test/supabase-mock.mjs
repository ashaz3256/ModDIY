// A small in-memory stand-in for the parts of Supabase the site server uses (Auth user lookup, admin delete, REST
// tables and the RPC functions in supabase/schema.sql). No network, no keys, no cost.
import { createServer } from 'node:http';
import { once } from 'node:events';

export const ANON = 'anon-key', SERVICE = 'service-key';

// a pattern as Postgres and PostgREST read it: % and * are any text, _ is any one character, a backslash makes the next one plain
const ilike = (want) => new RegExp('^' + want.replace(/\\(.)|([%*])|(_)|([\s\S])/g, (_, plain, any, one, c) => (any ? '[\\s\\S]*' : one ? '[\\s\\S]' : (plain || c).replace(/[^a-z0-9]/i, '\\$&'))) + '$', 'i');

export async function startSupabaseMock() {
  const db = { letters_of_intent: [], car_requests: [], data_requests: [], quote_requests: [], fitters: [], fitter_leads: [], fitter_builds: [], fitter_reviews: [], scans: [], site_events: [], rate_limits: new Map() };
  const users = new Map(); // token -> user
  const deletedUsers = [];
  const log = [];
  let failTable = null;
  let clock = 0;
  const like = (value, pattern) => new RegExp('^' + pattern.split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(String(value));
  const filter = (rows, params) => rows.filter((r) => [...params].every(([k, v]) => {
    if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) return true;
    // or=(col.is.null,col.not.like.x*): the only form the server uses
    if (k === 'or') return v.slice(1, -1).split(',').some((c) => { const [col, ...o] = c.split('.'); const op = o.join('.'); return op === 'is.null' ? r[col] == null : op.startsWith('not.like.') && r[col] != null && !like(r[col], op.slice(9)); });
    const [op, ...rest] = v.split('.'); const want = rest.join('.');
    if (op === 'eq') return String(r[k]) === want;
    if (op === 'gte') return r[k] != null && String(r[k]) >= want;
    if (v === 'not.is.null') return r[k] != null;
    if (op === 'in') return want.slice(1, -1).split(',').includes(String(r[k]));
    if (op === 'like') return r[k] != null && like(r[k], want);
    if (op === 'ilike') return ilike(want).test(String(r[k]));
    return true;
  }));
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
    const key = req.headers.apikey;
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
    log.push({ method: req.method, path: u.pathname, key, search: u.search });
    if (key !== ANON && key !== SERVICE) return send(401, { message: 'bad key' });
    if (u.pathname === '/auth/v1/user') {
      const user = users.get((req.headers.authorization || '').replace(/^Bearer /, ''));
      return user ? send(200, user) : send(401, { message: 'invalid JWT' });
    }
    const admin = u.pathname.match(/^\/auth\/v1\/admin\/users\/(.+)$/);
    if (admin) {
      if (key !== SERVICE) return send(403, { message: 'not admin' });
      deletedUsers.push(decodeURIComponent(admin[1]));
      for (const [t, us] of users) if (us.id === decodeURIComponent(admin[1])) users.delete(t);
      return send(200, {});
    }
    const rpc = u.pathname.match(/^\/rest\/v1\/rpc\/(.+)$/);
    if (rpc) {
      const name = rpc[1];
      if (name === 'rate_limit_hit') {
        if (key !== SERVICE) return send(401, { message: 'permission denied' });
        const w = Math.floor(clock / body.p_window_seconds);
        const k = body.p_key + '@' + w;
        const n = (db.rate_limits.get(k) || 0) + 1; db.rate_limits.set(k, n);
        return send(200, [{ ok: n <= body.p_limit, n, retry_after: body.p_window_seconds }]);
      }
      if (name === 'top_car_requests') {
        const groups = new Map();
        for (const r of db.car_requests) { const g = groups.get(r.car_key) || { make: r.make, model: r.model, year: r.year, requests: 0 }; g.requests++; groups.set(r.car_key, g); }
        return send(200, [...groups.values()].sort((a, b) => b.requests - a.requests).slice(0, body.p_limit));
      }
      if (name === 'car_request_counts') {
        if (!users.has((req.headers.authorization || '').replace(/^Bearer /, ''))) return send(401, { message: 'permission denied' });
        const groups = new Map();
        for (const r of db.car_requests) {
          const k = (r.make + '|' + r.model).toLowerCase();
          const g = groups.get(k) || { make: r.make, model: r.model, who: new Set(), requests: 0, last_at: r.created_at };
          g.who.add(r.user_id || r.email); g.requests++; groups.set(k, g);
        }
        return send(200, [...groups.values()].map(({ who, ...g }) => ({ ...g, people: who.size })));
      }
      if (name === 'site_stats') {
        if (key !== SERVICE) return send(401, { message: 'permission denied' });
        const groups = new Map();
        for (const e of db.site_events) { const k = e.day + e.name; const g = groups.get(k) || { day: e.day, name: e.name, events: 0, v: new Set() }; g.events++; g.v.add(e.visitor); groups.set(k, g); }
        return send(200, [...groups.values()].map((g) => ({ day: g.day, name: g.name, events: g.events, visitors: g.v.size })));
      }
      if (name === 'site_ref_stats') {
        if (key !== SERVICE) return send(401, { message: 'permission denied' });
        const groups = new Map();
        for (const e of db.site_events) if (e.ref != null && e.day >= body.p_from) { const k = e.ref + '|' + e.name, g = groups.get(k) || { ref: e.ref, name: e.name, events: 0, v: new Set() }; g.events++; g.v.add(e.visitor); groups.set(k, g); }
        return send(200, [...groups.values()].map(({ v, ...g }) => ({ ...g, visitors: v.size })));
      }
      return send(404, { message: 'no function' });
    }
    const table = u.pathname.match(/^\/rest\/v1\/(\w+)$/)?.[1];
    if (!table || !Array.isArray(db[table])) return send(404, { message: 'no table' });
    if (failTable === table) return send(500, { message: 'boom' });
    // anon may only insert into the sign-up tables, as on a database where 2026-12-28-server-saves-forms.sql has not been run yet
    if (key === ANON && !(req.method === 'POST' && ['letters_of_intent', 'car_requests', 'data_requests', 'quote_requests'].includes(table))) return send(401, { message: 'permission denied' });
    if (req.method === 'POST') {
      const conflict = u.searchParams.get('on_conflict');
      if (conflict) {
        const cols = conflict.split(',');
        const filled = { ...(table === 'car_requests' && users.get((req.headers.authorization || '').replace(/^Bearer /, '')) ? { user_id: users.get((req.headers.authorization || '').replace(/^Bearer /, '')).id } : {}), ...body };
        if (db[table].some((r) => cols.every((c) => r[c] === filled[c]))) {
          if (/ignore-duplicates/.test(req.headers.prefer || '')) return send(201);
          return send(409, { message: 'duplicate' });
        }
      }
      const signedIn = users.get((req.headers.authorization || '').replace(/^Bearer /, ''));
      const added = { id: db[table].length + 1, created_at: new Date().toISOString(), day: new Date().toISOString().slice(0, 10), ...(signedIn && table === 'car_requests' ? { user_id: signedIn.id } : {}), ...body };
      db[table].push(added);
      // Prefer: return=representation answers with the saved rows, as PostgREST does
      return /return=representation/.test(req.headers.prefer || '') ? send(201, [added]) : send(201);
    }
    if (req.method === 'GET') {
      const rows = filter(db[table], u.searchParams);
      if (/count=exact/.test(req.headers.prefer || '')) res.setHeader('content-range', `${rows.length ? '0-0' : '*'}/${rows.length}`);
      const from = Number(u.searchParams.get('offset')) || 0;
      return send(200, rows.slice(from, from + 1000));   // Supabase never sends more than 1,000 rows at once
    }
    if (req.method === 'PATCH') { for (const r of filter(db[table], u.searchParams)) Object.assign(r, body); return send(204); }
    if (req.method === 'DELETE') { const gone = new Set(filter(db[table], u.searchParams)); db[table] = db[table].filter((r) => !gone.has(r)); return send(204); }
    return send(405, {});
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    db, users, deletedUsers, log,
    addUser(token, user) { users.set(token, { id: 'u-' + token, email: token + '@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', ...user }); return users.get(token); },
    failOn(t) { failTable = t; },
    tick(seconds) { clock += seconds; },
    close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }),
  };
}
