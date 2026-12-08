import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { analyseScan, analysisSchema } from '../lib/scan/analyse.mjs';
import { BODY_SHAPES, NEAREST_CAR, readCars } from '../lib/scan/catalogue.mjs';
import { carRequest, logUnsupported, saveCarRequest } from '../lib/scan/requests.mjs';
import { CAR_SPECS } from '../lib/scan/ride.mjs';

const answer = JSON.parse(readFileSync(new URL('./fixtures/scan/golf-demo-answer.json', import.meta.url), 'utf8'));
const jpg = (n) => 'data:image/jpeg;base64,' + readFileSync(new URL('../public/demo/golf-' + n + '.jpg', import.meta.url)).toString('base64');
const photos = { front34: jpg('front'), side: jpg('left'), rear34: jpg('rear'), wheel: jpg('right') };
const run = (reply) => analyseScan({ photos }, { providers: { chat: async () => reply } });

test('every car in cars.json can be identified and has ride-height figures; every shape has a nearest car', () => {
  const ids = readCars().map((c) => c.id);
  assert.deepEqual(analysisSchema(ids).properties.car.properties.carId.enum, [...ids, 'none']);
  for (const id of ids) assert.ok(CAR_SPECS[id]?.tyreDiameterMm > 500, id);
  for (const shape of BODY_SHAPES) assert.ok(ids.includes(NEAREST_CAR[shape]), shape);
});

test('the scan only offers cars the studio lists: none in cars.json is hidden, and a hidden one is left out', () => {
  const listed = JSON.parse(readFileSync(new URL('../public/models/cars.json', import.meta.url), 'utf8'));
  assert.deepEqual(listed.filter((c) => c.hidden).map((c) => c.id), []);
  assert.deepEqual(readCars().map((c) => c.id), listed.map((c) => c.id));
  for (const c of listed) for (const f of [c.file, c.manifest]) assert.ok(existsSync(new URL('../public/models/' + f, import.meta.url)), f);
  assert.deepEqual(readCars(new URL('./fixtures/scan/models/cars-hidden.json', import.meta.url)).map((c) => c.id), ['vw-golf-mk6']);
});

test('a supported BMW is returned with its own id and standard bumper', async () => {
  const reply = structuredClone(answer);
  reply.car = { ...reply.car, make: 'BMW', model: 'M5', generation: 'F90', bodyShape: 'saloon', carId: 'bmw-m5-f90' };
  reply.frontBumper = { value: 'gti', confidence: 0.9 };
  const { build, details } = await run(reply);
  assert.equal(build.car, 'bmw-m5-f90');
  assert.equal(build.variants.frontBumper, 'standard'); // gti is a Golf bumper
  assert.deepEqual(details.support, { supported: true });
});

test('an unsupported car gets a clear message and the nearest body shape, and is logged', async () => {
  const reply = structuredClone(answer);
  reply.car = { ...reply.car, make: 'Ford', model: 'Focus', generation: 'Mk3', bodyShape: 'estate', carId: 'none' };
  const { build, details } = await run(reply);
  assert.equal(build.car, null);
  assert.equal(build.confidence.car, 0);
  assert.equal(details.support.supported, false);
  assert.equal(details.support.nearest, 'bmw-m5-f90');
  assert.match(details.support.message, /^Ford Focus Mk3 is not supported yet\. .*BMW M5 F90/);
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url: String(url), body: JSON.parse(init.body) }); return { ok: true }; };
  assert.equal(await logUnsupported(details, { token: 't', supabaseUrl: 'https://db.example.test', supabaseAnonKey: 'a', fetchImpl }), true);
  assert.equal(calls[0].url, 'https://db.example.test/rest/v1/car_requests?on_conflict=car_key,user_id');
  assert.deepEqual(calls[0].body, { make: 'Ford', model: 'Focus', generation: 'Mk3', body_shape: 'estate', year: null, source: 'scan', car_key: 'ford|focus|' });
  // a supported car, no accounts, or a failing database: nothing logged, the scan never fails over it
  assert.equal(await logUnsupported({ support: { supported: true } }, { token: 't', supabaseUrl: 'x', supabaseAnonKey: 'a', fetchImpl }), false);
  assert.equal(await logUnsupported(details, { token: 't', supabaseUrl: '', supabaseAnonKey: '' }), false);
  assert.equal(await logUnsupported(details, { token: 't', supabaseUrl: 'https://db.example.test', supabaseAnonKey: 'a', fetchImpl: async () => ({ ok: false }) }), false);
});

test('car requests are cleaned and checked', async () => {
  assert.deepEqual(carRequest({ make: ' Mazda ', model: 'MX-5\n', bodyShape: 'spaceship', year: 1999, extra: 1 }), { make: 'Mazda', model: 'MX-5', generation: null, body_shape: 'other', year: 1999, source: 'request', car_key: 'mazda|mx-5|1999' });
  assert.throws(() => carRequest({ make: 'Mazda' }), (e) => e.status === 400);
  // the shared table (docs/CAR_REQUESTS.md) needs a make of at least 2 letters, as the public form does
  assert.throws(() => carRequest({ make: 'A', model: 'B' }), (e) => e.status === 400);
  assert.equal(carRequest({ make: 'MG', model: 'B', year: 3000 }).year, null);
  await assert.rejects(saveCarRequest(carRequest({ make: 'MG', model: 'B' }), { token: '', supabaseUrl: 'x', supabaseAnonKey: 'a' }), (e) => e.status === 401);
});
