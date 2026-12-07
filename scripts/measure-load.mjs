// How long each car takes to appear in the studio, and what it downloads. Run before and after changing a model.
//   node scripts/measure-load.mjs            three runs per car, prints the middle one
// Times are from opening the page to the car being on the pad, in headless Chromium with software rendering on this
// machine and a local server, so they show parse and build time, not network time. Sizes are the files as stored and
// gzipped (the live host sends them compressed). No paid calls.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
const { chromium } = await import('playwright');
const RUNS = 3;
const cars = JSON.parse(readFileSync(join(ROOT, 'public/models/cars.json'), 'utf8')).map(c => ({ ...c, hidden: false }));
const server = createApp(await readCatalogue(), { providers: {} });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const kb = n => Math.round(n / 1024);

console.log('car                 files fetched                 stored KB  gzipped KB   ready ms (' + RUNS + ' runs)');
for (const car of cars) {
  const times = []; let fetched = [];
  for (let run = 0; run < RUNS; run++) {
    const context = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await context.route('**/api/config', r => r.fulfill({ json: {} }));
    await context.route('https://**', r => r.abort());
    await context.route('**/models/cars.json', r => r.fulfill({ json: cars }));
    const page = await context.newPage(); fetched = [];
    page.on('request', r => { const m = /\/models\/([^?]+\.glb)$/.exec(r.url()); if (m && r.method() === 'GET') fetched.push(m[1]); });
    await page.goto(base + '/studio?demo=' + cars.indexOf(car), { waitUntil: 'commit', timeout: 120000 });
    await page.waitForFunction(() => window.__test, null, { timeout: 120000 });
    times.push(Math.round(await page.evaluate(async () => { await window.__test.ready; return performance.now(); })));
    await context.close();
  }
  const sizes = fetched.map(f => readFileSync(join(ROOT, 'public/models', f)));
  console.log(car.id.padEnd(20) + fetched.join(', ').padEnd(30) + String(kb(sizes.reduce((n, b) => n + b.length, 0))).padStart(9) + String(kb(sizes.reduce((n, b) => n + gzipSync(b).length, 0))).padStart(12) + '   ' + times.sort((a, b) => a - b)[RUNS >> 1] + '  (' + times.join(', ') + ')');
}
await browser.close(); server.close(); process.exit(0);
