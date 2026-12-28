// Finds number plates in a photo and blanks them, on the visitor's own device, before the photo can go anywhere (/garage).
// Our own code, no model and nothing to download: a plate is a row of dark characters of one height on an even white or
// yellow background. It looks for exactly that, so it also blanks the plates of cars parked behind. It cannot find
// every plate (white on black, very blurred, seen from a steep angle), which is why the page lets people cover one by hand.
// Pure functions on RGBA image data ({ data, width, height }), so they run in Node tests too.

export const LOOK = 2560;                                         // find plates at this size: small ones behind the car are still sharp
const SMALL = 10;                                                // characters shorter than this, at that size, cannot be read once the photo is shrunk
const RADII = [9, 16, 28, 50, 90];                                // half the width of the neighbourhood a pixel is compared with, one per letter size

function grey({ data, width, height }) {                          // the brighter of red and green: black on yellow stands out as well as black on white
  const g = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = Math.max(data[j], data[j + 1]);
  return g;
}
function sums(g, w, h) {                                          // running totals, so the average of any box is four look-ups
  const s = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row; } }
  return s;
}
// dark marks about as tall as the neighbourhood: { x0, y0, x1, y1, w, h, n, cx, cy }
function marks(g, s, w, h, r) {
  const mask = new Uint8Array(w * h), out = [], stack = [];
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1), a = y0 * (w + 1), b = y1 * (w + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), mean = (s[b + x1] - s[b + x0] - s[a + x1] + s[a + x0]) / ((x1 - x0) * (y1 - y0));
      if (g[y * w + x] < mean * 0.86 - 4) mask[y * w + x] = 1;
    }
  }
  const lo = Math.max(SMALL, r * 0.75), hi = r * 2.6;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 1) continue;
    let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0; mask[i] = 2; stack.push(i);
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w; n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && mask[p - 1] === 1) { mask[p - 1] = 2; stack.push(p - 1); }
      if (x < w - 1 && mask[p + 1] === 1) { mask[p + 1] = 2; stack.push(p + 1); }
      if (y > 0 && mask[p - w] === 1) { mask[p - w] = 2; stack.push(p - w); }
      if (y < h - 1 && mask[p + w] === 1) { mask[p + w] = 2; stack.push(p + w); }
    }
    const W = x1 - x0 + 1, H = y1 - y0 + 1;
    if (H < lo || H > hi || W > H * 1.25 || W < H * 0.08 || n < W * H * 0.18) continue;
    out.push({ x0, y0, x1, y1, w: W, h: H, n, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
  }
  return { mask, list: out.sort((a, b) => a.cx - b.cx) };
}
const mid = (l) => { const v = [...l].sort((a, b) => a - b); return v[v.length >> 1]; };
// marks of one height standing next to each other on a straight line
function rows(list) {
  const used = new Set(), found = [];
  for (let i = 0; i < list.length; i++) {
    if (used.has(i)) continue;
    let best = null;
    for (let j = i + 1; j < list.length && list[j].cx - list[i].cx < list[i].h * 2.4; j++) {
      if (used.has(j) || !alike(list[i], list[j])) continue;
      const k = (list[j].cy - list[i].cy) / Math.max(1, list[j].cx - list[i].cx); if (Math.abs(k) > 0.5) continue;
      const chain = [i, j];
      for (let m = j + 1; m < list.length; m++) {
        const last = list[chain.at(-1)], c = list[m]; if (c.x0 - last.x1 > last.h * 1.5) break;
        const first = list[i], slope = (last.cy - first.cy) / Math.max(1, last.cx - first.cx);
        if (used.has(m) || !alike(last, c) || Math.abs(c.cy - (last.cy + slope * (c.cx - last.cx))) > c.h * 0.16) continue;
        chain.push(m);
      }
      if (!best || chain.length > best.length) best = chain;
    }
    if (best?.length >= 3) { best.forEach((x) => used.add(x)); found.push(best.map((x) => list[x])); }
  }
  return found;
}
const alike = (a, b) => b.x0 > a.x1 - a.h * 0.12 && b.x0 - a.x1 < a.h * 1.5 && Math.max(a.h, b.h) < Math.min(a.h, b.h) * 1.28;

