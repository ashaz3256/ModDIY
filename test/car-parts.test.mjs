import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { PARTS, partInfo } from '../public/car-parts.js';
import { openCar, cars } from './engine-harness.mjs';

const catalogue = JSON.parse(await readFile(new URL('../data/mods-catalogue.json', import.meta.url), 'utf8'));
const cats = new Set(catalogue.categories.map(c => c.id));

test('every part a person can tap has a name, what it does, things to check and a tip', () => {
  assert.ok(Object.keys(PARTS).length >= 18);
  for (const [id, p] of Object.entries(PARTS)) {
    assert.ok(p.name && p.does.length > 20 && p.tip.length > 20, id);
    assert.ok(Array.isArray(p.watch) && p.watch.length >= 2 && p.watch.every(w => typeof w === 'string' && w.length > 8), id);
    assert.equal(typeof p.check, 'boolean', id);
  }
  assert.equal(partInfo('wheels').name, 'Wheels'); assert.equal(partInfo('made-up'), null);
});

test('a part only points at a mod category the menu has and a guide page that exists', async () => {
  for (const [id, p] of Object.entries(PARTS)) {
    if (p.mods !== null) assert.ok(cats.has(p.mods), id + ': ' + p.mods);
    if (p.guide !== null) { assert.match(p.guide, /^\/guides\/[a-z0-9-]+$/, id); await access(new URL('../public' + p.guide + '.html', import.meta.url)); }
  }
});

for (const entry of cars) {
  test(entry.id + ': a point on the car is told apart as a part the page knows', async () => {
    const { car, root, THREE } = await openCar(entry.id);
    root.updateMatrixWorld(true);
    const shell = car.shell(), mid = shell.getCenter(new THREE.Vector3()), nose = car.nose();
    const along = k => mid.clone().addScaledVector(nose, k * shell.getSize(new THREE.Vector3()).dot(new THREE.Vector3(Math.abs(nose.x), 0, Math.abs(nose.z))) / 2);
    const plain = new THREE.Mesh(), none = new THREE.MeshStandardMaterial();         // a piece no role claims: told by where it is
    const at = (k, y) => { const p = along(k); p.y = shell.max.y * y; return car.partOf(plain, none, p); };
    assert.equal(at(0, 0.95), 'roof');
    assert.equal(at(0.95, 0.3), 'frontBumper');
    assert.equal(at(0.7, 0.6), 'bonnet');
    assert.equal(at(-0.95, 0.3), 'rearBumper');
    assert.equal(at(-0.9, 0.6), 'tailgate');
    for (const id of [at(0, 0.5), at(0.2, 0.1), at(-0.5, 0.7)]) assert.ok(PARTS[id], id + ' is a part with a card');
  });
}
