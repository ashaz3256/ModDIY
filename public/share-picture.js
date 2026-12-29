// "Share" on the photo page (/garage, docs/PHOTO_PREVIEW.md): one 1080 x 1920 picture, before and after, with the car, the mods and
// our address. It is drawn on the visitor's own device and goes only where they send it. Loaded when somebody has a picture to
// share, not with the page. The link that goes with it opens /garage with the same mods. It never carries the photo.
import { LOOK, blankPlate, searchPlates } from './plates.js';

export const W = 1080, H = 1920, SITE = 'moddiy.co.uk';
const INK = '#15191e', PAPER = '#fff', SOFT = '#c3ccd5', ACCENT = '#ffd21f', FACE = 'Barlow, system-ui, sans-serif', EDGE = 56, GAP = 10;

// ---------- the parts that need no browser ----------

// the same mods, and a tag so /stats can count who came from a shared picture. Not the car's name: whoever opens it has their own
export function shareLink(keys, origin = 'https://' + SITE) {
  return `${origin}/garage?${new URLSearchParams({ mods: keys.join(','), ref: 'share' })}`;
}
// A name typed for the car, unless it has a number plate, an address or a phone number in it: this picture is made to be posted
export function carWords(typed) {
  const t = String(typed || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return /\b[A-Z]{2}\s?[0-9]{2}\s?(?!AMG\b)[A-HJ-PR-Z]{3}\b/i.test(t) || /@|:\/\//.test(t) || /(?:\+?44|\b0)\s?\d(?:[\s-]?\d){8,10}/.test(t) ? '' : t;
}
// Where the two pictures go in a space w wide and h tall. ratio: the photo's width over its height. A wide photo is stacked, a tall
// one goes side by side, and the edges are only trimmed a little so the car stays whole. Each: { x, y, w, h, crop } where crop is
// the part of the photo shown, as shares of it.
export function panels(ratio, w, h) {
  const side = ratio < 1, trim = 0.82;                             // at least this much of the photo is kept, each way
  const boxW = side ? (w - GAP) / 2 : w, boxH = side ? h : (h - GAP) / 2;
  let pw = boxW, ph = pw / ratio;                                  // the whole photo, as wide as its box
  if (side) ph = Math.min(boxH, ph / trim); else if (ph > boxH) { pw = Math.min(boxW, (boxH / trim) * ratio); ph = boxH; }
  const shown = pw / ph, cw = Math.min(1, shown / ratio), ch = Math.min(1, ratio / shown), crop = { x: (1 - cw) / 2, y: (1 - ch) / 2, w: cw, h: ch };
  const tall = side ? ph : ph * 2 + GAP, top = (h - tall) / 2;
  return [0, 1].map((i) => ({ x: side ? i * (boxW + GAP) : (w - pw) / 2, y: side ? top : top + i * (ph + GAP), w: pw, h: ph, crop }));
}
// The part of a picture (its width over its height) that fills a panel. The AI's picture is often a touch wider or taller than the
// photo: a little is stretched, as the page does, so before and after line up. Any more than that is trimmed, never squashed.
export function cropFor(ratio, photo, p) {
  if (Math.abs(ratio / photo - 1) < 0.12) return p.crop;
  const shown = p.w / p.h, w = Math.min(1, shown / ratio), h = Math.min(1, ratio / shown); return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}
// Words broken into lines no wider than max. What does not fit in most lines is counted: "Gold wheels, black roof and 3 more"
export function modLines(mods, max, most, width) {
  for (let n = mods.length; n > 0; n--) {
    const rest = mods.length - n, words = (mods.slice(0, n).join(', ') + (rest ? ` and ${rest} more` : '')).split(' '), lines = ['']; let fits = true;
    for (const word of words) {
      const next = (lines.at(-1) + ' ' + word).trim();
      if (width(next) <= max) lines[lines.length - 1] = next; else { if (width(word) > max) fits = false; lines.push(word); }
    }
    const all = lines.filter(Boolean); if ((fits && all.length <= most) || n === 1) return all.slice(0, most);
  }
  return [];
}

// ---------- in the browser ----------

const open = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
function paint(i, w, h) { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); c.getContext('2d', { willReadFrequently: true }).drawImage(i, 0, 0, c.width, c.height); return c; }
const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height);