// is it a plate? The background between and around the characters must be even, and white, grey or yellow
function plate(image, mask, row) {
  const { data, width: w, height: h } = image, H = mid(row.map((m) => m.h)), n = row.length, mx = row.reduce((t, m) => t + m.cx, 0) / n, my = row.reduce((t, m) => t + m.cy, 0) / n;
  const k = row.reduce((t, m) => t + (m.cx - mx) * (m.cy - my), 0) / Math.max(1, row.reduce((t, m) => t + (m.cx - mx) ** 2, 0));
  const x0 = row[0].x0, x1 = row.at(-1).x1, at = (x) => my + k * (x - mx), light = [], dark = [], step = Math.max(1, Math.round(H / 24));
  if (x1 - x0 < H * 1.5 || n > 12) return null;                  // a plate has at most eight characters or so; a grille has dozens of holes
  for (let x = Math.max(0, Math.round(x0 - H * 0.1)); x <= Math.min(w - 1, x1 + H * 0.1); x += step) for (let y = Math.round(at(x) - H * 0.58); y <= at(x) + H * 0.58; y += step) {
    if (y < 0 || y >= h) continue;
    const p = y * w + x, i = p * 4; (mask[p] ? dark : light).push([data[i], data[i + 1], data[i + 2], (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8]);
  }
  if (light.length < 20 || dark.length < 10) return null;
  const L = light.map((p) => p[3]).sort((a, b) => a - b), q = (s) => L[Math.floor(L.length * s)], lum = q(0.6), ink = mid(dark.map((p) => p[3])), share = dark.length / (dark.length + light.length);
  const c = [0, 1, 2].map((j) => mid(light.filter((p) => p[3] >= q(0.35)).map((p) => p[j]))), most = Math.max(...c), least = Math.min(...c), sat = most ? (most - least) / most : 0;
  const pale = sat < 0.24, yellow = c[0] >= c[1] * 0.98 && c[1] > c[2] * 1.25 && c[1] > c[0] * 0.62;
  const even = (q(0.85) - q(0.4)) / Math.max(1, lum);
  if (lum < 70 || lum - ink < lum * 0.3 || (!pale && !yellow) || even > 0.22 || share < 0.16 || share > 0.62) return null;
  // a plate has a clear margin above and below its characters. A grille, or a wall of windows, does not
  const clear = (t) => { let a = 0, b = 0; for (let x = x0; x <= x1; x += step) { const y = Math.round(at(x) + t * H); if (y < 0 || y >= h) continue; b++; if (!mask[y * w + x]) a++; } return b ? a / b : 1; };
  const over = Math.max(clear(-0.57), clear(-0.62)), under = Math.max(clear(0.57), clear(0.62));
  const fair = (v) => v >= 0.6 || v <= 0.3;                       // clear, or straight on to a solid frame. Half and half is mesh
  if (Math.max(over, under) < 0.75 || !fair(over) || !fair(under)) return null;
  const p = { x0, x1, h: H, k, mx, my, count: n, colour: c, up: 0.68, down: 0.68, left: 0.45, right: 0.45 };
  // how much of a line looks like the plate's own colour, so the edges of the plate can be found
  const own = (i) => Math.abs(data[i] - c[0]) + Math.abs(data[i + 1] - c[1]) + Math.abs(data[i + 2] - c[2]) < Math.max(70, lum * 0.55);
  const level = (t) => { let a = 0, d = 0, b = 0; for (let x = x0; x <= x1; x += step) { const y = Math.round(at(x) + t * H); if (y < 0 || y >= h) return null; b++; if (own((y * w + x) * 4)) a++; else if (mask[y * w + x]) d++; } return b ? [a / b, d / b] : null; };
  const upright = (x) => { let a = 0, d = 0, b = 0; if (x < 0 || x >= w) return null; for (let y = Math.round(at(x) - H * 0.5); y <= at(x) + H * 0.5; y += step) { if (y < 0 || y >= h) continue; b++; if (own((y * w + x) * 4)) a++; else if (mask[y * w + x]) d++; } return b ? [a / b, d / b] : null; };
  // walk outwards to where the plate ends. ink: how much writing was passed on the way (a second line, or a cut-off letter)
  const edge = (look, from, most) => { let ink = 0, steps = 0; for (let t = from; t <= most; t += 0.06) { const v = look(t); if (!v || v[0] < 0.3) return { t, ink: steps ? ink / steps : 0, cut: !v }; ink += v[1]; steps++; } return null; };
  const up = edge((t) => level(-t), 0.6, 2.1), down = edge((t) => level(t), 0.6, 2.1), left = edge((t) => upright(Math.round(x0 - t * H)), 0.2, 3), right = edge((t) => upright(Math.round(x1 + t * H)), 0.2, 3);
  if (up && up.ink > 0.08) p.up = up.t; if (down && down.ink > 0.08) p.down = down.t;
  if (left && left.ink > 0.06) p.left = Math.max(p.left, left.t); if (right && right.ink > 0.06) p.right = Math.max(p.right, right.t);
  p.boxed = Boolean(up && down && up.t < 1.3 && down.t < 1.3 && lum - ink > lum * 0.5 && even < 0.14 && over + under > 1.7);
  return p;
}

// UK rear plates are yellow, so a yellow patch the shape of a plate with lettering in it is one, even when it is too small or
// blurred for the letters to be told apart. Its outline is kept, column by column: { x0, top, bottom, colour }
export function yellowPlates({ data, width: w, height: h }) {
  const mask = new Uint8Array(w * h), out = [], stack = [];
  for (let i = 0, j = 0; i < mask.length; i++, j += 4) { const r = data[j], g = data[j + 1], b = data[j + 2]; if (r > 95 && g > r * 0.62 && g < r * 1.08 && b < g * 0.72) mask[i] = 1; }
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 1) continue;
    let x0 = w, x1 = 0, y0 = h, y1 = 0; const all = []; mask[i] = 2; stack.push(i);
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w; all.push(p);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && mask[q] === 1) { mask[q] = 2; stack.push(q); }
    }
    const W = x1 - x0 + 1, H = y1 - y0 + 1; if (W < 50 || H < 12 || W / H < 1.2 || W / H > 7.5 || W > w * 0.4) continue;
    const top = new Array(W).fill(h), bottom = new Array(W).fill(-1);
    for (const p of all) { const x = (p % w) - x0, y = Math.floor(p / w); if (y < top[x]) top[x] = y; if (y > bottom[x]) bottom[x] = y; }
    const tall = mid(top.map((t, x) => bottom[x] - t + 1)); if (tall < 10 || W / tall > 7.5 || W / tall < 1.2) continue;
    if (top.filter((t, x) => Math.abs(bottom[x] - t + 1 - tall) < tall * 0.3).length < W * 0.75) continue;       // the same height all along
    // lettering: going along it, light and dark take turns, whichever line you follow
    const lum = (x, y) => { const j = (y * w + x + x0) * 4; return Math.max(data[j], data[j + 1]); }, turns = [];
    for (const f of [0.35, 0.45, 0.55, 0.65]) {
      const v = top.map((t, x) => lum(x, Math.round(t + (bottom[x] - t) * f))), bright = [...v].sort((a, b) => a - b)[Math.floor(W * 0.8)]; let on = 1, n = 0;
      for (const q of v) { if (on && q < bright * 0.86) { on = 0; n++; } else if (!on && q > bright * 0.93) on = 1; }
      turns.push(n);
    }
    if (mid(turns) < 4 || mid(turns) > 26) continue;
    const px = all.map((p) => p * 4).sort((a, b) => data[b] + data[b + 1] - data[a] - data[a + 1]).slice(0, all.length >> 1);
    const colour = [0, 1, 2].map((c) => mid(px.map((j) => data[j + c]))); if (colour[0] < 150 || colour[2] > colour[1] * 0.68) continue;   // dull yellow is grass or stone
    out.push({ x0, top, bottom, colour });
  }
  return out;
}

