// Photos for build diaries (docs/DIARY.md). A diary photo is the owner's own photo of their car, so it can show the
// number plate, people and where they live. Before a photo leaves the device:
//  - it is re-drawn on a canvas at most MAX_SIDE pixels long, which drops its EXIF data (GPS location, phone model);
//  - people the in-browser detector finds are pixelated (public/scan/detect.js, the same one the scan uses);
//  - every box the owner draws over a plate is filled with the plate's own colour, then pixelated, so no character
//    is left (public/scan/privacy.js);
//  - the page only lets it upload once the owner has covered a plate or said there is no readable plate in it.
import { fillPlate, grow, pixelate, toRect } from './scan/privacy.js';

export const MAX_SIDE = 1280;
export const MAX_CHARS = 400000;   // the server's limit (lib/diary.mjs MAX_PHOTO_CHARS)

// Size to draw a photo at: the long side at most max, never enlarged.
export function fitSize(width, height, max = MAX_SIDE) {
  const s = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * s)), height: Math.max(1, Math.round(height * s)) };
}

// Normalise a drag between two points into a pixel box inside the image; null when it is too small to be a plate.
export function dragBox(a, b, width, height, min = 6) {
  const x0 = Math.max(0, Math.min(a.x, b.x)), y0 = Math.max(0, Math.min(a.y, b.y));
  const x1 = Math.min(width, Math.max(a.x, b.x)), y1 = Math.min(height, Math.max(a.y, b.y));
  return x1 - x0 >= min && y1 - y0 >= min ? { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) } : null;
}

// Cover one plate box on RGBA image data, in place: fill it with its background colour, then pixelate a slightly
// larger box so the edges of the characters are gone too.
export function coverPlate(image, box) {
  const r = toRect(box, image.width, image.height);
  if (!r.width || !r.height) return image;
  fillPlate(image, grow(r, 0.06, image.width, image.height));
  pixelate(image, grow(r, 0.15, image.width, image.height), 6);
  return image;
}

// Pixelate people (boxes in image pixels), in place.
export function hidePeople(image, boxes) {
  for (const b of boxes || []) pixelate(image, grow(toRect(b, image.width, image.height), 0.1, image.width, image.height));
  return image;
}

// ---------- browser only ----------

// file: a File from <input type=file>. Returns a canvas with the photo, upright (browsers apply EXIF orientation
// when they decode with imageOrientation 'from-image'), at most MAX_SIDE long. No metadata survives the canvas.
export async function loadPhoto(file) {
  if (!/^image\//.test(file?.type || '')) throw new Error('Choose a photo (JPEG, PNG or HEIC from your phone).');
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    bmp = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This photo could not be opened. Try a JPEG.')); i.src = URL.createObjectURL(file); });
  }
  const { width, height } = fitSize(bmp.width, bmp.height);
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  c.getContext('2d').drawImage(bmp, 0, 0, width, height);
  bmp.close?.();
  return c;
}

// Pixelate the people the detector finds. Returns how many it hid, or null if the detector was not available.
export async function blurPeople(canvas, waitMs = 5000) {
  try {
    const { findObjects } = await import('./scan/detect.js');
    const { people } = await findObjects(canvas, waitMs);
    if (!people) return null;
    if (people.length) {
      const g = canvas.getContext('2d'), im = g.getImageData(0, 0, canvas.width, canvas.height);
      hidePeople(im, people); g.putImageData(im, 0, 0);
    }
    return people.length;
  } catch { return null; }
}

// A JPEG data URL under the server's limit: lowers the quality, then the size, until it fits.
export function toJpeg(canvas, most = MAX_CHARS) {
  let c = canvas;
  for (let round = 0; round < 6; round++) {
    for (const q of [0.82, 0.72, 0.6]) {
      const url = c.toDataURL('image/jpeg', q);
      if (url.length <= most) return url;
    }
    const s = fitSize(c.width, c.height, Math.round(Math.max(c.width, c.height) * 0.8));
    const next = document.createElement('canvas'); next.width = s.width; next.height = s.height;
    next.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
    c = next;
  }
  throw new Error('This photo could not be made small enough. Try another one.');
}
