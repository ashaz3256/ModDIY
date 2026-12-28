// How far a car can be lowered before a tyre cuts into an arch, with the wheel it came with and with each design we offer.
// Runs the real engine without a browser. Started by run.mjs as its own process, because the engine's test harness changes
// how modules load:   node scripts/cars/ride.mjs <manifest.json> <model.glb>     prints one line of JSON
import { readFile } from 'node:fs/promises';
import { openModel } from '../../test/engine-harness.mjs';

const CUT_MM = 2, DEEPEST = -60, manifest = JSON.parse(await readFile(process.argv[2], 'utf8'));
manifest.ride = { ...manifest.ride, loweredMm: DEEPEST, minMm: DEEPEST };
const { car, warnings } = await openModel(manifest, process.argv[3]);
const at = (id, mm) => { car.base({ rideMm: mm, wheelStyle: id }); car.apply(); return car.arches(); };
const out = { lowest: {}, cuts: {} };
for (const { id } of car.wheels) {
  const still = Math.max(...at(id, 0).cutMm);           // some models have the tyre through the arch before anyone touches them
  let lo = 0, hi = -DEEPEST;                            // it only gets worse as the car goes down, so halve the gap each time
  if (Math.max(...at(id, DEEPEST).cutMm) <= CUT_MM + still) lo = hi; else while (hi - lo > 5) { const mid = Math.round((lo + hi) / 10) * 5; if (mid === lo || mid === hi) break; if (Math.max(...at(id, -mid).cutMm) <= CUT_MM + still) lo = mid; else hi = mid; }
  out.lowest[id] = lo ? -lo : 0; out.cuts[id] = still;
}
out.clearMm = at(car.wheels[0].id, 0).clearMm; out.warnings = warnings;
console.log(JSON.stringify(out));
