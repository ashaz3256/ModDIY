// Step 7: does the studio car look like the customer's car? Compares the engine's snapshot of each guided view with
// the customer's photo from the same angle, by outline and by body colour, and flags a poor match.
//
// Privacy: from each photo only a "signature" is kept: the car's outline as a 48 x 32 grid of on/off cells, the outline's
// width-to-height ratio, and one body colour. No photo pixels, no plates, no people. The scan page makes the signatures
// just before it drops the photos (public/scan.html); the studio makes the same signatures from engine.snapshot.
// Pure functions on { width, height, data } images and Uint8Array masks, so they run in Node tests as well.
import { deltaE2000, fromHex, labToSrgb, srgbToLab, toHex } from './colour.js';

export const GRID = { w: 48, h: 32 };
export const VIEWS = ['front34', 'side', 'rear34']; // the wheel close-up has no whole-car outline
// The engine's snapshot background (public/engine/snapshot.js BACKGROUND).
export const SNAPSHOT_BACKGROUND = '#e9ebee';
// Set from synthetic photos of the three base cars (docs/SCAN_MATCH.md, scripts/match-eval.mjs): the right car passes
// with a margin. A view's shape is off below `outline` overlap or past `aspect` (log of the width-to-height ratio); the
// build is flagged for shape when `shapeViews` views are off, so one badly outlined photo doesn't flag it. Colour is
// flagged when the middle view's difference passes `colour`. The outline cannot tell the three base cars apart (they
// are too alike at this resolution); it catches a different body shape, such as a car shown on its nearest base model.
export const LIMITS = { outline: 0.65, aspect: 0.3, shapeViews: 2, colour: 15 };

// the box round the cells that are set, or null
export function maskBox(mask, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

// Anything enclosed by the car counts as car (windows, a white panel the same shade as the backdrop).
export function fillHoles(mask, w, h) {
  const out = Uint8Array.from(mask), seen = new Uint8Array(w * h), stack = [];
  const push = (i) => { if (!out[i] && !seen[i]) { seen[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % w;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w);
  }
  for (let i = 0; i < out.length; i++) if (!out[i] && !seen[i]) out[i] = 1;
  return out;
}

// Keep one joined-up region: the one that overlaps `hint` (a box in pixels) the most, else the largest. Another car
// parked behind the customer's is a separate region and is dropped.
export function pickRegion(mask, w, h, hint = null) {
  const label = new Int32Array(w * h), stats = [];
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || label[s]) continue;
    const id = stats.length + 1, stack = [s];
    let size = 0, inside = 0;
    label[s] = id;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      size++;
      if (hint && x >= hint.x0 && x < hint.x1 && y >= hint.y0 && y < hint.y1) inside++;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && mask[j] && !label[j]) { label[j] = id; stack.push(j); }
    }
    stats.push({ id, size, inside });
  }
  if (!stats.length) return new Uint8Array(w * h);
  const best = stats.reduce((a, b) => ((hint ? b.inside - a.inside || b.size - a.size : b.size - a.size) > 0 ? b : a));
  return Uint8Array.from(label, (l) => (l === best.id ? 1 : 0));
}

// The outline squeezed into GRID cells: a cell is set when at least half of its pixels are car.
export function toGrid(mask, w, h, box) {
  const { w: GW, h: GH } = GRID, count = new Float32Array(GW * GH), total = new Float32Array(GW * GH);
  const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
  for (let y = box.y0; y < box.y1; y++) {
    const gy = Math.min(GH - 1, Math.floor(((y - box.y0) * GH) / bh));
    for (let x = box.x0; x < box.x1; x++) {
      const c = gy * GW + Math.min(GW - 1, Math.floor(((x - box.x0) * GW) / bw));
      total[c]++; count[c] += mask[y * w + x];
    }
  }
  // a box smaller than the grid leaves cells with no pixels: take the nearest pixel instead
  return Uint8Array.from(count, (n, c) => {
    if (total[c]) return n / total[c] >= 0.5 ? 1 : 0;
    const gx = c % GW, gy = (c - gx) / GW;
    const x = box.x0 + Math.min(bw - 1, Math.floor(((gx + 0.5) * bw) / GW)), y = box.y0 + Math.min(bh - 1, Math.floor(((gy + 0.5) * bh) / GH));
    return mask[y * w + x] ? 1 : 0;
  });
}

// The body colour: the band of the car between the windows and the wheels (45% to 75% of its height, the middle 80% of
// its width), without its darkest and brightest pixels (shadow gaps, tyres, reflections). Median in Lab.
export function bodyColour(img, mask, box) {
  const { width: w, data } = img, Ls = [], as = [], bs = [];
  const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
  for (let y = Math.floor(box.y0 + bh * 0.45); y < box.y0 + bh * 0.75; y++)
    for (let x = Math.floor(box.x0 + bw * 0.1); x < box.x0 + bw * 0.9; x++) {
      if (!mask[y * w + x]) continue;
      const i = (y * w + x) * 4, [L, a, b] = srgbToLab([data[i], data[i + 1], data[i + 2]]);
      Ls.push(L); as.push(a); bs.push(b);
    }
  if (Ls.length < 20) return null;
  const order = Ls.map((_, i) => i).sort((p, q) => Ls[p] - Ls[q]);
  const keep = order.slice(Math.floor(order.length * 0.3), Math.ceil(order.length * 0.9));
  const med = (arr) => { const v = keep.map((i) => arr[i]).sort((p, q) => p - q); return v[Math.floor(v.length / 2)]; };
  return toHex(labToSrgb([med(Ls), med(as), med(bs)]).map((v) => Math.max(0, Math.min(255, v))));
}

