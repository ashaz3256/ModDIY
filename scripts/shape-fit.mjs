// Shape-fit experiment, measurement only (AUTOTASK item 6). Nothing here ships: it changes no engine or page code.
//
//   node scripts/shape-fit.mjs [--out docs/SHAPE_FIT.md] [--shots DIR]
//
// In a real browser: the demo Golf photos (our own silver Golf Mk6, test/fixtures/golf) are outlined with the scan's car
// segmenter (public/scan/segment.js, from the CDN, so this needs the internet). The base Golf is rendered with the
// engine's snapshot from the guided views and from head-on front and rear (the angles the demo photos were actually
// taken from), and each render's outline is compared with the photo's using the studio match maths
// (public/scan/match.js: intersection over union of 48 x 32 grids, and the width-to-height ratio).
// Then ride height, wheel size and track are changed on the rendered car, one at a time and then together, to see
// whether the overlap improves. The wheel and track changes are made by moving the car's wheel hubs inside this
// browser session only (the studio page is given a read hook to its car object for this run, through a route).
// Free: no model calls.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2), opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const OUT = resolve(opt('--out', join(root, 'docs', 'SHAPE_FIT.md'))), SHOTS = opt('--shots', '');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(root, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(root, '.playwright-browsers');
const { chromium } = await import('playwright');

// photo -> the render view it should be compared with. "guided" pairs follow the four guided shots; the demo set has
// no corner or wheel shots, so the head-on photos stand in for the corners.
const PHOTOS = { front: '/__photo/golf-front.jpg', left: '/__photo/golf-left.jpg', right: '/__photo/golf-right.jpg', rear: '/__photo/golf-rear.jpg' };
const GUIDED = [['front', 'front34'], ['left', 'side'], ['rear', 'rear34']];
const MATCHED = [['front', 'front0'], ['left', 'side'], ['right', 'side'], ['rear', 'rear180']];

const server = createApp(await readCatalogue(), { providers: {} });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port;
const launchArgs = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = process.env.BROWSER_EXECUTABLE ? await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, args: launchArgs })
  : await chromium.launch({ args: launchArgs }).catch(() => chromium.launch({ channel: 'chrome', args: launchArgs }));
const context = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await context.route('**/api/config', (r) => r.fulfill({ json: {} }));
// the photos come straight from disk: they are not on the site
await context.route('**/__photo/*', (r) => r.fulfill({ body: readFileSync(join(root, 'test/fixtures/golf', new URL(r.request().url()).pathname.split('/').pop())), contentType: 'image/jpeg' }));
for (const paid of ['**/api/preview', '**/api/scan**', '**/api/search']) await context.route(paid, (r) => r.abort());
// for this run only: let the test hooks hand back the car object, so the hubs can be moved
await context.route(/\/studio(\?.*)?$/, async (r) => {
  const res = await r.fetch(), html = await res.text(), hook = 'state: () => car.state(),';
  if (!html.includes(hook)) throw new Error('studio.html test hooks changed: update scripts/shape-fit.mjs');
  await r.fulfill({ response: res, body: html.replace(hook, hook + ' car: () => car,') });
});
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
await page.goto(base + '/studio?demo=0', { waitUntil: 'commit', timeout: 120000 });
await page.waitForFunction(() => window.__test, null, { timeout: 120000 });
await page.evaluate(() => window.__test.ready);
await page.evaluate(() => window.__test.still());
await page.evaluate(() => window.__test.loadCar('vw-golf-mk6'));
const demo = JSON.parse(readFileSync(join(root, 'test/fixtures/golf/golf-build.json'), 'utf8')).build;

// photo outlines, once
const photos = await page.evaluate(async (PHOTOS) => {
  const { photoSignature } = await import('/scan/studio-match.js');
  const out = {};
  for (const [k, url] of Object.entries(PHOTOS)) { const img = new Image(); img.src = url; await img.decode(); out[k] = await photoSignature(img, null); }
  return out;
}, PHOTOS);
if (Object.values(photos).some((p) => !p)) { console.error('The segmenter did not load (needs the internet). Nothing measured.'); process.exit(1); }

