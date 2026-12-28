// The public "Is my mod legal?" checker (public/mod-check.js, public/mod-check.html, docs/MOD_CHECK.md).
// Pure data, no network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MODS, GROUPS, LEVELS, SOURCES, DISCLAIMER, CHECKED, modRule, answers, searchMods, checkMods, parseShare, shareText, tintThrough, TINT_LIMITS } from '../public/mod-check.js';
import { ruleFor } from '../public/road-legal.js';

const OFFICIAL = /^https:\/\/www\.(gov\.uk|legislation\.gov\.uk|financial-ombudsman\.org\.uk)\//;

test('every mod has an id, a group and complete, sourced lines', () => {
  const ids = new Set();
  const groups = new Set(GROUPS.map((g) => g.id));
  for (const m of MODS) {
    assert.match(m.id, /^[a-z0-9-]+$/, m.id);
    assert.ok(!ids.has(m.id), 'duplicate id ' + m.id); ids.add(m.id);
    assert.ok(groups.has(m.group), m.id + ' has an unknown group');
    const r = modRule(m.id);
    assert.ok(r.level in LEVELS, m.id);
    assert.ok(r.mot && r.law && r.insurerNote, m.id + ' is missing a line');
    assert.ok(['yes', 'ask'].includes(r.insurer), m.id);
    assert.ok(r.sources.length, m.id + ' cites nothing');
    for (const s of r.sources) { assert.ok(s.url, m.id + ' cites unknown source ' + s.id); assert.match(s.url, OFFICIAL, s.id); }
  }
  for (const g of GROUPS) assert.ok(MODS.some((m) => m.group === g.id), 'empty group ' + g.id);
  assert.equal(modRule('nope'), null);
});

test('every source is official, and every checker source is cited somewhere', () => {
  for (const [id, s] of Object.entries(SOURCES)) assert.match(s.url, OFFICIAL, id);
  const cited = new Set(MODS.flatMap((m) => modRule(m.id).sources.map((s) => s.id)));
  for (const id of ['fosInsight', 'dpf', 'cu61a', 'cu97', 'cu37']) assert.ok(cited.has(id), 'never cited: ' + id);
});

test('studio mods take their lines from the studio, so the two never disagree', () => {
  for (const m of MODS.filter((x) => x.studio && !('mot' in x))) {
    const a = modRule(m.id), b = ruleFor(m.studio[0], m.studio[1] || null);
    assert.equal(a.mot, b.mot, m.id); assert.equal(a.law, b.law, m.id); assert.equal(a.level, b.level, m.id); assert.equal(a.insurer, b.insurer, m.id);
  }
  assert.equal(modRule('wrap').dvla, 'colour', 'a colour change goes on the V5C');
});

test('the rules that matter most say the right thing', () => {
  for (const id of ['decat', 'dpf-delete', 'egr-delete', 'hid-kit', 'show-plates', 'steering-wheel', 'cut-springs', 'coloured-headlights', 'novelty-horn']) {
    assert.equal(modRule(id).level, 'no', id + ' should be marked not road legal');
  }
  assert.match(modRule('front-tint').law, /70%/); assert.match(modRule('front-tint').law, /75%/);
  assert.match(modRule('dpf-delete').law, /£1,000/); assert.match(modRule('dpf-delete').mot, /8\.2\.2\.1c/);
  assert.match(modRule('louder-exhaust').mot, /8\.1\.1/);
  assert.match(modRule('remap').insurerNote, /voided/);
  assert.equal(modRule('remap').insurer, 'yes');
  assert.match(modRule('novelty-horn').law, /two-tone/);
  assert.match(modRule('show-plates').law, /£1,000/);
  assert.equal(modRule('engine-swap').dvla, 'engine');
  assert.notEqual(modRule('rear-tint').level, 'law', 'rear tint has no legal limit');
  assert.match(DISCLAIMER, /not legal advice/); assert.match(DISCLAIMER, new RegExp(CHECKED));
});

test('search finds mods by the words people use', () => {
  assert.ok(searchMods('limo tint').includes('front-tint'));
  assert.ok(searchMods('4D').includes('show-plates'));
  assert.ok(searchMods('cat delete').includes('decat'));
  assert.ok(searchMods('coilovers').includes('lowering'));
  assert.ok(searchMods('stage 1').includes('remap'));
  assert.equal(searchMods('').length, MODS.length);
  assert.deepEqual(searchMods('zzzz'), []);
});

test('several mods: worst first, with counts and share words', () => {
  const c = checkMods(['wrap', 'decat', 'front-tint', 'decat', 'made-up']);
  assert.deepEqual(c.items.map((i) => i.id), ['decat', 'front-tint', 'wrap']);
  assert.deepEqual(c.counts, { no: 1, law: 1, declare: 3, dvla: 1 });
  assert.deepEqual(answers(modRule('decat')), { insurer: 'Tell your insurer', mot: 'Fails the MOT', road: 'Not road legal' });
  assert.equal(shareText(['decat']), 'Decat or straight pipe: Not road legal. Tell your insurer.');
  assert.deepEqual(parseShare('decat, FRONT-TINT,nope,decat'), ['decat', 'front-tint']);
  assert.equal(parseShare(Array(20).fill(0).map((_, i) => MODS[i].id).join(',')).length, 12);
});

test('tint maths: glass times film, against the GOV.UK limits', () => {
  assert.equal(tintThrough(80, 35), 28);
  assert.equal(tintThrough(90, 80), 72);
  assert.ok(tintThrough(90, 80) >= TINT_LIMITS.front);
  assert.equal(tintThrough(0, 50), null); assert.equal(tintThrough(80, 'x'), null); assert.equal(tintThrough(120, 50), null);
  assert.deepEqual(TINT_LIMITS, { front: 70, windscreen: 75 });
});

test('the page uses the checker, counts it and is linked from the site', () => {
  const html = readFileSync(new URL('../public/mod-check.html', import.meta.url), 'utf8');
  assert.match(html, /from '\/mod-check\.js'/);
  assert.match(html, /modTrack\?\.\('legal_checked'\)/, 'reuses the existing event, so no database change');
  assert.match(html, /rel="canonical" href="https:\/\/moddiy\.co\.uk\/mod-check"/);
  assert.doesNotMatch(html, /innerHTML = [^;]*\$\('q'\)\.value/, 'search text is never written as HTML');
  const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  assert.match(read('public/sitemap.xml'), /\/mod-check</);
  assert.match(read('public/studio.html'), /href="\/mod-check"/);
  assert.match(read('public/index.html'), /href="\/mod-check"/);
  assert.match(read('server.mjs'), /'\/mod-check': '\/mod-check\.html'/);
});

test('search finds a mod by the plural people type', () => {
  for (const [typed, id] of [['spacers', 'spacers'], ['tints', 'front-tint'], ['exhausts', 'louder-exhaust']]) assert.ok(searchMods(typed).includes(id), typed);
  assert.deepEqual(searchMods('zzzz'), []);
});
