// In-browser photo checks for the guided scan. Pure functions with no DOM, so they run in Node tests too.
// Input pixels are RGBA (ImageData shape) already scaled so the long side is ANALYSIS_SIZE.
// The car box comes from the object detector (public/scan/detect.js); pass undefined when the detector is not
// available, which skips the framing checks rather than blocking the user.

export const ANALYSIS_SIZE = 512;

// Calibrated on test/fixtures/golf/golf-*.jpg scaled to 512 px: sharp photos score 150 to 165, a Gaussian blur of sigma 1
// at 1024 px about 100, sigma 2 about 54, sigma 3 about 33. See docs/STATUS.md (step 2) and test/photo-check.test.mjs.
export const LIMITS = {
  minSharpness: 70,
  minMean: 50, // mean luminance 0..255
  darkLevel: 30,
  maxDarkShare: 0.55, // share of pixels darker than darkLevel
  maxMean: 228,
  edgeMargin: 0.01, // car box closer than this to an edge, as a share of the frame, counts as cropped
  minCarWidth: 0.4, // share of frame width
  minCarArea: 0.15, // share of frame area
  minCarScore: 0.35,
  // car box width / height. Demo Golf: three-quarter shots 1.04 and 1.17, side shots 1.72 and 2.2 (backlog 11).
  minSideAspect: 1.45, // narrower than this, a side shot was taken from the corner
  maxCornerAspect: 2.4, // wider than this, a three-quarter shot was taken from the side
  minCarMean: 40, // mean luminance inside the car box: below this the car is in deep shadow or against the sun
};

export const SHOTS = ['front34', 'side', 'rear34', 'wheel'];
const WHOLE_CAR = new Set(['front34', 'side', 'rear34']);

export const MESSAGES = {
  blurry: 'This photo is blurry. Hold the phone still, tap to focus on the car, and take it again.',
  dark: 'This photo is too dark. Move to better light or take it in daylight.',
  bright: 'This photo is washed out by bright light. Stand so the sun is behind you, not behind the car.',
  noCar: "We can't find a car in this photo. Fit the whole car inside the outline.",
  cropped: 'Part of the car is cut off. Step back until the whole car fits inside the outline.',
  small: 'The car is too small in this photo. Move closer so it fills the outline.',
  angleSide: 'This looks like a corner view. Stand level with the middle of the car, side on.',
  angleCorner: 'This looks like a side view. Walk round to the corner so the front (or back) and side both show.',
  carDark: 'The car is in deep shadow or against the light. Move so the light falls on the car.',
};

// Rec. 601 luma, the same weights browsers use for greyscale.
export function grayFromRGBA(data, width, height) {
  const out = new Float32Array(width * height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
  return out;
}

export function exposure(gray) {
  let sum = 0, dark = 0, bright = 0;
  for (const v of gray) {
    sum += v;
    if (v < LIMITS.darkLevel) dark++;
    if (v > 250) bright++;
  }
  return { mean: sum / gray.length, darkShare: dark / gray.length, brightShare: bright / gray.length };
}

// Value at a share of the way through the sorted pixels, from a 256-bin histogram.
function percentile(gray, share) {
  const hist = new Uint32Array(256);
  for (const v of gray) hist[Math.max(0, Math.min(255, Math.round(v)))]++;
  const target = share * gray.length;
  let acc = 0;
  for (let i = 0; i < 256; i++) if ((acc += hist[i]) >= target) return i;
  return 255;
}

// Mean of the strongest 2% of Laplacian responses after stretching contrast to the 1st..99th percentile.
// Strong edges stay strong in a sharp photo whatever the background, so flat sky or tarmac does not drag it down
// the way a plain Laplacian variance does, and the stretch keeps a dim but sharp photo from reading as blurry.
export function sharpness(gray, width, height) {
  const lo = percentile(gray, 0.01), hi = percentile(gray, 0.99);
  const k = 255 / Math.max(32, hi - lo);
  const hist = new Uint32Array(1024);
  let n = 0;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const l = Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width]) * k;
      hist[Math.min(1023, Math.round(l))]++;
      n++;
    }
  let want = Math.max(1, Math.floor(n * 0.02)), sum = 0, took = 0;
  for (let b = 1023; b >= 0 && took < want; b--) {
    const t = Math.min(hist[b], want - took);
    sum += t * b;
    took += t;
  }
  return sum / took;
}

