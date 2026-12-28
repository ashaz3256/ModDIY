// The car library on the site (lib/cars.mjs, docs/CAR_LIBRARY.md): who may see which car, the off switch, credits and the
// report link, the picker's rules, phone or computer version, and giving memory back. Made-up cars, no network, no browser.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createCarsApi, memoryCarFlags, supabaseCarFlags } from '../lib/cars.mjs';
import { creditParts, matches, requestLink, rideText, versionFor } from '../public/car-library.js';
import { guessShape, standIn } from '../public/car-shapes.js';
import { readCars } from '../scripts/cars/csv.mjs';
import { privateCars } from '../scripts/cars/private.mjs';
import { writeRelease } from '../scripts/cars/release.mjs';
import { finish } from '../scripts/cars/finish.mjs';
import { openStore } from '../scripts/cars/store.mjs';
import { LIST, readyForReview } from './car-fixture.mjs';
import { fixture } from './finder-fixture.mjs';

const catalogue = await readCatalogue(), cars = readCars(LIST), [hatch, wagon, secret] = cars;
let dir, store;
// two approved public cars and one approved prototype; the fourth is still waiting
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'moddiy-site-')); store = openStore(join(dir, '.cars')); await mkdir(join(dir, 'data'), { recursive: true }); const reviews = {};
  for (const c of cars) { const r = await readyForReview(store, c, { named: c !== wagon }); if (c.slug === 'molto-waiting') continue; const parts = { ...r.can }; reviews[c.uid] = { decision: 'approved', key: r.key, parts, remove: [], files: await finish(store, c.uid, { allowed: parts }), at: '2026-12-28T00:00:00.000Z' }; }
  await store.saveReviews(reviews); await writeRelease(cars, store, { publicFile: join(dir, 'data/cars-public.json'), lockFile: join(dir, 'data/cars-lock.json') });
});
after(() => rm(dir, { recursive: true, force: true }));

const USERS = { owner: { id: 'o', email: 'owner@example.com', email_confirmed_at: '2026-01-01' }, unproved: { id: 'u', email: 'owner@example.com' }, other: { id: 'x', email: 'x@example.com', email_confirmed_at: '2026-01-01' } };
async function site(t, options = {}) {
  const server = createApp(catalogue, { ...fixture(), supabase: { configured: true, hasService: false, user: async (k) => USERS[k] || null }, carsDir: store.root, carsRoot: dir, carFlags: memoryCarFlags(), env: { OWNER_EMAILS: 'owner@example.com' }, ...options }).listen(0, '127.0.0.1');
  await once(server, 'listening'); t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); })); const origin = 'http://127.0.0.1:' + server.address().port;
  return async (path, { method = 'GET', body, token, headers = {} } = {}) => { const r = await fetch(origin + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers }, body: body && JSON.stringify(body) }), bytes = Buffer.from(await r.arrayBuffer()), text = bytes.toString('utf8'); return { status: r.status, headers: r.headers, bytes, text, data: /json/.test(r.headers.get('content-type') || '') ? JSON.parse(text) : null }; };
}
const page = (c) => '/cars/' + c.slug, file = (c, f) => `/api/cars/${c.slug}/files/${f}`;

test('visitors get the approved public cars, and there is no trace of a prototype anywhere', async (t) => {
  const get = await site(t), list = await get('/api/cars'); assert.deepEqual(list.data.cars.map((c) => c.slug), ['testa-hatch-1998', 'testa-wagon']);
  const picker = await get('/cars'); assert.match(picker.text, /Testa Hatch 1998/); assert.match(picker.text, /loading="lazy"/); assert.match(picker.text, /<option>Estate<\/option>/);
  for (const r of [list, picker, await get(page(hatch)), await get('/credits'), await get('/sitemap.xml'), await get('/cars/shape?car=x')]) { assert.equal(r.status, 200); assert.ok(!/secreta|hidden[ -]gt/i.test(r.text) && !r.text.includes(secret.uid)); }
  for (const c of [secret, { slug: 'molto-waiting' }, { slug: 'no-such-car' }]) for (const path of [page(c), '/api/cars/' + c.slug, file(c, 'mobile.glb'), file(c, 'high.glb'), file(c, 'manifest.json'), file(c, 'thumb.webp')]) assert.equal((await get(path)).status, 404, path);
  // nor by asking for its folder, the owner's list or the lock
  for (const path of [`/api/cars/${hatch.slug}/files/..%2f..%2f${secret.uid}%2fhigh.glb`, `/api/cars/${secret.uid}`, '/.cars/reviews.json', '/data/moddiy-cars.csv', '/data/cars-lock.json', '/data/cars-public.json']) assert.ok((await get(path)).status >= 400, path);
  // a request to switch it on finds nothing either, even from the owner
  assert.equal((await get('/api/cars/' + secret.slug + '/enabled', { method: 'POST', token: 'owner', body: { enabled: true } })).status, 404); assert.ok(!/secreta/i.test((await get('/api/cars?all=1', { token: 'owner' })).text));
});

