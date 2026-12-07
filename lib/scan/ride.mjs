// Ride height from the side photo: the gap between the top of the tyre and the wheel-arch lip, measured as a share
// of the tyre's diameter, then turned into millimetres against that car's standard gap.
// The model gives a box round each tyre (and its own guess at the arch line). The arch is then found in the pixels:
// from the top of the tyre, walk up a narrow strip over the wheel centre until the pixels turn body coloured.
import { LINEAR, deltaE2000, linearToLab } from './colour.mjs';

// Standard figures per car. Golf Mk6 on its usual 225/45 R17: tyre diameter 17 x 25.4 + 2 x 0.45 x 225 = 634 mm.
// stockGapMm (tyre top to arch lip on a standard car) is an estimate until the test sets calibrate it: see STATUS.md.
export const CAR_SPECS = {
  'vw-golf-mk6': { tyreDiameterMm: 634, stockGapMm: 60 },
};
export const RIDE_LIMITS = { minMm: -150, maxMm: 80, stripShare: 0.08, bodyDeltaE: 14, bodyShare: 0.5, searchShare: 0.6, agreeMm: 20 };

// image RGBA; tyre: box in pixels { x, y, width, height }; bodyLab: paint as it appears in this photo (uncorrected).
// Returns the arch lip row in pixels, or null.
export function findArch(image, tyre, bodyLab) {
  const { data, width, height } = image;
  const cx = tyre.x + tyre.width / 2, half = Math.max(1, Math.round(tyre.width * RIDE_LIMITS.stripShare));
  const x0 = Math.max(0, Math.round(cx - half)), x1 = Math.min(width - 1, Math.round(cx + half));
  const top = Math.round(tyre.y), stop = Math.max(0, Math.round(tyre.y - tyre.height * RIDE_LIMITS.searchShare));
  for (let y = Math.min(height - 1, top); y >= stop; y--) {
    let body = 0, n = 0;
    for (let x = x0; x <= x1; x++) {
      const i = (y * width + x) * 4;
      const lab = linearToLab([LINEAR[data[i]], LINEAR[data[i + 1]], LINEAR[data[i + 2]]]);
      if (deltaE2000(lab, bodyLab) < RIDE_LIMITS.bodyDeltaE) body++;
      n++;
    }
    if (body / n >= RIDE_LIMITS.bodyShare) return y;
  }
  return null;
}

// wheels: [{ position, tyreBox: {x0,y0,x1,y1} 0..1, archTopY: 0..1 }] from the model.
// Returns { mm, confidence, measurements } with mm rounded to 5, or mm null when nothing could be measured.
export function rideOffset({ image, wheels, bodyLab, carId }) {
  const spec = CAR_SPECS[carId];
  if (!spec || !image || !wheels?.length) return { mm: null, confidence: 0, measurements: [] };
  const { width, height } = image;
  const measurements = [];
  for (const w of wheels) {
    const b = w.tyreBox;
    if (!b) continue;
    const tyre = { x: Math.min(b.x0, b.x1) * width, y: Math.min(b.y0, b.y1) * height, width: Math.abs(b.x1 - b.x0) * width, height: Math.abs(b.y1 - b.y0) * height };
    if (tyre.height < 12 || tyre.width < 12) continue;
    // findArch gives the lowest body-coloured row; the gap starts on the row below it
    const lip = bodyLab ? findArch(image, tyre, bodyLab) : null;
    let archY = lip === null ? null : lip + 1, method = 'pixels';
    if (archY === null && Number.isFinite(w.archTopY)) { archY = w.archTopY * height; method = 'model'; }
    if (archY === null) continue;
    const ratio = Math.max(0, tyre.y - archY) / tyre.height;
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
