// Per-user daily scan limit, kept in Supabase (not in server memory, which Vercel does not keep between requests).
// The count lives in public.scan_usage and is changed only by the use_scan() database function (supabase/schema.sql),
// called with the user's own token, so a user can neither see nor reset anyone else's count, or their own.
import { WorkshopError } from '../providers.mjs';

export const DEFAULT_DAILY_SCANS = 10;
export const dailyScanLimit = () => {
  const n = Number.parseInt(process.env.SCAN_DAILY_LIMIT || '', 10);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_DAILY_SCANS;
};

// Counts one scan for the signed-in user, or throws 429 when today's limit is used up.
// Returns { used, limit } or null when accounts are not configured (local work stays open, as with sign-in).
export async function useScan({ token, supabaseUrl, supabaseAnonKey, limit = dailyScanLimit(), fetchImpl = fetch }) {
  if (!supabaseUrl || !supabaseAnonKey) return null;
  if (!token) throw new WorkshopError(401, 'Log in to scan your car.');
  const r = await fetchImpl(new URL('/rest/v1/rpc/use_scan', supabaseUrl), {
    method: 'POST',
    headers: { apikey: supabaseAnonKey, authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ day_limit: limit }),
  }).catch(() => null);
  // fail closed: scans cost money, so if the count cannot be checked the scan does not run
  if (!r || !r.ok) throw new WorkshopError(503, 'Scanning is unavailable right now. Try again in a few minutes.');
  const used = Number(await r.json());
  if (!Number.isFinite(used) || used < 0)
    throw new WorkshopError(429, `You have used all ${limit} scans for today. Try again tomorrow.`);
  return { used, limit };
}
