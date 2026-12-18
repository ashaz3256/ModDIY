// The device tiers and the frame-rate governor (public/engine/quality.js), and the parts a phone leaves out of the
// reflection and shadow (public/engine/detail.js) on the real models.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openCar, cars, THREE } from './engine-harness.mjs';
import { TIERS, pickTier, startRatio, createGovernor } from '../public/engine/quality.js';
const { measureParts, insideParts, smallParts, tinyParts, without, hullOf } = await import('../public/engine/detail.js');
const ONE_PIECE_CABIN = new Set(['honda-civic-ek9', 'audi-a3-8y', 'bmw-1-series-f20', 'ford-fiesta-mk7']);

test('a phone gets the phone tier; a desktop, a laptop with a touch screen and a narrow desktop window do not', () => {
  assert.equal(pickTier({ width: 412, height: 915, coarse: true }).name, 'phone');
  assert.equal(pickTier({ width: 915, height: 412, coarse: true }).name, 'phone', 'a phone on its side');
  assert.equal(pickTier({ width: 820, height: 1180, coarse: true }).name, 'phone', 'a small tablet');
  assert.equal(pickTier({ width: 1920, height: 1080, coarse: false }).name, 'full');
  assert.equal(pickTier({ width: 1366, height: 1024, coarse: true }).name, 'full', 'a big tablet or touch laptop');
  assert.equal(pickTier({ width: 400, height: 800, coarse: false }).name, 'full', 'a desktop window made narrow');
  assert.equal(pickTier().name, 'full', 'nothing known: full');
});

test('the pixel ratio is capped per tier and never above the screen\'s own', () => {
  assert.equal(startRatio(TIERS.phone, 2.625), 1.5); assert.equal(startRatio(TIERS.phone, 3), 1.5); assert.equal(startRatio(TIERS.phone, 1), 1);
  assert.equal(startRatio(TIERS.full, 3), 2); assert.equal(startRatio(TIERS.full, 1), 1); assert.equal(startRatio(TIERS.full, 1.25), 1.25);
  for (const t of Object.values(TIERS)) { assert.ok(t.minRatio <= t.pixelRatio && t.minRatio >= 1, t.name + ': the governor never goes below one device pixel per CSS pixel'); assert.ok(t.shadowMap >= 512 && t.mirror >= 256); }
  assert.ok(TIERS.phone.pixelRatio < TIERS.full.pixelRatio && TIERS.phone.shadowMap < TIERS.full.shadowMap && TIERS.phone.mirror < TIERS.full.mirror && TIERS.phone.trim && !TIERS.full.trim);
});

test('the governor drops the pixel ratio when frames are slow, in steps, and stops at the floor', () => {
  const g = createGovernor({ start: 1.5, min: 1 }), feed = (ms, n) => { const out = []; for (let i = 0; i < n; i++) { const r = g.sample(ms); if (r !== null) out.push(r); } return out; };
  assert.deepEqual(feed(16, 200), [], 'at 60 a second nothing changes');
  const drops = feed(40, 45 * 6);
  assert.deepEqual(drops, [1.25, 1.042, 1], 'three steps down, then it holds at the floor');
  assert.equal(g.ratio, 1); assert.deepEqual(feed(40, 300), []);
});

test('the governor climbs back only after frames stay fast, never past where it started, and ignores gaps', () => {
  const g = createGovernor({ start: 1.5, min: 1 }), feed = (ms, n) => { const out = []; for (let i = 0; i < n; i++) { const r = g.sample(ms); if (r !== null) out.push(r); } return out; };
  feed(40, 45 * 3); assert.equal(g.ratio, 1);
  assert.deepEqual(feed(8, 45 * 2), [], 'two fast spells are not enough');
  assert.deepEqual(feed(8, 45), [1.1], 'the third is');
  feed(30, 45);                                    // one slow spell in between starts the count again
  assert.equal(g.ratio, 1); 
  const up = feed(8, 45 * 30); assert.equal(up.at(-1), 1.5, 'back to the start'); assert.ok(up.every(r => r <= 1.5));
  assert.deepEqual(feed(8, 500), [], 'and no higher');
  // gaps: a tab coming back, a model loading, nonsense
  const h = createGovernor({ start: 2, min: 1 }); for (let i = 0; i < 500; i++) assert.equal(h.sample(i % 2 ? 900 : NaN), null); assert.equal(h.ratio, 2);
  // a screen that starts at 1 has nowhere to go
  const one = createGovernor({ start: 1, min: 1 }); for (let i = 0; i < 500; i++) assert.equal(one.sample(60), null);
  // between slow and fast is left alone
  const mid = createGovernor({ start: 1.5, min: 1 }); for (let i = 0; i < 500; i++) assert.equal(mid.sample(18), null);
});

