import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  allOptions,
  finderMods,
  legalNotes,
  optionByKey,
  previewPrompts,
  readModsCatalogue,
  studioCategories,
  validateModsCatalogue,
} from '../lib/mods.mjs';
import { buildUrl } from '../public/build-selection.js';

const data = await readModsCatalogue();
const copy = (v) => structuredClone(v);
const has = (problems, pattern) => assert.ok(problems.some((p) => pattern.test(p)), pattern + ' not in:\n' + problems.join('\n'));

// Read-only extraction of the two lists this catalogue is meant to replace.
const previewText = await readFile(new URL('../lib/studio/preview.js', import.meta.url), 'utf8');
const evalLiteral = (source, start, end) => new Function('return ' + source.slice(source.indexOf(start) + start.length - 1, source.indexOf(end) + 1))();
// The engine rebuild moved CATS out of studio.html into public/engine/mods.js and added engine-only fields
// (`needs`, `finish`, and a fifth flags entry on some options). The catalogue does not describe those, so the drift
// check compares the fields both sides share: ids, labels, live/any, zone, legal note, and each option's first four values.
const { CATS: ENGINE_CATS } = await import('../public/engine/mods.js');
const STUDIO_CATS = ENGINE_CATS.map((c) => ({
  id: c.id,
  label: c.label,
  ...(c.live ? { live: true } : {}),
  ...(c.any ? { any: true } : {}),
  zone: c.zone,
  ...(c.law ? { law: c.law } : {}),
  opts: c.opts.map((o) => o.slice(0, 4)),
}));
const PREVIEW_MODS = evalLiteral(previewText, 'const MODS = {', '};\nconst ANGLES');

test('the catalogue file is valid', () => {
  assert.deepEqual(validateModsCatalogue(data), []);
  assert.ok(allOptions(data).length >= 30);
});

test('it reproduces the studio category list exactly (no drift from public/engine/mods.js)', () => {
  assert.deepEqual(studioCategories(data), STUDIO_CATS);
});

test('it reproduces the render prompts exactly, and adds none that the studio lacks (no drift from preview.js)', () => {
  const prompts = previewPrompts(data);
  for (const [key, value] of Object.entries(PREVIEW_MODS)) assert.deepEqual(prompts[key], value, key);
  assert.deepEqual(Object.keys(prompts).sort(), Object.keys(PREVIEW_MODS).sort());
});

test('every option has a finder phrase that the finder understands as a real search', () => {
  for (const o of allOptions(data)) {
    assert.ok(o.finderPhrase.split(/\s+/).length >= 2, o.key + ' phrase is specific');
    assert.ok(o.finderPhrase.length <= 120, o.key);
  }
});

test('finderMods maps keys to build-sheet entries and reports unknown keys instead of guessing', () => {
  const { mods, unknown } = finderMods(data, ['wheels_gloss_black', 'spoiler', 'wheels_gloss_black', 'made_up']);
  assert.deepEqual(mods.map((m) => m.mod), ['gloss black alloy wheels', 'roof spoiler']);
  assert.deepEqual(unknown, ['made_up']);
  // The result plugs straight into the finder's whole-build link helper.
  const url = new URL(buildUrl('2016 Golf', mods.map(({ mod }) => ({ mod }))), 'https://moddiy.example');
  assert.equal(JSON.parse(url.searchParams.get('mods')).length, 2);
});

test('legal notes come from the categories of the chosen options only', () => {
  const notes = legalNotes(data, ['tint_rear', 'wheels_silver', 'lowered']);
  assert.deepEqual(notes.map((n) => n.category).sort(), ['stance', 'tint']);
  assert.match(notes.find((n) => n.category === 'tint').note, /70%/);
  assert.deepEqual(legalNotes(data, []), []);
  assert.deepEqual(legalNotes(data, undefined), []);
});

test('optionByKey', () => {
  assert.equal(optionByKey(data, 'diffuser').category, 'rear');
  assert.equal(optionByKey(data, 'nope'), null);
  assert.equal(optionByKey(data, 'carplay_screen').category, 'screen');
});

test('validation catches damage: duplicates, missing labels, bad swatches, brand names in prompts', () => {
  const dup = copy(data);
  dup.categories[1].options[0].key = dup.categories[0].options[0].key;
  has(validateModsCatalogue(dup), /duplicate key/);
  const noLabel = copy(data);
  noLabel.categories[0].label = '';
  has(validateModsCatalogue(noLabel), /needs a label/);
  const swatch = copy(data);
  swatch.categories[0].options[0].swatch = 'red';
  has(validateModsCatalogue(swatch), /swatch/);
  const brand = copy(data);
  brand.categories[0].options[0].preview = { side: 'ext', text: 'Fit a genuine BMW M Performance front bumper with a grille.' };
  has(validateModsCatalogue(brand), /never a brand/);
  const phrase = copy(data);
  phrase.categories[0].options[0].finderPhrase = 'bumper';
  has(validateModsCatalogue(phrase), /finderPhrase/);
  const zone = copy(data);
  zone.categories[0].zone = { label: 'Fitter' };
  has(validateModsCatalogue(zone), /zone/);
  const empty = copy(data);
  empty.categories[0].options = [];
  has(validateModsCatalogue(empty), /at least one option/);
  const side = copy(data);
  side.categories.find((c) => c.id === 'rear').options[0].preview.side = 'top';
  has(validateModsCatalogue(side), /side must be/);
  assert.ok(validateModsCatalogue(null).length);
  assert.ok(validateModsCatalogue({}).length);
  assert.ok(validateModsCatalogue({ version: 2, categories: [] }).length);
});

