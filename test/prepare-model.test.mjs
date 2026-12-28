// scripts/prepare-model.mjs: the manifest it drafts for a model, and its check of a manifest against a model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkManifest } from '../public/engine/manifest.js';
import { readGlb, listParts, loadedName } from '../scripts/glb.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const run = (...args) => spawnSync(process.execPath, ['scripts/prepare-model.mjs', ...args], { cwd: ROOT, encoding: 'utf8' });
const cars = JSON.parse(readFileSync(new URL('../public/models/cars.json', import.meta.url), 'utf8'));
const real = car => JSON.parse(readFileSync(new URL('../public/models/' + car.manifest, import.meta.url), 'utf8'));

test('a draft for each model we know is a valid manifest that agrees with the hand-written one on the basics', () => {
  for (const car of cars) {
    const out = run('public/models/' + car.file, '--draft', 'draft-car', '--name', 'Draft Car');
    assert.equal(out.status, 0, car.file + ': ' + out.stderr);
    const draft = checkManifest(JSON.parse(out.stdout)), mine = real(car);
    assert.equal(draft.id, 'draft-car'); assert.equal(draft.name, 'Draft Car'); assert.equal(draft.file, car.file);
    assert.deepEqual(draft.frame, mine.frame, car.file + ': scale and which way the nose points');
    assert.equal(draft.wheels.layout, mine.wheels.layout, car.file + ': wheel layout');
    if (mine.wheels.layout === 'hubs') assert.deepEqual(draft.wheels.hubs, mine.wheels.hubs, car.file + ': which hub is which wheel');
    assert.ok(draft.roles.paint && draft.roles.rims, car.file + ': paint and rims found');
    for (const id of ['wrap', 'wheels', 'stance']) assert.ok(draft.mods.outside.includes(id), car.file + ': offers ' + id);
    assert.ok(draft.notes.length >= 3, 'the draft says what is left to do');
    // headlamps land near where they were placed by hand (within 20 cm)
    for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(draft.lights.headlamps[k] - mine.lights.headlamps[k]) < 0.2, car.file + ': headlamp ' + k + ' ' + draft.lights.headlamps[k] + ' vs ' + mine.lights.headlamps[k]);
  }
});

test('the draft id must be a plain make-model-code', () => {
  assert.equal(run('public/models/bmw.glb', '--draft', 'BMW 1 Series').status, 1);
  assert.equal(run('public/models/bmw.glb', '--draft').status, 1);
});

test('--check passes every real manifest and fails one whose selector finds nothing', async () => {
  for (const car of cars) { const out = run('--check', 'public/models/' + car.manifest); assert.equal(out.status, 0, car.id + ': ' + out.stdout); assert.match(out.stdout, /Every selector finds something/); }
  const { writeFileSync, rmSync } = await import('node:fs');
  const bad = real(cars.at(-1)); bad.roles.calipers = [{ material: '^NoSuchMaterial$' }];
  const path = new URL('../public/models/manifests/_test-bad.json', import.meta.url);
  writeFileSync(path, JSON.stringify(bad));
  try { const out = run('--check', 'public/models/manifests/_test-bad.json'); assert.equal(out.status, 1); assert.match(out.stdout, /EMPTY roles\.calipers\[0\]/); }
  finally { rmSync(path); }
});

test('sizes are right for packed models, and names are read the way the studio sees them', async () => {
  const size = async f => { const parts = listParts((await readGlb(ROOT + 'public/models/' + f)).json).filter(p => p.tris > 2000); return [0, 1, 2].map(a => Math.max(...parts.map(p => p.max[a])) - Math.min(...parts.map(p => p.min[a]))); };
  const golf = await size('golf.glb'); assert.ok(golf[2] > 3.8 && golf[2] < 4.6, 'the Golf is about 4.2 m long, got ' + golf[2]);
  const f20 = await size('bmw.glb'); assert.ok(f20[2] > 0.04 && f20[2] < 0.047, 'the 1 Series file is in units of 100 m, got ' + f20[2]);
  assert.equal(loadedName('i:BMW 140i.0/mesh[1]'), 'iBMW_140i0mesh1');
});
