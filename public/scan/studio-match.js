// Step 7 in the browser: the scan page keeps a small signature of each photo (outline and body colour, no pixels),
// and the studio opens the saved build on the engine and compares its snapshots with those signatures.
// The maths is in match.js; the photo outline comes from segment.js.
import { carMask } from './segment.js';
import { VIEWS, compareBuild, photoMask, signature, snapshotMask } from './match.js';

export const MATCH_KEY = 'moddiy:match';
export const BUILD_KEY = 'moddiy:build';
const SIZE = 512; // the photo is outlined at this long side; the grid is 48 x 32, so more would not help

const pixels = (src, w, h) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, w, h);
  return { canvas: c, image: g.getImageData(0, 0, w, h) };
};

// img: a decoded photo. carShare: the detector's car box as shares of the frame, or null. Returns a signature or null.
export async function photoSignature(img, carShare) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, k = SIZE / Math.max(W, H);
  const w = Math.round(W * k), h = Math.round(H * k);
  const { canvas } = pixels(img, w, h);
  const seg = await carMask(canvas);
  if (!seg) return null;
  // the mask can come back at another size than the canvas: measure colour at the mask's size
  const { image } = pixels(img, seg.width, seg.height);
  const hint = carShare ? { x0: carShare.x0 * seg.width, y0: carShare.y0 * seg.height, x1: carShare.x1 * seg.width, y1: carShare.y1 * seg.height } : null;
  return signature(image, photoMask(seg.classes, seg.width, seg.height, seg.carClass, hint));
}

// The scan page, just before it drops the photos. shots: data URLs by view; checks: per view { carShare }.
// Stored under the build id so a later build never meets an older scan's signatures.
export async function keepSignatures(buildId, shots, checks) {
  const out = {};
  for (const v of VIEWS) {
    if (!shots[v]) continue;
    try {
      const img = new Image(); img.src = shots[v]; await img.decode();
      out[v] = await photoSignature(img, checks[v]?.carShare || null);
    } catch (e) { console.warn('Match signature skipped for', v, e.message); }
  }
  const any = Object.values(out).some(Boolean);
  if (any) sessionStorage.setItem(MATCH_KEY, JSON.stringify({ id: buildId, photos: out }));
  return any;
}

// snapshot: (options) => PNG data URL (engine.snapshot). Returns { view: signature }.
export async function renderSignatures(snapshot) {
  const out = {};
  for (const v of VIEWS) {
    const img = new Image(); img.src = await snapshot({ view: v, width: 640, height: 400 }); await img.decode();
    const { image } = pixels(img, img.width, img.height);
    out[v] = signature(image, snapshotMask(image));
  }
  return out;
}

const read = (key) => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };

// The saved build: from this tab's hand-off, else from the account (GET /api/builds/<id>).
export async function fetchBuild(id, headers = {}) {
  const local = read(BUILD_KEY);
  if (local?.id === id && local.build) return local.build;
  const r = await fetch('/api/builds/' + encodeURIComponent(id), { headers });
  if (!r.ok) throw new Error(r.status === 404 ? 'That saved build was not found.' : 'Could not load your saved build.');
  const j = await r.json();
  return j.build || j;
}

// The studio hook. Shows the build on the car, then checks it against the photos.
//   id: the build id from ?build=. loaded: the car id on show, or null. load(carId): put that car on (the page keeps its
//   menus in step). apply(build): engine.applyBuild through the page. snapshot: engine.snapshot. say(text, poor): show a
//   line to the customer. headers: auth headers for the API.
// Returns { build, skipped, match } so the page (and tests) can see what happened.
export async function openBuild({ id, loaded, load, apply, snapshot, say = () => {}, headers = {} }) {
  const build = await fetchBuild(id, headers);
  if (!build?.car) { say('This build has no car picked, so it is shown on the demo car.', true); return { build, skipped: [], match: null }; }
  try { if (loaded !== build.car) await load(build.car); } catch (e) {
    if (!/there is no car/.test(e?.message || '')) throw e;
    say('We no longer have the 3D model this build was made on, so the demo car is shown. Your build is still saved.', true); return { build, skipped: [], match: null };
  }
  const skipped = apply(build) || [];
  const kept = read(MATCH_KEY);
  if (kept?.id !== id) return { build, skipped, match: null };
  const match = compareBuild(kept.photos, await renderSignatures(snapshot));
  if (match.checked && match.poor) say(match.reasons.join(' ') + ' Check the car and colour, or scan again.', true);
  else if (match.checked) say('This matches your photos.', false);
  return { build, skipped, match };
}