// one set-up of the car: ride (mm, through the build), wheel scale (x the fitted wheel), track (mm wider per side)
const setUp = (s) => page.evaluate(async ({ s, build }) => {
  const THREE = await import('three');
  const { VIEWS } = await import('/engine/snapshot.js');
  VIEWS.front0 ??= { turn: 0, up: 5, margin: 1.08 }; VIEWS.rear180 ??= { turn: 180, up: 5, margin: 1.08 };
  window.__test.applyBuild({ ...build, rideOffsetMm: s.ride, wheels: { hex: build.wheels.hex } , variants: { frontBumper: 'standard' } });
  const car = window.__test.car(), g = car.group, M = car.manifest;
  const hubs = Object.values(M.wheels.hubs).map((n) => g.getObjectByName(n));
  g.updateMatrixWorld(true);
  const up = new THREE.Vector3(0, 1, 0), left = new THREE.Vector3().crossVectors(up, car.nose()).normalize();
  const mid = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
  for (const h of hubs) {
    h.userData.fit ??= { position: h.position.clone(), scale: h.scale.clone() };
    h.position.copy(h.userData.fit.position); h.scale.copy(h.userData.fit.scale); h.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(h), c = box.getCenter(new THREE.Vector3()), r = (box.max.y - box.min.y) / 2;
    const side = Math.sign(c.clone().sub(mid).dot(left));
    // the wheel grows about its centre, then is lifted so it still stands on the floor, then moved out by the track change
    const want = c.clone().addScaledVector(up, r * (s.wheel - 1)).addScaledVector(left, side * s.track / 1000);
    h.scale.multiplyScalar(s.wheel); h.updateMatrixWorld(true);
    const now = new THREE.Box3().setFromObject(h).getCenter(new THREE.Vector3());
    const p = h.parent; p.updateMatrixWorld(true);
    h.position.add(p.worldToLocal(want.clone()).sub(p.worldToLocal(now.clone())));
  }
  g.updateMatrixWorld(true);
}, { s, build: demo });

const render = (views) => page.evaluate(async (views) => {
  const { signature, snapshotMask } = await import('/scan/match.js');
  const out = {}, pics = {};
  for (const v of views) {
    const url = await window.__test.snapshot({ view: v, width: 640, height: 400 });
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const gx = c.getContext('2d', { willReadFrequently: true }); gx.drawImage(img, 0, 0);
    const im = gx.getImageData(0, 0, c.width, c.height);
    out[v] = signature(im, snapshotMask(im)); pics[v] = url;
  }
  return { out, pics };
}, views);

