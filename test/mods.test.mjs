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
