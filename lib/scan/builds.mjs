// Saving and loading builds (docs/BUILD_SCHEMA.md) in the Supabase `builds` table (supabase/schema.sql).
// The server calls Supabase's REST API with the user's own access token, so row-level security decides what each user
// can read and write; no service key is needed. Without Supabase settings (local work, tests) builds live in memory.
import { randomUUID } from 'node:crypto';
import { WorkshopError } from '../providers.mjs';
import { allModKeys, bumpersFor, DESIGN_IDS, readCars } from './catalogue.mjs';

export const FIELDS = ['car', 'paint', 'wheels', 'rideOffsetMm', 'variants', 'tint', 'mods'];
const FINISHES = ['gloss', 'metallic', 'satin', 'matte'];
const HEX = /^#[0-9a-f]{6}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (message) => { throw new WorkshopError(400, 'Invalid build: ' + message); };

// Returns a clean copy with only schema fields, or throws a 400 that says what is wrong. Saved builds must be complete:
// a scan result with an unmeasured paint colour has to be confirmed by the user first.
export function validateBuild(input, { cars = readCars() } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) bad('send a build object.');
  if (input.schema !== 1) bad('schema must be 1.');
  const ids = cars.map((c) => c.id);
  if (input.car !== null && !ids.includes(input.car)) bad('car must be one of ' + ids.join(', ') + ', or null.');
  if (!['scan', 'studio'].includes(input.source)) bad('source must be scan or studio.');
  const hex = (v) => typeof v === 'string' && HEX.test(v.toLowerCase());
  if (!hex(input.paint?.hex)) bad('paint.hex must be a colour like #a9adb0.');
  if (!FINISHES.includes(input.paint?.finish)) bad('paint.finish must be ' + FINISHES.join(', ') + '.');
  const style = input.wheels?.style;
  if (typeof style !== 'string' || !/^[a-z0-9-]{1,40}$/.test(style)) bad('wheels.style must be a wheel id, aftermarket or unknown.');
  const wheelIds = cars.find((c) => c.id === input.car)?.wheelOptions?.map((w) => w.id) || [];
  if (style !== 'aftermarket' && style !== 'unknown' && !wheelIds.includes(style) && !DESIGN_IDS.includes(style)) bad('wheels.style must be aftermarket, unknown, a shared wheel design or one of the wheels listed for this car.');
  if (input.wheels.hex !== null && input.wheels.hex !== undefined && !hex(input.wheels.hex)) bad('wheels.hex must be a colour or null.');
  if (!Number.isInteger(input.rideOffsetMm) || input.rideOffsetMm < -200 || input.rideOffsetMm > 100) bad('rideOffsetMm must be a whole number from -200 to 100.');
  const bumpers = bumpersFor(input.car);
  if (!bumpers.includes(input.variants?.frontBumper)) bad('variants.frontBumper must be one of ' + bumpers.join(', ') + ' for this car.');
  if (typeof input.tint?.rear !== 'boolean') bad('tint.rear must be true or false.');
  const keys = allModKeys();
  if (!Array.isArray(input.mods) || input.mods.length > 40 || !input.mods.every((m) => keys.includes(m))) bad('mods must be studio mod keys.');
  const confidence = {};
  for (const [k, v] of Object.entries(input.confidence || {})) {
    if (!FIELDS.includes(k)) continue;
    if (typeof v !== 'number' || !(v >= 0 && v <= 1)) bad('confidence.' + k + ' must be from 0 to 1.');
    confidence[k] = v;
  }
  const confirmed = input.confirmedByUser ?? [];
  if (!Array.isArray(confirmed) || !confirmed.every((f) => FIELDS.includes(f))) bad('confirmedByUser must list build field names.');
  return {
    schema: 1,
    car: input.car,
    source: input.source,
    paint: { hex: input.paint.hex.toLowerCase(), finish: input.paint.finish },
    wheels: { style, hex: input.wheels.hex ? input.wheels.hex.toLowerCase() : null },
    rideOffsetMm: input.rideOffsetMm,
    variants: { frontBumper: input.variants.frontBumper },
    tint: { rear: input.tint.rear },
    mods: [...new Set(input.mods)],
    confidence,
    confirmedByUser: [...new Set(confirmed)],
  };
}

const row = (r) => ({ id: r.id, build: r.build, createdAt: r.created_at });

function memoryStore() {
  const rows = new Map();
  return {
    kind: 'memory',
    async save(user, build) {
      const r = { id: randomUUID(), user, build, created_at: new Date().toISOString() };
      rows.set(r.id, r);
      return row(r);
    },
    async load(user, id) {
      const r = rows.get(id);
      return r && r.user === user ? row(r) : null;
    },
    async list(user) {
      return [...rows.values()].filter((r) => r.user === user).reverse().slice(0, 50).map(row);
    },
  };
}

function supabaseStore({ supabaseUrl, supabaseAnonKey, fetchImpl = fetch }) {
  const base = new URL('/rest/v1/builds', supabaseUrl).href;
  async function call(token, url, init = {}) {
    const r = await fetchImpl(url, {
      ...init,
      headers: { apikey: supabaseAnonKey, authorization: 'Bearer ' + token, 'content-type': 'application/json', ...init.headers },
    }).catch(() => null);
    if (!r) throw new WorkshopError(503, 'Could not reach the database. Try again.');
    if (r.status === 401) throw new WorkshopError(401, 'Your session has ended. Log in again.');
    if (!r.ok) throw new WorkshopError(502, 'Could not save or load the build (database error ' + r.status + ').');
    return r.json();
  }
  return {
    kind: 'supabase',
    async save(token, build) {
      const [r] = await call(token, base + '?select=id,build,created_at', {
        method: 'POST',
        headers: { prefer: 'return=representation' },
        body: JSON.stringify({ car_id: build.car, source: build.source, build }),
      });
      if (!r) throw new WorkshopError(502, 'The database did not return the saved build. Try again.');
      return row(r);
    },
    async load(token, id) {
      const [r] = await call(token, base + '?select=id,build,created_at&id=eq.' + id);
      return r ? row(r) : null;
    },
    async list(token) {
      return (await call(token, base + '?select=id,build,created_at&order=created_at.desc&limit=50')).map(row);
    },
  };
}

export function createBuildStore(options = {}) {
  return options.supabaseUrl && options.supabaseAnonKey ? supabaseStore(options) : memoryStore();
}

// Route handler for /api/builds and /api/builds/<id>. token: the user's access token (required with Supabase).
export async function buildRoute({ method, path, body, token, store }) {
  if (store.kind === 'supabase' && !token) throw new WorkshopError(401, 'Log in to save and load your builds.');
  const who = token || 'local';
  if (path === '/api/builds' && method === 'POST') return { status: 201, data: await store.save(who, validateBuild(body?.build ?? body)) };
  if (path === '/api/builds' && method === 'GET') return { status: 200, data: { builds: await store.list(who) } };
  const id = path.slice('/api/builds/'.length);
  if (method === 'GET' && UUID.test(id)) {
    const found = await store.load(who, id.toLowerCase());
    if (!found) throw new WorkshopError(404, 'No saved build with that id.');
    return { status: 200, data: found };
  }
  throw new WorkshopError(404, 'Unknown build request.');
}
