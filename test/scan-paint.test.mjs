import assert from 'node:assert/strict';
import test from 'node:test';
import { deltaE2000, fromHex, fromLinear, srgbToLab, toHex, toLinear, labToSrgb } from '../lib/scan/colour.mjs';
import { dominantLab, estimatePaint, whiteBalance } from '../lib/scan/paint.mjs';
import { findArch, findTyreTop, rideOffset } from '../lib/scan/ride.mjs';

// A synthetic photo: every surface has a true colour (sRGB albedo); the "camera" sees it under a coloured light and
// an exposure, so the recorded pixel is fromLinear(albedoLinear * light * exposure).
function scene(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  const put = (x, y, rgb) => data.set([...rgb, 255], (y * width + x) * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) put(x, y, paint(x, y));
  return { data, width, height };
}
const shoot = (albedo, light, exposure) => albedo.map((v, c) => fromLinear(Math.min(1, toLinear(v) * light[c] * exposure)));
const grey = (lin) => [fromLinear(lin), fromLinear(lin), fromLinear(lin)];
// a car side in a street: body panel with sky reflections, highlights and shadow, a white plate, grey tarmac
function carPhoto(bodyHex, light, exposure, seed = 1) {
  const body = fromHex(bodyHex);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return scene(240, 160, (x, y) => {
    if (y >= 120) return shoot(grey(0.12), light, exposure); // tarmac
    if (x >= 10 && x < 50 && y >= 95 && y < 108) return shoot(grey(0.8), light, exposure); // plate
    if (x >= 60 && x < 220 && y >= 40 && y < 110) {
      const r = rnd();
      if (r < 0.12) return shoot([120, 160, 220], light, exposure); // sky reflection
      if (r < 0.2) return [255, 255, 255]; // specular highlight, clipped
      if (r < 0.28) return shoot(body.map((v) => v * 0.35), light, exposure); // shadow
      const n = (rnd() - 0.5) * 6; // sensor noise
      return shoot(body, light, exposure).map((v) => v + n);
    }
    return shoot([90, 80, 70], light, exposure); // building
  });
}
const BODY = [{ x0: 0.27, y0: 0.27, x1: 0.9, y1: 0.66 }];
const NEUTRAL = [{ kind: 'white', box: { x0: 0.05, y0: 0.6, x1: 0.2, y1: 0.67 } }, { kind: 'grey', box: { x0: 0.05, y0: 0.8, x1: 0.95, y1: 0.98 } }];

test('colour maths: round trips and the CIEDE2000 reference pair', () => {
  for (const hex of ['#a9adb0', '#0b2a5c', '#c4161c', '#ffffff', '#000000']) assert.equal(toHex(labToSrgb(srgbToLab(fromHex(hex)))), hex);
  // Sharma et al. 2005, pair 1
  assert.ok(Math.abs(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]) - 2.0425) < 1e-3);
  assert.equal(fromHex('nope'), null);
});

test('white balance makes neutral references grey and is capped', () => {
  const ref = (rgb) => Array.from({ length: 100 }, () => rgb);
  const wb = whiteBalance([{ kind: 'white', pixels: ref([0.6, 0.5, 0.4]) }]);
  const out = [0.6, 0.5, 0.4].map((v, c) => v * wb.gains[c]);
  assert.ok(Math.max(...out) - Math.min(...out) < 0.01, JSON.stringify(out));
  assert.ok(wb.exposure > 1.4 && wb.exposure < 1.7);
  const wild = whiteBalance([{ kind: 'grey', pixels: ref([0.5, 0.2, 0.05]) }]);
  for (const g of wild.gains) assert.ok(g >= 0.75 && g <= 1.33);
  assert.deepEqual(whiteBalance([]).gains, [1, 1, 1]);
});

test('paint colour is recovered from the pixels under a colour cast, low exposure, reflections and highlights', () => {
  for (const hex of ['#a9adb0', '#0b2a5c', '#c4161c', '#1c1d1f', '#e9e9e6']) {
    const photos = [
      { image: carPhoto(hex, [1.12, 1, 0.82], 0.85, 3), body: BODY, neutral: NEUTRAL }, // warm light
      { image: carPhoto(hex, [0.9, 1, 1.15], 1.1, 7), body: BODY, neutral: NEUTRAL }, // cool shade
      { image: carPhoto(hex, [1, 1, 1], 0.75, 11), body: BODY, neutral: NEUTRAL },
    ];
    const r = estimatePaint(photos);
    const dE = deltaE2000(srgbToLab(fromHex(r.hex)), srgbToLab(fromHex(hex)));
    assert.ok(dE < 3, `${hex} -> ${r.hex}, dE ${dE.toFixed(2)}`);
    assert.ok(r.confidence >= 0.6, `${hex} confidence ${r.confidence}`);
  }
});

