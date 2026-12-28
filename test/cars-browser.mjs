// The car library from end to end in a real browser, with made-up cars: the pipeline prepares them, the review page approves
// them, and the app shows them on a computer and a phone. No network and no real models. Needs Chrome.
//   npm run test:cars            (add --shots=<folder> to keep pictures)
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { memoryCarFlags } from '../lib/cars.mjs';
import { readCars } from '../scripts/cars/csv.mjs';
import { modelIO } from '../scripts/cars/io.mjs';
import { openBrowser, takePictures } from '../scripts/cars/pictures.mjs';
import { privateCars } from '../scripts/cars/private.mjs';
import { createReviewServer } from '../scripts/cars/review.mjs';
import { main } from '../scripts/cars/run.mjs';
import { openStore, writeJson } from '../scripts/cars/store.mjs';
import { CSV_HEAD, csvRow, fakeCar, FAKE_SIZE, readyForReview } from './car-fixture.mjs';

for (const k of Object.keys(process.env)) if (/SUPABASE|OWNER_EMAILS|VERCEL/.test(k)) delete process.env[k];
const shots = process.argv.find((a) => a.startsWith('--shots='))?.slice(8), dir = await mkdtemp(join(tmpdir(), 'moddiy-cars-browser-')), store = openStore(join(dir, '.cars')), release = { publicFile: join(dir, 'data/cars-public.json'), lockFile: join(dir, 'data/cars-lock.json') };
const cars = readCars([CSV_HEAD, csvRow(1, 'Testa', 'Hatch 1998', 'public', { start: '1' }), csvRow(2, 'Molto', 'Coupe', 'public', { type: 'Coupe' }), csvRow(3, 'Secreta', 'Hidden GT', 'prototype', { type: 'Coupe' }), csvRow(4, 'Testa', 'Mystery', 'public')].join('\n')), [hatch, coupe, secret, mystery] = cars;
const T0 = Date.now(); let n = 0; const ok = (what) => console.log(`ok ${++n} - ${what} (${((Date.now() - T0) / 1000).toFixed(1)} s)`), open = [], up = async (server) => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); open.push(server); return 'http://127.0.0.1:' + server.address().port; };
const browser = await openBrowser(), errors = [];
async function newPage(o = {}) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', ...o }); p.setDefaultTimeout(30000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('response', (r) => { if (r.status() >= 400 && !p.expect404) errors.push(r.status() + ' ' + new URL(r.url()).pathname); });
  await p.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort()); return p;
}
const shown = (p, slug) => p.waitForFunction((s) => window.shownCar === s, slug), held = (p) => p.evaluate(() => window.library.held()), looks = async (p) => { await p.evaluate(() => scrollTo(0, 0)); return shot(p); }, shot = async (p) => sharp(await p.locator('#view').screenshot()).removeAlpha().raw().toBuffer();
// share of dots that changed between two pictures, in 100, and how much greener the changed ones are
const differ = (a, b) => { let c = 0, green = 0; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) { c++; green += (b[i + 1] - b[i]) - (a[i + 1] - a[i]); } return { share: c / (a.length / 3) * 100, green: green / Math.max(1, c) }; };

