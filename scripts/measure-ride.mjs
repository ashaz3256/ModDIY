// How low can each car sit before a tyre cuts into an arch? Prints, per car, the lowest clean ride height in steps of
// 5 mm, across the wheel it came with and every catalogue design, next to what its manifest says (ride.minMm).
// Use it when adding a car (docs/ADD_A_CAR.md) or after changing a wheel shape. No browser needed.
//   node scripts/measure-ride.mjs [car id]
import { openCar, cars } from '../test/engine-harness.mjs';

const only = process.argv[2], CUT_MM = 2, DEEPEST = -80;
for (const entry of cars.filter(c => !only || c.id === only)) {
  const first = await openCar(entry.id), ids = first.car.wheels.map(w => w.id), said = first.manifest.ride || {};
  let clean = 0, why = 'clean all the way down to ' + DEEPEST;
  search: for (let mm = -5; mm >= DEEPEST; mm -= 5) {
    for (const id of ids) {
      const { car } = await openCar(entry.id, m => { m.ride.minMm = DEEPEST; });
      car.base({ rideMm: mm, wheelStyle: id }); car.apply();
      const cut = Math.max(...car.arches().cutMm);
      if (cut > CUT_MM) { why = 'at ' + mm + ' the "' + id + '" wheel cuts ' + cut + ' mm into the body'; break search; }
    }
    clean = mm;
  }
  const { car } = await openCar(entry.id); car.base({ rideMm: said.minMm }); car.apply();
  console.log(entry.id + ': lowest clean ride height ' + clean + ' mm (' + why + '). Manifest: minMm ' + said.minMm + ', loweredMm ' + said.loweredMm + ', body ' + car.arches().clearMm + ' mm off the ground at its lowest.' + (said.minMm < clean ? ' TOO LOW: set ride.minMm to ' + clean : ''));
}