test('a prototype that has got onto the public list is still refused by the server, and with no lock nothing is shown', async (t) => {
  const other = join(dir, 'tampered'); await mkdir(join(other, 'data'), { recursive: true }); const list = JSON.parse(await readFile(join(dir, 'data/cars-public.json'), 'utf8')), lock = await readFile(join(dir, 'data/cars-lock.json'), 'utf8');
  list.cars.push({ ...list.cars[0], uid: secret.uid, slug: secret.slug, name: secret.name }, { ...list.cars[0], uid: secret.uid, slug: 'renamed' }); await writeFile(join(other, 'data/cars-public.json'), JSON.stringify(list)); await writeFile(join(other, 'data/cars-lock.json'), lock);
  const get = await site(t, { carsRoot: other }); assert.equal((await get('/api/cars')).data.cars.length, 2); assert.equal((await get('/cars/renamed')).status, 404);
  await rm(join(other, 'data/cars-lock.json')); assert.deepEqual((await get('/api/cars')).data.cars, []); assert.match((await get('/cars')).text, /isn’t open yet/);
});

test('private mode shows prototypes on the owner’s own computer, and cannot be switched on for a deployed site', async (t) => {
  const mine = () => privateCars(store, cars), get = await site(t, { privateCars: mine }), r = await get('/api/cars'); assert.deepEqual(r.data.cars.map((c) => [c.slug, !!c.prototype]), [['secreta-hidden-gt', true], ['testa-hatch-1998', false], ['testa-wagon', false]]);
  assert.equal(r.data.cars[0].can.paint && r.data.cars[0].can.wheels && !!r.data.cars[0].can.ride, true, 'with everything a public car can do'); assert.equal((await get(file(secret, 'high.glb'))).status, 200); assert.match((await get(page(secret))).text, /noindex/);
  assert.throws(() => createCarsApi({ root: dir, carsDir: store.root, privateCars: mine, flags: memoryCarFlags(), onVercel: true }), /cannot be switched on/);
});

test('the off switch: one car is gone from the list, its page and its files at once, and only the owner can use it', async (t) => {
  const get = await site(t), set = (enabled, token) => get(`/api/cars/${hatch.slug}/enabled`, { method: 'POST', body: { enabled }, token }), everywhere = [page(hatch), '/api/cars/' + hatch.slug, file(hatch, 'mobile.glb'), file(hatch, 'thumb.webp'), file(hatch, 'manifest.json')];
  const first = await get(file(hatch, 'mobile.glb')); assert.equal(first.status, 200); assert.match(first.headers.get('cache-control'), /no-cache/);
  for (const token of [undefined, 'other', 'unproved', 'rubbish']) { assert.equal((await set(false, token)).status, 403); assert.equal((await get('/api/cars?all=1', { token })).status, 403); } assert.equal((await get(page(hatch))).status, 200);
  assert.equal((await set('no', 'owner')).status, 400); assert.equal((await set(false, 'owner')).status, 200);
  for (const path of everywhere) assert.equal((await get(path)).status, 404, path);
  assert.equal((await get(file(hatch, 'mobile.glb'), { headers: { 'if-none-match': first.headers.get('etag') } })).status, 404, 'not even "use the copy you have"');
  assert.deepEqual((await get('/api/cars')).data.cars.map((c) => c.slug), ['testa-wagon']); assert.ok(!(await get('/cars')).text.includes('Testa Hatch'));
  assert.deepEqual((await get('/api/cars?all=1', { token: 'owner' })).data.cars.map((c) => [c.slug, c.off]), [['testa-hatch-1998', true], ['testa-wagon', false]]);
  await set(true, 'owner'); for (const path of everywhere) assert.equal((await get(path)).status, 200, path); assert.equal((await get(file(hatch, 'mobile.glb'), { headers: { 'if-none-match': first.headers.get('etag') } })).status, 304);
});

test('the off switch in the database: remembered for ten seconds, and if it cannot be read no car is shown', async () => {
  let asked = 0, ok = true, now = 0; const sent = [], flags = supabaseCarFlags({ rest: async (table, o) => { if (o.method === 'POST') { sent.push([table, o.body.slug, o.body.enabled]); return { ok: true }; } asked++; return { ok, status: ok ? 200 : 500, data: [{ slug: 'a' }] }; } }, () => now), quiet = console.error;
  assert.deepEqual([...await flags.off()], ['a']); await flags.off(); assert.equal(asked, 1); now = 10001; await flags.off(); assert.equal(asked, 2);
  await flags.set('b', false); assert.deepEqual(sent, [['car_flags', 'b', false]]); await flags.off(); assert.equal(asked, 3, 'asked again straight after a change');
  now = 30000; ok = false; console.error = () => {}; try { await assert.rejects(flags.off(), (e) => e.status === 503); } finally { console.error = quiet; }
});

