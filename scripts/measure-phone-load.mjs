// How long a car takes to arrive on a phone's connection. Run before and after changing what the studio downloads.
//   node scripts/measure-phone-load.mjs
// The profile: the phone screen of scripts/measure-phone.mjs, the processor slowed four times, and the network held
// to 10 Mbit/s with 40 ms of delay (Chromium's own throttles; the server is this machine). For each car, the middle
// of three runs: when its model file had fully arrived, and when the studio lighting file was asked for and arrived.
// No paid calls.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
const { chromium } = await import('playwright');
const cars = JSON.parse(readFileSync(ROOT + '/public/models/cars.json', 'utf8')).map(c => ({ ...c, hidden: false }));
const server = createApp(await readCatalogue(), { providers: {} }); await new Promise(d => server.listen(0, '127.0.0.1', d));
const b = await chromium.launch({ args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const car of cars) { const runs = [];
  for (let k = 0; k < 3; k++) { const c = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
    await c.route('**/api/config', r => r.fulfill({ json: {} })); await c.route('https://**', r => r.abort()); await c.route('**/models/cars.json', r => r.fulfill({ json: cars }));
    const p = await c.newPage(); const cdp = await c.newCDPSession(p);
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 10e6 / 8, uploadThroughput: 5e6 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t0 = Date.now(); let modelAt = 0, hdrAt = 0, hdrAsked = 0;
    p.on('request', r => { if (r.url().endsWith('.hdr')) hdrAsked = Date.now() - t0; });
    p.on('requestfinished', r => { if (r.url().endsWith('.glb')) modelAt = Date.now() - t0; if (r.url().endsWith('.hdr')) hdrAt = Date.now() - t0; });
    await p.goto('http://127.0.0.1:' + server.address().port + '/studio?demo=' + cars.indexOf(car), { waitUntil: 'commit' }); await p.waitForFunction(() => window.__test, null, { timeout: 120000 }); await p.evaluate(() => window.__test.ready);
    for (let i = 0; i < 100 && !hdrAt; i++) await p.waitForTimeout(100);
    runs.push([modelAt, hdrAsked, hdrAt]); await c.close(); }
  runs.sort((x, y) => x[0] - y[0]); const m = runs[1];
  console.log(car.id.padEnd(20), 'model in at', (m[0] / 1000).toFixed(1), 's | studio light asked for at', (m[1] / 1000).toFixed(1), 's, in at', (m[2] / 1000).toFixed(1), 's'); }
await b.close(); server.close(); process.exit(0);
