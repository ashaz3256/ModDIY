// What scripts/render-training-images.mjs chooses to draw. The drawing itself needs a browser and is run by hand.
import assert from 'node:assert/strict';
import test from 'node:test';
import { seeded, hsl, randomPaint, randomWheelColour, planPicture } from '../scripts/render-training-images.mjs';

const HEX = /^#[0-9a-f]{6}$/;
const { manifestOf } = await import('./engine-harness.mjs'), { WHEEL_DESIGNS } = await import('../public/engine/wheel-designs.js');
const manifest = await manifestOf('vw-golf-mk6');
// the Golf as the script describes it: the wheel it comes with and the shared designs, and its manifest's ride limits
const CAR = { id: manifest.id, wheels: [manifest.wheels.default, ...WHEEL_DESIGNS.map(d => d.id)], minMm: manifest.ride.minMm, maxMm: manifest.ride.maxMm };

test('the same seed gives the same plans, and another seed gives others', () => {
  const plans = seed => { const r = seeded(seed); return Array.from({ length: 20 }, () => planPicture(r, CAR)); };
  assert.deepEqual(plans(7), plans(7));
  assert.notDeepEqual(plans(7), plans(8));
  const r = seeded(3); for (let i = 0; i < 1000; i++) { const n = r.next(); assert.ok(n >= 0 && n < 1); }
  const ints = new Set(); for (let i = 0; i < 500; i++) ints.add(r.int(2, 5)); assert.deepEqual([...ints].sort(), [2, 3, 4, 5]);
});

test('hsl gives the colours it should', () => {
  assert.equal(hsl(0, 1, 0.5), '#ff0000'); assert.equal(hsl(120, 1, 0.5), '#00ff00'); assert.equal(hsl(240, 1, 0.5), '#0000ff');
  assert.equal(hsl(0, 0, 0), '#000000'); assert.equal(hsl(77, 0, 1), '#ffffff'); assert.equal(hsl(200, 0, 0.5), '#808080');
});

test('every plan is a valid build record for the car, inside the limits the engine can draw', async () => {
  const { planBuild } = await import('../public/engine/build.js');
  const r = seeded(11), seen = { finish: new Set(), wheel: new Set(), tint: new Set(), lowered: 0, standard: 0, raised: 0 };
  for (let i = 0; i < 300; i++) {
    const p = planPicture(r, CAR), b = p.build;
    assert.equal(b.schema, 1); assert.equal(b.car, CAR.id); assert.match(b.paint.hex, HEX); assert.match(b.wheels.hex, HEX);
    assert.ok(CAR.wheels.includes(b.wheels.style)); assert.ok(Number.isInteger(b.rideOffsetMm) && b.rideOffsetMm <= CAR.maxMm && b.rideOffsetMm >= CAR.minMm, 'ride ' + b.rideOffsetMm);
    assert.deepEqual(b.mods, []);
    seen.finish.add(b.paint.finish); seen.wheel.add(b.wheels.style); seen.tint.add(b.tint.rear); b.rideOffsetMm < 0 ? seen.lowered++ : b.rideOffsetMm > 0 ? seen.raised++ : seen.standard++;
    assert.ok(p.lighting.exposure >= 0.55 && p.lighting.exposure <= 1 && p.lighting.env >= 0.15 && p.lighting.env <= 0.6 && p.lighting.room >= 0.55 && p.lighting.room <= 1.45);
    assert.ok(p.lighting.turnDeg >= 0 && p.lighting.turnDeg < 360 && p.camera.roundDeg >= 0 && p.camera.roundDeg < 360);
    assert.ok(p.camera.downDeg >= 62 && p.camera.downDeg <= 88, 'never from under the floor or straight above'); assert.ok(p.camera.metres >= 5.6 && p.camera.metres <= 9.4);
    // the engine's own reading of the record: nothing refused, nothing limited
    assert.deepEqual(planBuild(b, manifest).skipped, []);
  }
  assert.deepEqual([...seen.finish].sort(), ['gloss', 'matte', 'metallic', 'satin']);
  assert.equal(seen.wheel.size, CAR.wheels.length); assert.equal(seen.tint.size, 2);
  assert.ok(seen.lowered > 100 && seen.standard > 90 && seen.raised > 20, JSON.stringify(seen));
});

test('a car that cannot be lowered or has no wheel list still gets a plan', () => {
  const r = seeded(5);
  for (let i = 0; i < 50; i++) { const b = planPicture(r, { id: 'x', wheels: [] }).build; assert.equal(b.rideOffsetMm, 0); assert.equal(b.wheels.style, 'unknown'); }
});

test('colours are spread as on the road: mostly greys for paint, nearly all greys for wheels, and never out of range', () => {
  const r = seeded(2), sat = h => { const [a, b, c] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return Math.max(a, b, c) - Math.min(a, b, c); };
  const paints = Array.from({ length: 2000 }, () => randomPaint(r)), wheels = Array.from({ length: 2000 }, () => randomWheelColour(r));
  for (const h of [...paints, ...wheels]) assert.match(h, HEX);
  const grey = list => list.filter(h => sat(h) < 20).length / list.length;
  assert.ok(grey(paints) > 0.4 && grey(paints) < 0.62, 'paint greys ' + grey(paints));
  assert.ok(grey(wheels) > 0.78, 'wheel greys ' + grey(wheels));
  assert.ok(new Set(paints).size > 1500, 'not a short list of colours');
});