test('every car’s page says who made it and that it was changed, and has a way to report it', async (t) => {
  const get = await site(t), html = (await get(page(hatch))).text;
  assert.match(html, /<a href="https:\/\/sketchfab\.com\/3d-models\/0101[^"]+" rel="noopener">Testa Hatch 1998<\/a>” by Nobody, licensed under <a href="https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/"/); assert.match(html, /Modified by ModDIY: /); assert.match(html, /See the original on Sketchfab/);
  assert.match(html, /href="mailto:hello@moddiy\.co\.uk\?subject=Report%20a%20model%3A%20Testa%20Hatch%201998/); assert.match(html, /Report a model/);
  const api = (await get('/api/cars')).data.cars; for (const c of api) { assert.ok(c.credit && c.creator && /Modified by ModDIY/.test(c.changes)); assert.match(c.url, /^https:\/\/sketchfab\.com\//); } assert.match((await get('/credits')).text, /id="library"/);
  // only looking is offered where the parts were not sure enough
  assert.deepEqual(api.find((c) => c.slug === 'testa-wagon').can, { paint: false, wheels: false, ride: null }); assert.match((await get('/cars')).text, /View only/);
  assert.deepEqual(creditParts('Something else'), [{ text: 'Something else' }]); assert.match(creditParts(hatch.credit_line, [{ why: 'Remade from work by', name: 'Someone' }]).at(-1).text, /Remade from work by Someone\./);
});

test('a car we do not have: the closest shape, called an approximation, and nothing typed gets into the page as code', async (t) => {
  const get = await site(t), r = await get('/cars/shape?car=' + encodeURIComponent('Ford Transit"><script>alert(1)</script>')); assert.equal(r.status, 200); assert.match(r.text, /This is an approximation\./); assert.ok(!/<script>alert/.test(r.text)); assert.match(r.text, /noindex/);
  for (const [name, shape] of [['Ford Transit', 'suv'], ['Porsche Cayman', 'coupe'], ['Vauxhall Tigra', 'hatchback']]) assert.equal(standIn(name).type, shape, name); assert.equal(guessShape('qwerty').known, false);
  assert.equal(requestLink('land rover defender 90'), '/request-car?make=land+rover&model=defender+90'); assert.equal(requestLink(''), '/request-car');
});

test('the picker: every word has to match, filters add up, and short names work', () => {
  const car = { name: 'Volkswagen Golf Mk2 1988', make: 'Volkswagen', type: 'Hatchback' }; for (const text of ['', 'golf', 'GOLF mk2', '88 golf', 'vw golf', 'volks']) assert.ok(matches(car, { text }), text); for (const text of ['polo', 'golf mk3']) assert.ok(!matches(car, { text }), text);
  for (const text of ['rx7', 'rx-7', 'mazda rx7']) assert.ok(matches({ name: 'Mazda RX-7' }, { text }), text);
  assert.ok(matches(car, { text: 'golf', make: 'Volkswagen', type: 'Hatchback' })); assert.ok(!matches(car, { text: 'golf', make: 'BMW' })); assert.ok(!matches(car, { type: 'SUV' })); assert.equal(rideText(-15), '15 mm lower'); assert.equal(rideText(0), 'Standard');
});

test('phones, slow connections and small memories get the small version', () => {
  assert.equal(versionFor({ width: 1440, height: 900 }), 'high'); assert.equal(versionFor({ width: 390, height: 844, coarse: true }), 'mobile'); assert.equal(versionFor({ width: 844, height: 390, coarse: true }), 'mobile', 'on its side'); assert.equal(versionFor({ width: 1024, height: 1366, coarse: true }), 'high', 'a big tablet');
  for (const slow of [{ saveData: true }, { connection: '3g' }, { connection: 'slow-2g' }, { memory: 4 }]) assert.equal(versionFor({ width: 1440, height: 900, ...slow }), 'mobile');
});

test('a car taken off the turntable gives its memory back, and one stored with turned wheels stands on the floor', async () => {
  const { THREE } = await import('./engine-harness.mjs'), { placeOnPad } = await import('../public/engine/pad.js'), { freeModel } = await import('../public/engine/free.js'), gone = [], root = new THREE.Group(), mark = (o, name) => { o.addEventListener('dispose', () => gone.push(name)); return o; };
  const picture = mark(new THREE.Texture({ close: () => gone.push('bitmap') }), 'picture'), first = mark(new THREE.Texture(), 'first picture'), paint = mark(new THREE.MeshStandardMaterial({ map: picture }), 'paint'); paint.userData.factory = { map: first };
  const shape = mark(new THREE.BoxGeometry(), 'shape'); root.add(new THREE.Mesh(shape, paint), new THREE.Mesh(shape, paint)); freeModel(root); assert.deepEqual(gone.sort(), ['bitmap', 'first picture', 'paint', 'picture', 'shape'], 'each once, though two parts share them');
  const car = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1, 4)), wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 48)); body.position.y = 0.8; wheel.rotation.set(0.7, 0, Math.PI / 2, 'ZXY'); wheel.position.y = 0.3; car.add(body, wheel); placeOnPad(car);
  assert.ok(Math.abs(new THREE.Box3().setFromObject(car, true).min.y) < 1e-6); assert.ok(Math.abs(new THREE.Box3().setFromObject(wheel, true).min.y) < 0.002, 'the wheel, not the box round it, touches the floor');
});
