import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { analysisSize, angle, checkPhoto, framing, LIMITS, pickCar, sharpness, grayFromRGBA } from '../public/scan/photo-check.js';

// Fixtures are greyscale copies of test/fixtures/golf/golf-*.jpg (already public, plates blanked), scaled to 512 px.
function fixture(name) {
  const [, w, h] = /(\d+)x(\d+)/.exec(name).map(Number);
  const gray = gunzipSync(readFileSync(new URL('./fixtures/photo-check/' + name + '.gray.gz', import.meta.url)));
  assert.equal(gray.length, w * h);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < gray.length; i++) data.set([gray[i], gray[i], gray[i], 255], i * 4);
  return { data, width: w, height: h };
}
const map = (img, f) => ({ ...img, data: img.data.map((v, i) => (i % 4 === 3 ? v : f(v))) });
function boxBlur(img, r) {
  const { width: w, height: h } = img, src = img.data, out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy));
          s += src[(yy * w + xx) * 4]; n++;
        }
      out.set([s / n, s / n, s / n, 255], (y * w + x) * 4);
    }
  return { data: out, width: w, height: h };
}
const side = fixture('golf-side-512x384');
const front = fixture('golf-front-384x512');
const goodBox = { x: 40, y: 60, width: 420, height: 260 };
const codes = (r) => r.reasons.map((x) => x.code);

test('sharp, well lit demo photos with a car in frame pass', () => {
  for (const [img, shot] of [[side, 'side'], [front, 'front34']]) {
    const r = checkPhoto(img, shot, { x: 20, y: 30, width: img.width - 40, height: img.height - 60 });
    assert.deepEqual(codes(r), [], JSON.stringify(r.metrics));
    assert.ok(r.metrics.sharpness > 120);
  }
});

test('a mildly soft photo still passes, a properly blurred one is rejected with a clear reason', () => {
  assert.equal(checkPhoto(fixture('golf-side-blur1-512x384'), 'side', goodBox).ok, true);
  const r = checkPhoto(fixture('golf-side-blur2-512x384'), 'side', goodBox);
  assert.deepEqual(codes(r), ['blurry']);
  assert.match(r.reasons[0].message, /blurry/);
  assert.deepEqual(codes(checkPhoto(boxBlur(side, 3), 'wheel')), ['blurry']);
});

test('dark and washed-out photos are rejected', () => {
  assert.deepEqual(codes(checkPhoto(map(side, (v) => v * 0.25), 'side', goodBox)), ['dark']);
  assert.deepEqual(codes(checkPhoto(map(side, () => 12), 'wheel')), ['dark', 'blurry']);
  assert.deepEqual(codes(checkPhoto(map(side, (v) => 215 + v * 0.15), 'side', goodBox)), ['bright']);
});

test('a dim but sharp photo is not called blurry', () => {
  const dim = map(side, (v) => v * 0.55);
  const r = checkPhoto(dim, 'side', goodBox);
  assert.ok(!codes(r).includes('blurry'), JSON.stringify(r.metrics));
  assert.ok(Math.abs(sharpness(grayFromRGBA(dim.data, 512, 384), 512, 384) - r.metrics.sharpness) < 0.06);
});

test('framing: cropped, too small and no car', () => {
  assert.deepEqual(framing({ x: 0, y: 50, width: 400, height: 200 }, 512, 384), ['cropped']);
  assert.deepEqual(framing({ x: 100, y: 50, width: 412, height: 200 }, 512, 384), ['cropped']);
  assert.deepEqual(framing({ x: 200, y: 150, width: 120, height: 70 }, 512, 384), ['small']);
  assert.deepEqual(framing({ x: 40, y: 60, width: 420, height: 260 }, 512, 384), []);
  assert.deepEqual(framing(null, 512, 384), ['noCar']);
  assert.deepEqual(codes(checkPhoto(side, 'rear34', null)), ['noCar']);
  assert.match(checkPhoto(side, 'side', { x: 0, y: 0, width: 512, height: 384 }).reasons[0].message, /cut off/);
});

