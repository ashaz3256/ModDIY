// The build interface on the real models, in a real browser: loadCar, applyBuild and snapshot (docs/BUILD_SCHEMA.md).
// Shows every build in test/fixtures/builds.json on its car and checks what was skipped, what the car then looks like,
// and that the four snapshot views come back as plain-background PNGs of the size asked for. No paid calls.
//   node test/studio-builds.mjs            all cars
//   node test/studio-builds.mjs --car=bmw-1-series-f20
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { TUNING } from '../public/engine/manifest.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
const { chromium } = await import('playwright');

const ONLY = (process.argv.find(a => a.startsWith('--car=')) || '').slice(6);
const cars = JSON.parse(await readFile(join(ROOT, 'public/models/cars.json'), 'utf8')).map(c => ({ ...c, hidden: false }));
const builds = JSON.parse(await readFile(join(ROOT, 'test/fixtures/builds.json'), 'utf8'));
const server = createApp(await readCatalogue(), { providers: {} });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port;
// STUDIO_GPU=1 uses the graphics card instead of software rendering (much faster on some machines). Safe here: pictures
// are only compared with others taken in the same run
const GPU_ASKED = process.env.STUDIO_GPU === '1';
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined, args: GPU_ASKED ? ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await context.route('**/api/config', r => r.fulfill({ json: {} }));
for (const paid of ['**/api/preview', '**/api/scan**', '**/api/search']) await context.route(paid, r => r.abort());
await context.route('https://**', r => r.abort());
await context.route('**/models/cars.json', r => r.fulfill({ json: cars }));

const problems = [], same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// a snapshot, measured in the page: its real size, the colour of its top left corner, and a hash of the whole picture
// keep: remember this picture's pixels in the page under that name. against: count the pixels that differ visibly from a
// remembered picture (`off`; more than 12 levels over the three colours, as the finish check further down counts them)
const shot = (page, options, { keep = null, against = null } = {}) => page.evaluate(async ([options, keep, against]) => {
  const url = await window.__test.snapshot(options);
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const corner = [...g.getImageData(2, 2, 1, 1).data];
  let hash = 0; for (let i = 0; i < url.length; i += 5) hash = (hash * 31 + url.charCodeAt(i)) | 0;
  const px = keep || against ? g.getImageData(0, 0, c.width, c.height).data : null; let off = null;
  window.__kept = window.__kept || {}; if (keep) window.__kept[keep] = px;
  if (against) { const was = window.__kept[against]; off = was.length === px.length ? 0 : Infinity; for (let i = 0; i < px.length && off !== Infinity; i += 4) if (Math.abs(px[i] - was[i]) + Math.abs(px[i + 1] - was[i + 1]) + Math.abs(px[i + 2] - was[i + 2]) > 12) off++; }
  return { png: url.startsWith('data:image/png;base64,'), width: img.width, height: img.height, corner, hash, off };
}, [options, keep, against]);
// Is this the standard car again? Software rendering draws the same picture every time, so the pictures must be the
// same to the last bit. A graphics card does not quite (one pixel in 144,000 can come out one level different), so there
// the test is that no more than 5 pixels differ visibly
const GPU = process.env.STUDIO_GPU === '1', isStandard = (look, standard) => GPU ? look.off <= 5 : look.hash === standard;