// box: { x, y, width, height } in the same pixels as width/height, or null when no car was found.
export function framing(box, width, height) {
  if (!box) return ['noCar'];
  const m = LIMITS.edgeMargin;
  const reasons = [];
  if (box.x <= m * width || box.y <= m * height || box.x + box.width >= (1 - m) * width || box.y + box.height >= (1 - m) * height)
    reasons.push('cropped');
  if (box.width < LIMITS.minCarWidth * width || box.width * box.height < LIMITS.minCarArea * width * height) reasons.push('small');
  return reasons;
}

// Shot angle from the car box shape. Only whole-car shots with a box.
export function angle(box, shot) {
  if (!box || !box.height) return [];
  const aspect = box.width / box.height;
  if (shot === 'side' && aspect < LIMITS.minSideAspect) return ['angleSide'];
  if ((shot === 'front34' || shot === 'rear34') && aspect > LIMITS.maxCornerAspect) return ['angleCorner'];
  return [];
}

// Mean luminance inside the car box (the photo can be bright overall with the car itself black against the sun).
export function carMean(gray, width, height, box) {
  const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(width, Math.ceil(box.x + box.width)), y1 = Math.min(height, Math.ceil(box.y + box.height));
  let sum = 0, n = 0;
  for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { sum += gray[y * width + x]; n++; }
  return n ? sum / n : null;
}

// Largest car-like detection above the score limit, as a plain box, or null.
export function pickCar(detections) {
  let best = null;
  for (const d of detections || []) {
    const c = (d.categories || []).find((c) => /^(car|truck)$/.test(c.categoryName) && c.score >= LIMITS.minCarScore);
    const b = d.boundingBox;
    if (!c || !b) continue;
    if (!best || b.width * b.height > best.width * best.height) best = { x: b.originX, y: b.originY, width: b.width, height: b.height, score: c.score };
  }
  return best;
}

// People to pixelate before a photo is kept or uploaded (faces of bystanders are never needed), as plain boxes.
export const PERSON_SCORE = 0.3;
export function pickPeople(detections) {
  return (detections || [])
    .filter((d) => d.boundingBox && (d.categories || []).some((c) => c.categoryName === 'person' && c.score >= PERSON_SCORE))
    .map(({ boundingBox: b }) => ({ x: b.originX, y: b.originY, width: b.width, height: b.height }));
}

// image: { data, width, height } RGBA. shot: one of SHOTS. box: car box, null (none found) or undefined (not checked).
// Returns { ok, reasons: [{ code, message }], metrics }. The first reason is the one to show.
export function checkPhoto(image, shot, box) {
  if (!SHOTS.includes(shot)) throw new Error('Unknown shot: ' + shot);
  const gray = grayFromRGBA(image.data, image.width, image.height);
  const ex = exposure(gray);
  const sharp = sharpness(gray, image.width, image.height);
  const codes = [];
  if (ex.mean < LIMITS.minMean || ex.darkShare > LIMITS.maxDarkShare) codes.push('dark');
  else if (ex.mean > LIMITS.maxMean) codes.push('bright');
  if (sharp < LIMITS.minSharpness) codes.push('blurry');
  const framingChecked = WHOLE_CAR.has(shot) && box !== undefined;
  let inCar = null;
  if (framingChecked) {
    const f = framing(box, image.width, image.height);
    codes.push(...f);
    // angle and light on the car only make sense once the car is found and in frame
    if (!f.includes('noCar')) {
      codes.push(...angle(box, shot));
      inCar = carMean(gray, image.width, image.height, box);
      if (!codes.includes('dark') && inCar !== null && inCar < LIMITS.minCarMean) codes.push('carDark');
    }
  }
  return {
    ok: codes.length === 0,
    reasons: codes.map((code) => ({ code, message: MESSAGES[code] })),
    metrics: { mean: Math.round(ex.mean), darkShare: +ex.darkShare.toFixed(3), sharpness: +sharp.toFixed(1), framingChecked, box: box || null, carMean: inCar === null ? null : Math.round(inCar), aspect: box?.height ? +(box.width / box.height).toFixed(2) : null },
  };
}

// Size to scale a photo to before checking: long side ANALYSIS_SIZE, never upscaled.
export function analysisSize(width, height) {
  const k = Math.min(1, ANALYSIS_SIZE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}
