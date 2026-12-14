// The MOT and legal check (public/road-legal.js, docs/ROAD_LEGAL.md): every mod in the catalogue has sourced lines,
// and the build summary counts them right. Pure data, no network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { RULES, SOURCES, LEVELS, TRAPS, DISCLAIMER, ruleFor, checkBuild, summaryLine } from '../public/road-legal.js';

const catalogue = JSON.parse(readFileSync(new URL('../data/mods-catalogue.json', import.meta.url), 'utf8'));
const OFFICIAL = /^https:\/\/www\.(gov\.uk|legislation\.gov\.uk|financial-ombudsman\.org\.uk)\//;

test('every option in the mods catalogue has an MOT and legal entry', () => {
  for (const c of catalogue.categories) {
    assert.ok(RULES.cats[c.id], 'no road-legal entry for category ' + c.id + ': add one to public/road-legal.js');
    for (const o of c.options) {
      const r = ruleFor(c.id, o.key);
      assert.ok(r.mot && r.law, o.key);
      assert.ok(r.level in LEVELS, o.key);
      assert.ok(['yes', 'ask'].includes(r.insurer), o.key);
      assert.ok(r.sources.length, o.key + ' cites nothing');
    }
  }
  // no entry for a mod that does not exist
  const keys = new Set(catalogue.categories.flatMap((c) => c.options.map((o) => o.key)));
  for (const k of Object.keys(RULES.mods)) assert.ok(keys.has(k), 'road-legal entry for unknown mod ' + k);
});

test('every source is an official page, and every cited source exists', () => {
  for (const [id, s] of Object.entries(SOURCES)) { assert.match(s.url, OFFICIAL, id); assert.ok(s.name.length > 10, id); }
  const cited = [...Object.values(RULES.cats), ...Object.values(RULES.mods), ...TRAPS].flatMap((r) => r.sources);
  for (const id of cited) assert.ok(SOURCES[id], 'unknown source ' + id);
  for (const id of Object.keys(SOURCES)) assert.ok(cited.includes(id), 'source never cited: ' + id);
});

test('it is worded as guidance, and the rules that matter most say the right numbers', () => {
  assert.match(DISCLAIMER, /not legal advice/);
  const tint = ruleFor('tint', 'tint_rear');
  assert.notEqual(tint.level, 'law', 'rear-only tint has no legal limit');
  assert.match(tint.law, /75%/); assert.match(tint.law, /70%/); assert.match(tint.law, /1 April 1985/);
  const lights = ruleFor('lights', 'led_headlights');
  assert.equal(lights.level, 'law');
  assert.match(lights.law, /LEDr/); assert.match(lights.law, /sticker/); assert.match(lights.law, /14 October 2026/); assert.match(lights.law, /HID/);
  assert.equal(ruleFor('wrap', 'wrap_red').dvla, true, 'a colour change goes on the V5C');
  assert.match(ruleFor('rear', 'diffuser').law, /louder is illegal/);
  assert.match(ruleFor('ambient', 'ambient_blue').law, /emergency vehicles/);
  assert.equal(ruleFor('wheels', null).key, null, 'a custom colour uses its category');
  assert.equal(ruleFor('nope', 'x'), null);
});

test('the build check puts legal limits first and counts what to declare', () => {
  const check = checkBuild([
    { cat: 'wrap', key: 'wrap_red', label: 'Wrap: Gloss red' },
    { cat: 'lights', key: 'led_headlights', label: 'Lights: LED headlights' },
    { cat: 'stance', key: 'lowered', label: 'Stance: Lowered' },
    { cat: 'made_up', key: 'x', label: 'Ignored' },
  ]);
  assert.deepEqual(check.items.map((i) => i.cat), ['lights', 'stance', 'wrap']);
  assert.deepEqual(check.counts, { law: 1, care: 1, ok: 1, declare: 3, dvla: 1 });
  assert.equal(summaryLine(check), '1 legal limit · 1 checked at MOT · 3 to tell your insurer · tell DVLA');
  assert.equal(summaryLine(checkBuild([])), 'Nothing the MOT or insurers usually care about');
});

test('the studio uses the check for each mod and for the whole build', () => {
  const html = readFileSync(new URL('../public/studio.html', import.meta.url), 'utf8');
  assert.match(html, /from '\/road-legal\.js'/);
  assert.match(html, /modTrack\?\.\('legal_checked'\)/);
  assert.match(html, /modTrack\?\.\('quote_opened'\)/);
  assert.match(html, /id="legalDlg"/);
  assert.match(html, /id="quoteDlg"/);
  // partner shops now exist (docs/FITTERS.md), but only a few: the form must say so, and what happens when none fits
  assert.match(html, /only have a few partner shops so far/, 'the fitting form is honest that there are few partner shops');
  assert.match(html, /looks for one by hand/, 'the fitting form says what happens when no shop fits');
  assert.doesNotMatch(html, /fitting quotes|what they'd charge/i, 'the studio does not promise quotes or prices');
});
