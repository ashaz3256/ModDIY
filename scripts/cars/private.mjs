// Every approved car, prototypes included, for "npm run local:cars" on the owner's own computer. The live site never loads
// this file: lib/cars.mjs refuses the option on Vercel, and the owner's list and the .cars folder are not in the repo.
import { loadCars } from './csv.mjs';
import { approval, publicEntry } from './release.mjs';
import { openStore } from './store.mjs';

export async function privateCars(store = openStore(), cars = null) {
  const reviews = await store.reviews(), out = [];
  for (const car of cars || await loadCars()) { const state = await store.state(car.uid), ok = approval(reviews[car.uid], state); if (ok) out.push({ ...publicEntry(car, state, ok), release: car.release }); }
  return out;
}
