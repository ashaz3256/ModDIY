import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GRID, LIMITS, compareBuild, compareView, fillHoles, fromBits, maskBox, overlap, photoMask, pickRegion, signature, snapshotMask, toGrid,
} from '../public/scan/match.js';
import { fetchBuild, openBuild } from '../public/scan/studio-match.js';

// a w x h RGBA image filled with `bg`, with car-coloured rectangles [x0, y0, x1, y1, rgb]
function image(w, h, bg, rects) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...bg, 255], i * 4);
  for (const [x0, y0, x1, y1, rgb] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...rgb, 255], (y * w + x) * 4);
  return { width: w, height: h, data };
}
const BG = [233, 235, 238], SILVER = [169, 173, 176], RED = [180, 20, 28];
// a crude car side: a long body and a cabin on top, nose to the right
const side = (w, h, colour, dx = 0) => image(w, h, BG, [[20 + dx, 60, 180 + dx, 100, colour], [60 + dx, 35, 140 + dx, 60, colour]]);

test('mask helpers: box, holes filled, the region the hint points at', () => {
  const w = 10, h = 6, m = new Uint8Array(w * h);
  for (let y = 1; y < 5; y++) for (let x = 1; x < 5; x++) m[y * w + x] = 1;
  m[2 * w + 2] = 0; // a hole (a window)
  m[3 * w + 8] = 1; m[4 * w + 8] = 1; // another car
  assert.deepEqual(maskBox(m, w, h), { x0: 1, y0: 1, x1: 9, y1: 5 });
  assert.equal(fillHoles(m, w, h)[2 * w + 2], 1);
  assert.equal(pickRegion(m, w, h)[3 * w + 8], 0, 'largest region kept');
  const hinted = pickRegion(m, w, h, { x0: 7, y0: 2, x1: 10, y1: 6 });
  assert.equal(hinted[3 * w + 8], 1); assert.equal(hinted[1 * w + 1], 0);
  assert.equal(maskBox(new Uint8Array(4), 2, 2), null);
});

test('outline grid: squeezed to 48 x 32, round trip through the stored string, mirror overlap', () => {
  const img = side(200, 120, SILVER), mask = snapshotMask(img);
  const box = maskBox(mask, 200, 120);
  assert.deepEqual(box, { x0: 20, y0: 35, x1: 180, y1: 100 });
  const grid = toGrid(mask, 200, 120, box);
  assert.equal(grid.length, GRID.w * GRID.h);
  const sig = signature(img, mask);
  assert.deepEqual(fromBits(sig.grid), grid);
  assert.equal(sig.aspect, +(160 / 65).toFixed(3));
  assert.equal(sig.cut, false);
  assert.equal(sig.colour, '#a9adb0');
  // the same car facing the other way matches through the mirror
  const flipped = image(200, 120, BG, [[20, 60, 180, 100, SILVER], [60, 35, 120, 60, SILVER]]);
  const other = image(200, 120, BG, [[20, 60, 180, 100, SILVER], [80, 35, 140, 60, SILVER]]);
  const a = fromBits(signature(flipped, snapshotMask(flipped)).grid), b = fromBits(signature(other, snapshotMask(other)).grid);
  assert.ok(overlap(a, b) < 0.9);
  assert.equal(overlap(a, b, true), 1);
  assert.equal(compareView(signature(flipped, snapshotMask(flipped)), signature(other, snapshotMask(other))).outline, 1);
});

test('signature: none for a tiny or missing car; cut when the car runs off the side', () => {
  const empty = image(50, 40, BG, []);
  assert.equal(signature(empty, snapshotMask(empty)), null);
  const cut = image(200, 120, BG, [[0, 60, 150, 100, SILVER]]);
  assert.equal(signature(cut, snapshotMask(cut)).cut, true);
});

