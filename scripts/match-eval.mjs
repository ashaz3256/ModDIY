// Step 7 calibration: how well does the studio car match the customer's photos? Free: no model calls.
//
//   BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" node scripts/match-eval.mjs [--sets ../test-scans] [--out docs/SCAN_MATCH.md]
//
// In a real browser: the photos of each case are outlined with the segmenter (public/scan/segment.js, loaded from the
// CDN, so this needs the internet), and every base car is shown with that case's build (engine loadCar + applyBuild)
// and snapshotted from the three whole-car views. The right car should match and the other cars should not, so the
// report shows where the limits in public/scan/match.js sit between the two. Cases: the demo Golf photos with the
// demo build, plus any test set in ../test-scans with answers.json. Photos are read in the browser and never saved;
// only scores are written.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { LIMITS, VIEWS, compareBuild } from '../public/scan/match.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const PHOTO_FILES = { front34: 'front34.jpg', side: 'side.jpg', rear34: 'rear34.jpg' };

export function listCases(setsDir) {
  const golf = join(root, 'test', 'fixtures', 'golf'), demo = JSON.parse(readFileSync(join(golf, 'golf-build.json'), 'utf8')).build;
  const cases = [{ name: 'demo-golf', build: demo, photos: { front34: 'file:' + join(golf, 'golf-front.jpg'), side: 'file:' + join(golf, 'golf-left.jpg'), rear34: 'file:' + join(golf, 'golf-rear.jpg') } }];
  const answersFile = join(setsDir, 'answers.json');
  if (!existsSync(answersFile)) return cases;
  const answers = JSON.parse(readFileSync(answersFile, 'utf8'));
  for (const set of Object.keys(answers).sort()) {
    const dir = join(setsDir, set);
    if (!existsSync(dir) || !VIEWS.every((v) => existsSync(join(dir, PHOTO_FILES[v])))) continue;
    const a = answers[set];
    cases.push({
      name: set,
      build: { schema: 1, source: 'scan', car: a.car, paint: a.paint, wheels: a.wheels, rideOffsetMm: a.rideOffsetMm ?? 0, variants: a.variants || { frontBumper: 'standard' }, tint: a.tint || { rear: false }, mods: a.mods || [] },
      photos: Object.fromEntries(VIEWS.map((v) => [v, 'file:' + join(dir, PHOTO_FILES[v])])),
    });
  }
  return cases;
}

