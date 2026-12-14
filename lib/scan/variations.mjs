// Synthetic variations of a photo for the robustness report (backlog 12). Pure and seeded, on RGBA images
// ({ width, height, data }); each returns a new image. They change pixels only, never where the car is, so the
// regions the model marked on the clean photo still apply.
import { fromLinear, toLinear } from './colour.mjs';

function rng(seed) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const clone = (img) => ({ width: img.width, height: img.height, data: Uint8ClampedArray.from(img.data) });
const each = (img, f) => {
  const out = clone(img);
  for (let y = 0, i = 0; y < img.height; y++) for (let x = 0; x < img.width; x++, i += 4) f(out.data, i, x, y);
  return out;
};

// Street-lit night: a quarter of the light, orange sodium cast, sensor noise lifting the shadows.
export function night(img, seed = 1) {
  const r = rng(seed), cast = [1.25, 0.95, 0.55];
  return each(img, (d, i) => {
    const n = (r() - 0.5) * 10;
    for (let c = 0; c < 3; c++) d[i + c] = fromLinear(Math.min(1, toLinear(d[i + c]) * 0.25 * cast[c])) + n + 4;
  });
}

// Wet: deeper, more saturated colours (a film of water) and bright streak reflections.
export function wet(img, seed = 2) {
  const r = rng(seed);
  const out = each(img, (d, i) => {
    const m = (d[i] + d[i + 1] + d[i + 2]) / 3;
    for (let c = 0; c < 3; c++) d[i + c] = (m + (d[i + c] - m) * 1.25) * 0.85;
  });
  const { width: w, height: h, data } = out;
  for (let k = 0; k < Math.round((w * h) / 900); k++) {
    const x0 = Math.floor(r() * w), y0 = Math.floor(r() * h), len = 4 + Math.floor(r() * 18);
    for (let t = 0; t < len; t++) {
      const x = x0 + t, y = y0 + Math.floor(t * 0.4);
      if (x >= w || y >= h) break;
      data.set([245, 245, 245], (y * w + x) * 4);
    }
  }
  return out;
}

// Dirty: road grime, brown and heavier towards the bottom, in blotches.
export function dirty(img, seed = 3) {
  const r = rng(seed), grime = [122, 104, 82];
  const blotch = new Float32Array(Math.ceil(img.width / 16) * Math.ceil(img.height / 16)).map(() => r());
  const bw = Math.ceil(img.width / 16);
  return each(img, (d, i, x, y) => {
    const a = Math.min(0.6, (y / img.height) ** 1.5 * 0.45 + blotch[Math.floor(y / 16) * bw + Math.floor(x / 16)] * 0.2);
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - a) + grime[c] * a;
  });
}

// Partly hidden: something in front of the car (a bin, a bollard, a person), a grey block over a fifth of the width.
export function hidden(img, seed = 4) {
  const r = rng(seed);
  const bw = Math.round(img.width * 0.2), x0 = Math.round(img.width * (0.35 + r() * 0.2)), y0 = Math.round(img.height * 0.35);
  return each(img, (d, i, x, y) => {
    if (x >= x0 && x < x0 + bw && y >= y0) { d[i] = 58; d[i + 1] = 62; d[i + 2] = 60; }
  });
}

// Each variation is (image, seed, shot). Something in front of the car is usually in one shot, not all four: the
// side photo here. hiddenAll is the worst case, with the block over the same place in every photo.
export const VARIATIONS = {
  night,
  wet,
  dirty,
  hidden: (img, seed, shot) => (shot === 'side' ? hidden(img, seed) : img),
  hiddenAll: hidden,
};
