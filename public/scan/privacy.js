// Privacy helpers for scan photos. Pure functions on RGBA image data ({ data, width, height }), changed in place, so
// they run in the browser and in Node tests.
//  - people (and so faces) are pixelated before a photo is kept or uploaded: they are never needed;
//  - number plates are filled with their own background colour in anything the app keeps, which removes the
//    characters (the plate's colour stays, so a kept copy still looks natural);
//  - a kept copy is cropped to the car, dropping the street and buildings around it;
//  - a kept copy whose plates were not found is coarsened all over (coarsen), so a missed plate cannot be read.

// Normalised box {x0,y0,x1,y1} (0..1) or pixel box {x,y,width,height} -> clamped integer rect.
export function toRect(box, width, height) {
  const r = 'x0' in box
    ? { x: Math.min(box.x0, box.x1) * width, y: Math.min(box.y0, box.y1) * height, w: Math.abs(box.x1 - box.x0) * width, h: Math.abs(box.y1 - box.y0) * height }
    : { x: box.x, y: box.y, w: box.width, h: box.height };
  const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(width, Math.ceil(r.x + r.w)), y1 = Math.min(height, Math.ceil(r.y + r.h));
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}

// Grow a rect by a share of its size on every side, clamped to the image.
export function grow(rect, share, width, height) {
  const dx = rect.width * share, dy = rect.height * share;
  return toRect({ x: rect.x - dx, y: rect.y - dy, width: rect.width + 2 * dx, height: rect.height + 2 * dy }, width, height);
}

// Replace each block inside the rect with its average colour. Blocks are at least 1/8 of the shorter side of the rect,
// so a face is unrecognisable at any size.
export function pixelate(image, rect, minBlock = 8, fixedBlock = 0) {
  const { data, width } = image;
  const block = fixedBlock || Math.max(minBlock, Math.ceil(Math.min(rect.width, rect.height) / 8));
  for (let by = rect.y; by < rect.y + rect.height; by += block)
    for (let bx = rect.x; bx < rect.x + rect.width; bx += block) {
      const ex = Math.min(bx + block, rect.x + rect.width), ey = Math.min(by + block, rect.y + rect.height);
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++) { const i = (y * width + x) * 4; r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
      if (!n) continue;
      for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++) { const i = (y * width + x) * 4; data[i] = r / n; data[i + 1] = g / n; data[i + 2] = b / n; }
    }
  return image;
}

// Fill a plate with its background colour: the median colour of the brighter half of its pixels (plates are light
// with dark characters), so every character is gone.
export function fillPlate(image, rect) {
  const { data, width } = image;
  const px = [];
  for (let y = rect.y; y < rect.y + rect.height; y++) for (let x = rect.x; x < rect.x + rect.width; x++) px.push((y * width + x) * 4);
  if (!px.length) return image;
  const luma = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  px.sort((a, b) => luma(a) - luma(b));
  const light = px.slice(px.length >> 1);
  const med = (c) => { const v = light.map((i) => data[i + c]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const fill = [med(0), med(1), med(2)];
  for (const i of px) { data[i] = fill[0]; data[i + 1] = fill[1]; data[i + 2] = fill[2]; }
  return image;
}

// A kept copy whose plates are not known (the quick preview has no scan to find them, or the scan found none): the
// whole copy is pixelated into blocks of 1/columns of its width. A plate is at most about a sixth of a whole car's
// width, so at 40 columns it is under 7 blocks wide for 7 characters and spaces: no character survives. The car's
// shape and colour do, which is all the studio's small reference picture needs.
export const UNKNOWN_PLATE_COLUMNS = 40;
export function coarsen(image, columns = UNKNOWN_PLATE_COLUMNS) {
  return pixelate(image, { x: 0, y: 0, width: image.width, height: image.height }, 1, Math.max(1, Math.ceil(image.width / columns)));
}

// Rect to crop a kept copy to: the car box grown by 6%, or the whole image if there is no box.
export function carCrop(carBox, width, height) {
  return carBox ? grow(toRect(carBox, width, height), 0.06, width, height) : { x: 0, y: 0, width, height };
}
