// Ride height on the real models, in Node (test/engine-harness.mjs): the body moves, the wheels stay on the ground,
// no tyre cuts into an arch, and nothing goes past the car's limits. One set of checks per car in cars.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openCar, cars } from './engine-harness.mjs';
import { CATS } from '../public/engine/mods.js';
import { planBuild } from '../public/engine/build.js';

const LOWERED = CATS.find(c => c.id === 'stance').opts[0][0];
const CUT_MM = 2;                                     // a tyre may graze a panel by this much: the measurement works in centimetre squares

// where every drawn piece is: its lowest and highest point in millimetres, measured corner by corner here, not by the engine
function pieces(root, THREE) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3(), out = [];
  root.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    for (let p = o; p; p = p.parent) if (!p.visible) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    let lo = Infinity, hi = -Infinity; const n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) { const y = o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).y; if (y < lo) lo = y; if (y > hi) hi = y; }
    out.push({ o, lo, hi });
  });
  return out;
}
const unit = m => ((m.frame && m.frame.scale) || 1) * 1000;       // model units to millimetres
const wheelMesh = o => { for (let p = o; p; p = p.parent) if (/^wheel:/.test(p.name)) return true; return false; };

for (const entry of cars) {
  test(entry.id + ': the body moves by the ride height, everything on the ground stays there', async () => {
    const { car, root, THREE, manifest, pick, warnings } = await openCar(entry.id);
    assert.deepEqual(warnings, []);
    const mm = unit(manifest), { minMm, maxMm, loweredMm } = manifest.ride, before = pieces(root, THREE), ground = car.state().wheelLowMm;
    assert.ok(before.length > 10);
    const check = (sink, what) => {
      assert.equal(car.state().sinkMm, sink, what + ': where the engine says the body is');
      assert.equal(car.state().wheelLowMm, ground, what + ': the bottom of the wheels has not moved');
      const now = new Map(pieces(root, THREE).map(p => [p.o, p])); let moved = 0, still = 0;
      for (const b of before) {
        const p = now.get(b.o); if (!p) continue;
        const down = (b.lo - p.lo) * mm, downTop = (b.hi - p.hi) * mm;
        assert.ok(Math.abs(down - downTop) < 0.01, what + ': "' + b.o.name + '" moved in one piece');
        // every piece either went all the way with the body or stayed exactly where it was
        if (Math.abs(down - sink) < 0.01) moved++; else {
          assert.ok(!b.o.isSkinnedMesh, what + ': "' + b.o.name + '" is a skinned piece of the cabin and was left behind'); assert.ok(Math.abs(down) < 0.01, what + ': "' + b.o.name + '" moved ' + down.toFixed(1) + ' mm, the body ' + sink); still++; }
      }
      if (sink) { assert.ok(moved > still, what + ': most of the car is body'); assert.ok(still >= 8, what + ': tyres, rims and brakes stayed (' + still + ' pieces)'); }
    };
    check(0, 'standard');
    for (const ride of [minMm, Math.round(minMm / 2), 10, maxMm]) { car.base({ rideMm: ride }); car.apply(); check(-ride, 'ride ' + ride); }
    car.base({}); car.apply(); check(0, 'back to standard');
    pick.stance = LOWERED; car.apply(); check(-loweredMm, 'lowered');
    pick.stance = null; car.apply(); check(0, 'lowered taken off');
  });

  test(entry.id + ': ride height never goes past the car\'s limits, and "Lowered" does not add to it', async () => {
    const { car, manifest, pick } = await openCar(entry.id), { minMm, maxMm, loweredMm } = manifest.ride;
    const sink = (rideMm, lowered) => { pick.stance = lowered ? LOWERED : null; car.base({ rideMm }); car.apply(); return car.state().sinkMm; };
    assert.equal(sink(-500), -minMm); assert.equal(sink(minMm - 1), -minMm); assert.equal(sink(500), -maxMm);
    assert.equal(sink(0, true), -loweredMm);
    assert.equal(sink(minMm, true), -minMm, 'lowered on a car already at its lowest stays there');
    assert.equal(sink(-5, true), Math.max(5, -loweredMm), 'the lower of the two, not the sum');
    assert.equal(sink(maxMm, true), -loweredMm, 'a raised car that is then lowered sits at the lowered height');
    // through a build record, as the scan sends it
    const plan = planBuild({ schema: 1, car: manifest.id, rideOffsetMm: -200, mods: [LOWERED] }, manifest);
    for (const k in pick) pick[k] = plan.pick[k] || null;
    car.base({ rideMm: plan.base.rideMm }); car.apply();
    assert.equal(car.state().sinkMm, -minMm); assert.deepEqual(plan.skipped.map(s => s.field), ['rideOffsetMm']);
  });

  test(entry.id + ': no tyre cuts into an arch at any allowed height, with any wheel design, and the body clears the ground', async () => {
    const { car, root, manifest, pick } = await openCar(entry.id), { minMm, maxMm } = manifest.ride;
    for (const id of ['splitter', 'skirts', 'spoiler', 'rear']) if (manifest.mods.outside.includes(id)) pick[id] = CATS.find(c => c.id === id).opts.map(o => o[0]).find(k => !(manifest.mods.hide || []).includes(k));
    assert.equal(car.wheels.length, 5, 'the fitted wheel and four designs');
    for (const wheel of car.wheels) {
      for (const ride of [0, Math.round(minMm / 2), minMm, maxMm]) {
        car.base({ rideMm: ride, wheelStyle: wheel.id }); car.apply();
        const a = car.arches(), what = wheel.id + ' at ' + ride + ' mm';
        assert.equal(a.cutMm.length, 4, what);
        a.cutMm.forEach((cut, k) => assert.ok(cut <= CUT_MM, what + ': the ' + ['front left', 'front right', 'rear left', 'rear right'][k] + ' tyre cuts ' + cut + ' mm into the body. Raise ride.minMm in the manifest (node scripts/measure-ride.mjs measures it)'));
        assert.ok(a.clearMm >= 30, what + ': the body is ' + a.clearMm + ' mm off the ground');
      }
    }
    // the measurement can see a cut: well past the limit there is one (so a pass above means something)
    const { car: deep } = await openCar(entry.id, m => { m.ride.minMm = -80; });
    deep.base({ rideMm: -80 }); deep.apply();
    assert.equal(deep.state().sinkMm, 80);
    assert.ok(Math.max(...deep.arches().cutMm) > CUT_MM, 'an 80 mm drop cuts an arch on this model');
  });
}

test('pieces the brakes are made of stay with the wheels on the Golf (they used to drop with the body)', async () => {
  const { car, root, THREE, manifest } = await openCar('vw-golf-mk6'), calipers = o => !wheelMesh(o) && /^Object63[3-5]|^0_006/.test(o.name);
  const before = pieces(root, THREE).filter(p => calipers(p.o)); assert.equal(before.length, 4, 'four calipers');
  car.base({ rideMm: manifest.ride.minMm }); car.apply();
  const after = pieces(root, THREE).filter(p => calipers(p.o));
  after.forEach((p, i) => assert.ok(Math.abs(p.lo - before[i].lo) < 1e-6, p.o.name));
});
