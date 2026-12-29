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
  // "Find all parts" hands the finder the catalogue's search words for each pick, not the words on the card
  await page.evaluate(() => window.__test.setPick({ wheels: 'wheels_gloss_black', tint: 'tint_rear' }));
  const sent = JSON.parse(new URL(await page.evaluate(() => window.__test.finderUrl()), base).searchParams.get('mods')).map(m => m.mod);
  if (JSON.stringify(sent) !== JSON.stringify(["gloss black alloy wheels", "rear window tint film"])) problems.push(tag + 'finder hand-off sends ' + JSON.stringify(sent));
  await page.close();
  console.log('ok ' + cars[i].file);
}
{ // a scan file: shown as it is, with the turn button
  const page = await open('/studio?model=/models/golf-wheel.glb');
  if (await page.locator('#turn').isHidden()) problems.push('scan: no turn button');
  await moved(page, 'scan: turn', () => page.locator('#turn').dispatchEvent('click'));
  await page.close(); console.log('ok scan');
}
{ // loading: a progress card and a stand-in while a model is on its way; a clear message when it does not arrive; never an empty pad
  const golf = cars.findIndex(c => c.id === 'vw-golf-mk6'), other = cars.findIndex(c => c.id === 'bmw-1-series-f20');
  const fresh = async () => { const page = await context.newPage(); page.on('pageerror', e => problems.push('loading: ' + e)); return page; };
  const card = page => page.evaluate(() => window.__test.loading()), pad = page => page.evaluate(() => window.__test.onPad());
  const settled = page => page.waitForFunction(() => window.__test && window.__test.loading().state !== 'loading' && window.__test.onPad() !== 'ghost' && window.__test.onPad() !== 'empty', null, { timeout: 120000 });

  // 1. a slow model: the card is up with a percentage, a stand-in is on the pad, and both go when the car arrives
  let page = await fresh(), hold;
  const held = new Promise(r => { hold = r; });
  await page.route('**/models/golf.glb', async r => { if (r.request().method() !== 'GET') return r.continue(); await held; r.continue(); });
  await page.goto(base + '/studio?demo=' + golf, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__test && window.__test.loading().shown, null, { timeout: 120000 });
  let c = await card(page);
  if (c.state !== 'loading' || c.bad || !/^Loading the 3D model · \d+%$/.test(c.text)) problems.push('loading: while waiting the card says ' + JSON.stringify(c));
  if (await pad(page) !== 'ghost') problems.push('loading: while waiting the pad holds "' + await pad(page) + '", expected the stand-in');
  if (await page.locator('#loadingBar').getAttribute('aria-valuenow') === null) problems.push('loading: the bar gives no value to a screen reader');
  hold(); await settled(page);
  c = await card(page);
  if (c.shown || c.state !== 'ready' || await pad(page) !== 'car') problems.push('loading: after arriving, card ' + JSON.stringify(c) + ', pad ' + await pad(page));
  await page.close();

  // 2. the model file is gone: a plain message, no "Try again" (it would be just as gone), and the standard car on the pad
  page = await fresh();
  await page.route('**/models/golf.glb', r => r.request().method() === 'GET' ? r.fulfill({ status: 404, body: 'Not found' }) : r.continue());
  await page.goto(base + '/studio?demo=' + golf, { waitUntil: 'commit', timeout: 120000 }); await settled(page);
  c = await card(page);
  if (!c.shown || !c.bad || c.retry || c.text !== 'The 3D model for this car is missing from the site. Showing our standard car instead.') problems.push('missing model: card ' + JSON.stringify(c));
  if (await pad(page) !== 'fallback') problems.push('missing model: the pad holds "' + await pad(page) + '"');
  await page.close();

  // 3. the connection drops: a message with "Try again", and trying again once it is back brings the car
  page = await fresh(); let down = true;
  await page.route('**/models/golf.glb', r => down && r.request().method() === 'GET' ? r.abort('connectionfailed') : r.continue());
  await page.goto(base + '/studio?demo=' + golf, { waitUntil: 'commit', timeout: 120000 }); await settled(page);
  c = await card(page);
  if (!c.bad || !c.retry || !/could not be downloaded\. Check your connection and try again\. Showing our standard car instead\.$/.test(c.text)) problems.push('dropped connection: card ' + JSON.stringify(c));
  if (await pad(page) !== 'fallback') problems.push('dropped connection: the pad holds "' + await pad(page) + '"');
  down = false; await page.locator('#loadingRetry').dispatchEvent('click');
  await page.waitForFunction(() => window.__test.onPad() === 'car', null, { timeout: 120000 }).catch(() => problems.push('dropped connection: "Try again" did not bring the car'));
  c = await card(page); if (c.shown) problems.push('dropped connection: the card is still up after the car arrived: ' + JSON.stringify(c));
  await page.close();

  // 4. changing to a car that will not load: the message, and the car that was there stays
  page = await fresh();
  await page.route('**/models/bmw.glb', r => r.request().method() === 'GET' ? r.abort('connectionfailed') : r.continue());
  await page.goto(base + '/studio?demo=' + golf, { waitUntil: 'commit', timeout: 120000 }); await settled(page);
  const named = () => page.evaluate(() => document.getElementById('carName').textContent + ' / ' + window.__test.state().paint), before = await named();
  await page.locator('#demoCars button', { hasText: cars[other].name }).dispatchEvent('click');
  await page.waitForFunction(() => window.__test.loading().state === 'failed', null, { timeout: 120000 });
  c = await card(page);
  if (!c.bad || !c.retry || /standard car/.test(c.text)) problems.push('change of car: card ' + JSON.stringify(c));
  if (await pad(page) !== 'car' || await named() !== before || !/golf/i.test(before)) problems.push('change of car: the car that was showing did not stay');
  await page.close();

  // 5. the mod menu's data does not arrive, so the studio's script cannot start: the page says so and offers a reload
  page = await context.newPage();                     // (page errors are expected here: that is the case being tested)
  await page.route('**/api/mods-catalogue', r => r.abort('connectionfailed'));
  await page.goto(base + '/studio?demo=' + golf, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => !document.getElementById('loading').hidden, null, { timeout: 60000 }).catch(() => problems.push('no menu data: the page said nothing'));
  const dead = await page.evaluate(() => ({ text: document.getElementById('loadingText').textContent, button: document.getElementById('loadingRetry').textContent, hidden: document.getElementById('loadingRetry').hidden, started: !!window.__studio }));
  if (dead.started || dead.hidden || dead.button !== 'Reload' || !/^The studio could not start\./.test(dead.text)) problems.push('no menu data: ' + JSON.stringify(dead));
  await page.close(); console.log('ok loading');
}
{ // the reel: fly-in, three mods, lights, then round again, all in 3D (it once ended on a saved picture of the owner's car)
  const page = await open('/studio?showcase=1');
  const on = () => { const p = window.__test.state().pick; return p.wrap === 'wrap_deep_blue' && p.wheels === 'wheels_bronze' && p.stance === 'lowered'; }, off = () => !Object.values(window.__test.state().pick).some(Boolean);
  await page.waitForFunction(on, null, { timeout: 60000 });
  await page.waitForFunction(off, null, { timeout: 60000 });
  await page.waitForFunction(on, null, { timeout: 60000 });
  await page.close(); console.log('ok showcase');
}
await browser.close(); server.close();
if (problems.length) { console.log('FAIL\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('PASS'); process.exit(0);
