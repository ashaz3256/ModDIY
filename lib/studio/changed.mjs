// Did the AI really change the photo? Now and then it hands back the same car and calls it done. This compares its picture with
// the photo, so /api/preview can try again instead of telling somebody their picture is ready when nothing in it is new.
import { inflateSync } from 'node:zlib';
import jpeg from 'jpeg-js';

const MOST = 12e6;                                                // pixels: anything bigger is not looked at

function png(file) {
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20), depth = file[24], colour = file[25], n = { 0: 1, 2: 3, 4: 2, 6: 4 }[colour];
  if (depth !== 8 || !n || file[28] || !width || !height || width * height > MOST) return null;
  const parts = []; for (let at = 8; at + 12 <= file.length;) { const len = file.readUInt32BE(at), type = file.toString('latin1', at + 4, at + 8); if (type === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + len)); if (type === 'IEND') break; at += len + 12; }
  const row = width * n, raw = inflateSync(Buffer.concat(parts), { maxOutputLength: (row + 1) * height + 1024 }), out = new Uint8Array(width * height * 4), px = new Uint8Array(row * height);
  if (raw.length < (row + 1) * height) return null;
  for (let y = 0; y < height; y++) {
    const how = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const i = y * row + x, a = x >= n ? px[i - n] : 0, b = y ? px[i - row] : 0, c = x >= n && y ? px[i - row - n] : 0; let add = 0;
      if (how === 1) add = a; else if (how === 2) add = b; else if (how === 3) add = (a + b) >> 1;
      else if (how === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[i] = raw[y * (row + 1) + 1 + x] + add;
    }
  }
  for (let i = 0; i < width * height; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = px[i * n + (n > 2 ? k : 0)];
  return { width, height, data: out };
}
function open(file) {
  if (file[0] === 0x89 && file[1] === 0x50) return png(file);
  if (file[0] !== 0xff || file[1] !== 0xd8) return null;
  let passes = 0; for (let i = file.indexOf('ffda', 0, 'hex'); i >= 0; i = file.indexOf('ffda', i + 2, 'hex')) if (++passes > 20) return null;
  return jpeg.decode(file, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: MOST / 1e6, maxMemoryUsageInMB: 600 });
}
function shrink({ width, height, data }, w, h) {                  // the average colour of each patch
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor((x * width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / w)), y0 = Math.floor((y * height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / h)); let r = 0, g = 0, b = 0;
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = (v * width + u) * 4; r += data[i]; g += data[i + 1]; b += data[i + 2]; }
    const k = (x1 - x0) * (y1 - y0), o = (y * w + x) * 3; out[o] = r / k; out[o + 1] = g / k; out[o + 2] = b / k;
  }
  return out;
}

// The AI often moves or stretches the whole photo by a few pixels. Find how: where a point (0 to 1) of the photo is in the new picture
function lineUp(p, q, w, h) {
  const off = ([sx, tx, sy, ty]) => {
    let sum = 0, n = 0;
    for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) {
      const u = Math.round(((x / w - 0.5) * sx + 0.5 + tx) * w), v = Math.round(((y / h - 0.5) * sy + 0.5 + ty) * h); if (u < 0 || v < 0 || u >= w || v >= h) continue;
      const i = (y * w + x) * 3, j = (v * w + u) * 3; sum += Math.min(120, Math.abs(p[i] - q[j]) + Math.abs(p[i + 1] - q[j + 1]) + Math.abs(p[i + 2] - q[j + 2])); n++;
    }
    return n ? sum / n : 1e9;
  };
  let best = [1, 0, 1, 0], low = off(best);
  for (const step of [0.02, 0.01, 0.005, 0.0025]) for (let round = 0, moved = true; moved && round < 8; round++) {
    moved = false;
    for (let k = 0; k < 4; k++) for (const d of [-step, step]) { const t = [...best]; t[k] += d; const v = off(t); if (v < low - 1e-6) { low = v; best = t; moved = true; } }
  }
  return best;
}
// The share of the photo (0 to 1) that is a solid patch of another colour in the new picture, or null if they cannot be compared.
export function changedShare(before, after) {
  try {
    const a = open(before), b = open(after); if (!a || !b) return null;
    const k = 360 / Math.max(a.width, a.height), w = Math.max(16, Math.round(a.width * k)), h = Math.max(16, Math.round(a.height * k)), p = shrink(a, w, h), q = shrink(b, w, h), [sx, tx, sy, ty] = lineUp(p, q, w, h);
    const other = new Uint8Array(w * h);
    for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
      const i = (y * w + x) * 3, u = Math.round(((x / w - 0.5) * sx + 0.5 + tx) * w), v = Math.round(((y / h - 0.5) * sy + 0.5 + ty) * h); let best = 1e9;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const f = v + dy, g = u + dx; if (f < 0 || g < 0 || f >= h || g >= w) { best = 0; continue; } const j = (f * w + g) * 3, d = Math.abs(p[i] - q[j]) + Math.abs(p[i + 1] - q[j + 1]) + Math.abs(p[i + 2] - q[j + 2]); if (d < best) best = d; }
      if (best > 45) other[y * w + x] = 1;
    }
    let n = 0; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) c += other[(y + dy) * w + x + dx]; if (c >= 7) n++; }     // solid, not a stray edge
    return n / (w * h);
  } catch { return null; }
}

// Mods that are a plain change of colour, so their absence shows. A lowered car or a slim lip is too small a change to judge.
const BOLD = /^(wheels|wrap|roof)[_:]/;
// Measured on real pictures: black wheels that are small in a tall photo 0.0018, a picture that came back the same 0.0007, the same photo nudged 0.0001
export const SAME = 0.0012;
export const judged = (mods) => mods.some((m) => BOLD.test(m));
export function unchanged(before, after, mods) { if (!judged(mods)) return false; const s = changedShare(before, after); return s !== null && s < SAME; }