try {
  // ---------- the pipeline ----------
  await store.ready(); await mkdir(join(dir, 'data')); await writeJson(store.at('car-sizes.json'), { cars: Object.fromEntries(cars.map((c) => [c.uid, FAKE_SIZE])) });
  // two cars go through all of it; the other two are taken as far without the pictures, which are the slow part
  for (const c of [secret, mystery]) await readyForReview(store, c, c === mystery ? { named: false, plate: false, badge: false } : {});
  for (const [c, o] of [[hatch, {}], [coupe, { size: 100, nose: -1 }]]) await writeFile(store.original(c.uid), await (await modelIO()).writeBinary(await fakeCar({ uid: c.uid, ...o })));
  const real = globalThis.fetch, asked = []; globalThis.fetch = async (url, o) => { if (String(url).startsWith('http://127.0.0.1')) return real(url, o); asked.push(String(url)); return new Response(JSON.stringify({ name: 'x', isDownloadable: true, license: { slug: 'by' }, tags: [], user: {} })); };
  const run = await main([], { store, cars, release, log: () => {}, env: {} }).finally(() => { globalThis.fetch = real; });
  assert.deepEqual(run.count, { ready: 3, 'view only': 1 }, JSON.stringify(run.results.map((r) => [r.outcome, r.why]))); assert.ok(asked.every((u) => !/download/.test(u)));
  const report = (await store.state(hatch.uid)).report; assert.deepEqual(report.can, { paint: true, wheels: true, ride: true }); assert.ok(report.ride.lowest.stock < 0 && report.looks < 3); assert.deepEqual(report.flags.filter((f) => f.kind === 'engine'), []);
  for (const f of ['thumb', 'front', 'side', 'rear']) { const s = await sharp(store.work(coupe.uid, f + '.webp')).stats(); assert.ok(s.channels[0].stdev > 10, f + ' has a car in it'); }
  ok('the pipeline prepared the cars, with pictures and measured ride heights');
  const again = await main([], { store, cars, release, log: () => {}, env: {} }); assert.deepEqual(again.count, { ready: 3, 'view only': 1 }); ok('a second run had nothing to do');

  // ---------- the review page ----------
  let base = ''; const review = createReviewServer(store, { cars: async () => cars, release, draw: (uid, out, hide) => takePictures({ base, uid, dir: out, sharp, browser, hide }) }); base = await up(review);
  const r = await newPage({ viewport: { width: 1440, height: 1100 } });
  for (const c of cars) {
    await r.goto(base + '/#' + c.uid.slice(0, 8)); await r.reload(); await r.waitForFunction(() => window.review?.engine.car); await r.getByRole('heading', { name: c.name }).waitFor(); assert.ok(await r.locator('#work').getByText(c.release === 'public' ? /^Public/ : /^Prototype/).first().isVisible());
    await r.getByRole('button', { name: 'Approve', exact: true }).click(); await r.waitForFunction(() => /^Approved/.test(document.getElementById('said')?.textContent || ''));
  }
  if (shots) await r.screenshot({ path: join(shots, 'review.png'), fullPage: true }); await r.close();
  assert.deepEqual(JSON.parse(await readFile(release.publicFile, 'utf8')).cars.map((c) => c.slug), [coupe, hatch, mystery].map((c) => c.slug)); ok('all four approved on the review page; only the three public ones are on the public list');

  // ---------- the app ----------
  const flags = memoryCarFlags(), catalogue = await readCatalogue(), site = await up(createApp(catalogue, { carsDir: store.root, carsRoot: dir, carFlags: flags, env: {} }));
  for (const [name, o] of [['computer', {}], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
    const p = await newPage(o), visible = () => p.locator('#cars li:visible').count(), files = []; p.on('request', (q) => { if (/\.glb/.test(q.url())) files.push(new URL(q.url()).pathname); });
    await p.goto(site + '/cars'); assert.equal(await visible(), 3); assert.deepEqual(files, [], 'no 3D is loaded for the list');
    await p.fill('#q', 'hatch 98'); assert.equal(await visible(), 1); await p.fill('#q', ''); await p.selectOption('#make', 'Testa'); assert.equal(await visible(), 2); await p.selectOption('#type', 'Coupe'); assert.equal(await visible(), 0); assert.match(await p.locator('#noneHead').textContent(), /No cars match/);
    await p.selectOption('#make', ''); assert.equal(await visible(), 1); await p.selectOption('#type', ''); await p.fill('#q', 'Ford Transit'); assert.match(await p.locator('#none').textContent(), /don’t have “Ford Transit” yet.*approximation/s); assert.equal(await p.getAttribute('#noneAsk', 'href'), '/request-car?make=Ford&model=Transit');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling'); ok(name + ': the picker searches, filters and says when it has no match');

    await p.click('#noneShape'); await shown(p, 'shape:suv'); assert.match(await p.locator('#near').innerText(), /This is an approximation\..*Ford Transit.*: SUV\./s); assert.ok(await p.locator('#wheels').isHidden() && await p.locator('#credit').isHidden()); if (shots) await p.screenshot({ path: join(shots, name + '-shape.png') }); ok(name + ': a car we do not have is shown as the closest shape, and says so');

    await p.goto(site + '/cars/' + hatch.slug); await shown(p, hatch.slug); const level = name === 'phone' ? 'mobile' : 'high'; assert.deepEqual(files.filter((f) => /hatch/.test(f)), [`/api/cars/${hatch.slug}/files/${level}.glb`], 'only the ' + level + ' version');
    await p.locator('[data-view=side]').click(); await p.waitForTimeout(400); const stock = await looks(p); await p.locator('.swatches button[aria-label*=green i]').click(); await p.waitForTimeout(400); const green = differ(stock, await looks(p)); assert.ok(green.share > 3 && green.green > 15, 'paint: ' + JSON.stringify(green));
    await p.click('#reset'); await p.waitForTimeout(400); assert.ok(differ(stock, await looks(p)).share < 0.5, 'and back again');
    await p.locator('.swatches button').nth(2).click(); await p.click('#reset'); assert.ok(await p.evaluate(() => { const e = document.activeElement, b = e.getBoundingClientRect(), at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e.matches('#paints button') && e.contains(at); }), 'the keyboard is put back on the paint, where it can be seen');
    await p.locator('#wheelList button').nth(3).click(); await p.waitForTimeout(400); const wheels = differ(stock, await looks(p)).share; assert.ok(wheels > 0.3, 'wheels: ' + wheels); await p.click('#reset');
    await p.locator('#rideBar').fill(await p.getAttribute('#rideBar', 'min')); assert.match(await p.locator('#rideSays').textContent(), /^\d+ mm lower$/); await p.waitForTimeout(400); const ride = differ(stock, await looks(p)).share; assert.ok(ride > 0.2, 'ride height: ' + ride); await p.click('#reset');
    assert.match(await p.locator('#credit').innerText(), /by Nobody, licensed under CC BY 4\.0.*Modified by ModDIY.*Report a model/s); if (shots) await p.screenshot({ path: join(shots, name + '-car.png'), fullPage: true }); ok(name + `: paint, wheels and ride height all change the picture (${level} version)`);

    const go = async (c) => { await p.locator('#others a', { hasText: c.make + ' ' + c.model }).click(); await shown(p, c.slug); await p.waitForTimeout(300); return held(p); }, first = await go(coupe), seen = []; for (let i = 0; i < 4; i++) { await go(hatch); seen.push(await go(coupe)); }
    for (const s of seen) assert.deepEqual(s, first, 'memory grew: ' + JSON.stringify([first, ...seen])); assert.equal(new URL(p.url()).pathname, '/cars/' + coupe.slug); await p.goBack(); await shown(p, hatch.slug); assert.equal(await p.locator('#name').textContent(), hatch.name); ok(name + ': nine changes of car, and no more memory held than after the first');
    await go(mystery); for (const s of ['#paint', '#wheels', '#ride']) assert.ok(await p.locator(s).isHidden(), s); assert.ok(await p.locator('#only').isVisible()); ok(name + ': the car we were unsure about can only be looked at');
    await p.close();
  }
  const p = await newPage(); await p.goto(site + '/credits'); await p.locator('#library li').first().waitFor(); assert.equal(await p.locator('#library li').count(), 3); assert.match(await p.locator('#library').innerText(), /Testa Hatch 1998.*by Nobody, licensed under CC BY 4\.0.*Modified by ModDIY/s); ok('the credits page lists every car, its maker and that it was modified');
  await p.goto(site + '/request-car?make=Ford&model=Transit'); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('form input')].map((i) => i.value).filter((v) => /^(Ford|Transit)$/.test(v))), ['Ford', 'Transit']); ok('the request form is filled in with the car they looked for');
  // with no accounts set up, the person at this computer is the owner (lib/cars.mjs isOwner)
  await p.goto(site + '/cars#owner'); await p.getByRole('button', { name: 'Take it down: ' + hatch.name }).click(); await p.getByRole('button', { name: 'Put it back: ' + hatch.name }).waitFor(); p.expect404 = true; assert.equal((await p.goto(site + '/cars/' + hatch.slug)).status(), 404); assert.equal((await p.request.get(site + `/api/cars/${hatch.slug}/files/high.glb`)).status(), 404); await p.goto(site + '/cars'); assert.equal(await p.locator('#cars li').count(), 2); ok('one tap by the owner takes a car down: list, page and file');
  assert.ok(!/secreta/i.test(await p.content())); assert.equal((await p.goto(site + '/cars/' + secret.slug)).status(), 404); p.expect404 = false;
  const own = await up(createApp(catalogue, { carsDir: store.root, carsRoot: dir, carFlags: memoryCarFlags(), privateCars: () => privateCars(store, cars), env: {} })); await p.goto(own + '/cars/' + secret.slug); await shown(p, secret.slug); assert.ok(await p.locator('#paint').isVisible() && await p.locator('#wheels').isVisible() && await p.locator('#ride').isVisible()); ok('the prototype works fully on this computer only, and is not on the site');
  assert.deepEqual(errors, []); ok('no errors on any page');
} finally { await browser.close(); for (const s of open) { s.close(); s.closeAllConnections(); } await rm(dir, { recursive: true, force: true }); }
process.exit(0);
