// Signed-in car requests: cars people scanned or asked for on /scan that have no base model yet. They go into the same
// table as the public /request-car form, public.car_requests (docs/CAR_REQUESTS.md), so the owner sees one list of
// demand. Saved with the user's own token; row-level security limits each user to inserting and reading their own
// rows, and the per-model counts come from car_request_counts() (supabase/schema.sql).
import { WorkshopError } from '../providers.mjs';
import { BODY_SHAPES } from './catalogue.mjs';

const text = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');

// Normalises a request; throws 400 when there is nothing to record.
export function carRequest(input, source = 'request') {
  const make = text(input?.make, 40), model = text(input?.model, 60), generation = text(input?.generation, 40);
  if (make.length < 2 || !model) throw new WorkshopError(400, 'Tell us the make and model of your car.');
  const bodyShape = BODY_SHAPES.includes(input?.bodyShape) ? input.bodyShape : 'other';
  const year = Number.isInteger(input?.year) && input.year >= 1950 && input.year <= 2100 ? input.year : null;
  // one person counts once per car: the same key the public form uses (lib/site/validate.mjs), with no year when unknown
  const car_key = [make, model, year ?? ''].join('|').toLowerCase();
  return { make, model, generation: generation || null, body_shape: bodyShape, year, source: source === 'scan' ? 'scan' : 'request', car_key };
}

// Saves one request. Returns true when saved, false when accounts are not configured.
export async function saveCarRequest(row, { token, supabaseUrl, supabaseAnonKey, fetchImpl = fetch }) {
  if (!supabaseUrl || !supabaseAnonKey) return false;
  if (!token) throw new WorkshopError(401, 'Log in to request your car.');
  // user_id is filled by the database (auth.uid()); asking again for the same car is not an error, it just counts once
  const r = await fetchImpl(new URL('/rest/v1/car_requests?on_conflict=car_key,user_id', supabaseUrl), {
    method: 'POST',
    headers: { apikey: supabaseAnonKey, authorization: 'Bearer ' + token, 'content-type': 'application/json', prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify(row),
  }).catch(() => null);
  if (!r || !r.ok) throw new WorkshopError(502, 'Could not save the request. Try again.');
  return true;
}

// After a scan of an unsupported car: log it, never failing the scan over it.
export async function logUnsupported(details, auth) {
  if (details?.support?.supported !== false || !details.car) return false;
  try {
    return await saveCarRequest(carRequest({ ...details.car, bodyShape: details.support.bodyShape }, 'scan'), auth);
  } catch {
    return false;
  }
}

// Counts per model, most wanted first: [{ make, model, people, requests, lastAt }].
export async function carRequestCounts({ token, supabaseUrl, supabaseAnonKey, fetchImpl = fetch }) {
  if (!token) throw new WorkshopError(401, 'Log in to see car requests.');
  const r = await fetchImpl(new URL('/rest/v1/rpc/car_request_counts', supabaseUrl), {
    method: 'POST',
    headers: { apikey: supabaseAnonKey, authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: '{}',
  }).catch(() => null);
  if (!r || !r.ok) throw new WorkshopError(502, 'Could not load car requests.');
  return (await r.json()).map((x) => ({ make: x.make, model: x.model, people: Number(x.people), requests: Number(x.requests), lastAt: x.last_at }));
}

// Local work without Supabase: requests kept in memory, counted the same way (one person counted once).
export function memoryRequestStore() {
  const rows = [];
  return {
    kind: 'memory',
    async save(row, user = 'local') { rows.push({ ...row, user, at: new Date().toISOString() }); return true; },
    async counts() {
      const by = new Map();
      for (const r of rows) {
        const key = r.make.toLowerCase() + '|' + r.model.toLowerCase();
        const e = by.get(key) || { make: titleCase(r.make), model: titleCase(r.model), users: new Set(), requests: 0, lastAt: r.at };
        e.users.add(r.user); e.requests++; e.lastAt = r.at > e.lastAt ? r.at : e.lastAt;
        by.set(key, e);
      }
      return [...by.values()].map(({ users, ...e }) => ({ ...e, people: users.size })).sort((a, b) => b.people - a.people || (a.lastAt < b.lastAt ? 1 : -1));
    },
  };
}
const titleCase = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

// POST /api/car-requests without an email (the public form, with one, is lib/site/routes.mjs) and
// GET /api/car-requests/counts. The old /api/scan/car-requests paths stay as aliases for one release.
const POSTS = ['/api/car-requests', '/api/scan/car-requests'], COUNTS = ['/api/car-requests/counts', '/api/scan/car-requests/counts'];
export const carRequestPaths = [...POSTS, ...COUNTS];
export async function carRequestRoute({ method, path, body, auth, memory }) {
  const supabase = !!(auth.supabaseUrl && auth.supabaseAnonKey);
  if (POSTS.includes(path) && method === 'POST') {
    const row = carRequest(body, 'request');
    if (supabase) await saveCarRequest(row, auth);
    else await memory.save(row);
    return { status: 201, data: { saved: true, make: row.make, model: row.model } };
  }
  if (COUNTS.includes(path) && method === 'GET')
    return { status: 200, data: { counts: supabase ? await carRequestCounts(auth) : await memory.counts() } };
  throw new WorkshopError(carRequestPaths.includes(path) ? 405 : 404, 'Not found.');
}
