// Which model a car probably is. For a number plate the DVLA gives the make, engine size, fuel and year, but never the model.
// data/mot-models.json (scripts/build-mot-stats.mjs) says which models those four usually mean, counted from 10 million MOT
// tests. On a month it was not made from, the real model was the first guess for 64% of cars, in the first three for 91% and
// in the list for 98% (node scripts/build-mot-stats.mjs --test-guess).
// It is a guess: the page picks a model by itself only when SURE, says so, and lets people change it.
import { readFile } from 'node:fs/promises';
import { makeKey } from '../public/mot-stats.js';

export const SURE = 90; // percent. At or above this the first guess was right 97% of the time.

// The DVLA's words and the MOT data's codes, as one letter: Petrol, Diesel, Hybrid, Electric, Other
export function fuelGroup(fuel) {
  const f = String(fuel || '').trim().toUpperCase();
  if (f === 'PE' || f === 'PETROL') return 'P';
  if (f === 'DI' || f === 'DIESEL' || f === 'HEAVY OIL') return 'D';
  if (f === 'HY' || f === 'ED' || /HYBRID/.test(f)) return 'H';
  if (f === 'EL' || /^ELECTRIC/.test(f)) return 'E';
  return 'O';
}
export const engineKey = (fuel, cc) => { const g = fuelGroup(fuel); return g + (g === 'E' ? 0 : Math.round(Number(cc)) || 0); };

// [{ model, share }], likeliest first, share in percent. Empty when there is nothing to go on.
export function guessModels(table, { make, engine, year }) {
  const engines = table?.[makeKey(make)]; if (!engines) return [];
  const row = engines[engine]?.[year] || engines[engine]?.any || nearest(engines, engine, year); if (!row) return [];
  return row.models.map(([model, c]) => ({ model, share: Math.round((100 * c) / row.n) }));
}
// 1598 and 1596 are the same "1.6", and some cars are recorded a few cc apart
function nearest(engines, engine, year) {
  const cc = Number(engine.slice(1)); if (!cc) return null;
  const close = Object.keys(engines).filter((k) => k[0] === engine[0] && Math.abs(Number(k.slice(1)) - cc) <= 5).sort((a, b) => Math.abs(a.slice(1) - cc) - Math.abs(b.slice(1) - cc))[0];
  return close ? engines[close][year] || engines[close].any : null;
}

let loading;
const load = () => (loading ??= readFile(new URL('../data/mot-models.json', import.meta.url), 'utf8').then(JSON.parse).catch(() => ({})));
// For the plate lookup: raw is the DVLA's answer
export async function modelsForCar(raw) {
  const year = /^(\d{4})-/.exec(raw?.monthOfFirstRegistration || '')?.[1] || raw?.yearOfManufacture;
  return guessModels(await load(), { make: raw?.make, engine: engineKey(raw?.fuelType, raw?.engineCapacity), year });
}
