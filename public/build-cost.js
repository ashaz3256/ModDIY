// Build cost: the whole build priced at the cheapest offer the parts finder found for each mod ("£640 to get this look").
// Pure functions, shared by the finder (public/app.js), the studio and the share card. No network, no paid calls: the
// prices are the ones a finder search already read from retailer pages.

// The price we count for one offer: the delivered total when the listing gave its postage, otherwise the item price.
function offerPence(p) {
  if (Number.isSafeInteger(p?.deliveredPence) && p.deliveredPence > 0) return { pence: p.deliveredPence, delivered: true };
  if (Number.isSafeInteger(p?.pricePence) && p.pricePence > 0) return { pence: p.pricePence, delivered: false };
  return null;
}

// The cheapest offer in a list of finder products, leaving out ones the supplier says do not fit this car.
export function cheapestOffer(products) {
  let best = null;
  for (const p of Array.isArray(products) ? products : []) {
    if (p?.fit?.status === 'incompatible') continue;
    const o = offerPence(p);
    if (o && (!best || o.pence < best.pence)) best = { ...o, id: p.id, name: p.name, seller: p.seller || p.retailer || '' };
  }
  return best;
}

// groups: the finder's build search, one entry per mod ({ mod, status, products }).
// Returns the total of the cheapest offers, which mods are priced and which are not (yet).
export function buildTotal(groups) {
  const priced = [], missing = [];
  for (const g of Array.isArray(groups) ? groups : []) {
    const best = g?.status === 'ready' ? cheapestOffer(g.products) : null;
    if (best) priced.push({ mod: g.mod, ...best });
    else missing.push(g?.mod);
  }
  const totalPence = priced.length ? priced.reduce((sum, r) => sum + r.pence, 0) : null;
  return { totalPence, priced, missing, complete: !missing.length && priced.length > 0, postageUnknown: priced.some((r) => !r.delivered) };
}

// "£640" for a headline (whole pounds, rounded up so it is never lower than the parts), "£12.99" for a line.
export function pounds(pence, { exact = false } = {}) {
  if (!Number.isSafeInteger(pence) || pence < 0) return '';
  if (exact) return '£' + (pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return '£' + Math.ceil(pence / 100).toLocaleString('en-GB');
}

// One build = one car and its set of mods, in any order. The studio and the finder use the same key.
export function costKey(car, mods) {
  const names = (Array.isArray(mods) ? mods : []).map((m) => String(typeof m === 'string' ? m : m?.mod || '').trim().toLowerCase()).filter(Boolean);
  return String(car || '').trim().toLowerCase().replace(/\s+/g, ' ') + '|' + [...new Set(names)].sort().join(';');
}

// Kept in the browser (localStorage) for a week, so the studio can show what the finder found for this build.
const KEY = 'moddiy:build-costs', WEEK = 7 * 86400000;
function readAll(storage) {
  try { const v = JSON.parse(storage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
export function saveBuildCost(storage, car, mods, total, now = Date.now()) {
  if (!total || !Number.isSafeInteger(total.totalPence)) return;
  const all = readAll(storage);
  for (const [k, v] of Object.entries(all)) if (!(now - v.at < WEEK)) delete all[k];
  all[costKey(car, mods)] = { totalPence: total.totalPence, priced: total.priced.length, of: total.priced.length + total.missing.length, postageUnknown: total.postageUnknown, at: now };
  const keys = Object.keys(all);
  if (keys.length > 30) keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - 30).forEach((k) => delete all[k]);
  try { storage.setItem(KEY, JSON.stringify(all)); } catch {}
}
export function readBuildCost(storage, car, mods, now = Date.now()) {
  const v = readAll(storage)[costKey(car, mods)];
  return v && now - v.at < WEEK && Number.isSafeInteger(v.totalPence) ? v : null;
}
