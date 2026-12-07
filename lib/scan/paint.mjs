// Body colour from photo pixels. The model only says WHERE the plain body panels and neutral references are
// (boxes, 0..1 of the photo); the colour itself is measured here and never taken from the model's guess.
//
// Per photo:
//  1. sample pixels inside the body-panel boxes;
//  2. white balance: von Kries gains in linear RGB that make the neutral references (white plate, grey tarmac) grey,
//     capped so a wrong box cannot swing the colour far;
//  3. lighting: if a white reference was found, scale exposure so it reads as a known white (plates are about 0.8
//     reflectance), also capped;
//  4. drop clipped highlights and deep shadows, find the main colour cluster in Lab (reflections of sky and buildings
//     are a minority), and take its median.
// Across photos: median in Lab, and confidence from how well the photos agree and how many pixels were used.
import { LINEAR, deltaE2000, labToSrgb, linearToLab, median, toHex } from './colour.mjs';

export const PAINT_LIMITS = {
  maxSamplesPerPhoto: 40000,
  minGain: 0.75,
  maxGain: 1.33,
  whiteTargetY: 0.8, // linear luminance a white reference should read
  minExposure: 0.6,
  maxExposure: 1.8,
  clusterDeltaE: 10,
};

const clampBox = (b, w, h) => {
  const x0 = Math.max(0, Math.min(w, Math.floor(Math.min(b.x0, b.x1) * w)));
  const x1 = Math.max(0, Math.min(w, Math.ceil(Math.max(b.x0, b.x1) * w)));
  const y0 = Math.max(0, Math.min(h, Math.floor(Math.min(b.y0, b.y1) * h)));
  const y1 = Math.max(0, Math.min(h, Math.ceil(Math.max(b.y0, b.y1) * h)));
  return { x0, x1, y0, y1, area: (x1 - x0) * (y1 - y0) };
};

// Linear RGB samples from boxes, evenly strided so the total stays under max.
export function samplePixels(image, boxes, max = PAINT_LIMITS.maxSamplesPerPhoto) {
  const { data, width, height } = image;
  const rects = boxes.map((b) => clampBox(b, width, height)).filter((r) => r.area > 0);
  const total = rects.reduce((n, r) => n + r.area, 0);
  const step = Math.max(1, Math.ceil(Math.sqrt(total / max)));
  const out = [];
  for (const r of rects)
    for (let y = r.y0; y < r.y1; y += step)
      for (let x = r.x0; x < r.x1; x += step) {
        const i = (y * width + x) * 4;
        out.push([LINEAR[data[i]], LINEAR[data[i + 1]], LINEAR[data[i + 2]]]);
      }
  return out;
}

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// Per-channel median of the middle of the luminance range (drops clipped and black pixels inside a reference box).
function robustMean(pixels) {
  const usable = pixels.filter((p) => Math.max(...p) < 0.98 && luminance(p) > 0.003);
  if (usable.length < 20) return null;
  return [0, 1, 2].map((c) => median(usable.map((p) => p[c])));
}

