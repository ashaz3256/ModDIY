// The whole scan hand-off in a real browser, at phone and desktop size: /scan with four photos of a Golf, the confirm screen,
// the saved build (POST /api/builds, memory store), and the studio opening with that build applied on the Golf.
// No paid calls: the scan's answer is test/fixtures/golf/golf-build.json, and every other paid or outside request is blocked.
//   node test/scan-handoff.mjs              phone and desktop
//   node test/scan-handoff.mjs --shots=DIR  also save a screenshot of each stage into DIR
// Browser: the Playwright one if installed, else Chrome on this machine, else BROWSER_EXECUTABLE.
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { golfPhoto, golfScan, scanPhotos } from './golf-photos.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
// builds must go to the memory store, never to a real Supabase project
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_ANON_KEY;
const { chromium } = await import('playwright');
const { createApp } = await import('../server.mjs');
const { readCatalogue } = await import('../lib/builds.mjs');

const SHOTS = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const demo = golfScan().build, pics = scanPhotos(), rawFront = 'data:image/jpeg;base64,' + golfPhoto('front').toString('base64');

const server = createApp(await readCatalogue(), { providers: {} });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port; // 127.0.0.1: the studio's test hooks only exist there

const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
async function launch() {
  if (process.env.BROWSER_EXECUTABLE) return chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, args });
  try { return await chromium.launch({ args }); } catch { return chromium.launch({ channel: 'chrome', args }); }
}
const browser = await launch();

