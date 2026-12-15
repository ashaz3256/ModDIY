// DIY install guides (/guides, public/install-guides.js, docs/INSTALL_GUIDES.md): every guide is complete, every MOT
// and legal line is sourced, safety-critical jobs go to a fitter, and fitter requests match the right kind of shop.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { GUIDES, GROUPS, LEVELS, EXPERIENCE, guideByKey, legalFor, leadKey, advise } from '../public/install-guides.js';
import { TRADE_KEYS, tradeFor } from '../lib/site/fitters.mjs';
import { quoteRequest } from '../lib/site/validate.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const catalogue = JSON.parse(read('data/mods-catalogue.json'));
const optionKeys = new Set(catalogue.categories.flatMap((c) => c.options.map((o) => o.key)));
const catIds = new Set(catalogue.categories.map((c) => c.id));

test('every guide is complete', () => {
  const keys = new Set();
  for (const g of GUIDES) {
    assert.ok(!keys.has(g.key), 'duplicate guide ' + g.key); keys.add(g.key);
    assert.match(g.key, /^[a-z0-9_]+$/);
    assert.ok(g.level in LEVELS, g.key);
    assert.ok(GROUPS.includes(g.group), g.key + ' has an unknown group');
    assert.ok(g.name && g.time && g.what, g.key);
    assert.ok(g.tools.length, g.key + ' needs tools');
    assert.ok(g.parts.length, g.key + ' needs at least one part for the finder');
    for (const p of g.parts) assert.ok(p.label && p.finder && p.finder.length <= 180, g.key);
    if (g.level === 'fitter') { assert.equal(g.steps.length, 0, g.key + ': fitter jobs give no DIY steps'); assert.ok(g.warn, g.key + ' must say why'); }
    else assert.ok(g.steps.length >= 3, g.key + ' needs steps');
    if (g.cat) assert.ok(catIds.has(g.cat), g.key + ' has an unknown studio category');
    if (g.mod) assert.ok(optionKeys.has(g.mod), g.key + ' has an unknown studio option');
    if (g.see) assert.ok(optionKeys.has(g.see), g.key);
    if (g.trade) assert.ok(TRADE_KEYS.includes(g.trade), g.key);
    assert.ok(g.cat || g.legal, g.key + ' needs MOT and legal lines');
  }
  assert.ok(GUIDES.length >= 15);
  for (const grp of GROUPS) assert.ok(GUIDES.some((g) => g.group === grp), grp + ' is empty');
  assert.equal(guideByKey('debadge').key, 'debadge');
  assert.equal(guideByKey('nope'), null);
});

test('every guide has sourced MOT, law and insurance lines', () => {
  for (const g of GUIDES) {
    const l = legalFor(g);
    assert.ok(l, g.key);
    assert.ok(['ok', 'care', 'law'].includes(l.level), g.key);
    assert.ok(l.mot && l.law && l.insurerNote, g.key);
    assert.ok(['yes', 'ask'].includes(l.insurer), g.key);
    assert.ok(l.sources.length, g.key);
    for (const s of l.sources) { assert.ok(s.name, g.key + ' cites unknown source ' + s.id); assert.match(s.url, /^https:\/\//); }
  }
});

test('nothing suggests an illegal mod', () => {
  const text = (g) => [g.what, ...g.steps, ...(g.tips || []), g.warn || ''].join(' ');
  // headlight LEDs only as approved LEDr bulbs; tint only on the rear
  assert.match(text(guideByKey('headlight_bulbs')), /approved LEDr/);
  assert.match(text(guideByKey('headlight_bulbs')), /fail the MOT/);
  assert.match(text(guideByKey('rear_tint')), /Rear windows only/);
  assert.equal(legalFor(guideByKey('rear_tint')).key, 'tint_rear');
  for (const g of GUIDES) assert.doesNotMatch(text(g), /\b(HID kit|front window tint|limo tint|straight pipe|decat)\b/i, g.key);
});

test('safety-critical jobs go to a fitter for beginners', () => {
  const critical = ['wheel_spacers', 'lowering_springs', 'caliper_paint', 'led_headlight_units'];
  for (const k of critical) {
    const g = guideByKey(k);
    assert.ok(g.level === 'fitter' || g.safety, k + ' must be marked');
    assert.equal(advise(g, 'none').call, 'fitter', k);
    assert.ok(g.warn, k);
  }
  for (const g of GUIDES.filter((x) => x.level === 'fitter')) for (const xp of Object.keys(EXPERIENCE)) assert.equal(advise(g, xp).call, 'fitter', g.key);
  assert.equal(advise(guideByKey('debadge'), 'none').call, 'diy');
  assert.equal(advise(guideByKey('front_lip'), 'none').call, 'maybe');
  assert.equal(advise(guideByKey('front_lip'), 'some').call, 'diy');
  assert.equal(advise(guideByKey('caliper_paint'), 'some').call, 'maybe');
  assert.equal(advise(guideByKey('caliper_paint'), 'lots').call, 'diy');
  assert.equal(advise(guideByKey('rear_tint'), 'made up').call, 'fitter', 'unknown experience counts as none');
  for (const g of GUIDES) assert.ok(advise(g, 'none').why.length > 20);
});

test('guides that lift the car say how to do it safely', () => {
  for (const g of GUIDES.filter((x) => x.steps.some((s) => /stands|ramps/i.test(s)))) assert.ok(g.steps.some((s) => /Never work under a car held up only by a jack/.test(s)), g.key);
});

test('a fitter request matches the right trade of shop and passes the quote checks', () => {
  for (const g of GUIDES.filter((x) => x.trade)) assert.equal(tradeFor(leadKey(g)), g.trade, g.key + ' would reach the wrong shops');
  assert.equal(leadKey(guideByKey('gear_knob')), 'guide_gear_knob');
  assert.equal(tradeFor('guide_gear_knob'), null);
  const g = guideByKey('wheel_spacers');
  const { errors, row } = quoteRequest({ name: 'Sam Driver', email: 'sam@example.com', postcode: 'm14 5rt', car: 'VW Golf 2011', contact_ok: true, share_ok: true,
    mods: [{ key: leadKey(g), label: 'Fit: ' + g.name }], source: 'guides' });
  assert.deepEqual(errors, {});
  assert.equal(row.share_ok, true);
  assert.equal(row.source, 'guides');
  assert.ok(!row.source.startsWith('repairs'), 'guide requests must reach fitters, not the repairs route');
});

test('the page is linked, routed and wired up', () => {
  const html = read('public/guides.html');
  assert.match(html, /from '\/install-guides.js'/);
  assert.match(html, /\/api\/quotes/);
  assert.match(html, /\/build\?/);
  assert.match(html, /modTrack\?\.\('parts_opened'\)/);
  assert.match(html, /modTrack\?\.\('quote_opened'\)/);
  assert.match(html, /name="website"/, 'quote form keeps the spam honeypot');
  assert.match(html, /commission/, 'affiliate links are disclosed');
  assert.match(html, /not legal advice/);
  assert.match(read('public/index.html'), /href="\/guides"/);
  assert.match(read('public/sitemap.xml'), /\/guides</);
  assert.match(read('server.mjs'), /'\/guides': '\/guides.html'/);
});
