// What the studio costs on a mid-range phone, as near as a desktop can say. Run before and after a change.
//   node scripts/measure-phone.mjs [--software] [--tier=full]
// The profile: a 412 x 915 screen at 2.625 device pixels per CSS pixel, touch, and the processor slowed four times
// (Chromium's own throttle). Frames are drawn on this machine's graphics card unless --software is given, so:
//   - "frame ms" shows the work the page's own code and the driver do per frame, slowed 4x. It does NOT show how long a
//     phone's graphics chip takes to fill the pixels. "Mpx drawn" (pixels filled per frame, all passes) and "draw calls"
//     are what stand in for that: fewer is faster on any phone.
//   - with --software every pixel is filled by the processor (not slowed), which exaggerates pixel cost but makes a
//     change in pixels drawn visible as time.
// Memory: the JavaScript heap as Chromium reports it, and a count of what the page keeps on the graphics card.
// How long the car takes to arrive over a phone's connection is a separate script: scripts/measure-phone-load.mjs.
// No paid calls.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
const { chromium } = await import('playwright');
const SOFTWARE = process.argv.includes('--software');
// --tier=full: draw as a desktop does, on the phone's screen (what the studio did before it knew about phones)
const TIER = (process.argv.find(a => a.startsWith('--tier=')) || '').slice(7);
export const PHONE = { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, cpuSlowdown: 4 };

const cars = JSON.parse(readFileSync(join(ROOT, 'public/models/cars.json'), 'utf8')).map(c => ({ ...c, hidden: false }));
const server = createApp(await readCatalogue(), { providers: {} });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined, args: ['--enable-precise-memory-info', '--js-flags=--expose-gc', '--ignore-gpu-blocklist', ...(SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=gl', '--enable-gpu'])] });

console.log('phone profile: ' + PHONE.viewport.width + ' x ' + PHONE.viewport.height + ' at ' + PHONE.deviceScaleFactor + ', processor slowed ' + PHONE.cpuSlowdown + 'x, ' + (SOFTWARE ? 'software rendering (not slowed)' : 'graphics card'));
console.log('tier asked for: ' + (TIER || 'the device decides'));
console.log('car                 view      frame ms  (95%)  fps   calls  triangles  Mpx drawn  ratio tier   heap MB  card MB (geometry + textures + surfaces)');
for (const car of cars) {
  const context = await browser.newContext({ viewport: PHONE.viewport, deviceScaleFactor: PHONE.deviceScaleFactor, isMobile: PHONE.isMobile, hasTouch: PHONE.hasTouch });
  await context.route('**/api/config', r => r.fulfill({ json: {} }));
  await context.route('https://**', r => r.abort());
  await context.route('**/models/cars.json', r => r.fulfill({ json: cars }));
  const page = await context.newPage();
  if (!SOFTWARE) { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: PHONE.cpuSlowdown }); }
  await page.goto(base + '/studio?demo=' + cars.indexOf(car) + (TIER ? '&tier=' + TIER : ''), { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__test, null, { timeout: 120000 });
  await page.evaluate(() => window.__test.ready);
  // let the page run by itself for a moment first, so anything that adapts to the device has settled
  await page.waitForTimeout(SOFTWARE ? 6000 : 2500);
  await page.evaluate(() => window.__test.still());
  for (const [name, view] of [['outside', [58, 80, 7.2]], ['close', 'wheel']]) {
    if (typeof view === 'string') await page.evaluate(v => window.__test.view(v), view); else await page.evaluate(v => window.__test.setView(...v), view);
    await page.evaluate(() => { window.__test.measure(8); if (window.gc) window.gc(); });
    const m = await page.evaluate(n => window.__test.measure(n), SOFTWARE ? 12 : 90);
    // pixels filled per frame: the screen, the floor mirror's picture, and the shadow map when it is drawn every frame
    const mpx = (m.width * m.height + m.mirror[0] * m.mirror[1] + (m.shadowEveryFrame ? m.shadowMap ** 2 : 0)) / 1e6;
    console.log(car.id.padEnd(20) + name.padEnd(10) + String(m.frameMs).padStart(8) + String(m.slowMs).padStart(7) + String(Math.round(1000 / m.frameMs)).padStart(5) + String(m.calls).padStart(8) + String(m.triangles).padStart(11) + mpx.toFixed(2).padStart(11) + String(+m.pixelRatio.toFixed(2)).padStart(7) + ' ' + m.tier.padEnd(6)
      + String(m.heapMB).padStart(9) + ('   ' + (m.geometryMB + m.textureMB + m.surfaceMB).toFixed(0) + ' (' + m.geometryMB + ' + ' + m.textureMB + ' + ' + m.surfaceMB + ')'));
  }
  await context.close();
}
await browser.close(); server.close(); process.exit(0);