const toBits = (grid) => { let s = ''; for (let i = 0; i < grid.length; i += 4) s += ((grid[i] << 3) | (grid[i + 1] << 2) | (grid[i + 2] << 1) | grid[i + 3]).toString(16); return s; };
export const fromBits = (s) => Uint8Array.from({ length: GRID.w * GRID.h }, (_, i) => (parseInt(s[i >> 2], 16) >> (3 - (i & 3))) & 1);

// A signature from an image and its car mask: { aspect, grid (hex string), colour, cut } or null when there is no car.
// cut: the car runs off the left or right edge of the picture, so its outline is not the whole car.
export function signature(img, mask) {
  const box = maskBox(mask, img.width, img.height);
  if (!box || (box.x1 - box.x0) * (box.y1 - box.y0) < 400) return null;
  return {
    cut: box.x0 <= 1 || box.x1 >= img.width - 1,
    aspect: +((box.x1 - box.x0) / (box.y1 - box.y0)).toFixed(3),
    grid: toBits(toGrid(mask, img.width, img.height, box)),
    colour: bodyColour(img, mask, box),
  };
}

// The car in an engine snapshot: everything that isn't the flat backdrop colour.
export function snapshotMask(img, background = SNAPSHOT_BACKGROUND, tolerance = 10) {
  const [r, g, b] = fromHex(background), { width: w, height: h, data } = img, mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const d = Math.max(Math.abs(data[i * 4] - r), Math.abs(data[i * 4 + 1] - g), Math.abs(data[i * 4 + 2] - b));
    mask[i] = d > tolerance ? 1 : 0;
  }
  return fillHoles(pickRegion(mask, w, h), w, h);
}

// The car in a photo, from a segmenter's per-pixel class mask (public/scan/segment.js). hint: the detector's car box in
// pixels, to pick the customer's car over others in the picture.
export function photoMask(classes, w, h, carClass, hint = null) {
  const mask = Uint8Array.from(classes, (c) => (c === carClass ? 1 : 0));
  return fillHoles(pickRegion(mask, w, h, hint), w, h);
}

// Lightness counts half: the studio lights and daylight differ more in brightness than in hue.
export function colourDifference(hexA, hexB) {
  const a = srgbToLab(fromHex(hexA)), b = srgbToLab(fromHex(hexB));
  return deltaE2000(a, [a[0] + (b[0] - a[0]) / 2, b[1], b[2]]);
}

// Overlap of two outline grids (intersection over union).
export function overlap(p, r, mirror = false) {
  const { w } = GRID;
  let both = 0, either = 0;
  for (let i = 0; i < p.length; i++) {
    const q = mirror ? r[i - (i % w) + (w - 1 - (i % w))] : r[i];
    both += p[i] & q; either += p[i] | q;
  }
  return either ? both / either : 0;
}

// The engine draws the car's left side; a customer may stand on either side, so the mirror image counts too.
export function compareView(photo, render) {
  const p = fromBits(photo.grid), r = fromBits(render.grid);
  return {
    outline: +Math.max(overlap(p, r), overlap(p, r, true)).toFixed(3),
    aspect: +Math.abs(Math.log(photo.aspect / render.aspect)).toFixed(3),
    colour: photo.colour && render.colour ? +colourDifference(photo.colour, render.colour).toFixed(1) : null,
  };
}

// photos, renders: { front34: signature, side: ..., rear34: ... } (a view may be missing). Returns
// { views: { view: scores }, poor, reasons: [plain English] }. Shape is judged per view; colour on the middle value,
// so one photo in odd light does not flag the build.
export function compareBuild(photos, renders, limits = LIMITS) {
  const views = {}, reasons = [];
  const cut = [];
  for (const v of VIEWS) if (photos?.[v] && renders?.[v]) {
    views[v] = compareView(photos[v], renders[v]);
    if (photos[v].cut) { views[v].cut = true; cut.push(v); }
  }
  const names = { front34: 'front corner', side: 'side', rear34: 'rear corner' };
  // a cut-off car's outline says nothing about its shape: its colour still counts
  const off = Object.entries(views).filter(([, s]) => !s.cut && (s.outline < limits.outline || s.aspect > limits.aspect)).map(([v]) => names[v]);
  if (off.length && off.length >= Math.min(limits.shapeViews, Object.keys(views).length - cut.length)) reasons.push(`The shape doesn't match your ${off.join(' and ')} photo${off.length > 1 ? 's' : ''} well. It may be a different model or body style.`);
  const colours = Object.values(views).map((s) => s.colour).filter((c) => c !== null).sort((a, b) => a - b);
  const colour = colours.length ? colours[Math.floor(colours.length / 2)] : null;
  if (colour !== null && colour > limits.colour) reasons.push('The paint colour looks different from your photos.');
  return { views, colour, checked: Object.keys(views).length, shapeChecked: Object.keys(views).length - cut.length, poor: reasons.length > 0, reasons };
}