export function renderReport(rows, { date, limits = LIMITS }) {
  const special = (r) => /tall body|red golf/.test(r.case);
  const synthetic = rows.filter((r) => r.case.startsWith('synthetic') && !special(r));
  const right = synthetic.filter((r) => r.right), wrong = synthetic.filter((r) => !r.right), real = rows.filter((r) => !r.case.startsWith('synthetic'));
  const shape = (r) => r.result.reasons.some((x) => x.startsWith('The shape')), colour = (r) => r.result.reasons.some((x) => x.startsWith('The paint'));
  const lines = [
    '# Studio match check (step 7)',
    '',
    `Run ${date} by \`node scripts/match-eval.mjs\` (no model calls; needs Chrome and the internet for the segmenter).`,
    "After a scan is saved, the studio shows the build on the base car and compares the engine's snapshots (front corner,",
    "side, rear corner) with the customer's photos: the car's outline (overlap of the two shapes, each squeezed into a",
    '48 x 32 grid, and the width-to-height ratio) and its body colour. A poor match puts a note in the studio.',
    '',
    `Limits (\`public/scan/match.js\`): a view's shape is off below ${limits.outline} overlap or past ${limits.aspect} on the ratio`,
    `(log scale), and the build is flagged for shape when ${limits.shapeViews} views are off. Colour is flagged when the middle view`,
    `differs by more than ${limits.colour} (CIEDE2000, lightness counted half because studio light and daylight differ). A view where`,
    'the car runs off the edge of the photo is not judged on shape.',
    '',
    '## What it can and cannot catch',
    '',
    `- Right car passes: **${right.filter((r) => !r.result.poor).length} of ${right.length}** synthetic cases.`,
    `- Wrong base car flagged: **${wrong.filter(shape).length} of ${wrong.length}**. The Golf, M5 and F20 are too alike in outline at this`,
    '  resolution, so the check does not try to tell them apart. The model identifies the car, and the confirm screen asks',
    '  the customer when it is unsure.',
    ...rows.filter(special).map((r) => `- ${r.case} on ${r.car}: ${r.result.poor ? 'flagged' : '**not flagged**'}${r.result.reasons.length ? ` ("${r.result.reasons.join(' ')}")` : ''}.`),
    '',
    "Synthetic photos: each car's own snapshot, cut out, stretched by 0.9 to 1.1 (a few degrees off the guided angle),",
    'sometimes mirrored (the other side of the car), on a street background, and outlined by the real segmenter. Real',
    'photos will be noisier. Run this again once `../test-scans` has sets, and move the limits if the right car is flagged.',
    '',
    '| Case | Car shown | Right car | Front corner | Side | Rear corner | Colour | Flagged |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  const cell = (s) => (s ? `${s.outline} / ${s.aspect}${s.cut ? ' (cut off)' : ''}` : '–');
  for (const r of rows) {
    const v = r.result.views, why = [shape(r) && 'shape', colour(r) && 'colour'].filter(Boolean).join(', ');
    lines.push(`| ${r.case} | ${r.car} | ${r.right ? 'yes' : 'no'} | ${cell(v.front34)} | ${cell(v.side)} | ${cell(v.rear34)} | ${r.result.colour ?? '–'} | ${why || 'no'} |`);
  }
  lines.push('', "Cells: outline overlap / ratio difference. Wrong-car rows carry the right car's paint, so only the outline can catch them.");
  if (real.length) lines.push('The demo-golf photos are close-ups from other angles than the guided shots so a poor match there says nothing about the check.');
  return lines.join('\n') + '\n';
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
  const setsDir = resolve(opt('--sets', join(root, '..', 'test-scans')));
  const out = resolve(opt('--out', join(root, 'docs', 'SCAN_MATCH.md')));
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(root, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(root, '.playwright-browsers');
  const { chromium } = await import('playwright');
  const cars = JSON.parse(readFileSync(join(root, 'public/models/cars.json'), 'utf8')).map((c) => ({ ...c, hidden: false }));
  const server = createApp(await readCatalogue(), { providers: {} });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await context.route('**/api/config', (r) => r.fulfill({ json: {} }));
  for (const paid of ['**/api/preview', '**/api/scan**', '**/api/search']) await context.route(paid, (r) => r.abort());
  await context.route('**/models/cars.json', (r) => r.fulfill({ json: cars }));
  // test-set photos are handed to the page straight from disk, never through the server
  await context.route('**/__photo/**', (r) => r.fulfill({ body: readFileSync(decodeURIComponent(new URL(r.request().url()).pathname.slice('/__photo/'.length))), contentType: 'image/jpeg' }));

  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(base + '/studio?demo=0', { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__test, null, { timeout: 120000 });
  await page.evaluate(() => window.__test.ready);
  await page.evaluate(() => window.__test.still());

  // every base car with the demo paint, snapshotted once
  const demoBuild = listCases(setsDir)[0].build;
  const showBuild = (id, paint = demoBuild.paint) => ({ ...demoBuild, paint, car: id, wheels: { ...demoBuild.wheels, style: 'unknown' }, variants: { frontBumper: 'standard' } });
  const snapAll = () => page.evaluate(async () => {
    const out = {};
    for (const v of ['front34', 'side', 'rear34']) out[v] = await window.__test.snapshot({ view: v, width: 640, height: 400 });
    return out;
  });
  const renders = {}, pictures = {};
  for (const car of cars) {
    await page.evaluate((id) => window.__test.loadCar(id), car.id);
    await page.evaluate((b) => window.__test.applyBuild(b), showBuild(car.id));
    pictures[car.id] = await snapAll();
    renders[car.id] = await page.evaluate(async () => (await import('/scan/studio-match.js')).renderSignatures((o) => window.__test.snapshot(o)));
  }
  // Synthetic photos: a car's own snapshot cut out, stretched (a few degrees off the guided angle makes the car look
  // longer or shorter), mirrored (the other side of the car), put on a street photo with other cars in it, and outlined
  // by the real segmenter. Whole car in frame, as the guided capture asks.
  const street = '/__photo/' + encodeURIComponent(join(root, 'test', 'fixtures', 'golf', 'golf-left.jpg'));
  const synth = (shots, stretch, mirror, tall = 1) => page.evaluate(async ({ shots, stretch, mirror, tall, street }) => {
    const { photoSignature } = await import('/scan/studio-match.js');
    const { snapshotMask } = await import('/scan/match.js');
    const out = {};
    for (const [v, url] of Object.entries(shots)) {
      const car = new Image(); car.src = url; await car.decode();
      const c = document.createElement('canvas'); c.width = car.width; c.height = car.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(car, 0, 0);
      const im = g.getImageData(0, 0, c.width, c.height), m = snapshotMask(im);
      for (let i = 0; i < m.length; i++) if (!m[i]) im.data[i * 4 + 3] = 0;
      g.putImageData(im, 0, 0);
      const W = 800, H = 600, photo = document.createElement('canvas'); photo.width = W; photo.height = H;
      const p = photo.getContext('2d');
      // buildings and far-off parked cars from the top of a demo photo, then plain tarmac with grain
      const back = new Image(); back.src = street; await back.decode();
      p.filter = 'blur(1px)'; p.drawImage(back, 0, 0, 1024, 130, 0, 0, W, 160); p.filter = 'none';
      p.fillStyle = '#5b5d5f'; p.fillRect(0, 160, W, H - 160);
      for (let k = 0; k < 4000; k++) { const t = 70 + ((k * 37) % 40); p.fillStyle = `rgb(${t},${t + 2},${t + 4})`; p.fillRect((k * 7919) % W, 160 + ((k * 104729) % (H - 160)), 2, 2); }
      const w = 480 * stretch, h = 300 * tall, x = (W - w) / 2, y = 590 - h;
      p.save(); if (mirror) { p.translate(W, 0); p.scale(-1, 1); } p.drawImage(c, mirror ? W - x - w : x, y, w, h); p.restore();
      const box = { x0: x / W, y0: y / H, x1: (x + w) / W, y1: (y + h) / H };
      out[v] = await photoSignature(photo, box);
    }
    return out;
  }, { shots, stretch, mirror, tall, street });

  const rows = [];
  const score = (name, truth, photos) => {
    for (const car of cars) {
      const result = compareBuild(photos, renders[car.id]);
      rows.push({ case: name, car: car.id, right: car.id === truth, result });
      console.log(name.padEnd(28), car.id.padEnd(18), JSON.stringify(Object.fromEntries(Object.entries(result.views).map(([v, s]) => [v, [s.outline, s.aspect, s.colour]]))), result.poor ? 'FLAGGED' : 'ok');
    }
  };
  for (const truth of cars) for (const [stretch, mirror] of [[0.9, false], [1, true], [1.1, false]])
    score(`synthetic ${truth.id} x${stretch}${mirror ? ' mirrored' : ''}`, truth.id, await synth(pictures[truth.id], stretch, mirror));
  // a different body shape: the Golf drawn 40% taller and 10% shorter, like a small SUV shown on its nearest base car
  score('synthetic tall body (SUV-like)', 'none', await synth(pictures['vw-golf-mk6'], 0.9, false, 1.4));
  // wrong paint: the photos show a red Golf, the build says the demo silver
  await page.evaluate((id) => window.__test.loadCar(id), 'vw-golf-mk6');
  await page.evaluate((b) => window.__test.applyBuild(b), showBuild('vw-golf-mk6', { hex: '#b3141c', finish: 'gloss' }));
  const red = await synth(await snapAll(), 1, false);
  for (const car of cars.filter((c) => c.id === 'vw-golf-mk6')) {
    const result = compareBuild(red, renders[car.id]);
    rows.push({ case: 'synthetic red golf, silver build', car: car.id, right: false, result });
    console.log('red golf vs silver build', JSON.stringify(result.views), result.poor ? 'FLAGGED' : 'ok');
  }

  for (const c of listCases(setsDir)) {
    const urls = Object.fromEntries(Object.entries(c.photos).map(([v, p]) => [v, p.startsWith('file:') ? '/__photo/' + encodeURIComponent(p.slice(5)) : p]));
    const photos = await page.evaluate(async (urls) => {
      const { photoSignature } = await import('/scan/studio-match.js');
      const out = {};
      for (const [v, url] of Object.entries(urls)) {
        const img = new Image(); img.src = url; await img.decode();
        out[v] = await photoSignature(img, null);
      }
      return out;
    }, urls);
    if (!Object.values(photos).some(Boolean)) { console.error(c.name + ': no outlines (segmenter did not load?)'); continue; }
    for (const car of cars) {
      let shown = renders[car.id];
      if (c.name !== 'demo-golf') {
        await page.evaluate((id) => window.__test.loadCar(id), car.id);
        await page.evaluate((b) => window.__test.applyBuild(b), showBuild(car.id, c.build.paint));
        shown = await page.evaluate(async () => (await import('/scan/studio-match.js')).renderSignatures((o) => window.__test.snapshot(o)));
      }
      const result = compareBuild(photos, shown);
      rows.push({ case: c.name, car: car.id, right: car.id === c.build.car, result });
      console.log(c.name, car.id.padEnd(18), JSON.stringify(result.views), 'colour', result.colour, result.poor ? 'FLAGGED' : 'ok');
    }
  }
  await browser.close();
  server.close();
  writeFileSync(out, renderReport(rows, { date: new Date().toISOString().slice(0, 10) }));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