test('framing is skipped for the wheel close-up and when the detector is unavailable', () => {
  assert.equal(checkPhoto(side, 'wheel', null).ok, true);
  const r = checkPhoto(side, 'side', undefined);
  assert.equal(r.ok, true);
  assert.equal(r.metrics.framingChecked, false);
  assert.throws(() => checkPhoto(side, 'top', goodBox), /Unknown shot/);
});

test('pickCar takes the largest confident car or truck', () => {
  const det = (name, score, w) => ({ categories: [{ categoryName: name, score }], boundingBox: { originX: 1, originY: 2, width: w, height: 10 } });
  assert.equal(pickCar([]), null);
  assert.equal(pickCar([det('person', 0.9, 300), det('car', LIMITS.minCarScore - 0.01, 300)]), null);
  assert.deepEqual(pickCar([det('car', 0.5, 100), det('truck', 0.8, 200), det('car', 0.9, 50)]), { x: 1, y: 2, width: 200, height: 10, score: 0.8 });
});

test('analysis size keeps the aspect ratio and never upscales', () => {
  assert.deepEqual(analysisSize(4032, 3024), { width: 512, height: 384 });
  assert.deepEqual(analysisSize(3024, 4032), { width: 384, height: 512 });
  assert.deepEqual(analysisSize(300, 200), { width: 300, height: 200 });
});

test('angle: a side shot from the corner, and a corner shot from the side, are caught (backlog 11)', () => {
  // the demo boxes measured in Chrome: corner shots 1.04 and 1.17 wide-to-tall, side shots 1.72 and 2.2
  for (const a of [1.72, 2.2]) assert.deepEqual(angle({ x: 0, y: 0, width: a * 100, height: 100 }, 'side'), []);
  for (const a of [1.04, 1.17]) assert.deepEqual(angle({ x: 0, y: 0, width: a * 100, height: 100 }, 'front34'), []);
  assert.deepEqual(angle({ x: 0, y: 0, width: 120, height: 100 }, 'side'), ['angleSide']);
  assert.deepEqual(angle({ x: 0, y: 0, width: 280, height: 100 }, 'rear34'), ['angleCorner']);
  assert.deepEqual(angle({ x: 0, y: 0, width: 280, height: 100 }, 'wheel'), []);
  const r = checkPhoto(front, 'front34', { x: 20, y: 200, width: 344, height: 110 }); // a wide flat box on a corner shot
  assert.deepEqual(codes(r), ['angleCorner']);
  assert.match(r.reasons[0].message, /corner/);
});

test('a car in deep shadow is caught even when the photo is bright overall', () => {
  // bright sky and ground, black car in the box
  const img = map(side, (v, i) => v);
  const box = { x: 60, y: 120, width: 400, height: 200 };
  for (let y = box.y; y < box.y + box.height; y++)
    for (let x = box.x; x < box.x + box.width; x++) { const i = (y * img.width + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(img.data[i] * 0.12); }
  const r = checkPhoto(img, 'side', box);
  assert.ok(codes(r).includes('carDark'), JSON.stringify(r.metrics));
  assert.ok(!codes(r).includes('dark'));
  assert.ok(r.metrics.carMean < LIMITS.minCarMean);
  assert.equal(checkPhoto(side, 'side', box).metrics.carMean > LIMITS.minCarMean, true);
});

test('measurement script: demo photos pass and their degraded copies are all caught', async () => {
  const { evaluate, listPhotos, loadForCheck, renderReport } = await import('../scripts/photo-check-eval.mjs');
  const photos = listPhotos('no-such-folder');
  assert.deepEqual(photos.map((p) => p.shot), ['front34', 'side', 'rear34']);
  const r = evaluate(photos, loadForCheck);
  assert.equal(r.falseRejects, 0);
  assert.deepEqual(r.catch, { blurred: 1, dark: 1, washedOut: 1 });
  assert.match(renderReport(r, { date: 'd', setsLabel: 'x' }), /False rejects: \*\*0 of 3\*\*/);
});