// Every plate found: a row of characters h tall from x0 to x1, whose middle runs through (mx, my) with slope k. up, down, left
// and right say how far past the characters to cover, in character heights.
export function findPlates(image) {
  const g = grey(image), s = sums(g, image.width, image.height), all = [];
  for (const r of RADII) {
    if (r * 6 > Math.max(image.width, image.height)) continue;
    const { mask, list } = marks(g, s, image.width, image.height, r);
    for (const row of rows(list)) { const p = plate(image, mask, row); if (p) all.push(p); }
  }
  const line = (p, x) => p.my + p.k * (x - p.mx), out = [];
  for (const p of all.sort((a, b) => b.count - a.count || b.h - a.h)) {
    if (p.count < 4 && !p.boxed) {                                // three characters count in a plate-shaped box, or as the other line of a two-line plate
      const pal = all.find((o) => o !== p && o.count >= 4 && Math.max(o.h, p.h) < Math.min(o.h, p.h) * 1.35 && p.x1 > o.x0 && p.x0 < o.x1 && Math.abs(line(o, p.mx) - p.my) < o.h * 1.9);
      if (!pal) continue;
    }
    if (!out.some((o) => p.x0 >= o.x0 - o.h && p.x1 <= o.x1 + o.h && Math.abs(line(o, p.mx) - p.my) < o.h * 0.5)) out.push(p);
  }
  return [...out, ...yellowPlates(image)];
}

