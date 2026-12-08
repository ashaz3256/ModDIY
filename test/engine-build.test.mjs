// Reading a build record for a car (public/engine/build.js) against the three real manifests. No browser needed.
// The same builds are shown on the real models by test/studio-builds.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planBuild, RIDE, rideLimits, FINISHES } from '../public/engine/build.js';
import { TUNING } from '../public/engine/manifest.js';
import { WHEEL_DESIGNS } from '../public/engine/wheel-designs.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const cars = read('../public/models/cars.json'), builds = read('./fixtures/builds.json');
const manifest = id => read('../public/models/' + cars.find(c => c.id === id).manifest);

for (const car of cars) {
  test(car.id + ': at least five builds, each read as the fixture says', () => {
    const list = builds[car.id], m = manifest(car.id);
    assert.ok(list && list.length >= 5, 'at least five builds for ' + car.id);
    for (const b of list) {
      const plan = planBuild(b.build, m);
      assert.deepEqual(plan.skipped.map(s => s.field), b.skipped, b.name + ': skipped');
      assert.deepEqual(plan.pick, b.pick, b.name + ': mods picked');
      for (const s of plan.skipped) assert.ok(typeof s.why === 'string' && s.why.length > 10, b.name + ': ' + s.field + ' says why');
      assert.equal(plan.base.tint, b.state.tinted, b.name + ': tint');
      assert.equal(plan.base.wheelStyle || (m.wheels.default || 'stock'), b.state.wheel, b.name + ': wheel design');
      if (b.state.paint && !b.pick.wrap) assert.equal(plan.base.paint.hex, b.state.paint, b.name + ': paint');
      const lim = rideLimits(m); assert.ok(plan.base.rideMm >= lim.min && plan.base.rideMm <= lim.max, b.name + ': ride height inside this car\'s limits');
    }
  });
}

test('a build for another car, another schema or no build at all is refused outright', () => {
  const m = manifest('vw-golf-mk6');
  assert.throws(() => planBuild(null, m), /not an object/);
  assert.throws(() => planBuild([], m), /not an object/);
  assert.throws(() => planBuild({ schema: 2, car: 'vw-golf-mk6' }, m), /schema must be 1/);
  assert.throws(() => planBuild({ schema: 1, car: 'bmw-m5-f90' }, m), /is for "bmw-m5-f90" but the car loaded is "vw-golf-mk6"/);
  assert.throws(() => planBuild({ schema: 1, car: null }, m), /car loaded is/);
});

test('the build is not changed, and the same build always reads the same', () => {
  const m = manifest('bmw-m5-f90'), b = builds['bmw-m5-f90'][3].build, before = JSON.stringify(b);
  const one = planBuild(b, m), two = planBuild(b, m);
  assert.equal(JSON.stringify(b), before);
  assert.deepEqual(one, two);
});

test('a car without the part skips the field and says so', () => {
  const m = manifest('vw-golf-mk6'); delete m.roles.paint; delete m.roles.rims; delete m.roles.glassRear; delete m.ride;
  const plan = planBuild({ schema: 1, car: m.id, paint: { hex: '#112233' }, wheels: { hex: '#445566' }, rideOffsetMm: -20, tint: { rear: true } }, m);
  assert.deepEqual(plan.skipped.map(s => s.field), ['paint', 'wheels.hex', 'rideOffsetMm', 'tint.rear']);
  assert.deepEqual(plan.base, { paint: null, wheels: null, wheelStyle: null, rideMm: 0, tint: false });
});

test('ride height: inside the limits of the car it is kept, outside it is held at the limit and reported with the reason', () => {
  for (const car of cars) {
    const m = manifest(car.id), lim = rideLimits(m), ride = mm => planBuild({ schema: 1, car: m.id, rideOffsetMm: mm }, m);
    assert.deepEqual(lim, { min: m.ride.minMm, max: m.ride.maxMm }, car.id + ': the limits are the manifest\'s');
    assert.ok(lim.min < 0 && lim.min >= RIDE.min && lim.max > 0 && lim.max <= RIDE.max, car.id + ': limits are inside the widest the engine allows');
    assert.equal(ride(lim.min).base.rideMm, lim.min); assert.deepEqual(ride(lim.min).skipped, []);
    assert.equal(ride(-5).base.rideMm, -5); assert.deepEqual(ride(-5).skipped, []);
    const low = ride(lim.min - 1); assert.equal(low.base.rideMm, lim.min); assert.equal(low.skipped[0].field, 'rideOffsetMm'); assert.match(low.skipped[0].why, /tyres cut into the arches/);
    const high = ride(500); assert.equal(high.base.rideMm, lim.max); assert.match(high.skipped[0].why, /wheels leave the arches/);
    assert.equal(ride(NaN).base.rideMm, 0); assert.equal(ride(NaN).skipped.length, 1);
    assert.ok(m.ride.loweredMm >= lim.min && m.ride.loweredMm < 0, car.id + ': "Lowered" is inside the limit');
  }
});

test('a car whose manifest gives no ride limits gets the widest ones', () => {
  const m = manifest('bmw-1-series-f20'); delete m.ride.minMm; delete m.ride.maxMm;
  assert.deepEqual(rideLimits(m), RIDE); assert.deepEqual(rideLimits({}), RIDE);
  assert.equal(planBuild({ schema: 1, car: m.id, rideOffsetMm: -500 }, m).base.rideMm, RIDE.min);
});

test('every paint finish in the schema has numbers in the engine', () => {
  for (const f of FINISHES) assert.ok(TUNING.finish[f] && typeof TUNING.finish[f].roughness === 'number', f);
});

test('the wheel catalogue: plain ids, no two the same, and a build can name any of them on any car', () => {
  const ids = WHEEL_DESIGNS.map(d => d.id);
  assert.ok(ids.length >= 4); assert.equal(new Set(ids).size, ids.length);
  for (const d of WHEEL_DESIGNS) { assert.match(d.id, /^[a-z0-9]+(-[a-z0-9]+)*$/); assert.ok(d.label && d.spokes >= 3 && d.wide > 0 && ['single', 'twin', 'cross'].includes(d.style), d.id); }
  for (const car of cars) for (const id of ids) {
    const plan = planBuild({ schema: 1, car: car.id, wheels: { style: id } }, manifest(car.id));
    assert.equal(plan.base.wheelStyle, id); assert.deepEqual(plan.skipped, []);
  }
  const m = manifest('vw-golf-mk6'); assert.ok(!ids.includes('stock') && !ids.some(id => m.wheels.options.some(o => o.id === id)), 'catalogue ids do not clash with a car\'s own wheel ids');
  const none = manifest('bmw-m5-f90'); delete none.wheels;
  assert.deepEqual(planBuild({ schema: 1, car: none.id, wheels: { style: 'mesh' } }, none).skipped.map(s => s.field), ['wheels.style']);
});
