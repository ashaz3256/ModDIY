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