// A picture with every number plate found in it blanked. The page has looked once already; this is a second look at both pictures,
// because these are about to be posted. checked: false when it could not look. look: false for our own Golf, which is covered already.
export async function plateless(src, look = true) {
  const i = await open(src), w = i.naturalWidth, h = i.naturalHeight, c = paint(i, w, h);
  if (look) try {
    const k = LOOK / Math.max(w, h), big = paint(i, w * k, h * k), found = await searchPlates(pixels(big)); big.width = big.height = 0;
    if (found.length) { const im = pixels(c); for (const p of found) blankPlate(im, p, k); c.getContext('2d').putImageData(im, 0, 0); }
  } catch { return { canvas: c, checked: false }; }
  return { canvas: c, checked: true };
}

function pill(g, text, x, y, back, ink) {
  g.font = `700 34px ${FACE}`; const w = g.measureText(text).width + 36;
  g.fillStyle = back; g.beginPath(); g.roundRect(x, y, w, 58, 10); g.fill(); g.fillStyle = ink; g.fillText(text, x + 18, y + 41);
}
// before, after: canvases from plateless(). Returns the 1080 x 1920 canvas
export async function drawShare({ before, after, car = '', mods = [] }) {
  await Promise.all([400, 700, 800].map((w) => document.fonts?.load(`${w} 40px Barlow`))).catch(() => {});
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }), wide = W - EDGE * 2; g.fillStyle = INK; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic';

  // the car, the mods and the two pictures, kept together in the middle. Instagram and TikTok put their own buttons over the very top
  // and bottom, so those are left empty
  const name = carWords(car) || 'My car', TOP = 130, foot = H - 260; let size = 100;
  do g.font = `800 ${size}px ${FACE}`; while (g.measureText(name).width > wide && (size -= 4) > 44);
  const title = g.font; g.font = `400 48px ${FACE}`; const list = g.font, lines = modLines(mods, wide, 2, (t) => g.measureText(t).width);
  const head = 80 + (lines.length ? 14 + lines.length * 60 : 0) + 44, shown = panels(before.width / before.height, W, foot - TOP - head), last = shown[1], tall = last.y + last.h - shown[0].y;
  const y = TOP + (foot - TOP - head - tall) / 2, top = y + head - shown[0].y;
  g.font = title; g.fillStyle = PAPER; g.fillText(name, EDGE, y + 76, wide); g.font = list; g.fillStyle = SOFT;
  lines.forEach((line, i) => g.fillText(line, EDGE, y + 80 + 14 + 46 + i * 60, wide));
  for (const [i, p] of shown.entries()) {
    const from = i ? after : before, c = cropFor(from.width / from.height, before.width / before.height, p);
    g.drawImage(from, c.x * from.width, c.y * from.height, c.w * from.width, c.h * from.height, p.x, top + p.y, p.w, p.h);
    pill(g, i ? 'After: AI picture' : 'Before', p.x + 18, top + p.y + 18, i ? ACCENT : 'rgba(21,25,30,.86)', i ? INK : PAPER);
  }

  // the address, big enough to read and type, and what to do there
  g.font = `400 42px ${FACE}`; g.fillStyle = SOFT; g.textAlign = 'center'; g.fillText('See a mod on your own car', W / 2, H - 176);
  g.font = `800 78px ${FACE}`; g.fillStyle = PAPER; g.fillText(SITE, W / 2, H - 90); g.textAlign = 'left';
  return c;
}
export const toFile = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(new File([b], 'moddiy-before-after.jpg', { type: 'image/jpeg' })) : no(new Error('no picture'))), 'image/jpeg', 0.9));
