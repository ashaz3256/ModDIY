import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { analyseScan, analysisSchema, matchWheel } from '../lib/scan/analyse.mjs';
import { validateBuild } from '../lib/scan/builds.mjs';
import { readCars, wheelOptions } from '../lib/scan/catalogue.mjs';
import { editField } from '../public/scan/confirm.js';

// A catalogue as it will look once the engine adds factory wheel lists to cars.json (names here are test values).
const cars = readCars().map((c) => (c.id === 'vw-golf-mk6'
  ? { ...c, wheelOptions: wheelOptions({ wheelOptions: [{ id: 'golf-wheel-a', name: 'Wheel A', description: '5 twin spokes' }, { id: 'golf-wheel-b', name: 'Wheel B' }, { id: 'Bad Id', name: 'x' }, { id: 'aftermarket', name: 'clash' }] }) }
  : c));
const answer = JSON.parse(readFileSync(new URL('./fixtures/scan/golf-demo-answer.json', import.meta.url), 'utf8'));
const jpg = (n) => 'data:image/jpeg;base64,' + readFileSync(new URL('../public/demo/golf-' + n + '.jpg', import.meta.url)).toString('base64');
const photos = { front34: jpg('front'), side: jpg('left'), rear34: jpg('rear'), wheel: jpg('right') };

test('wheel lists from cars.json are cleaned; today no car has one', () => {
  assert.deepEqual(cars.find((c) => c.id === 'vw-golf-mk6').wheelOptions.map((w) => w.id), ['golf-wheel-a', 'golf-wheel-b']);
  for (const c of readCars()) assert.deepEqual(c.wheelOptions, [], c.id);
  assert.deepEqual(analysisSchema(['vw-golf-mk6']).properties.wheels.properties.factoryWheel.enum, ['none']);
  assert.deepEqual(analysisSchema(['vw-golf-mk6'], undefined, ['a', 'b', 'a']).properties.wheels.properties.factoryWheel.enum, ['a', 'b', 'none']);
});

test('matching: a listed factory wheel, else aftermarket, else unknown', () => {
  const golf = cars.find((c) => c.id === 'vw-golf-mk6');
  assert.equal(matchWheel({ style: 'factory', factoryWheel: 'golf-wheel-b' }, golf), 'golf-wheel-b');
  assert.equal(matchWheel({ style: 'factory', factoryWheel: 'none' }, golf), 'unknown');
  assert.equal(matchWheel({ style: 'factory', factoryWheel: 'golf-wheel-b' }, cars.find((c) => c.id === 'bmw-m5-f90')), 'unknown'); // not this car's
  assert.equal(matchWheel({ style: 'aftermarket', factoryWheel: 'golf-wheel-a' }, golf), 'aftermarket');
  assert.equal(matchWheel(undefined, golf), 'unknown');
});

test('the scan sends the list to the model and returns the match, with a colour from the wheel pixels', async () => {
  const reply = structuredClone(answer);
  reply.wheels = { style: 'factory', factoryWheel: 'golf-wheel-a', description: 'Wheel A', confidence: 0.8 };
  let sent;
  const { build, details } = await analyseScan({ photos }, { cars, providers: { chat: async (i, payload, o) => { sent = { payload, schema: o.schema }; return reply; } } });
  assert.deepEqual(sent.payload.wheelOptions['vw-golf-mk6'].map((w) => w.id), ['golf-wheel-a', 'golf-wheel-b']);
  assert.ok(sent.schema.properties.wheels.properties.factoryWheel.enum.includes('golf-wheel-a'));
  assert.equal(build.wheels.style, 'golf-wheel-a');
  assert.match(build.wheels.hex, /^#[0-9a-f]{6}$/);
  assert.deepEqual(details.wheelOptions['vw-golf-mk6'], [{ id: 'golf-wheel-a', name: 'Wheel A' }, { id: 'golf-wheel-b', name: 'Wheel B' }]);
  assert.equal(validateBuild({ ...build, confirmedByUser: [] }, { cars }).wheels.style, 'golf-wheel-a');
});

test('saved builds only accept this car\'s wheel ids; changing the car drops a factory wheel', () => {
  const base = { schema: 1, car: 'vw-golf-mk6', source: 'scan', paint: { hex: '#828484', finish: 'metallic' }, wheels: { style: 'golf-wheel-a', hex: null }, rideOffsetMm: 0, variants: { frontBumper: 'standard' }, tint: { rear: false }, mods: [], confidence: {}, confirmedByUser: [] };
  assert.equal(validateBuild(base, { cars }).wheels.style, 'golf-wheel-a');
  assert.throws(() => validateBuild({ ...base, car: 'bmw-m5-f90' }, { cars }), /wheels.style/);
  assert.throws(() => validateBuild(base), /wheels.style/); // today's catalogue has no wheel ids
  assert.equal(editField(base, 'car', 'bmw-m5-f90').wheels.style, 'unknown');
  assert.equal(editField({ ...base, wheels: { style: 'aftermarket', hex: null } }, 'car', 'bmw-m5-f90').wheels.style, 'aftermarket');
});
