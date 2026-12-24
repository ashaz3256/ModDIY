// Ride height from the side photo: the gap between the top of the tyre and the wheel-arch lip, measured as a share
// of the tyre's diameter, then turned into millimetres against that car's standard gap.
// The model gives a box round each tyre (and its own guess at the arch line). The edges are then found in the pixels,
// using lightness in a narrow strip over the wheel centre: the same paint reads very differently in light and shade,
// so matching the body colour is unreliable, but the arch lip is a clear step from the darker gap to the body above.
//  1. tyre top: snap the box top to a clear dark-to-light step within a few percent of it;
//  2. arch lip: walking up from the tyre top, the first strong step to a lighter row above, at its peak.
// If there is no clear step (a black car with a black arch liner), the model's arch line is used, with less confidence.
import { LINEAR, linearToLab } from './colour.mjs';

// Standard figures per car. Golf Mk6 on its usual 225/45 R17: tyre diameter 17 x 25.4 + 2 x 0.45 x 225 = 634 mm.
// stockGapMm (tyre top to arch lip on a standard car) is an estimate until the test sets calibrate it: see STATUS.md.
// BMW M5 F90 front 275/35 R20: 508 + 192.5 = 701 mm. BMW M140i (F20) front 225/40 R18: 457 + 180 = 637 mm.
// The BMW gaps are estimates from typical standard ride heights (M cars sit lower) until test sets calibrate them.
export const CAR_SPECS = {
  'vw-golf-mk6': { tyreDiameterMm: 634, stockGapMm: 60 },
  'bmw-m5-f90': { tyreDiameterMm: 701, stockGapMm: 40 },
  'bmw-1-series-f20': { tyreDiameterMm: 637, stockGapMm: 50 },
  // Ford Fiesta Mk7 (2008-17) on 195/45 R16: 406 + 176 = 582 mm. Gap is an estimate like the others.
  'ford-fiesta-mk7': { tyreDiameterMm: 582, stockGapMm: 55 },
  // Audi A3 Saloon (8Y, 2020-) on 225/40 R18: 457 + 180 = 637 mm
  'audi-a3-8y': { tyreDiameterMm: 637, stockGapMm: 55 },
  // Honda Civic Type R (EK9, 1997-2000) on 195/55 R15: 381 + 215 = 596 mm
  'honda-civic-ek9': { tyreDiameterMm: 596, stockGapMm: 60 },
};
export const RIDE_LIMITS = { minMm: -150, maxMm: 80, stripShare: 0.08, searchShare: 0.3, snapShare: 0.04, tyreStep: 25, archStep: 8, agreeMm: 20 };

// Median lightness (CIE L) of each row in a strip over the tyre centre, from row y0 to y1 inclusive.
function rowLightness(image, tyre, y0, y1) {
  const { data, width, height } = image;
  const cx = tyre.x + tyre.width / 2, half = Math.max(1, Math.round(tyre.width * RIDE_LIMITS.stripShare));
  const x0 = Math.max(0, Math.round(cx - half)), x1 = Math.min(width - 1, Math.round(cx + half));
  const rows = new Map();
  for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y++) {
    const ls = [];
    for (let x = x0; x <= x1; x++) {
      const i = (y * width + x) * 4;
      ls.push(linearToLab([LINEAR[data[i]], LINEAR[data[i + 1]], LINEAR[data[i + 2]]])[0]);
    }
    ls.sort((a, b) => a - b);
    rows.set(y, ls[ls.length >> 1]);
  }
  return rows;
}
const mean = (rows, a, b) => {
  let s = 0, n = 0;
  for (let y = a; y <= b; y++) if (rows.has(y)) { s += rows.get(y); n++; }
  return n ? s / n : NaN;
};
// lighter above than below, averaged over up to three rows each side; the rows below stop above the tyre (limit), so
// the tyre's own top edge is never taken for the arch
const step = (rows, y, limit) => (y + 1 > limit - 1 ? NaN : mean(rows, y - 3, y - 1) - mean(rows, y + 1, Math.min(y + 3, limit - 1)));