test('without correction the cast would be visible, so the correction is doing the work', () => {
  const hex = '#a9adb0';
  const photo = { image: carPhoto(hex, [1.12, 1, 0.82], 0.85, 3), body: BODY };
  const raw = estimatePaint([photo]);
  assert.ok(deltaE2000(srgbToLab(fromHex(raw.hex)), srgbToLab(fromHex(hex))) > 4);
  assert.ok(raw.confidence < 0.6, 'one uncorrected photo should not be trusted: ' + raw.confidence);
});

test('photos that disagree lower the confidence; no body boxes gives no colour', () => {
  const r = estimatePaint([
    { image: carPhoto('#a9adb0', [1, 1, 1], 1), body: BODY, neutral: NEUTRAL },
    { image: carPhoto('#c4161c', [1, 1, 1], 1), body: BODY, neutral: NEUTRAL },
  ]);
  assert.ok(r.confidence < 0.4, String(r.confidence));
  assert.deepEqual(estimatePaint([{ image: carPhoto('#a9adb0', [1, 1, 1], 1), body: [] }]).hex, null);
  assert.equal(dominantLab([]), null);
});

// side view: body above the arch, dark wheel well, a slightly darker tyre below
function sidePhoto(archY, tyre, { body = [169, 173, 176], well = [25, 25, 27] } = {}) {
  return scene(160, 160, (x, y) => {
    if (y < archY) return body;
    if (y < tyre.y) return well;
    if (y < tyre.y + tyre.height && x >= tyre.x && x < tyre.x + tyre.width) return [20, 20, 20];
    return [100, 100, 100];
  });
}
const toBox = (t, w, h) => ({ x0: t.x / w, y0: t.y / h, x1: (t.x + t.width) / w, y1: (t.y + t.height) / h });

test('the arch lip is found as a lightness step above the tyre', () => {
  const tyre = { x: 40, y: 80, width: 60, height: 60 };
  assert.equal(findArch(sidePhoto(74, tyre), tyre, 80), 74);
  assert.equal(findArch(sidePhoto(10, tyre), tyre, 80), null); // further up than a real arch can be
  // a black car on a black liner has no clear step
  assert.equal(findArch(sidePhoto(74, tyre, { body: [30, 30, 32] }), tyre, 80), null);
});

test('the tyre top snaps up to a clear edge just above the model box, and only near it', () => {
  // the gap above the tyre is lit (as on the demo Golf): light band, then the black tyre from row 84
  const lit = scene(160, 160, (x, y) => (y < 70 ? [200, 200, 200] : y < 84 ? [120, 120, 120] : [8, 8, 8]));
  assert.equal(findTyreTop(lit, { x: 40, y: 87, width: 60, height: 100 }), 84); // box drawn inside the tyre: moves up
  assert.equal(findTyreTop(lit, { x: 40, y: 81, width: 60, height: 100 }), 81); // box top in the gap: never moves down
  assert.equal(findTyreTop(lit, { x: 40, y: 60, width: 60, height: 100 }), 60); // edge too far from the box
});

test('ride offset: standard, lowered, model fallback and unsupported car', () => {
  const tyre = { x: 40, y: 80, width: 60, height: 60 };
  const wheels = (t) => [{ position: 'front', tyreBox: toBox(t, 160, 160), archTopY: 0.4 }, { position: 'rear', tyreBox: toBox(t, 160, 160), archTopY: 0.4 }];
  // gap 6 px of a 60 px tyre = 0.1 x 634 = 63 mm; stock 60 -> about 0 (rounded to 5)
  let r = rideOffset({ image: sidePhoto(74, tyre), wheels: wheels(tyre), carId: 'vw-golf-mk6' });
  assert.ok(Math.abs(r.mm) <= 10, JSON.stringify(r));
  assert.equal(r.confidence, 0.75);
  // gap 2 px: lowered by about 40 mm
  r = rideOffset({ image: sidePhoto(78, tyre), wheels: wheels(tyre), carId: 'vw-golf-mk6' });
  assert.ok(r.mm <= -35 && r.mm >= -55, JSON.stringify(r));
  // no clear edge (black car): the model's arch line is used with low confidence
  r = rideOffset({ image: sidePhoto(74, tyre, { body: [30, 30, 32] }), wheels: [{ position: 'front', tyreBox: toBox(tyre, 160, 160), archTopY: 74 / 160 }], carId: 'vw-golf-mk6' });
  assert.equal(r.measurements[0].method, 'model');
  assert.equal(r.confidence, 0.35);
  assert.deepEqual(rideOffset({ image: sidePhoto(74, tyre), wheels: wheels(tyre), carId: 'ford-focus-mk3' }), { mm: null, confidence: 0, measurements: [] });
});
