// The guide a mod leads to, the exact 3D model a typed car means, and the limits on paid photo previews.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { guideByKey, guidePath, GUIDES } from '../public/install-guides.js';
import { guideForMod, guideHref } from '../public/mod-guides.js';
import { exactModel } from '../public/car-match.js';
import { buildResultsView } from '../public/views.js';

const catalogue = JSON.parse(await readFile(new URL('../data/mods-catalogue.json', import.meta.url), 'utf8'));
const phrase = (key) => catalogue.categories.flatMap((c) => c.options).find((o) => o.key === key).finderPhrase;

test('each mod leads to the right guide, or to none', () => {
  const want = { front_lip: 'front_lip', front_splitter: 'front_lip', side_blades: 'side_blades', diffuser: 'diffuser', roof_black: 'roof_wrap', calipers_red: 'caliper_paint',
    lowered: 'lowering_springs', chrome_delete: 'chrome_delete', tint_rear: 'rear_tint', led_headlights: 'led_headlight_units', ambient_blue: 'ambient_lighting', seats_tan: 'seat_covers',
    // no guide of ours covers these, so nothing is offered rather than something close
    spoiler: null, wing: null, wrap_red: null, wheels_bronze: null, bumper_r_style: null, carplay_screen: null, dash_red: null, stitch_red: null };
  for (const [key, guide] of Object.entries(want)) assert.equal(guideForMod(phrase(key))?.key ?? null, guide, key);
  assert.equal(guideForMod(''), null);
});

test('names, levels and addresses match the guides themselves', () => {
  // each guide's own parts are searched with phrases like these, so the rules are run over all of them
  const found = new Set(GUIDES.flatMap((g) => [g.name, ...g.parts.map((p) => p.finder)]).map((t) => guideForMod(t)).filter(Boolean).map((g) => JSON.stringify(g)));
  for (const c of catalogue.categories) for (const o of c.options) { const g = guideForMod(o.finderPhrase); if (g) found.add(JSON.stringify(g)); }
  assert.ok(found.size >= 12, 'only ' + found.size + ' guides reached');
  for (const j of found) {
    const g = JSON.parse(j), real = guideByKey(g.key);
    assert.ok(real, g.key); assert.equal(g.name, real.name); assert.equal(g.level, real.level); assert.equal(g.path, guidePath(real));
  }
  assert.equal(guideHref(guideForMod('front splitter'), 'VW Golf & co'), '/guides/front-lip?car=VW+Golf+%26+co');
});

test('the parts list links each mod to its guide with the car filled in', () => {
  const groups = ['front splitter', 'roof spoiler'].map((mod) => ({ mod, status: 'ready', products: [], sources: [], checked: 0 }));
  const html = buildResultsView(groups, [], null, 'VW Golf Mk6');
  assert.match(html, /href="\/guides\/front-lip\?car=VW\+Golf\+Mk6"/);
  assert.match(html, /We don’t have a DIY guide for this one yet/);
});

test('a typed car opens the exact 3D model only when it really is that car', () => {
  const want = { 'VW Golf Mk6': 'vw-golf-mk6', '2009 Volkswagen Golf 1.6 TDI': 'vw-golf-mk6', 'golf': 'vw-golf-mk6', 'VW Golf Mk7': null, '2016 VW Golf GTI': null, 'Golf Mk6 estate': null,
    'Ford Fiesta': 'ford-fiesta-mk7', '2014 Ford Fiesta ST': 'ford-fiesta-mk7', 'Ford Fiesta Mk8': null, '2019 Ford Fiesta': null, 'Audi A3 Saloon (8Y)': 'audi-a3-8y', 'Audi A3': null, '2015 Audi A3 saloon': null,
    'Honda Civic Type R (EK9)': 'honda-civic-ek9', 'Honda Civic Type R': null, 'Honda Civic': null, 'Nissan Qashqai': null, '': null };
  for (const [name, id] of Object.entries(want)) assert.equal(exactModel(name), id, name);
});

test('every exact model is a car the studio shows', async () => {
  const cars = JSON.parse(await readFile(new URL('../public/models/cars.json', import.meta.url), 'utf8'));
  for (const c of cars.filter((c) => !c.hidden)) assert.equal(exactModel(c.name), c.id, c.name);
});

test('a photo preview is counted before it is paid for, and a refusal stops it', async () => {
  const { POST } = await import('../lib/studio/preview.js');
  const ask = (body, charge) => POST(new Request('http://localhost/api/preview', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': 'limit-test' }, body: JSON.stringify(body) }), { charge });
  let charged = 0;
  const refuse = async () => { charged++; throw Object.assign(new Error('Used up.'), { status: 429, code: 'login' }); };
  const good = { image: 'data:image/jpeg;base64,AAAA', angle: 'front', mods: ['wrap_red'] };
  const r = await ask(good, refuse);
  assert.equal(r.status, 429); assert.deepEqual(await r.json(), { error: 'Used up.', code: 'login' }); assert.equal(charged, 1);
  assert.equal((await ask({ ...good, mods: ['not_a_mod'] }, refuse)).status, 400);
  assert.equal(charged, 1, 'a request that would draw nothing is not counted');
});