// Top row of the tyre: the model's box top, moved up to a clear dark-to-light step if one is within snapShare above
// it (a box drawn slightly inside the tyre). It never moves down: a box top in the gap is safer than one in the tyre.
export function findTyreTop(image, tyre) {
  const top = Math.round(tyre.y), d = Math.max(2, Math.round(tyre.height * RIDE_LIMITS.snapShare));
  const rows = rowLightness(image, tyre, top - d - 4, top + 4);
  let best = top, bestStep = RIDE_LIMITS.tyreStep;
  for (let y = top - d; y <= top; y++) {
    const s = mean(rows, y - 2, y - 1) - mean(rows, y, y + 1); // rows above the tyre are lighter than the tyre itself
    if (s > bestStep) [best, bestStep] = [y, s];
  }
  return best;
}

// First row above the gap that belongs to the body (the arch lip's lower edge), or null if there is no clear step.
export function findArch(image, tyre, tyreTop = Math.round(tyre.y)) {
  const stop = Math.max(0, Math.round(tyreTop - tyre.height * RIDE_LIMITS.searchShare));
  const rows = rowLightness(image, tyre, stop - 4, tyreTop + 4);
  for (let y = tyreTop - 2; y >= stop; y--) {
    if (!(step(rows, y, tyreTop) >= RIDE_LIMITS.archStep)) continue;
    // climb to the peak of this step so a soft edge is placed at its middle
    let peak = y;
    while (peak - 1 >= stop && step(rows, peak - 1, tyreTop) > step(rows, peak, tyreTop)) peak--;
    return peak;
  }
  return null;
}

// wheels: [{ position, tyreBox: {x0,y0,x1,y1} 0..1, archTopY: 0..1 }] from the model.
// Returns { mm, confidence, measurements } with mm rounded to 5, or mm null when nothing could be measured.
export function rideOffset({ image, wheels, carId }) {
  const spec = CAR_SPECS[carId];
  if (!spec || !image || !wheels?.length) return { mm: null, confidence: 0, measurements: [] };
  const { width, height } = image;
  const measurements = [];
  for (const w of wheels) {
    const b = w.tyreBox;
    if (!b) continue;
    const tyre = { x: Math.min(b.x0, b.x1) * width, y: Math.min(b.y0, b.y1) * height, width: Math.abs(b.x1 - b.x0) * width, height: Math.abs(b.y1 - b.y0) * height };
    if (tyre.height < 12 || tyre.width < 12) continue;
    // a snapped top must leave a clear arch edge above it; if not, the step it snapped to was the arch itself
    // (a lowered car's small gap), so go back to the box top
    let tyreTop = findTyreTop(image, tyre);
    let archY = findArch(image, tyre, tyreTop), method = 'pixels';
    if (archY === null && tyreTop !== Math.round(tyre.y)) {
      tyreTop = Math.round(tyre.y);
      archY = findArch(image, tyre, tyreTop);
    }
    if (archY === null && Number.isFinite(w.archTopY)) { archY = w.archTopY * height; method = 'model'; }
    if (archY === null) continue;
    // the tyre's height is measured from the snapped top to the box bottom
    const tyreHeight = tyre.y + tyre.height - tyreTop;
    const ratio = Math.max(0, tyreTop - archY) / tyreHeight;
    measurements.push({ position: w.position, method, ratio: +ratio.toFixed(4), mm: ratio * spec.tyreDiameterMm - spec.stockGapMm });
  }
  if (!measurements.length) return { mm: null, confidence: 0, measurements };
  const avg = measurements.reduce((n, m) => n + m.mm, 0) / measurements.length;
  const mm = Math.max(RIDE_LIMITS.minMm, Math.min(RIDE_LIMITS.maxMm, Math.round(avg / 5) * 5));
  const pixels = measurements.filter((m) => m.method === 'pixels').length;
  const agree = measurements.length < 2 || Math.abs(measurements[0].mm - measurements[1].mm) <= RIDE_LIMITS.agreeMm;
  let confidence = pixels >= 2 && agree ? 0.75 : pixels >= 1 ? 0.55 : 0.35;
  if (!agree) confidence -= 0.15;
  return { mm: mm === 0 ? 0 : mm, confidence: +confidence.toFixed(2), measurements };
}
