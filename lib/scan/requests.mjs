// Car requests: cars people scanned or asked for that have no base model yet. Kept in Supabase (public.car_requests)
// so the owner can see demand per model. Saved with the user's own token; row-level security limits each user to
// inserting and reading their own rows, and the per-model counts come from car_request_counts() (supabase/schema.sql).
import { WorkshopError } from '../providers.mjs';
import { BODY_SHAPES } from './catalogue.mjs';

const text = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');

// Normalises a request; throws 400 when there is nothing to record.
export function carRequest(input, source = 'request') {
  const make = text(input?.make, 40), model = text(input?.model, 60), generation = text(input?.generation, 40);
  if (!make || !model) throw new WorkshopError(400, 'Tell us the make and model of your car.');
  const bodyShape = BODY_SHAPES.includes(input?.bodyShape) ? input.bodyShape : 'other';
  const year = Number.isInteger(input?.year) && input.year >= 1950 && input.year <= 2100 ? input.year : null;
  return { make, model, generation: generation || null, body_shape: bodyShape, year, source: source === 'scan' ? 'scan' : 'request' };
}

// Saves one request. Returns true when saved, false when accounts are not configured.
export async function saveCarRequest(row, { token, supabaseUrl, supabaseAnonKey, fetchImpl = fetch }) {
  if (!supabaseUrl || !supabaseAnonKey) return false;
  if (!token) throw new WorkshopError(401, 'Log in to request your car.');
  const r = await fetchImpl(new URL('/rest/v1/car_requests', supabaseUrl), {
    method: 'POST',
    headers: { apikey: supabaseAnonKey, authorization: 'Bearer ' + token, 'content-type': 'application/json', prefer: 'return=minimal' },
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