const { compareView } = await import('../public/scan/match.js');
async function score(s, pairs = MATCHED, shotTag = '') {
  await setUp(s);
  const { out, pics } = await render([...new Set(pairs.map(([, v]) => v))]);
  if (SHOTS && shotTag) for (const [v, url] of Object.entries(pics)) writeFileSync(join(SHOTS, shotTag + '-' + v + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  const rows = pairs.map(([p, v]) => ({ photo: p, view: v, ...compareView(photos[p], out[v]) }));
  const mean = +(rows.reduce((a, r) => a + r.outline, 0) / rows.length).toFixed(4);
  const aspect = +(rows.reduce((a, r) => a + r.aspect, 0) / rows.length).toFixed(4);
  return { s, rows, mean, aspect };
}

const STANDARD = { ride: 0, wheel: 1, track: 0 };
const guided = await score(STANDARD, GUIDED, SHOTS ? 'guided' : '');
const start = await score(STANDARD, MATCHED, SHOTS ? 'standard' : '');
const demoRide = await score({ ...STANDARD, ride: demo.rideOffsetMm });
console.log('guided views, standard car: mean overlap', guided.mean, '| matched views:', start.mean);

// one knob at a time
const RANGES = { ride: [-60, -40, -30, -20, -10, 0, 10, 20, 30, 40], wheel: [0.9, 0.95, 1, 1.05, 1.1, 1.15], track: [-30, -15, 0, 15, 30, 45] };
const sweeps = {};
for (const [k, values] of Object.entries(RANGES)) {
  sweeps[k] = [];
  for (const v of values) { const r = await score({ ...STANDARD, [k]: v }); sweeps[k].push(r); console.log(k, v, r.mean, r.aspect); }
}
// together: coordinate ascent from the best single values, two passes
let best = start;
for (let pass = 0; pass < 2; pass++) for (const [k, values] of Object.entries(RANGES)) for (const v of values) {
  if (best.s[k] === v) continue;
  const r = await score({ ...best.s, [k]: v });
  if (r.mean > best.mean + 1e-4) best = r;
}
if (SHOTS) await score(best.s, MATCHED, 'best');
console.log('best', best.s, best.mean);

// how much the score moves with no change at all: render the standard car again
const again = await score(STANDARD);
await browser.close(); server.close();

// ---- report ----
const f = (x, d = 3) => Number(x).toFixed(d);
const NAMES = { front34: 'front corner', side: 'side', rear34: 'rear corner', front0: 'head-on front', rear180: 'head-on rear' };
const table = (r) => ['| Photo | Car cut off by the photo edge | Render view | Overlap | Ratio difference |', '| --- | --- | --- | --- | --- |',
  ...r.rows.map((x) => `| ${x.photo} | ${photos[x.photo].cut ? 'yes' : 'no'} | ${NAMES[x.view]} | ${f(x.outline)} | ${f(x.aspect)} |`),
  `| **mean** | | | **${f(r.mean)}** | ${f(r.aspect)} |`];
const sweepTable = (k, unit) => [`| ${k} ${unit} | Mean overlap | Change | Mean ratio difference |`, '| --- | --- | --- | --- |',
  ...sweeps[k].map((r) => `| ${r.s[k]} | ${f(r.mean)} | ${(r.mean - start.mean >= 0 ? '+' : '') + f(r.mean - start.mean)} | ${f(r.aspect)} |`)];
const gain = best.mean - start.mean;
const lines = [
  '# Shape fit: does the base Golf\'s outline match the photos? (measurement only)',
  '',
  `Run ${new Date().toISOString().slice(0, 10)} by \`node scripts/shape-fit.mjs\`. No model calls; needs a browser and the internet (the`,
  'segmenter loads from a CDN). Nothing from this experiment is used by the app.',
  '',
  '## Method',
  '',
  '- Photos: the four demo photos of our own silver Golf Mk6 (`test/fixtures/golf/golf-*.jpg`). There are no other photo sets',
  '  on this machine (`test-scans` is missing), so this is one car. Each photo is outlined by the scan\'s car segmenter.',
  '- Renders: the base Golf (`vw-golf-mk6`, demo paint) from the engine\'s snapshot views. Each outline is squeezed into',
  '  the 48 x 32 grid the studio match uses, and compared by overlap (intersection over union, mirror image allowed)',
  '  and width-to-height ratio (absolute log difference). See `public/scan/match.js`.',
  '- The demo photos are head-on front, two sides and head-on rear, not the guided corner shots, and there is no wheel',
  '  photo of the whole car. So the guided views are measured as asked, and the fitting is done on renders from the',
  '  angles the photos were really taken from (head-on front and rear were added for this run only).',
  '- Ride height is changed through the build (`rideOffsetMm`, the body moves, the wheels stay on the floor). Wheel size',
  '  and track are changed by scaling and moving the four wheel hubs in the browser; a larger wheel is lifted so it',
  '  still stands on the floor. Brake discs and calipers are left where they are.',
  '',
  '## The guided views (front corner, side, rear corner), standard car',
  '',
  ...table(guided),
  '',
  'The wheel view is a close-up with no whole-car outline, so it is not compared (the studio match skips it too).',
  'Front and rear here compare corner renders with head-on photos, so their numbers say little about shape.',
  '',
  '## The same angles as the photos, standard car',
  '',
  ...table(start),
  '',
  `With the demo build's ride height (${demo.rideOffsetMm} mm): mean overlap ${f(demoRide.mean)}.`,
  `Noise: rendering the standard car a second time gave ${f(again.mean)} (${again.mean === start.mean ? 'identical' : 'a difference of ' + f(Math.abs(again.mean - start.mean))}). One grid cell of the`,
  'side view is about 0.1% of its area, so changes under about 0.005 are within what the 48 x 32 grid can resolve.',
  '',
  '## One change at a time',
  '',
  '### Ride height', '', ...sweepTable('ride', '(mm)'), '',
  '### Wheel size', '', ...sweepTable('wheel', '(x fitted)'), '',
  '### Track', '', ...sweepTable('track', '(mm per side)'), '',
  '## All three together',
  '',
  `Best found (coordinate search over the values above, two passes): ride ${best.s.ride} mm, wheels x${best.s.wheel}, track ${best.s.track >= 0 ? '+' : ''}${best.s.track} mm per side.`,
  `Mean overlap ${f(start.mean)} -> ${f(best.mean)} (${gain >= 0 ? '+' : ''}${f(gain)}); mean ratio difference ${f(start.aspect)} -> ${f(best.aspect)}.`,
  '',
  ...table(best),
  '',
  '## What this says',
  '',
  gain < 0.005
    ? '- None of the three changes moves the overlap by more than the grid can resolve. At this resolution the outline'
      + '\n  of the base Golf already matches the photos as well as these knobs can make it.'
    : `- The best combination improves the mean overlap by ${f(gain)}. Check the per-view table: an improvement on one`
      + '\n  view that costs another usually means the knob is fitting the segmenter\'s errors, not the car.',
  `- The search's favourite ride height is ${best.s.ride} mm, but this car sits at about ${demo.rideOffsetMm} mm (the demo build, read from the`,
  '  same photos by the arch gap). The demo photos are taken close and from above, with the car cut off at the edges in',
  '  some of them, so a taller, shorter or wider render fits the camera\'s perspective and framing, not the car. A shape',
  '  fit on photos like these would move the car the wrong way.',
  '- The outline is normalised to the car\'s bounding box before it is compared, so overall size never counts. Ride',
  '  height and wheel size only count through the car\'s proportions (height against length or width, and where the',
  '  wheels sit in the box). Track only shows in the head-on views, where the tyres are a few cells at the bottom corners.',
  '- One car, one set of photos, and the photos are not at the guided angles. Do not tune anything from this. Run it',
  '  again on real guided sets once `test-scans` exists, and only then decide whether a shape fit is worth building.',
  '',
];
writeFileSync(OUT, lines.join('\n'));
console.log('wrote', OUT);