test('photo mask: the car class only, the hinted car, windows filled', () => {
  const w = 8, h = 4, CAR = 7;
  const classes = Uint8Array.from([
    0, 7, 7, 7, 0, 0, 7, 0,
    0, 7, 0, 7, 0, 0, 7, 0,
    0, 7, 7, 7, 0, 0, 15, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  const m = photoMask(classes, w, h, CAR);
  assert.equal(m[1 * w + 2], 1, 'window filled');
  assert.equal(m[0 * w + 6], 0, 'the smaller car is dropped');
  assert.equal(photoMask(classes, w, h, CAR, { x0: 5, y0: 0, x1: 8, y1: 4 })[0 * w + 6], 1);
});

test('build verdict: right car passes, a different body or paint is flagged in plain English', () => {
  const sig = (img) => signature(img, snapshotMask(img));
  const views = (img) => ({ front34: sig(img), side: sig(img), rear34: sig(img) });
  const golf = views(side(200, 120, SILVER));
  const ok = compareBuild(golf, golf);
  assert.equal(ok.poor, false); assert.equal(ok.checked, 3); assert.equal(ok.colour, 0);
  // a much taller body (an SUV shown on a hatchback) in every view
  const tall = views(image(200, 160, BG, [[20, 60, 180, 140, SILVER], [60, 10, 140, 60, SILVER]]));
  const r1 = compareBuild(tall, golf);
  assert.equal(r1.poor, true);
  assert.match(r1.reasons[0], /^The shape doesn't match your front corner and side and rear corner photos well/);
  // paint: red photos, silver studio car
  const r2 = compareBuild(views(side(200, 120, RED)), golf);
  assert.deepEqual(r2.reasons, ['The paint colour looks different from your photos.']);
  assert.ok(r2.colour > LIMITS.colour);
});

test('build verdict: one odd view is not enough; cut-off views are not judged on shape; nothing to compare', () => {
  const sig = (img) => signature(img, snapshotMask(img));
  const golf = sig(side(200, 120, SILVER)), tall = sig(image(200, 160, BG, [[20, 60, 180, 140, SILVER], [60, 10, 140, 60, SILVER]]));
  const renders = { front34: golf, side: golf, rear34: golf };
  assert.equal(compareBuild({ front34: tall, side: golf, rear34: golf }, renders).poor, false);
  assert.equal(compareBuild({ front34: tall, side: tall, rear34: golf }, renders).poor, true);
  // two views cut off: the one left decides on its own
  assert.equal(compareBuild({ front34: { ...tall, cut: true }, side: { ...tall, cut: true }, rear34: golf }, renders).poor, false);
  assert.equal(compareBuild({ front34: { ...golf, cut: true }, side: { ...golf, cut: true }, rear34: tall }, renders).poor, true);
  // everything cut off or missing: no shape verdict, no false flag
  const none = compareBuild({ side: { ...tall, cut: true } }, renders);
  assert.equal(none.poor, false); assert.equal(none.shapeChecked, 0);
  assert.equal(compareBuild({}, renders).checked, 0);
  assert.equal(compareBuild(null, renders).poor, false);
});

test('studio hook: build from the tab hand-off or the account; no match without this build\'s photos', async () => {
  const store = new Map();
  globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const build = { schema: 1, source: 'scan', car: 'vw-golf-mk6', paint: { hex: '#a9adb0', finish: 'metallic' } };
  store.set('moddiy:build', JSON.stringify({ id: 'b1', build }));
  assert.deepEqual(await fetchBuild('b1'), build);
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push([url, init?.headers]); return url.endsWith('/nope') ? { ok: false, status: 404 } : { ok: true, json: async () => ({ id: 'b2', build: { ...build, car: 'bmw-1-series-f20' } }) }; };
  assert.equal((await fetchBuild('b2', { authorization: 'Bearer t' })).car, 'bmw-1-series-f20');
  assert.deepEqual(calls[0], ['/api/builds/b2', { authorization: 'Bearer t' }]);
  await assert.rejects(fetchBuild('nope'), /not found/);

  const loaded = [], applied = [], said = [];
  const hook = { load: async (id) => loaded.push(id), apply: (b) => { applied.push(b.car); return [{ field: 'wheels.style', why: 'x' }]; }, snapshot: () => { throw new Error('no snapshot without photos'); }, say: (t, poor) => said.push([t, poor]) };
  // the car on show is already the build's car: no second load
  let r = await openBuild({ id: 'b1', loaded: 'vw-golf-mk6', ...hook });
  assert.deepEqual([loaded, applied, r.skipped.length, r.match], [[], ['vw-golf-mk6'], 1, null]);
  // another car on show: load the build's car first. Signatures from an older scan are ignored
  store.set('moddiy:match', JSON.stringify({ id: 'older', photos: {} }));
  r = await openBuild({ id: 'b2', loaded: 'vw-golf-mk6', ...hook });
  assert.deepEqual([loaded, r.match, said], [['bmw-1-series-f20'], null, []]);
  // a build for a car we no longer show: said plainly, nothing breaks, and the build is still handed back
  store.set('moddiy:build', JSON.stringify({ id: 'gone', build: { ...build, car: 'a-car-we-took-off' } })); said.length = 0; loaded.length = 0; applied.length = 0;
  r = await openBuild({ id: 'gone', loaded: 'vw-golf-mk6', ...hook, load: async (id) => { throw new Error('loadCar: there is no car "' + id + '"'); } });
  assert.equal(r.build.car, 'a-car-we-took-off'); assert.deepEqual([applied, r.skipped, r.match], [[], [], null]); assert.match(said[0][0], /no longer have the 3D model/); assert.equal(said[0][1], true); said.length = 0;
  // any other reason a car will not load is not dressed up as that
  await assert.rejects(openBuild({ id: 'gone', loaded: 'vw-golf-mk6', ...hook, load: async () => { throw new Error('offline'); } }), /offline/);
  // a build with no car: said plainly, nothing loaded
  store.set('moddiy:build', JSON.stringify({ id: 'b3', build: { ...build, car: null } }));
  r = await openBuild({ id: 'b3', loaded: 'vw-golf-mk6', ...hook });
  assert.equal(said.at(-1)[1], true);
  delete globalThis.sessionStorage; delete globalThis.fetch;
});