const SIZES = [
  { name: 'phone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: 'desktop', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
];
const problems = [];

for (const size of SIZES) {
  const t0 = Date.now(), tag = size.name + ': ', fail = m => problems.push(tag + m);
  const { name, ...options } = size;
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' });
  await context.route('**/api/config', r => r.fulfill({ json: {} })); // no Supabase in the page: no login, memory builds
  // GET /api/scan/reg only asks whether plate lookup is on (free); a POST would look a plate up
  for (const paid of ['**/api/scan/reg', '**/api/preview', '**/api/search']) await context.route(paid, r => {
    if (r.request().method() === 'GET' && r.request().url().endsWith('/api/scan/reg')) return r.fulfill({ json: { available: false } });
    fail('paid route called: ' + r.request().method() + ' ' + r.request().url()); return r.abort();
  });
  const scans = []; await context.route('**/api/scan/analyse', r => { scans.push(r.request().postDataJSON()); return r.fulfill({ json: golfScan() }); });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  const page = await context.newPage();
  page.on('pageerror', e => fail('page error: ' + e.message));
  const shot = async stage => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '-' + stage + '.png') }); };
  const fits = async stage => { if (!(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))) fail(stage + ': the page is wider than the screen'); };
  try {
    await page.goto(base + '/scan');
    await fits('scan');
    await page.fill('#carName', 'VW Golf Mk6'); await page.setInputFiles('#pick', pics);
    await page.waitForFunction(() => !document.querySelector('#analyse').disabled, null, { timeout: 30000 });
    await shot('1-photos'); await fits('photos');
    if ((await page.textContent('#err')).trim()) fail('an error is shown with the photos: ' + await page.textContent('#err'));
    await page.click('#analyse');
    await page.waitForSelector('#cBody .field', { timeout: 30000 });
    if (scans.length !== 1 || scans[0].carName !== 'VW Golf Mk6' || Object.values(scans[0].photos).filter(x => /^data:image\/jpeg;base64,/.test(x)).length !== 4) fail('the scan was not sent the name and four photos, once');
    const title = await page.textContent('#cTitle');
    if (!/Golf/.test(title)) fail('confirm screen title is "' + title + '"');
    await shot('2-confirm'); await fits('confirm');
    // tap "Looks right" on every field marked for checking, as a customer would
    for (let i = 0; i < 12; i++) {
      const ok = page.locator('#cBody [data-ok]').first();
      if (!(await ok.count())) break;
      await ok.click();
    }
    if (await page.locator('#cSave').isDisabled()) fail('Save my build is still disabled after every field was checked');
    await shot('3-checked');
    await page.click('#cSave');
    await page.waitForURL(/\/studio\?prepared=1&build=[0-9a-f-]{36}$/, { timeout: 30000 });
    const id = new URL(page.url()).searchParams.get('build');

    // the saved build: the server has it, as the customer checked it
    const saved = await page.evaluate(async id => (await fetch('/api/builds/' + id)).json(), id);
    if (saved.build?.car !== demo.car) fail('saved build car is ' + saved.build?.car);
    if (saved.build?.paint?.hex !== demo.paint.hex) fail('saved paint is ' + saved.build?.paint?.hex);
    if (!saved.build?.confirmedByUser?.length) fail('saved build lists no fields the customer checked');

    // the studio: the Golf is on, with the build applied
    await page.waitForFunction(() => window.__buildMatch || document.querySelector('#buildMatch')?.textContent, null, { timeout: 120000 });
    const match = await page.evaluate(() => window.__buildMatch && { car: window.__buildMatch.build.car, skipped: window.__buildMatch.skipped.map(s => s.field) });
    if (!match) fail('the studio did not open the build: ' + await page.textContent('#buildMatch'));
    else {
      const state = await page.evaluate(() => window.__test.state());
      if (state.paint !== demo.paint.hex) fail('studio paint is ' + state.paint + ', build says ' + demo.paint.hex);
      if (state.rims !== demo.wheels.hex) fail('studio wheel colour is ' + state.rims + ', build says ' + demo.wheels.hex);
      if (state.tinted !== demo.tint.rear) fail('studio tint is ' + state.tinted);
      // sinkMm counts down from standard; rideOffsetMm counts up
      if (state.sinkMm !== -demo.rideOffsetMm) fail('studio body is ' + state.sinkMm + ' mm down, build says ' + demo.rideOffsetMm + ' mm');
      // this car's wheels are Nogaros (Golf Mk7 GTD), which have no model yet: the shared twin-spoke design is drawn
      // in their place, and the engine must still say the real wheel could not be shown
      if (state.wheel !== 'twin-spoke') fail('studio wheel is ' + state.wheel + ', expected the twin-spoke stand-in for ' + demo.wheels.style);
      if (JSON.stringify(match.skipped) !== JSON.stringify(['wheels.style'])) fail('skipped ' + JSON.stringify(match.skipped));
    }
    const meta = await page.textContent('#carMeta');
    if (!/Your photo build/.test(meta)) fail('studio heading says "' + meta + '"');
    if (!(await page.locator('.photo-reference img').isVisible())) fail('the photo reference is not shown');
    await page.waitForTimeout(500);
    await shot('4-studio'); await fits('studio');

    // the quick preview ("Open my 3D preview"): no scan, so the kept thumbnail is coarsened (plates not known)
    await page.goto(base + '/scan');
    await page.fill('#carName', 'VW Golf Mk6'); await page.setInputFiles('#pick', pics);
    await page.waitForFunction(() => !document.querySelector('#build').disabled, null, { timeout: 30000 });
    await page.click('#build');
    await page.waitForURL(/\/studio\?prepared=1$/, { timeout: 60000 });
    await page.waitForFunction(() => document.querySelector('#carMeta')?.textContent.includes('Your photo build'), null, { timeout: 120000 });
    // mean colour step between two pixels 2 px apart inside one block: near 0 when coarsened (JPEG adds a little),
    // much more on the same photo as it was. Measured on the kept thumbnail and on the photo as it was at the same width.
    const steps = await page.evaluate(async (rawFront) => {
      const measure = async (src) => {
        const img = new Image(); img.src = src; await img.decode();
        const c = document.createElement('canvas'); c.width = 360; c.height = Math.round(360 * img.height / img.width); const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
        const d = g.getImageData(0, 0, c.width, c.height).data, block = Math.ceil(c.width / 40);
        let sum = 0, n = 0;
        for (let y = 2; y < c.height - block; y += block) for (let x = 2; x < c.width - block; x += block) {
          const i = (y * c.width + x) * 4, j = ((y + 2) * c.width + x + 2) * 4;
          sum += Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]); n++;
        }
        return sum / n;
      };
      return { kept: await measure(JSON.parse(sessionStorage.getItem('moddiy:prepared')).photo), raw: await measure(rawFront) };
    }, rawFront);
    if (!(steps.kept < steps.raw / 3)) fail('the quick preview thumbnail is not coarsened (step ' + steps.kept.toFixed(1) + ', the photo as it was ' + steps.raw.toFixed(1) + ')');
    if (!(await page.locator('.photo-reference img').isVisible())) fail('quick preview: the photo reference is not shown');
    await shot('5-quick-preview');

    // any car: a car with no exact model gets the stand-in (shape and size from its name), not a dead end
    await page.goto(base + '/scan');
    await page.fill('#carName', 'VW Golf Mk6'); await page.setInputFiles('#pick', pics);
    await page.waitForFunction(() => !document.querySelector('#build').disabled, null, { timeout: 30000 });
    // (adding photos has already moved past the name box, so the name is set as if typed before it)
    await page.evaluate(() => { const box = document.querySelector('#carName'); box.value = 'Nissan Qashqai'; box.dispatchEvent(new Event('input')); });
    const said = await page.textContent('#modelMatch');
    if (!/Any car works/.test(said)) fail('any car: the name check says "' + said + '"');
    await page.click('#build');
    await page.waitForURL(/\/studio\?prepared=1$/, { timeout: 60000 });
    await page.waitForFunction(() => document.querySelector('#carMeta')?.textContent.includes('Similar shape'), null, { timeout: 120000 }).catch(() => fail('any car: the studio did not open the stand-in'));
    const standin = await page.evaluate(() => ({ shape: document.querySelector('#demoCars [aria-pressed=true]')?.textContent, stored: Object.keys(sessionStorage) }));
    if (standin.shape !== 'SUV') fail('any car: a Qashqai opened as ' + standin.shape);
    if (standin.stored.some((k) => k !== 'moddiy:prepared' && /photo/i.test(k))) fail('any car: photos stored: ' + standin.stored.join());
    console.log('     ' + name + ' quick preview thumbnail: mean step ' + steps.kept.toFixed(1) + ' (the photo as it was: ' + steps.raw.toFixed(1) + ')');
    console.log((problems.some(p => p.startsWith(tag)) ? 'FAIL ' : 'ok   ') + name + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
  } catch (e) {
    fail(e.message.split('\n')[0]); await shot('error').catch(() => {});
    console.log('FAIL ' + name);
  }
  await context.close();
}
await browser.close(); server.close();
for (const p of problems) console.log('  ' + p);
process.exit(problems.length ? 1 : 0);
