// Warm-up timer (/warm-up): docs/WARM_UP.md. No network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ENGINES, TURBO, WEATHER, clock, engineFrom, plan, readName, stageAt, tips, weatherFor, words } from '../public/warm-up.js';
import { HANDBOOKS, handbookFor, makeOf, turboFor } from '../public/warm-up-cars.js';
import { mockLookup } from '../lib/scan/reg.mjs';

test('how long to sit and drive gently', () => {
  assert.deepEqual(plan({ engine: 'petrol', turbo: 'no', weather: 'mild' }), { sit: 30, gentle: 5, revs: 3000 });
  assert.deepEqual(plan({ engine: 'diesel', turbo: 'no', weather: 'freezing' }), { sit: 60, gentle: 12, revs: 2000 });
  assert.equal(plan({ engine: 'carb', weather: 'freezing' }).sit, 180);
  assert.equal(plan({ engine: 'hybrid' }).sit, 0); assert.ok(plan({ engine: 'hybrid' }).gentle > 0);
  assert.deepEqual(plan({ engine: 'electric', weather: 'freezing' }), { sit: 0, gentle: 0, revs: null });
  assert.deepEqual(plan({ turbo: 'unsure' }), plan({ turbo: 'yes' }), 'not sure gets the careful answer');
  for (const engine of Object.keys(ENGINES)) for (const turbo of Object.keys(TURBO)) {
    const by = (parked) => Object.keys(WEATHER).map((weather) => plan({ engine, turbo, weather, parked }));
    const [freezing, cold, mild] = by('cold');
    assert.ok(freezing.sit >= cold.sit && cold.sit >= mild.sit && freezing.gentle >= cold.gentle && cold.gentle >= mild.gentle);
    assert.ok(freezing.sit <= 180, 'never tells anyone to idle for longer than three minutes');
    assert.ok(by('warm').every((p) => p.sit <= mild.sit && p.gentle <= mild.gentle));
  }
});

test('the DVLA’s words and typed names', () => {
  assert.equal(engineFrom('Petrol', 2012), 'petrol'); assert.equal(engineFrom('PETROL', 1985), 'carb'); assert.equal(engineFrom('Diesel', 1985), 'diesel');
  assert.equal(engineFrom('Hybrid Electric', 2020), 'hybrid'); assert.equal(engineFrom('Electricity', 2021), 'electric'); assert.equal(engineFrom('Steam', 1920), null); assert.equal(engineFrom(null), null);
  assert.deepEqual(readName('VW Golf 2.0 TDI'), { engine: 'diesel' }); assert.deepEqual(readName('BMW 320d'), { engine: 'diesel' });
  assert.deepEqual(readName('Ford Fiesta 1.0 EcoBoost'), { turbo: 'yes' }); assert.deepEqual(readName('Tesla Model 3'), { engine: 'electric' });
  assert.deepEqual(readName('Hyundai Ioniq Hybrid'), { engine: 'hybrid' }); assert.deepEqual(readName('1972 Mini Cooper'), { engine: 'carb' });
  for (const n of ['Hyundai i30', 'Peugeot 2008', 'Ford Focus', 'Seat Leon', '']) assert.deepEqual(readName(n), {}, n);
});

test('the clock decides the stage, so nothing is lost while the phone is locked', () => {
  const run = { sit: 30, gentle: 10, started: 1000, setOff: null };
  assert.equal(stageAt(run, 1000).left, 30); assert.equal(stageAt(run, 16000).done, 0.5); assert.equal(stageAt(run, 31000).stage, 'ready'); assert.equal(stageAt(run, 91000).over, 60);
  const off = { ...run, setOff: 40000 };
  assert.equal(stageAt(off, 40000).left, 600); assert.equal(stageAt(off, 639000).stage, 'gentle'); assert.equal(stageAt(off, 640000).stage, 'warm');
  assert.equal(clock(150), '2:30'); assert.equal(clock(0.2), '0:01'); assert.equal(words(30), '30 seconds'); assert.equal(words(60), '1 minute'); assert.equal(words(150), '2 minutes 30 seconds');
  assert.equal(weatherFor(new Date(2027, 0, 5)), 'cold'); assert.equal(weatherFor(new Date(2027, 6, 5)), 'mild');
});

test('the page keeps people safe and says which numbers are ours', () => {
  const html = readFileSync(new URL('../public/warm-up.html', import.meta.url), 'utf8');
  assert.match(html, /Never run it in a closed garage/); assert.match(html, /Stay with the car/); assert.match(html, /our own estimates/); assert.match(html, /follow the handbook/);
  assert.ok(tips({ engine: 'petrol', weather: 'freezing' }).some((t) => /Clear every window/.test(t)));
  assert.ok(!tips({ engine: 'electric' }).some((t) => /rev it/.test(t)));
});

test('each car gets its maker’s handbook advice', () => {
  const at = (make, weather, engine = 'petrol') => plan({ engine, weather, book: handbookFor(make) }).sit;
  assert.equal(at('BMW', 'cold'), 10); assert.equal(at('Nissan', 'cold'), 30); assert.equal(at('NISSAN', 'freezing'), 60); assert.equal(at('Lada', 'cold'), 30, 'no handbook: the general answer');
  assert.equal(at('Ford', 'mild', 'carb'), 120, 'an old carburettor car keeps its own rule'); assert.equal(at('Nissan', 'cold', 'hybrid'), 0);
  for (const [make, b] of Object.entries(HANDBOOKS)) { assert.match(b.url, /^https?:/, make); assert.ok(b.says && b.from && b.sit >= 10 && b.freezing >= b.sit && b.freezing <= 60, make); }
});