// ---------- the engine reads this file (docs/INTEGRATION.md decision 2): public/engine/mods.js holds no list of its own ----------
const { menuFrom, ENGINE } = await import('../public/engine/mods.js');
const engineSource = await readFile(new URL('../public/engine/mods.js', import.meta.url), 'utf8');

test('the engine\'s menu is built from the catalogue file, not written out a second time', () => {
  assert.deepEqual(ENGINE_CATS, menuFrom(data), 'CATS is the catalogue plus the engine map');
  // nothing a customer reads is in the engine's file: no label, note, swatch, legal note or finder phrase
  for (const c of data.categories) {
    if (c.legal) assert.ok(!engineSource.includes(c.legal), c.id + ': the legal note is only in the catalogue');
    for (const o of c.options) for (const field of ['label', 'note', 'finderPhrase']) if (o[field].length > 6) assert.ok(!engineSource.includes("'" + o[field] + "'"), o.key + ': "' + o[field] + '" is only in the catalogue');
  }
  assert.doesNotMatch(engineSource, /#[0-9a-f]{3,6}\b/i, 'no swatch colours in the engine\'s file');
});

test('a change to the catalogue file reaches the engine: a new option, a new label, a removed category', () => {
  const changed = copy(data);
  changed.categories.find((c) => c.id === 'calipers').options.push({ key: 'calipers_green', label: 'Green', note: 'Painted calipers', swatch: '#1f8a3b', finderPhrase: 'green brake caliper paint' });
  changed.categories.find((c) => c.id === 'roof').label = 'Roof wrap';
  changed.categories = changed.categories.filter((c) => c.id !== 'trim');
  assert.deepEqual(validateModsCatalogue(changed), []);
  const menu = menuFrom(changed, ENGINE, () => {});
  assert.deepEqual(menu.find((c) => c.id === 'calipers').opts.at(-1), ['calipers_green', 'Green', 'Painted calipers', '#1f8a3b']);
  assert.equal(menu.find((c) => c.id === 'roof').label, 'Roof wrap');
  assert.equal(menu.find((c) => c.id === 'trim'), undefined);
  assert.equal(menu.length, ENGINE_CATS.length - 1);
});

test('the engine map only adds engine fields, and names nothing the catalogue lacks', () => {
  const studio = data.categories.filter((c) => c.studio !== false), ids = studio.map((c) => c.id), keys = new Set(allOptions(data).map((o) => o.key));
  assert.deepEqual(Object.keys(ENGINE).sort(), ['finish', 'flags', 'needs']);
  assert.deepEqual(Object.keys(ENGINE.needs).sort(), [...ids].sort(), 'one "needs" per studio category, and no others');
  for (const [id, needs] of Object.entries(ENGINE.needs)) { const kinds = Object.keys(needs); assert.equal(kinds.length, 1, id); assert.ok(['role', 'attach', 'ride', 'lights'].includes(kinds[0]), id + ': ' + kinds[0]); }
  for (const id of ENGINE.finish) assert.ok(ids.includes(id), 'finish: ' + id);
  for (const [key, flag] of Object.entries(ENGINE.flags)) { assert.ok(keys.has(key), 'flags: ' + key + ' is an option in the catalogue'); assert.ok(Object.keys(flag).every((f) => ['satin', 'blade', 'finish'].includes(f)), key); }
  // categories kept out of the studio stay out, whatever the engine map says
  assert.ok(data.categories.some((c) => c.studio === false), 'the catalogue has at least one category for the finder or render only');
  for (const c of data.categories.filter((c) => c.studio === false)) assert.equal(ENGINE_CATS.find((x) => x.id === c.id), undefined, c.id);
});

test('a studio category the engine cannot work on is left out with a warning, not shown broken; a damaged file is refused', () => {
  const changed = copy(data), warnings = [];
  changed.categories.push({ id: 'wing', label: 'Rear wing', zone: { class: 'z-amb', label: 'Fitter' }, options: [{ key: 'big_wing', label: 'Big wing', note: 'Carbon', swatch: '#111', finderPhrase: 'carbon rear wing' }] });
  const menu = menuFrom(changed, ENGINE, (w) => warnings.push(w));
  assert.equal(menu.find((c) => c.id === 'wing'), undefined); assert.equal(menu.length, ENGINE_CATS.length);
  assert.equal(warnings.length, 1); assert.match(warnings[0], /"wing"/);
  assert.throws(() => menuFrom(null), /no categories/); assert.throws(() => menuFrom({ version: 1 }), /no categories/);
});

test('the server hands the engine the same file: GET /api/mods-catalogue', async () => {
  const { createApp } = await import('../server.mjs'), { readCatalogue } = await import('../lib/builds.mjs');
  const server = createApp(await readCatalogue(), { providers: {} });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/mods-catalogue');
    assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /^application\/json/); assert.match(res.headers.get('cache-control'), /max-age=\d+/);
    assert.deepEqual(await res.json(), data);
    assert.notEqual((await fetch('http://127.0.0.1:' + server.address().port + '/api/mods-catalogue', { method: 'POST' })).status, 200, 'read only');
  } finally { server.close(); }
});
