import test from 'node:test';
import assert from 'node:assert/strict';
import { guessShape, standIn, SHAPES } from '../public/car-shapes.js';

test('common UK cars get their real body shape', () => {
  const cases = { 'Ford Fiesta ST': 'hatchback', 'VW Golf Mk6': 'hatchback', '2014 BMW 1 Series': 'hatchback', 'Audi A4 Avant': 'estate',
    'Skoda Octavia vRS estate': 'estate', 'Nissan Qashqai': 'suv', 'Peugeot 3008': 'suv', 'Toyota Hilux': 'suv', 'Mazda MX-5': 'coupe',
    'BMW 3 Series': 'saloon', 'Tesla Model 3': 'saloon', 'Mercedes C63': 'saloon', 'Range Rover Sport': 'suv', 'Fiat 500': 'hatchback' };
  for (const [name, shape] of Object.entries(cases)) assert.equal(guessShape(name).shape, shape, name);
});
test('any text gets a usable stand-in, never nothing', () => {
  for (const name of ['', 'Banana Wagon 3000', '<script>', 'x'.repeat(500)]) {
    const s = standIn(name);
    assert.ok(SHAPES.includes(s.type), name);
    assert.ok(s.length > 3 && s.width > 1.5 && s.height > 1.2, name);
  }
  assert.equal(guessShape('Banana Wagon 3000').known, false);
  assert.equal(guessShape('Ford Focus').known, true);
});
test('a chosen shape replaces the guess', () => {
  assert.equal(standIn('Ford Focus', 'estate').type, 'estate');
  assert.equal(standIn('Ford Focus', 'nonsense').type, 'hatchback');
});
test('every stand-in shape has a car-sized default', () => {
  for (const shape of SHAPES) {
    const s = standIn('', shape);
    assert.equal(s.type, shape);
    assert.ok(s.length >= 3.5 && s.length <= 5.5 && s.height >= 1.2 && s.height <= 2, shape);
  }
});
