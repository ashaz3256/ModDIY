// Direct tests for the scan helpers the feature tests only reach indirectly (backlog 14).
import assert from 'node:assert/strict';
import test from 'node:test';
import { labToLinear, LINEAR, linearToLab, linearToXyz, median, xyzToLinear } from '../lib/scan/colour.mjs';
import { bumperChoices, BUMPERS, bumpersFor, LOWERED_MM, nearestCar, readCars } from '../lib/scan/catalogue.mjs';
import { dailyScanLimit, DEFAULT_DAILY_SCANS } from '../lib/scan/limit.mjs';
import { paintFromPhoto, samplePixels } from '../lib/scan/paint.mjs';
import { validateInput } from '../lib/scan/analyse.mjs';
import { findCar, findObjects, loadDetector } from '../public/scan/detect.js';
import { outline, STEPS } from '../public/scan/outlines.js';
import { MESSAGES, SHOTS } from '../public/scan/photo-check.js';

test('colour: linear, XYZ and Lab round trips; median', () => {
  for (const rgb of [[0.2, 0.5, 0.8], [1, 1, 1], [0.01, 0, 0.3]]) {
    xyzToLinear(linearToXyz(rgb)).forEach((v, c) => assert.ok(Math.abs(v - rgb[c]) < 1e-6));
    labToLinear(linearToLab(rgb)).forEach((v, c) => assert.ok(Math.abs(v - rgb[c]) < 1e-4));
  }
  assert.ok(Math.abs(linearToLab([1, 1, 1])[0] - 100) < 0.01);
  assert.equal(LINEAR.length, 256);
  assert.equal(LINEAR[0], 0);
  assert.ok(Math.abs(LINEAR[255] - 1) < 1e-9);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test('paint: pixels are sampled only inside the boxes, and a photo with too few gives nothing', () => {
  const w = 100, h = 50, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(x < 50 ? [200, 30, 30, 255] : [30, 30, 200, 255], (y * w + x) * 4);
  const img = { width: w, height: h, data };
  const px = samplePixels(img, [{ x0: 0.05, y0: 0.1, x1: 0.4, y1: 0.9 }]);
  assert.ok(px.length > 100);
  assert.ok(px.every(([r, , b]) => r > b), 'only red pixels from the left box');
  assert.equal(paintFromPhoto(img, [{ x0: 0, y0: 0, x1: 0.02, y1: 0.02 }]), null);
  assert.ok(paintFromPhoto(img, [{ x0: 0.6, y0: 0.1, x1: 0.95, y1: 0.9 }]).lab[2] < -30, 'blue');
});

test('catalogue helpers', () => {
  const ids = readCars().map((c) => c.id);
  assert.equal(nearestCar('saloon', ids), 'bmw-m5-f90');
  assert.equal(nearestCar('hatchback', ['bmw-1-series-f20']), 'bmw-1-series-f20'); // first car when the usual one is missing
  assert.equal(nearestCar('van', []), null);
  // no model has a GTI or R bumper part, so no car offers one: every car has only the standard bumper
  assert.deepEqual(BUMPERS, {});
  for (const id of ids) assert.deepEqual(bumpersFor(id), ['standard'], id);
  assert.deepEqual(bumpersFor('anything'), ['standard']);
  assert.deepEqual(bumperChoices(ids), ['standard']);
  assert.deepEqual(bumperChoices([]), ['standard']);
  // the list still drives everything: a car given a variant gets it back, and only that car
  BUMPERS['vw-golf-mk6'] = ['standard', 'sport'];
  try {
    assert.deepEqual(bumpersFor('vw-golf-mk6'), ['standard', 'sport']);
    assert.deepEqual(bumpersFor('bmw-m5-f90'), ['standard']);
    assert.deepEqual(bumperChoices(ids), ['standard', 'sport']);
  } finally { delete BUMPERS['vw-golf-mk6']; }
  assert.ok(LOWERED_MM < 0);
});

test('daily limit setting: a whole number of 0 or more, else the default', () => {
  const keep = process.env.SCAN_DAILY_LIMIT;
  try {
    for (const [v, want] of [['25', 25], ['0', 0], ['-3', DEFAULT_DAILY_SCANS], ['lots', DEFAULT_DAILY_SCANS], ['', DEFAULT_DAILY_SCANS]]) {
      process.env.SCAN_DAILY_LIMIT = v;
      assert.equal(dailyScanLimit(), want, v);
    }
  } finally {
    if (keep === undefined) delete process.env.SCAN_DAILY_LIMIT; else process.env.SCAN_DAILY_LIMIT = keep;
  }
});

test('scan input: car name hint trimmed and capped; photos too large are refused', () => {
  const jpg = 'data:image/jpeg;base64,AAAA';
  const photos = Object.fromEntries(SHOTS.map((s) => [s, jpg]));
  assert.equal(validateInput({ photos, carName: '  ' + 'x'.repeat(100) }).hint.length, 80);
  assert.equal(validateInput({ photos, carName: 42 }).hint, '');
  assert.throws(() => validateInput({ photos: { ...photos, side: jpg + 'A'.repeat(6_000_000) } }), (e) => e.status === 413);
});

test('outlines: one guided step per shot, each with a tip and its own drawing', () => {
  assert.deepEqual(STEPS.map((s) => s.id), SHOTS);
  for (const s of STEPS) {
    assert.ok(s.name && s.tip, s.id);
    assert.match(outline(s), /^<svg[\s\S]*<\/svg>$/);
  }
  for (const code of ['blurry', 'dark', 'bright', 'noCar', 'cropped', 'small', 'angleSide', 'angleCorner', 'carDark']) assert.ok(MESSAGES[code], code);
});

test('detector unavailable (here: no CDN in Node): checks are skipped, never blocking', async () => {
  assert.equal(await loadDetector(200), null);
  assert.deepEqual(await findObjects({}, 50), { car: undefined, people: undefined });
  assert.equal(await findCar({}, 50), undefined);
});
