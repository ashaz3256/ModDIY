// Measures the in-browser photo checks (public/scan/photo-check.js) on real photos.
//
//   node scripts/photo-check-eval.mjs [--sets ../test-scans] [--out docs/PHOTO_CHECKS.md]
//
// Every photo in the test sets (and our own demo photos) is taken to be a good photo, so any rejection is a false
// reject. Each is also degraded (blurred, darkened, washed out) and should then be rejected: the catch rate.
// Runs in Node, so there is no car detector: framing, angle and car-in-shadow checks are not measured here (they run
// in the browser with MediaPipe). Free: no model calls. Photos are read only, never copied.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import jpeg from 'jpeg-js';
import { resizeRGBA } from '../lib/scan/image.mjs';
import { ANALYSIS_SIZE, checkPhoto, SHOTS } from '../public/scan/photo-check.js';

const root = fileURLToPath(new URL('..', import.meta.url));

// photos: [{ name, shot, file }]
export function listPhotos(setsDir) {
  const out = [];
  const demo = { front34: 'golf-front.jpg', side: 'golf-left.jpg', rear34: 'golf-rear.jpg' };
  for (const [shot, f] of Object.entries(demo)) out.push({ name: 'demo/' + f, shot, file: join(root, 'test', 'fixtures', 'golf', f) });
  if (existsSync(setsDir))
    for (const set of readdirSync(setsDir).sort()) {
      const dir = join(setsDir, set);
      if (set.startsWith('.') || !statSync(dir).isDirectory()) continue;
      for (const shot of SHOTS) if (existsSync(join(dir, shot + '.jpg'))) out.push({ name: set + '/' + shot, shot, file: join(dir, shot + '.jpg') });
    }
  return out;
}

// separable box blur, radius r, repeated 3 times (close to a Gaussian)
export function blur(img, r) {
  const { width: w, height: h } = img;
  let src = Float32Array.from(img.data), tmp = new Float32Array(src.length);
  const pass = (from, to, dx, dy) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let c = 0; c < 3; c++) {
          let sum = 0, n = 0;
          for (let k = -r; k <= r; k++) {
            const xx = x + k * dx, yy = y + k * dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            sum += from[(yy * w + xx) * 4 + c]; n++;
          }
          to[(y * w + x) * 4 + c] = sum / n;
        }
  };
  for (let i = 0; i < 3; i++) { pass(src, tmp, 1, 0); pass(tmp, src, 0, 1); }
  const data = new Uint8ClampedArray(img.data.length);
  for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 255 : src[i];
  return { width: w, height: h, data };
}
const tone = (img, f) => ({ ...img, data: Uint8ClampedArray.from(img.data, (v, i) => (i % 4 === 3 ? v : f(v))) });
export const DEGRADE = {
  blurred: (img) => blur(img, 2),
  dark: (img) => tone(img, (v) => v * 0.22),
  washedOut: (img) => tone(img, (v) => 218 + v * 0.15),
};

export function evaluate(photos, load) {
  const rows = [];
  for (const p of photos) {
    const img = load(p.file);
    const good = checkPhoto(img, p.shot, undefined);
    const caught = Object.fromEntries(Object.entries(DEGRADE).map(([k, f]) => [k, !checkPhoto(f(img), p.shot, undefined).ok]));
    rows.push({ name: p.name, shot: p.shot, ok: good.ok, reasons: good.reasons.map((r) => r.code), sharpness: good.metrics.sharpness, mean: good.metrics.mean, caught });
  }
  const n = rows.length;
  const rate = (k) => (n ? rows.filter((r) => r.caught[k]).length / n : null);
  return { rows, falseRejects: rows.filter((r) => !r.ok).length, n, catch: Object.fromEntries(Object.keys(DEGRADE).map((k) => [k, rate(k)])) };
}

export const loadForCheck = (file) => {
  const img = jpeg.decode(readFileSync(file), { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 60, maxMemoryUsageInMB: 1024 });
  return resizeRGBA(img, ANALYSIS_SIZE);
};

export function renderReport(r, { date, setsLabel }) {
  const pct = (v) => (v === null ? '–' : Math.round(v * 100) + '%');
  return [
    '# Photo checks',
    '',
    `Run ${date} by \`node scripts/photo-check-eval.mjs\` on ${r.n} photos (our demo photos plus any sets in \`${setsLabel}\`).`,
    'Every input photo counts as good, so a rejection is a false reject. Degraded copies should all be rejected.',
    'Framing, angle and car-in-shadow checks need the browser detector and are not measured here.',
    '',
    `False rejects: **${r.falseRejects} of ${r.n}** (${pct(r.n ? r.falseRejects / r.n : null)}).`,
    `Caught when blurred: ${pct(r.catch.blurred)}. Caught when dark: ${pct(r.catch.dark)}. Caught when washed out: ${pct(r.catch.washedOut)}.`,
    '',
    '| Photo | Shot | Result | Sharpness | Mean | Blurred caught | Dark caught | Washed out caught |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...r.rows.map((x) => `| ${x.name} | ${x.shot} | ${x.ok ? 'pass' : 'rejected: ' + x.reasons.join(', ')} | ${x.sharpness} | ${x.mean} | ${x.caught.blurred ? 'yes' : 'no'} | ${x.caught.dark ? 'yes' : 'no'} | ${x.caught.washedOut ? 'yes' : 'no'} |`),
    '',
  ].join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
  const setsDir = resolve(opt('--sets', join(root, '..', 'test-scans')));
  const out = resolve(opt('--out', join(root, 'docs', 'PHOTO_CHECKS.md')));
  const r = evaluate(listPhotos(setsDir), loadForCheck);
  writeFileSync(out, renderReport(r, { date: new Date().toISOString().slice(0, 10), setsLabel: relative(root, setsDir).replace(/\\/g, '/') || '.' }));
  console.log(`false rejects ${r.falseRejects}/${r.n}; caught blurred ${r.catch.blurred}, dark ${r.catch.dark}, washed out ${r.catch.washedOut}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