test('the maker from a typed name, and the turbo from the engine size', async () => {
  for (const [name, make] of [['vw polo', 'VOLKSWAGEN'], ['Golf GTI', 'VOLKSWAGEN'], ['2014 Mercedes A Class', 'MERCEDES-BENZ'], ['Škoda Fabia', 'SKODA'], ['fiesta st', 'FORD'], ['Fiat 500', 'FIAT'], ['Mini Cooper', 'MINI'], ['my car', null], ['', null]]) assert.equal(makeOf(name), make, name);
  const t = (make, cc, year, engine = 'petrol') => turboFor({ make, cc, year, engine });
  assert.equal(t('Ford', 1242, 2012), 'no'); assert.equal(t('BMW', 1499, 2018), 'yes'); assert.equal(t('BMW', 2979, 2004), 'no'); assert.equal(t('BMW', 2979, 2014), 'yes');
  assert.equal(t('Ford', 998, 2015), null, 'sold with and without'); assert.equal(t('Ford', 1242, 2012, 'diesel'), null); assert.equal(t('Ford', null, 2012), null);
  const { vehicle } = await mockLookup().lookupMot('MD18 BMW'); assert.equal(turboFor({ ...vehicle, engine: engineFrom(vehicle.fuel, vehicle.year) }), 'yes', 'the plate lookup gives the cc');
});

// ---- what it works out by itself (lib/warm-up.mjs) ----
const { carQuestion, createWarmUpApi, createWeather } = await import('../lib/warm-up.mjs');
const { weatherAt } = await import('../public/warm-up.js');
async function askApi(api, method, path, body, headers = {}) {
  let out; await api({ method, headers }, {}, new URL('http://x' + path), { json: (res, status, data) => { out = { status, data }; }, readBody: async () => body }); return out;
}

test('the AI is only asked about cars, answers are kept, and a failure leaves the page its own guess', async () => {
  assert.deepEqual(carQuestion({ make: 'Ford', cc: 998, year: 2016, fuel: 'Petrol', reg: 'x' }), { make: 'Ford', cc: 998, year: 2016, fuel: 'Petrol' });
  assert.equal(carQuestion({ name: 'my car AB12 CDE' }), null); assert.equal(carQuestion({ name: 'a' }), null);
  let calls = 0, answer = { engine: 'petrol', turbo: 'yes' };
  const make = () => createWarmUpApi({ limit: async () => {}, providers: { chat: async () => { calls++; if (answer instanceof Error) throw answer; return answer; } } });
  const api = make(), ask = (a, name) => askApi(a, 'POST', '/api/warm-up/car', { name });
  assert.deepEqual((await ask(api, 'Fiesta Zetec S')).data, { engine: 'petrol', turbo: 'yes' }); await ask(api, 'fiesta zetec s'); assert.equal(calls, 1);
  answer = { engine: 'unsure', turbo: 'unsure' }; assert.deepEqual((await ask(api, 'Some car')).data, {});
  answer = { engine: 'constructor', turbo: '<b>' }; assert.deepEqual((await ask(api, 'Odd car')).data, {});
  answer = new Error('no key'); assert.deepEqual(await ask(api, 'Other car'), { status: 200, data: {} });
});

test('the weather is off until it is switched on, sends only a rough place, and is not asked for twice', async () => {
  const now = Date.parse('2027-01-10T08:10:00Z'), seen = [];
  const fetchImpl = async (url, o) => { seen.push([url, o.headers]); return new Response(JSON.stringify({ properties: { timeseries: [['2027-01-10T08:00:00Z', -1.6], ['2027-01-10T11:00:00Z', 6]].map(([time, air_temperature]) => ({ time, data: { instant: { details: { air_temperature } } } })) } }), { headers: { expires: new Date(now + 1800e3).toUTCString() } }); };
  const at = { 'x-vercel-ip-latitude': '53.48095', 'x-vercel-ip-longitude': '-2.23743' }, api = (weatherOn) => createWarmUpApi({ weatherOn, fetchImpl, now: () => now, limit: async () => {} });
  assert.deepEqual((await askApi(api(false), 'GET', '/api/warm-up/weather', null, at)).data, {}); assert.equal(seen.length, 0);
  const on = api(true); assert.deepEqual((await askApi(on, 'GET', '/api/warm-up/weather', null, at)).data, { temp: -2 }); await askApi(on, 'GET', '/api/warm-up/weather', null, at);
  assert.equal(seen.length, 1); assert.match(seen[0][0], /lat=53\.5&lon=-2\.2$/); assert.match(seen[0][1]['User-Agent'], /moddiy\.co\.uk/);
  assert.deepEqual((await askApi(on, 'GET', '/api/warm-up/weather', null)).data, {}); assert.equal(seen.length, 1);
  assert.equal(await createWeather({ fetchImpl: async () => { throw new Error('down'); } })('53', '-2'), null);
  assert.deepEqual([-3, 0, 1, 10, 11].map(weatherAt), ['freezing', 'freezing', 'cold', 'cold', 'mild']);
});
