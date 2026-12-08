// Quick check that the studio's moving parts still work, with animation on (the screenshot baseline runs with it off).
// Loads each car, clicks through tabs, options, seats and lights, plays the showcase reel for a few seconds, and fails on any
// page error or if the camera did not move when it should. No paid calls.   node test/studio-smoke.mjs   (STUDIO_GPU=1 to go faster)
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
const { chromium } = await import('playwright');

const cars = JSON.parse(await readFile(join(ROOT, 'public/models/cars.json'), 'utf8')).map(c => ({ ...c, hidden: false }));
const server = createApp(await readCatalogue(), { providers: {} });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port;
// Software rendering by default, so it runs anywhere. It is slow (on some machines a frame takes most of a second and the
// whole test half an hour); STUDIO_GPU=1 uses the machine's graphics card instead, which is fine here because this test
// compares no pictures with saved ones
const GPU = process.env.STUDIO_GPU === '1';
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined, args: GPU ? ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1 });
await context.route('**/api/config', r => r.fulfill({ json: {} }));
for (const paid of ['**/api/preview', '**/api/scan**', '**/api/search']) await context.route(paid, r => r.abort());
await context.route('https://**', r => r.abort());
await context.route('**/models/cars.json', r => r.fulfill({ json: cars }));

const problems = [];
const open = async url => {
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(url + ': ' + e));
  await page.goto(base + url, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__test, null, { timeout: 120000 });
  await page.evaluate(() => window.__test.ready);
  // the room: the photographed studio is the lighting, colours are not shifted by the tone curve, and there is a shadow under the car
  {
    const light = await page.evaluate(() => window.__test.light()), ink = await page.evaluate(() => { window.__test.frame(); return window.__test.shadowInk(); });
    if (!light.studio) problems.push(url + ': the studio lighting file did not load');
    if (light.toneMapping !== 7) problems.push(url + ': tone mapping is ' + light.toneMapping + ', expected the neutral curve (7)');
    if (!(ink[0] > 0.6 && ink[1] > 0.03 && ink[1] < 0.4)) problems.push(url + ': the contact shadow is wrong: darkest ' + ink[0] + ', average ' + ink[1]);
  }
  return page;
};
// a hash of the canvas, to tell whether the picture changed
const look = page => page.evaluate(() => { const u = document.querySelector('#view canvas').toDataURL('image/png'); let h = 0; for (let i = 0; i < u.length; i += 7) h = (h * 31 + u.charCodeAt(i)) | 0; return h; });
const moved = async (page, what, act) => { const a = await look(page); await act(); await page.waitForTimeout(1500); if (await look(page) === a) problems.push(what + ': the picture did not change'); };

for (let i = 0; i < cars.length; i++) {
  const url = '/studio?demo=' + i, page = await open(url), tag = cars[i].file + ': ';
  await page.waitForTimeout(3200);                                       // the fly-in
  const info = await page.evaluate(() => window.__test.info());
  if (!info.model) { problems.push(tag + 'the model did not load'); continue; }
  await moved(page, tag + 'category tab', () => page.getByRole('tab', { name: 'Wheels', exact: true }).dispatchEvent('click'));
  await moved(page, tag + 'option', () => page.locator('#opts .chip').nth(1).dispatchEvent('click'));
  await page.waitForTimeout(2600);                                       // the glide in and back
  await moved(page, tag + 'lights on', () => page.locator('#lamps').dispatchEvent('click'));
  await page.locator('#lamps').dispatchEvent('click');
  if (info.canSit) {
    await moved(page, tag + 'sit inside', () => page.locator('#inside').dispatchEvent('click'));
    await moved(page, tag + 'back seat', () => page.locator('#seatPos').dispatchEvent('click'));
    await moved(page, tag + 'back outside', () => page.locator('#inside').dispatchEvent('click'));
  }
  if ((await page.locator('#count').textContent()) !== '1 mod') problems.push(tag + 'build sheet should list 1 mod');
  await page.close();
  console.log('ok ' + cars[i].file);
}
{ // a scan file: shown as it is, with the turn button
  const page = await open('/studio?model=/models/golf-wheel.glb');
  if (await page.locator('#turn').isHidden()) problems.push('scan: no turn button');
  await moved(page, 'scan: turn', () => page.locator('#turn').dispatchEvent('click'));
  await page.close(); console.log('ok scan');
}
{ // last, because under software rendering the reel's second reveal holds the browser for minutes and nothing else can open
  // the reel: fly-in, three mods, lights, reveal, then round again
  const page = await open('/studio?showcase=1');
  await page.waitForFunction(() => !document.getElementById('shot').hidden, null, { timeout: 60000 });
  await page.waitForFunction(() => document.getElementById('shot').hidden, null, { timeout: 60000 });
  await page.close(); console.log('ok showcase');
}
await browser.close(); server.close();
if (problems.length) { console.log('FAIL\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('PASS'); process.exit(0);