// refs: [{ kind: 'white' | 'grey', pixels }]. Returns { gains, exposure, refs: n }.
export function whiteBalance(refs) {
  let wsum = 0;
  const acc = [0, 0, 0];
  let whiteY = null;
  for (const ref of refs) {
    const m = robustMean(ref.pixels);
    if (!m) continue;
    const y = luminance(m);
    if (y <= 0.01) continue;
    // chromaticity only: gains that map this reference to grey of the same luminance
    const w = ref.kind === 'white' ? 2 : 1;
    for (let c = 0; c < 3; c++) acc[c] += (w * y) / m[c];
    wsum += w;
    if (ref.kind === 'white') whiteY = whiteY === null ? y : Math.max(whiteY, y);
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  let gains = [1, 1, 1];
  // residual: how much correction was needed beyond the limits (log ratio), i.e. light too odd to correct fully
  let residual = 0;
  if (wsum) {
    gains = acc.map((v) => v / wsum);
    // keep overall luminance: normalise so the gains average to 1 in luminance terms
    const k = luminance(gains);
    const wanted = gains.map((g) => g / k);
    gains = wanted.map((g) => clamp(g, PAINT_LIMITS.minGain, PAINT_LIMITS.maxGain));
    residual = Math.max(...wanted.map((g, c) => Math.abs(Math.log(g / gains[c]))));
  }
  const wantedExposure = whiteY ? PAINT_LIMITS.whiteTargetY / whiteY : 1;
  const exposure = clamp(wantedExposure, PAINT_LIMITS.minExposure, PAINT_LIMITS.maxExposure);
  residual = Math.max(residual, Math.abs(Math.log(wantedExposure / exposure)));
  return { gains, exposure, refs: wsum ? refs.length : 0, residual: +residual.toFixed(3) };
}

// Main colour cluster: coarse Lab histogram, take the fullest bin, then the median of pixels near it.
export function dominantLab(labs) {
  const kept = labs.filter(([L]) => L > 4 && L < 97);
  if (!kept.length) return null;
  const key = ([L, a, b]) => Math.round(L / 6) + ',' + Math.round(a / 5) + ',' + Math.round(b / 5);
  const bins = new Map();
  for (const lab of kept) {
    const k = key(lab);
    bins.set(k, (bins.get(k) || 0) + 1);
  }
  let best = null, n = -1;
  for (const [k, c] of bins) if (c > n) [best, n] = [k, c];
  const [bl, ba, bb] = best.split(',').map(Number);
  const centre = [bl * 6, ba * 5, bb * 5];
  const near = kept.filter((lab) => deltaE2000(lab, centre) < PAINT_LIMITS.clusterDeltaE);
  const pick = near.length >= 10 ? near : kept;
  return { lab: [0, 1, 2].map((c) => median(pick.map((p) => p[c]))), share: pick.length / kept.length, count: pick.length };
}

// One photo. body: boxes; neutral: [{ kind, box }]. Returns null when no usable body pixels.
export function paintFromPhoto(image, body, neutral = []) {
  const pixels = samplePixels(image, body);
  if (pixels.length < 50) return null;
  const wb = whiteBalance(neutral.map((n) => ({ kind: n.kind, pixels: samplePixels(image, [n.box], 8000) })));
  const raw = dominantLab(pixels.map(linearToLab));
  const corrected = dominantLab(pixels.map((p) => linearToLab(p.map((v, c) => Math.min(1, v * wb.gains[c] * wb.exposure)))));
  if (!corrected) return null;
  return { lab: corrected.lab, rawLab: raw?.lab, share: corrected.share, count: corrected.count, whiteBalance: wb };
}

// photos: [{ image, body, neutral }]. Returns { hex, lab, confidence, photos: [...] } or null.
export function estimatePaint(photos) {
  const per = photos.map((p) => p.image && p.body?.length ? paintFromPhoto(p.image, p.body, p.neutral) : null);
  let used = per.filter(Boolean);
  if (!used.length) return { hex: null, lab: null, confidence: 0, photos: per };
  const mid = (list) => [0, 1, 2].map((c) => median(list.map((p) => p.lab[c])));
  let lab = mid(used);
  // With three or more photos, one may be off (a panel in a reflection or deep shade): drop it if the others agree.
  let outliers = 0;
  if (used.length >= 3) {
    const d = used.map((p) => deltaE2000(p.lab, lab));
    const worst = d.indexOf(Math.max(...d));
    const rest = d.filter((_, i) => i !== worst);
    if (d[worst] > 8 && d[worst] > 2.5 * Math.max(...rest)) {
      used[worst].outlier = true;
      used = used.filter((_, i) => i !== worst);
      lab = mid(used);
      outliers = 1;
    }
  }
  const spread = used.length > 1 ? Math.max(...used.map((p) => deltaE2000(p.lab, lab))) + 2 * outliers : 6;
  const agreement = Math.max(0, 1 - spread / 15);
  const pixels = Math.min(1, used.reduce((n, p) => n + p.count, 0) / 3000);
  const balanced = used.some((p) => p.whiteBalance.refs) ? 1 : 0.8;
  // light the correction could not fully undo (street lighting at night, deep dusk) makes the colour a guess
  const residual = median(used.map((p) => p.whiteBalance.residual || 0));
  const light = Math.max(0.25, 1 - 1.5 * residual);
  const cluster = median(used.map((p) => p.share));
  const confidence = +(Math.min(0.95, agreement * pixels * balanced * light * (0.6 + 0.4 * Math.min(1, cluster / 0.5)) + (used.length >= 2 ? 0.05 : 0))).toFixed(2);
  return { hex: toHex(labToSrgb(lab)), lab: lab.map((v) => +v.toFixed(2)), confidence, outliers, photos: per };
}
