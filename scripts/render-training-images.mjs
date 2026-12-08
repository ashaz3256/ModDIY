// Labelled pictures of the cars for training or testing the scan: each one a car with a random paint colour and finish,
// wheel design and colour, ride height, rear tint, lighting and camera angle, saved with a JSON file that says exactly
// what was drawn. Nothing here is a photo of a real car, and no paid service is called.
//
//   node scripts/render-training-images.mjs [folder] [--count=50] [--seed=1] [--car=id,id] [--size=1024x640] [--gpu]
//
//   folder    where to write (default: training-images/, which git ignores). Do not commit the pictures.
//   --count   how many pictures (default 50)
//   --seed    the same seed gives the same pictures on the same machine (default 1)
//   --car     only these cars, by id from public/models/cars.json (default: all of them in turn)
//   --size    width x height in pixels (default 1024x640)
//   --gpu     draw with this machine's graphics card. Much faster; pictures then differ slightly between machines
//
// Writes <folder>/000001.jpg and 000001.json for each picture, and <folder>/index.json listing them all.
// The label's `build` is a build record (docs/BUILD_SCHEMA.md): what the scan is meant to work out from a photo.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FINISHES = ['gloss', 'metallic', 'satin', 'matte'];

// ---------- choosing what to draw: plain numbers in, a plan out (tested in test/training-images.test.mjs) ----------
// a small seeded generator (mulberry32), so a run can be repeated
export function seeded(seed) {
  let a = (seed >>> 0) || 1;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const between = (lo, hi) => lo + (hi - lo) * next();
  return { next, between, int: (lo, hi) => Math.floor(between(lo, hi + 1)), pick: list => list[Math.floor(next() * list.length)], chance: p => next() < p };
}
const hex2 = n => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');
// hue 0..360, saturation and lightness 0..1
export function hsl(h, s, l) {
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return '#' + hex2(f(0) * 255) + hex2(f(8) * 255) + hex2(f(4) * 255);
}
// Car colours as they are on the road: mostly white, black, grey and silver, then blues and reds, then anything
export function randomPaint(r) {
  const kind = r.next();
  if (kind < 0.5) return hsl(r.between(200, 240), r.between(0, 0.06), r.pick([r.between(0.03, 0.12), r.between(0.25, 0.45), r.between(0.55, 0.75), r.between(0.86, 0.96)]));
  if (kind < 0.8) return hsl(r.pick([r.between(205, 235), r.between(350, 365) % 360, r.between(100, 150)]), r.between(0.45, 0.9), r.between(0.18, 0.42));
  return hsl(r.between(0, 360), r.between(0.3, 1), r.between(0.2, 0.6));
}
// wheels are silver, grey or black far more often than coloured
export function randomWheelColour(r) {
  const kind = r.next();
  if (kind < 0.85) return hsl(220, r.between(0, 0.05), r.pick([r.between(0.03, 0.1), r.between(0.3, 0.5), r.between(0.7, 0.85)]));
  if (kind < 0.95) return hsl(r.between(28, 40), r.between(0.35, 0.55), r.between(0.3, 0.45));      // bronze and gold
  return hsl(r.between(0, 360), r.between(0.4, 0.9), r.between(0.3, 0.5));
}
// One picture's plan. car: { id, wheels: [design ids the car can wear], minMm, maxMm: how far its ride height may go
// below (negative) and above standard, from its manifest }. About 4 in 10 stand at standard height, 4.5 lower, 1.5 higher
export function planPicture(r, car) {
  const h = r.next(), low = Math.min(0, Math.round(car.minMm || 0)), high = Math.max(0, Math.round((car.maxMm || 0) / 2));
  const ride = h < 0.45 && low <= -5 ? -r.int(5, -low) : h > 0.85 && high >= 5 ? r.int(5, high) : 0;
  return {
    build: {
      schema: 1, car: car.id, source: 'studio',
      paint: { hex: randomPaint(r), finish: r.pick(FINISHES) },
      wheels: { style: car.wheels.length ? r.pick(car.wheels) : 'unknown', hex: randomWheelColour(r) },
      rideOffsetMm: ride,
      variants: {}, tint: { rear: r.chance(0.3) }, mods: [],
    },
    // exposure: the camera's; env: how bright the photographed studio is; room: the room's lamps, times this;
    // turnDeg: the photographed studio turned round the car, so highlights fall in different places
    lighting: { exposure: +r.between(0.55, 1.0).toFixed(3), env: +r.between(0.15, 0.6).toFixed(3), room: +r.between(0.55, 1.45).toFixed(3), turnDeg: r.int(0, 359) },
    // roundDeg: where the camera is round the car (the studio's own measure); downDeg: 90 is level with the car,
    // smaller is looking down on it; metres: how far away
    camera: { roundDeg: r.int(0, 359), downDeg: +r.between(62, 88).toFixed(1), metres: +r.between(5.6, 9.4).toFixed(2) },
  };
}

