import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const dir = new URL('../public/models/parts/', import.meta.url);
const list = JSON.parse(await readFile(new URL('parts.json', dir), 'utf8')).parts;

test('the 3D parts list has wheels and body parts, each with a unique id', () => {
  assert.ok(list.length >= 10);
  assert.equal(new Set(list.map(p => p.id)).size, list.length);
  assert.ok(list.filter(p => p.kind === 'wheel').length >= 5);
  for (const p of list) assert.ok(p.name && p.about && p.file, p.id);
});

test('every listed part is a binary glTF file small enough for a phone', async () => {
  for (const p of list) {
    const url = new URL(p.file.split('/').pop(), dir);
    const head = (await readFile(url)).subarray(0, 4).toString('latin1');
    assert.equal(head, 'glTF', p.id);
    assert.ok((await stat(url)).size < 600 * 1024, `${p.id} is over 600 KB`);
  }
});

test('the parts page loads the viewer and is kept out of search results', async () => {
  const html = await readFile(new URL('../public/parts.html', import.meta.url), 'utf8');
  assert.match(html, /parts-view\.js/);
  assert.match(html, /noindex/);
});

test('a bolt-on option is only on the menu of a car whose manifest gives it a place', async () => {
  const { boltless } = await import('../public/engine/mods.js');
  const read = async id => JSON.parse(await readFile(new URL(`../public/models/manifests/${id}.json`, import.meta.url), 'utf8'));
  const golf = await read('vw-golf-mk6'), bmw = await read('bmw-1-series-f20');
  assert.deepEqual(boltless(golf), []);
  assert.deepEqual(boltless(bmw), ['wing']);
  const bolt = golf.attach.spoiler.bolts.wing;
  assert.ok(list.some(p => 'parts/' + p.file === bolt.file), 'the wing file is one of the listed parts');
});

test('every catalogue wheel design with a model points at a listed part', async () => {
  const { WHEEL_DESIGNS } = await import('../public/engine/wheel-designs.js');
  for (const d of WHEEL_DESIGNS) if (d.model) assert.ok(list.some(p => 'parts/' + p.file === d.model), d.id);
});

test('a mod someone is shopping for is matched to our 3D part of the same kind, or to nothing', async () => {
  const { partFor, partLink } = await import('../public/parts-match.js');
  const ids = new Set(list.map(p => p.id));
  const cases = { 'gloss black front lip': 'front-splitter', 'front splitter with end plates': 'front-splitter', 'carbon rear wing spoiler': 'wing-spoiler', 'gloss black alloy wheels': 'wheel-five-spoke',
    '18 inch mesh alloy wheels': 'wheel-mesh', 'stainless exhaust tip': 'exhaust-tip', 'roof box 400 litre': 'roof-box', 'ducktail spoiler': 'ducktail-spoiler',
    'steering wheel cover': null, 'wheel spacers 15mm': null, 'locking wheel nuts': null, 'wing mirror caps': null, 'roof spoiler': null, 'red vinyl wrap': null, 'window tint film': null, '': null };
  for (const [text, want] of Object.entries(cases)) { assert.equal(partFor(text), want, text); if (want) assert.ok(ids.has(want), want + ' is a listed part'); }
  assert.equal(partLink('bronze alloy wheels'), '/parts?part=wheel-five-spoke');
  assert.equal(partLink('seat covers'), '');
});

test('the build results show the 3D link only on a mod we have a part for', async () => {
  const { buildResultsView } = await import('../public/views.js');
  const html = buildResultsView([{ mod: 'gloss black front lip', status: 'queued', products: [] }, { mod: 'red vinyl wrap', status: 'queued', products: [] }], []);
  assert.equal(html.split('class="see-3d"').length - 1, 1);
  assert.match(html, /href="\/parts\?part=front-splitter"/);
});