// Where a found plate is, as shares (0 to 1) of the picture, so the same spot can be checked on a copy of another size.
export function plateSpot(p, width, height) {
  if (p.top) return { x0: p.x0 / width, x1: (p.x0 + p.top.length) / width, y0: Math.min(...p.top) / height, y1: Math.max(...p.bottom) / height };
  const x0 = p.x0 - p.h * p.left, x1 = p.x1 + p.h * p.right, ends = [x0, x1].map((x) => p.my + p.k * (x - p.mx));
  return { x0: x0 / width, x1: x1 / width, y0: (Math.min(...ends) - p.h * p.up) / height, y1: (Math.max(...ends) + p.h * p.down) / height };
}
// An AI sometimes writes made-up letters on a plate we blanked, and those could be somebody's real number. Of the plates found
// in its picture, these are the ones on a spot we had covered. It may have moved things a little, so close by counts.
export function onSpots(found, spots, width, height) {
  return found.filter((p) => { const a = plateSpot(p, width, height), x = (a.x0 + a.x1) / 2, y = (a.y0 + a.y1) / 2; return spots.some((s) => { const w = (s.x1 - s.x0) * 0.6 + 0.015, h = (s.y1 - s.y0) * 0.6 + 0.02; return Math.abs(x - (s.x0 + s.x1) / 2) < w && Math.abs(y - (s.y0 + s.y1) / 2) < h; }); });
}

// In a browser: the search runs beside the page (a worker), so nothing freezes on a phone. It uses up im. If a worker cannot start, it runs here.
export async function searchPlates(im) {
  const { width, height } = im, copy = () => ({ data: im.data, width, height });
  if (typeof Worker === 'undefined') return findPlates(copy());
  return new Promise((done, fail) => {
    const w = new Worker(new URL('./plates.js', import.meta.url), { type: 'module' }), end = (f, v) => { clearTimeout(slow); w.terminate(); f(v); };
    const slow = setTimeout(() => end(fail, new Error('plate search took too long')), 20000);
    w.onmessage = (e) => end(done, e.data); w.onerror = () => { try { end(done, findPlates(copy())); } catch (e) { end(fail, e); } };
    w.postMessage(copy());
  });
}
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) onmessage = (e) => postMessage(findPlates(e.data));

// Blank one plate: the band the characters stand in is filled with the plate's own colour, following its slope.
// scale: the found plate was measured on a picture this many times bigger than image.
export function blankPlate(image, p, scale = 1) {
  const { data, width, height } = image, put = (x, y) => { const i = (y * width + x) * 4; for (const c of [0, 1, 2]) data[i + c] = p.colour[c]; };
  if (p.top) {
    for (let x = Math.max(0, Math.floor(p.x0 / scale)); x <= Math.min(width - 1, Math.ceil((p.x0 + p.top.length - 1) / scale)); x++) {
      const k = Math.min(p.top.length - 1, Math.max(0, Math.round(x * scale - p.x0)));
      for (let y = Math.max(0, Math.floor(p.top[k] / scale)); y <= Math.min(height - 1, Math.ceil(p.bottom[k] / scale)); y++) put(x, y);
    }
    return image;
  }
  const H = p.h / scale, x0 = Math.max(0, Math.floor(p.x0 / scale - H * p.left)), x1 = Math.min(width - 1, Math.ceil(p.x1 / scale + H * p.right));
  for (let x = x0; x <= x1; x++) {
    const m = (p.my + p.k * (x * scale - p.mx)) / scale;
    for (let y = Math.max(0, Math.floor(m - H * p.up)); y <= Math.min(height - 1, Math.ceil(m + H * p.down)); y++) put(x, y);
  }
  return image;
}