// ---------- drawing ----------
async function main() {
  const flag = name => { const a = process.argv.find(a => a.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : ''; };
  const out = resolve(process.argv.slice(2).find(a => !a.startsWith('--')) || join(ROOT, 'training-images'));
  const COUNT = Math.max(1, +flag('count') || 50), SEED = +flag('seed') || 1, GPU = process.argv.includes('--gpu');
  const [W, H] = (flag('size') || '1024x640').split('x').map(Number);
  if (!(W >= 64 && H >= 64)) throw new Error('--size must be like 1024x640');

  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
  const { chromium } = await import('playwright');
  const sharp = (await import('sharp')).default;
  const { createApp } = await import(pathToFileURL(join(ROOT, 'server.mjs')).href);
  const { readCatalogue } = await import(pathToFileURL(join(ROOT, 'lib/builds.mjs')).href);

  const all = JSON.parse(await readFile(join(ROOT, 'public/models/cars.json'), 'utf8')).filter(c => c.id && c.manifest);
  const wanted = flag('car') ? flag('car').split(',') : all.map(c => c.id);
  const unknown = wanted.filter(id => !all.some(c => c.id === id));
  if (unknown.length) throw new Error('No car called ' + unknown.join(', ') + '. There are: ' + all.map(c => c.id).join(', '));
  const cars = all.filter(c => wanted.includes(c.id));
  await mkdir(out, { recursive: true });

  const server = createApp(await readCatalogue(), { providers: {} });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch({ args: GPU ? ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await context.route('**/api/config', r => r.fulfill({ json: {} }));
  for (const paid of ['**/api/preview', '**/api/scan**', '**/api/search']) await context.route(paid, r => r.abort());
  await context.route('https://**', r => r.abort());
  await context.route('**/models/cars.json', r => r.fulfill({ json: all.map(c => ({ ...c, hidden: false })) }));

  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  // the whole window is the 3D view, so the picture is the size asked for; tier=full so a small picture is not drawn as a phone would
  await page.goto('http://127.0.0.1:' + server.address().port + '/studio?tier=full', { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__test, null, { timeout: 120000 });
  await page.evaluate(() => window.__test.ready);
  if (!(await page.evaluate(() => window.__test.light().studio))) console.log('note: the photographed studio lighting did not load; the plain lamps are used');
  await page.evaluate(() => window.__test.still());

  const r = seeded(SEED), index = [], t0 = Date.now(), facts = {};
  for (let i = 0; i < COUNT; i++) {
    const entry = cars[i % cars.length], name = String(i + 1).padStart(6, '0');
    if (!facts[entry.id] || cars.length > 1) {
      await page.evaluate(id => window.__test.loadCar(id), entry.id);
      const manifest = JSON.parse(await readFile(join(ROOT, 'public/models', entry.manifest), 'utf8'));
      facts[entry.id] = { id: entry.id, name: entry.name, wheels: await page.evaluate(() => window.__test.wheels()), minMm: (manifest.ride && manifest.ride.minMm) || 0, maxMm: (manifest.ride && manifest.ride.maxMm) || 0 };
    }
    const car = facts[entry.id], plan = planPicture(r, car);
    const drawn = await page.evaluate(async ({ plan }) => {
      const t = window.__test, skipped = t.applyBuild(plan.build);
      t.light({ exposure: plan.lighting.exposure, env: plan.lighting.env, room: plan.lighting.room, turn: plan.lighting.turnDeg * Math.PI / 180 });
      t.setView(plan.camera.roundDeg, plan.camera.downDeg, plan.camera.metres);
      for (let n = 0; n < 4; n++) t.frame();          // late shaders, the shadow under the car and the ride height settle
      let last = t.frame(); for (let n = 0; n < 60; n++) { const next = t.frame(); if (next === last) break; last = next; }
      const c = t.camera();
      return { png: last, skipped, state: t.state(), box: t.box(), camera: { position: c.pos.map(v => +v.toFixed(4)), target: c.target.map(v => +v.toFixed(4)), fovDeg: c.fov } };
    }, { plan });
    const canvas = await sharp(Buffer.from(drawn.png.split(',')[1], 'base64')).metadata();
    await sharp(Buffer.from(drawn.png.split(',')[1], 'base64')).jpeg({ quality: 90 }).toFile(join(out, name + '.jpg'));
    const label = {
      image: name + '.jpg', width: canvas.width, height: canvas.height, synthetic: true,
      car: { id: car.id, name: car.name },
      build: plan.build,
      // anything in the build the engine could not show on this car, and why (the picture does not have it)
      notDrawn: drawn.skipped,
      lighting: plan.lighting,
      camera: { ...plan.camera, ...drawn.camera },
      // the car in the picture: [left, top, right, bottom] in pixels, the outline of the box round it (so a little loose)
      box: drawn.box && [drawn.box[0] * canvas.width, drawn.box[1] * canvas.height, drawn.box[2] * canvas.width, drawn.box[3] * canvas.height].map(Math.round),
      // what the engine reports it drew
      engine: drawn.state,
      made: { script: 'scripts/render-training-images.mjs', seed: SEED, index: i, renderer: GPU ? 'graphics card' : 'software' },
    };
    await writeFile(join(out, name + '.json'), JSON.stringify(label, null, 1) + '\n');
    index.push({ image: label.image, label: name + '.json', car: car.id, paint: plan.build.paint, rideOffsetMm: plan.build.rideOffsetMm });
    if ((i + 1) % 10 === 0 || i + 1 === COUNT) console.log(`${i + 1} of ${COUNT} (${Math.round((Date.now() - t0) / 1000)} s)`);
  }
  await writeFile(join(out, 'index.json'), JSON.stringify({ made: new Date().toISOString(), seed: SEED, count: COUNT, size: [W, H], cars: cars.map(c => c.id), synthetic: true, pictures: index }, null, 1) + '\n');
  await browser.close(); server.close();
  if (errors.length) { console.log('page errors:\n  ' + [...new Set(errors)].join('\n  ')); process.exit(1); }
  console.log('wrote ' + COUNT + ' pictures and labels to ' + out);
  process.exit(0);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message || e); process.exit(1); });
