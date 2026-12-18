import assert from 'node:assert/strict';
import test from 'node:test';
import { BUMPERS, readCars } from '../lib/scan/catalogue.mjs';
import { validateBuild } from '../lib/scan/builds.mjs';
import { CARS, canSave, confirmField, editField, needsConfirm, preparedPreview, rideLabel } from '../public/scan/confirm.js';

const scanned = () => ({
  schema: 1, car: 'vw-golf-mk6', source: 'scan',
  paint: { hex: '#828484', finish: 'metallic' }, wheels: { style: 'aftermarket', hex: '#3a3b3d' },
  rideOffsetMm: -15, variants: { frontBumper: 'standard' }, tint: { rear: true }, mods: [],
  confidence: { car: 0.93, paint: 0.8, wheels: 0.55, rideOffsetMm: 0.35, variants: 0.8, tint: 0.7, mods: 0.6 },
  confirmedByUser: [],
});

test('the browser car list matches the server catalogue', () => {
  assert.deepEqual(CARS.map((c) => c.id), readCars().map((c) => c.id));
  for (const c of CARS) assert.deepEqual(c.bumpers, BUMPERS[c.id] || ['standard'], c.id);
  for (const c of CARS) assert.equal(c.file, readCars().find((x) => x.id === c.id) && { 'vw-golf-mk6': 'golf.glb', 'bmw-m5-f90': 'm5.glb', 'bmw-1-series-f20': 'bmw.glb', 'ford-fiesta-mk7': 'fiesta.glb', 'audi-a3-8y': 'audi-a3.glb', 'honda-civic-ek9': 'honda-civic.glb' }[c.id]);
});

test('fields under 0.6 must be confirmed before saving; 0.6 itself is enough', () => {
  let b = scanned();
  assert.deepEqual(needsConfirm(b), ['wheels', 'rideOffsetMm']);
  assert.equal(canSave(b), false);
  b = confirmField(b, 'wheels');
  assert.deepEqual(needsConfirm(b), ['rideOffsetMm']);
  b = editField(b, 'rideOffsetMm', -40);
  assert.equal(b.rideOffsetMm, -40);
  assert.deepEqual(b.confirmedByUser, ['wheels', 'rideOffsetMm']);
  assert.equal(canSave(b), true);
  // the saved record passes the server's checks
  assert.deepEqual(validateBuild(b).confirmedByUser, ['wheels', 'rideOffsetMm']);
});

test('a missing paint colour or car always needs the user, whatever the confidence says', () => {
  const b = { ...scanned(), car: null, paint: { hex: null, finish: 'gloss' }, confidence: { ...scanned().confidence, car: 0.9, paint: 0.9 } };
  assert.deepEqual(needsConfirm(b).slice(0, 2), ['car', 'paint']);
  assert.equal(canSave(confirmField(confirmField(confirmField(confirmField(b, 'car'), 'paint'), 'wheels'), 'rideOffsetMm')), false); // still no colour
  const fixed = editField(b, 'paint', { hex: '#112233' });
  assert.equal(fixed.paint.finish, 'gloss');
  assert.ok(!needsConfirm(fixed).includes('paint'));
});

test('changing the car drops a bumper variant the new car does not have', () => {
  const b = editField({ ...scanned(), variants: { frontBumper: 'gti' } }, 'car', 'bmw-m5-f90');
  assert.deepEqual(b.variants, { frontBumper: 'standard' });
  assert.ok(b.confirmedByUser.includes('car'));
  assert.deepEqual(editField(scanned(), 'variants', { frontBumper: 'r' }).variants, { frontBumper: 'r' });
});

test('labels and the studio preview hand-off', () => {
  assert.equal(rideLabel(0), 'Standard height');
  assert.equal(rideLabel(-30), '30 mm lower than standard');
  assert.equal(rideLabel(10), '10 mm higher than standard');
  assert.deepEqual(preparedPreview(scanned(), ''), { file: 'golf.glb', name: 'VW Golf Mk6', paint: '#828484', wheels: '#3a3b3d' });
  assert.equal(preparedPreview({ ...scanned(), car: null, wheels: { style: 'unknown', hex: null } }, 'My car').wheels, '#303238');
});
