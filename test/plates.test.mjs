// Number plates are blanked before a photo leaves the device (public/plates.js). The pictures are drawn here, with made-up plates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { blankPlate, findPlates, onSpots, plateSpot, yellowPlates } from '../public/plates.js';

const plate = (x, y, w, h, text, { fill = '#f2f3ee', turn = 0, size = h * 0.74, lines = [text] } = {}) => `<g transform="translate(${x} ${y}) rotate(${turn})"><rect width="${w}" height="${h}" rx="${h * 0.08}" fill="${fill}"/>${lines.map((t, i) => `<text x="${w / 2}" y="${(h / lines.length) * (i + 0.5) + size * 0.35}" font-family="sans-serif" font-weight="700" font-size="${size}" letter-spacing="${size * 0.06}" text-anchor="middle" fill="#15181c">${t}</text>`).join('')}</g>`;
const scene = (inside, body = '#a3262b') => `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="#7d8790"/><rect y="700" width="1600" height="300" fill="#4c4f52"/><rect x="300" y="350" width="1000" height="420" rx="60" fill="${body}"/>${inside}</svg>`;
async function draw(svg, blur = 0) {
  let s = sharp(Buffer.from(svg)); if (blur) s = sharp(await s.png().toBuffer()).blur(blur);
  const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
}
const hits = (l, x, y) => l.filter((p) => (p.top ? x >= p.x0 && x <= p.x0 + p.top.length && y >= p.top[Math.min(p.top.length - 1, x - p.x0)] && y <= p.bottom[Math.min(p.top.length - 1, x - p.x0)] : x >= p.x0 && x <= p.x1 && Math.abs(p.my + p.k * (x - p.mx) - y) < p.h));
// the darkest pixel left in a box, as a share of the brightest: writing makes it low
function writing({ data, width }, x0, y0, x1, y1) {
  let low = 255, high = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * width + x) * 4, v = Math.max(data[i], data[i + 1]); low = Math.min(low, v); high = Math.max(high, v); }
  return low / high;
}

test('a plate on the car is found and nothing written on it is left', async () => {
  const im = await draw(scene(plate(640, 600, 320, 68, 'AB12 CDE'))), l = findPlates(im);
  assert.equal(hits(l, 800, 634).length, 1); assert.ok(writing(im, 655, 610, 945, 658) < 0.3, 'it could be read before');
  for (const p of l) blankPlate(im, p);
  assert.ok(writing(im, 655, 610, 945, 658) > 0.9, 'no letters left');
});

test('it follows a plate that is not level, and works on a smaller copy of the photo', async () => {
  const svg = scene(plate(640, 560, 320, 68, 'AB12 CDE', { turn: 12 })), l = findPlates(await draw(svg)); assert.equal(hits(l, 790, 625).length, 1);
  const { data, info } = await sharp(Buffer.from(svg)).resize(800).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), small = { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
  for (const p of l) blankPlate(small, p, 2);
  assert.equal(findPlates(small).length, 0);
  const along = []; for (let x = 330; x < 450; x++) for (let d = -8; d <= 8; d++) along.push(small.data[(Math.round((622 + 0.21 * (2 * x - 769)) / 2 + d) * small.width + x) * 4]);
  assert.ok(Math.min(...along) > 215, 'the plate is one pale colour from end to end');
});

test('the plates of cars behind it are covered too, even a small blurred yellow one', async () => {
  const im = await draw(scene('<rect x="20" y="120" width="260" height="200" rx="20" fill="#1c2126"/>' + plate(90, 230, 104, 25, 'AB12 CDE', { fill: '#e8cb3a' }) + plate(640, 600, 320, 68, 'AB12 CDE')), 0.9);
  assert.equal(hits(yellowPlates(im), 140, 242).length, 1); assert.ok(hits(findPlates(im), 800, 634).length >= 1);
});

test('both lines of a two-line plate go', async () => {
  const im = await draw(scene(plate(700, 560, 190, 136, '', { lines: ['AB12', 'CDE'], size: 56 }), '#22262b'));
  for (const p of findPlates(im)) blankPlate(im, p);
  assert.ok(writing(im, 715, 572, 875, 684) > 0.85, 'neither line can be read');
});

