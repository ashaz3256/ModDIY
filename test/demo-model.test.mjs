import test from 'node:test';
import assert from 'node:assert/strict';
import { demoModel } from '../public/demo-model.js';
test('typed car descriptions select the two prepared demo models', () => {
  for (const name of ['BMW', '2014 bmw 1 series 5 door', 'F20', 'BMW 1 Series']) assert.equal(demoModel(name).file, 'bmw.glb');
  for (const name of ['VW Golf', 'volkswagen GOLF mk6', '2010 golf']) assert.equal(demoModel(name).file, 'golf.glb');
  for (const name of ['', 'Fiesta', 'BMW or Golf']) assert.equal(demoModel(name), null);
});
