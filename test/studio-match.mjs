// Step 7 end to end in a real browser: /studio?prepared=1&build=<id> shows the saved build on the engine and checks it
// against the photo signatures the scan page keeps. No paid calls and no internet: the "photos" here are signatures of
// the engine's own snapshots (the segmenter is measured separately by scripts/match-eval.mjs).
//   BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" node test/studio-match.mjs
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
const { chromium } = await import('playwright');

const demo = JSON.parse(readFileSync(join(ROOT, 'test/fixtures/golf/golf-build.json'), 'utf8')).build;
const cars = JSON.parse(readFileSync(join(ROOT, 'public/models/cars.json'), 'utf8')).map((c) => ({ ...c, hidden: false }));
const server = createApp(await readCatalogue(), { providers: {} });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await context.route('**/api/config', (r) => r.fulfill({ json: {} }));
for (const paid of ['**/api/preview', '**/api/scan**', '**/api/search']) await context.route(paid, (r) => r.abort());
await context.route('https://**', (r) => r.abort());
await context.route('**/models/cars.json', (r) => r.fulfill({ json: cars }));

const problems = [];
const check = (ok, what) => { if (!ok) problems.push(what); console.log((ok ? 'ok   ' : 'FAIL ') + what); };

// the "photos": signatures of the Golf with the demo build, from the studio itself
const setup = await context.newPage();
await setup.goto(base + '/studio?demo=0', { waitUntil: 'commit', timeout: 120000 });
await setup.waitForFunction(() => window.__test, null, { timeout: 120000 });
await setup.evaluate(() => window.__test.ready);
await setup.evaluate(() => window.__test.still());
await setup.evaluate((id) => window.__test.loadCar(id), 'vw-golf-mk6');
await setup.evaluate((b) => window.__test.applyBuild(b), { ...demo, wheels: { ...demo.wheels, style: 'unknown' } });
const golfPhotos = await setup.evaluate(async () => (await import('/scan/studio-match.js')).renderSignatures((o) => window.__test.snapshot(o)));
await setup.close();

async function open({ id, build, photos, prepared = 'golf.glb' }) {
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(id + ': ' + e.message));
  await page.addInitScript(({ id, build, photos, prepared }) => {
    sessionStorage.setItem('moddiy:prepared', JSON.stringify({ file: prepared, name: 'Test car', paint: '#a9adb0', wheels: '#c9ccd1' }));
    sessionStorage.setItem('moddiy:build', JSON.stringify({ id, build }));
    if (photos) sessionStorage.setItem('moddiy:match', JSON.stringify({ id, photos }));
  }, { id, build, photos, prepared });
  await page.goto(base + '/studio?prepared=1&build=' + id, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__buildMatch || document.querySelector('#buildMatch')?.textContent, null, { timeout: 180000 });
  const out = await page.evaluate(() => ({ result: window.__buildMatch || null, note: document.querySelector('#buildMatch')?.textContent || '', car: window.__test?.state?.() || null }));
  await page.close();
  return out;
}

const build = { ...demo, wheels: { ...demo.wheels, style: 'unknown' } };
let r = await open({ id: 'same', build, photos: golfPhotos });
check(r.result?.match?.poor === false && r.result.match.checked === 3, 'the right car and paint pass on all three views');
check(r.note === 'This matches your photos.', 'the studio says so: ' + JSON.stringify(r.note));
check(r.result?.build?.paint?.hex === demo.paint.hex, 'the saved build was applied');

const red = Object.fromEntries(Object.entries(golfPhotos).map(([v, s]) => [v, { ...s, colour: '#b3141c' }]));
r = await open({ id: 'red', build, photos: red });
check(r.result?.match?.poor === true && r.note.includes('paint colour looks different'), 'red photos against a silver build are flagged: ' + JSON.stringify(r.note));

const tall = Object.fromEntries(Object.entries(golfPhotos).map(([v, s]) => [v, { ...s, aspect: +(s.aspect / 1.5).toFixed(3) }]));
r = await open({ id: 'tall', build, photos: tall });
check(r.result?.match?.poor === true && r.note.includes("shape doesn't match"), 'a much taller body is flagged: ' + JSON.stringify(r.note));

// the build is for another car than the prepared preview: the hook loads that car before applying
r = await open({ id: 'other', build: { ...build, car: 'bmw-1-series-f20' }, photos: null });
check(r.result?.build?.car === 'bmw-1-series-f20' && r.result.match === null && r.note === '', 'a build for the 1 Series loads the 1 Series; no photos, no verdict');

await browser.close();
server.close();
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('studio match: all checks passed');