for (const entry of cars) {
  test(entry.id + ': what a phone leaves out of the reflection is cabin and small parts, never the body, glass or wheels', async () => {
    const { car, root, manifest } = await openCar(entry.id, m => m, { onPad: true }), parts = measureParts(root), hull = car.shell();
    const size = hull.getSize(new THREE.Vector3());
    assert.ok(Math.max(size.x, size.z) > 3.5 && Math.max(size.x, size.z) < 5.5 && size.y > 1.2 && size.y < 1.8, 'the shell is the size of a car: ' + size.toArray().map(v => v.toFixed(2)));
    assert.ok(parts.length >= 20 && parts.every(p => p.radius > 0 && p.mesh.visible));
    const inside = insideParts(parts, hull), small = smallParts(parts, 0.04, hull), out = new Set([...inside, ...small].map(p => p.mesh));
    // the painted body and the wheels stay in every picture
    const paint = new Set(); root.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.customProgramCacheKey && m.customProgramCacheKey() === 'paint') paint.add(o); });
    assert.ok(paint.size >= 1); for (const o of paint) assert.ok(!out.has(o), 'painted panel ' + o.name + ' stays');
    const tris = list => list.reduce((n, p) => n + (p.mesh.geometry.index ? p.mesh.geometry.index.count : p.mesh.geometry.attributes.position.count) / 3, 0);
    const kept = parts.filter(p => !out.has(p.mesh));
    assert.ok(tris(kept) > tris(parts) * 0.6, 'most of the car is still drawn (' + Math.round(tris(kept)) + ' of ' + Math.round(tris(parts)) + ' triangles)');
    // nothing left out reaches the outside of the car low down, where the floor's reflection looks
    for (const p of inside) { assert.ok(p.box.min.y > hull.min.y + size.y * 0.29, p.mesh.name + ' is above the sills'); assert.ok(hull.containsBox(p.box), p.mesh.name + ' is within the shell'); }
    for (const p of small) assert.ok(p.radius < Math.max(size.x, size.z) * 0.02 + 1e-9);
    // cars with a real cabin have something to leave out
    // (the 1 Series and the Sketchfab cars added in Dec 2026 have a one-piece cabin, so there is little to leave out)
    if (!ONE_PIECE_CABIN.has(manifest.id)) assert.ok(inside.length >= 20, 'cabin parts found: ' + inside.length);
  });
}

test('parts too small to see are found by where the camera is, and come back when it comes close', async () => {
  const { root } = await openCar('vw-golf-mk6', m => m, { onPad: true }), parts = measureParts(root);
  const cam = new THREE.PerspectiveCamera(35, 0.45, 0.1, 100); cam.position.set(6, 1.2, 4); cam.lookAt(0, 0.6, 0); cam.updateMatrixWorld(true);
  const far = tinyParts(parts, cam, 915, 2.5);
  assert.ok(far.length > 0 && far.length < parts.length / 3, far.length + ' parts under 2.5 pixels from 7 metres');
  assert.ok(far.every(p => p.radius < 0.03), 'all of them small');
  cam.position.set(1.2, 0.8, 0.8); cam.updateMatrixWorld(true);
  const near = tinyParts(parts, cam, 915, 2.5);
  assert.ok(near.length < far.length, 'fewer from close up');
  assert.deepEqual(tinyParts(parts, cam, 915, 0), [], 'no limit, nothing left out');
  assert.ok(tinyParts(parts, cam, 2000, 2.5).length <= near.length, 'a taller picture shows more');
});

test('"without" hides only what was showing, and puts it back even when drawing throws', async () => {
  const { root } = await openCar('bmw-m5-f90'), parts = measureParts(root), some = parts.slice(0, 10).map(p => p.mesh);
  some[0].visible = false;                            // already hidden by the car: must stay hidden afterwards
  let seen = null;
  assert.equal(without(some, () => { seen = some.map(m => m.visible); return 7; }), 7);
  assert.ok(seen.every(v => v === false)); assert.equal(some[0].visible, false); assert.ok(some.slice(1).every(m => m.visible));
  assert.throws(() => without(some, () => { throw new Error('lost context'); }), /lost context/);
  assert.equal(some[0].visible, false); assert.ok(some.slice(1).every(m => m.visible));
  assert.ok(hullOf(parts).containsBox(parts[3].box));
});