for (const car of cars) {
  if (ONLY && car.id !== ONLY) continue;
  const t0 = Date.now(), page = await context.newPage(), tag = car.id + ': ';
  page.on('pageerror', e => problems.push(tag + e));
  page.on('console', m => { if (m.type() === 'warning' && m.text().startsWith('[' + car.id + ']')) problems.push(tag + m.text()); });
  await page.goto(base + '/studio?demo=' + cars.indexOf(car), { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__test, null, { timeout: 120000 });
  await page.evaluate(() => window.__test.ready);
  await page.evaluate(() => window.__test.still());
  await page.evaluate(id => window.__test.loadCar(id), car.id);

  // (one picture first, thrown away: on a graphics card the very first picture of a car can differ from every later one)
  await shot(page, { view: 'side', width: 480, height: 300 });
  const standard = (await shot(page, { view: 'side', width: 480, height: 300 }, { keep: 'standard' })).hash;
  const ground = (await page.evaluate(() => window.__test.state())).wheelLowMm;
  for (const b of builds[car.id]) {
    const skipped = await page.evaluate(build => window.__test.applyBuild(build), b.build);
    if (!same(skipped.map(s => s.field), b.skipped)) problems.push(tag + b.name + ': skipped ' + JSON.stringify(skipped.map(s => s.field)) + ', expected ' + JSON.stringify(b.skipped));
    const state = await page.evaluate(() => window.__test.state());
    for (const [k, want] of Object.entries(b.state)) if (!same(state[k], want)) problems.push(tag + b.name + ': ' + k + ' is ' + JSON.stringify(state[k]) + ', expected ' + JSON.stringify(want));
    for (const [id, key] of Object.entries(state.pick)) if ((b.pick[id] || null) !== key) problems.push(tag + b.name + ': ' + id + ' is ' + key + ', expected ' + (b.pick[id] || null));
    // whatever the build does to the body or the wheels, the wheels stay on the floor
    if (Math.abs(state.wheelLowMm - ground) > 6) problems.push(tag + b.name + ': the wheels are ' + (state.wheelLowMm - ground) + ' mm off the floor');
    const look = await shot(page, { view: 'side', width: 480, height: 300 }, { against: 'standard' });
    // a build that sets nothing must look like the standard car again (so one build never leaks into the next); the rest must not
    if (!!b.looksStandard !== isStandard(look, standard)) problems.push(tag + b.name + (b.looksStandard ? ': does not look like the standard car' : ': looks the same as the standard car'));
  }
  // the wheel catalogue: every design goes on, looks different from every other, takes a colour, and comes off again
  await page.evaluate(id => window.__test.applyBuild({ schema: 1, car: id }), car.id);
  const designs = await page.evaluate(() => window.__test.wheels()), faces = new Map();
  if (designs.length < 5) problems.push(tag + 'only ' + designs.length + ' wheel designs on offer');
  for (const id of designs) {
    const now = await page.evaluate(id => window.__test.setWheel(id), id);
    if (now !== id) problems.push(tag + 'asked for wheel ' + id + ', got ' + now);
    const st = await page.evaluate(() => window.__test.state());
    if (Math.abs(st.wheelLowMm - ground) > 6) problems.push(tag + 'wheel ' + id + ' sits ' + (st.wheelLowMm - ground) + ' mm off the floor');
    faces.set(id, (await shot(page, { view: 'wheel', width: 320, height: 200 })).hash);
  }
  if (new Set(faces.values()).size !== designs.length) problems.push(tag + 'two wheel designs look the same');
  await page.evaluate(() => window.__test.setPick({ wheels: 'wheels_bronze' }));
  if ((await shot(page, { view: 'wheel', width: 320, height: 200 })).hash === faces.get(designs[designs.length - 1])) problems.push(tag + 'a wheel colour does not show on a catalogue wheel');
  await page.evaluate(() => window.__test.setPick({}));
  if (await page.evaluate(() => window.__test.setWheel('no-such-wheel')) !== designs[0]) problems.push(tag + 'an unknown wheel did not fall back to the fitted one');
  if ((await shot(page, { view: 'wheel', width: 320, height: 200 })).hash !== faces.get(designs[0])) problems.push(tag + 'the fitted wheels do not come back as they were');
  // paint finishes: each of the four sets the numbers the engine promises, and no two look alike. The same four work on wheels
  const looks = new Set(), want = Object.fromEntries(Object.entries(TUNING.finish).map(([f, n]) => [f, [n.metalness, n.roughness, n.clearcoat]]));
  for (const [f, [metalness, roughness, clearcoat]] of Object.entries(want)) {
    await page.evaluate(f => window.__test.setPick({ wrap: 'wrap_deep_blue', wheels: 'wheels_bronze' }, {}, { wrap: f, wheels: f }), f);
    const st = await page.evaluate(() => window.__test.state());
    if (!same(st.finish, { metalness, roughness, clearcoat })) problems.push(tag + f + ' paint is ' + JSON.stringify(st.finish));
    if (!same(st.rimsFinish, { metalness, roughness })) problems.push(tag + f + ' wheels are ' + JSON.stringify(st.rimsFinish));
    if (st.flake !== TUNING.finish[f].flake || st.lacquerRoughness !== TUNING.finish[f].clearcoatRoughness || st.rimsLacquer !== clearcoat) problems.push(tag + f + ': flake ' + st.flake + ', lacquer roughness ' + st.lacquerRoughness + ', wheel lacquer ' + st.rimsLacquer);
    if (st.paint !== '#1d4596') problems.push(tag + f + ' changed the colour to ' + st.paint);
    looks.add((await shot(page, { view: 'front34', width: 480, height: 300 })).hash);
  }
  if (looks.size !== 4) problems.push(tag + 'the four paint finishes do not give four different pictures');
  await page.evaluate(() => window.__test.setPick({}, {}, { wrap: 'matte' }));
  // (counted in pixels, not by hash: after any pick and unpick the Golf redraws with one pixel different out of 144,000)
  const off = await page.evaluate(async () => {
    const px = async () => { const i = new Image(); i.src = await window.__test.snapshot({ view: 'side', width: 480, height: 300 }); await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const withFinish = await px(); window.__test.setPick({}); const plain = await px();
    let n = 0; for (let i = 0; i < plain.length; i += 4) if (Math.abs(plain[i] - withFinish[i]) + Math.abs(plain[i + 1] - withFinish[i + 1]) + Math.abs(plain[i + 2] - withFinish[i + 2]) > 12) n++;
    return n;
  });
  if (off > 5) problems.push(tag + 'a finish with no colour picked changed the standard car (' + off + ' pixels)');
  await page.evaluate(() => window.__test.setPick({}));
  // the four guided-photo views
  const seen = new Set();
  for (const view of ['front34', 'side', 'rear34', 'wheel']) {
    const s = await shot(page, { view, width: 512, height: 320 });
    if (!s.png || s.width !== 512 || s.height !== 320) problems.push(tag + view + ': not a 512 x 320 PNG');
    if (!same(s.corner, [233, 235, 238, 255])) problems.push(tag + view + ': the background is not plain (corner is ' + s.corner + ')');
    seen.add(s.hash);
  }
  if (seen.size !== 4) problems.push(tag + 'the four views are not four different pictures');
  const tall = await shot(page, { view: 'side', width: 300, height: 600 });
  if (tall.width !== 300 || tall.height !== 600) problems.push(tag + 'a tall snapshot came back ' + tall.width + ' x ' + tall.height);
  // the page's own canvas is the size it was, and still draws
  const canvas = await page.evaluate(() => { window.__test.frame(); const c = document.querySelector('#view canvas'); return [c.width, c.height]; });
  if (!same(canvas, [640, 400])) problems.push(tag + 'the canvas is ' + canvas + ' after a snapshot, not 640 x 400');
  for (const bad of [{ view: 'top' }, {}]) if (bad.view) { const err = await page.evaluate(o => window.__test.snapshot(o).then(() => '', e => e.message), bad); if (!/view must be one of/.test(err)) problems.push(tag + 'an unknown view was not refused'); }
  const wrong = await page.evaluate(id => { try { window.__test.applyBuild({ schema: 1, car: id + '-x' }); return ''; } catch (e) { return e.message; } }, car.id);
  if (!/but the car loaded is/.test(wrong)) problems.push(tag + 'a build for another car was not refused');
  await page.close();
  console.log(`ok ${car.id}: ${builds[car.id].length} builds in ${Math.round((Date.now() - t0) / 1000)} s`);
}
{ // an id that is not in cars.json
  const page = await context.newPage();
  await page.goto(base + '/studio', { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__test, null, { timeout: 120000 });
  const err = await page.evaluate(() => window.__test.loadCar('no-such-car').then(() => '', e => e.message));
  if (!/there is no car "no-such-car"/.test(err)) problems.push('loadCar: an unknown id was not refused (' + err + ')');
  await page.close();
}
await browser.close(); server.close();
if (problems.length) { console.log('FAIL\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('PASS'); process.exit(0);