test('a mesh grille, dull grass and a car with no plate are left alone', async () => {
  let mesh = ''; for (let r = 0; r < 6; r++) for (let c = 0; c < 26; c++) mesh += `<rect x="${500 + c * 23 + (r % 2) * 11}" y="${480 + r * 21}" width="15" height="15" fill="#17191c" transform="rotate(45 ${507 + c * 23} ${487 + r * 21})"/>`;
  assert.equal(findPlates(await draw(scene('<rect x="480" y="465" width="640" height="150" fill="#b9bdc0"/>' + mesh))).length, 0);
  assert.equal(findPlates(await draw(scene('<rect x="0" y="800" width="180" height="60" fill="#7b7a35"/>'))).length, 0);
  assert.equal(findPlates(await draw(scene(''))).length, 0);
});

test('the photo page hides plates and people before a photo can be sent, and offers to cover one by hand', () => {
  const html = readFileSync(new URL('../public/garage.html', import.meta.url), 'utf8'), at = (s) => { const i = html.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.match(html, /await searchPlates\(/); assert.match(html, /blankPlate\(im, p, scale\)/); at('id="hide"');
  assert.ok(at('shrink(blob, check)') < at("setPhoto(c.toDataURL('image/jpeg', 0.88), note)"));
  assert.match(html, /We try to blur people and cover number plates on your device first/);
});

test('letters the AI writes on a covered plate are found again and blanked, and nothing else is touched', async () => {
  const yellow = { fill: '#e8cb3a' }, behind = '<rect x="20" y="120" width="260" height="200" rx="20" fill="#1c2126"/>';
  const photo = await draw(scene(behind + plate(90, 230, 104, 25, 'AB12 CDE', yellow) + plate(640, 600, 320, 68, 'AB12 CDE')), 0.9), spots = findPlates(photo).map((p) => plateSpot(p, photo.width, photo.height));
  assert.ok(spots.length >= 2); for (const s of spots) assert.ok(s.x0 < s.x1 && s.y0 < s.y1 && s.x0 > -0.05 && s.x1 < 1.05);
  // its picture: a little moved, new letters on both plates, and a sign that was never a plate
  const ai = await draw(scene(behind + plate(98, 236, 104, 25, 'ZZ99 XYZ', yellow) + plate(650, 606, 320, 68, 'ZZ99 XYZ') + '<rect x="1140" y="40" width="400" height="150" fill="#2a3a2c"/>' + plate(1180, 80, 320, 68, 'AB12 CDE')), 0.9), all = findPlates(ai), ours = onSpots(all, spots, ai.width, ai.height);
  assert.equal(hits(all, 1340, 114).length, 1, 'the sign looks like a plate'); assert.equal(hits(ours, 1340, 114).length, 0, 'but it is not where we covered one');
  const sign = writing(ai, 1195, 90, 1485, 138); for (const p of ours) blankPlate(ai, p);
  assert.ok(writing(ai, 665, 616, 955, 664) > 0.9, 'the car'); assert.ok(writing(ai, 104, 240, 196, 257) > 0.75, 'the car behind'); assert.equal(writing(ai, 1195, 90, 1485, 138), sign);
  assert.deepEqual(onSpots(all, [], ai.width, ai.height), [], 'nothing was covered, so nothing is looked at again');
});

test('the page checks the AI picture before showing it, remembers what was covered, and does not spend a picture on lowering alone', () => {
  const html = readFileSync(new URL('../public/garage.html', import.meta.url), 'utf8');
  assert.match(html, /const made = await coverAgain\(j\.image\)/); assert.match(html, /shots\.push\(\{ key, image: made,/); assert.match(html, /covered = spots;/); assert.match(html, /covered\.push\(/); assert.match(html, /const d = \{ photo, covered,/);
  assert.match(html, /AI pictures can’t show lowering properly yet/); assert.match(html, /\|\| fresh \|\| onlyLow;/);
  for (const page of ['index', 'garage']) assert.doesNotMatch(readFileSync(new URL(`../public/${page}.html`, import.meta.url), 'utf8'), /e\.g\. bronze wheels and lowered/);
});
