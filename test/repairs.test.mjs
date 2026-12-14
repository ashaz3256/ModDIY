// Repairs (/repairs, public/repairs.js, docs/REPAIRS.md): every job is complete, every price is sourced, the
// DIY-or-garage call is cautious, and the page is wired to the shared quote route and event names. No network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JOBS, SOURCES, LEVELS, SPOTS, EXPERIENCE, jobByKey, priceText, advise } from '../public/repairs.js';
import { EVENT_NAMES } from '../lib/site/routes.mjs';
import { quoteRequest } from '../lib/site/validate.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('every repair job is complete and points at a real spot on the car', () => {
  const keys = new Set();
  for (const j of JOBS) {
    assert.ok(!keys.has(j.key), 'duplicate job ' + j.key); keys.add(j.key);
    assert.match(j.key, /^[a-z0-9_]+$/);
    assert.ok(j.level in LEVELS, j.key);
    assert.ok(SPOTS[j.spot], j.key + ' has no spot');
    assert.ok(j.name && j.time && j.signs && j.mot && j.finder, j.key);
    assert.ok(j.tools.length, j.key);
    if (j.level !== 'garage') assert.ok(j.steps.length >= 2, j.key + ' needs steps');
  }
  assert.ok(JOBS.length >= 10);
  assert.deepEqual(jobByKey('front_pads').key, 'front_pads');
  assert.equal(jobByKey('nope'), null);
});

test('every price names a linked source, and every source is used', () => {
  const cited = new Set();
  for (const j of JOBS) {
    for (const p of [j.garage, j.parts].filter(Boolean)) {
      assert.ok(SOURCES[p.source], j.key + ' cites unknown source ' + p.source);
      assert.ok(priceText(p), j.key + ' price has no figure');
      if (p.low != null) assert.ok(p.low < p.high, j.key);
      cited.add(p.source);
    }
    for (const id of [j.guide, j.garageSource].filter(Boolean)) { assert.ok(SOURCES[id], j.key); cited.add(id); }
    if (!j.garage) assert.ok(j.garageNote, j.key + ' has no garage price, so it needs a note');
  }
  for (const [id, s] of Object.entries(SOURCES)) { assert.match(s.url, /^https:\/\//, id); assert.ok(cited.has(id), 'source never cited: ' + id); }
});

test('price text reads naturally', () => {
  assert.equal(priceText({ low: 75, high: 175, avg: 99 }), '£75 to £175 (average £99)');
  assert.equal(priceText({ low: 400, high: 1000 }), '£400 to £1,000');
  assert.equal(priceText({ avg: 62 }), 'around £62');
  assert.equal(priceText({ from: 3 }), 'from £3');
  assert.equal(priceText(null), '');
});

test('the DIY-or-garage call is cautious with beginners and brakes', () => {
  for (const j of JOBS.filter((x) => x.level === 'garage')) for (const xp of Object.keys(EXPERIENCE)) assert.equal(advise(j, xp).call, 'garage', j.key);
  assert.equal(advise(jobByKey('wiper_blades'), 'none').call, 'diy');
  assert.equal(advise(jobByKey('front_pads'), 'none').call, 'garage', 'first-timers should not do brakes alone');
  assert.equal(advise(jobByKey('front_pads'), 'some').call, 'diy');
  assert.equal(advise(jobByKey('battery'), 'none').call, 'maybe');
  assert.equal(advise(jobByKey('front_pads_discs'), 'some').call, 'maybe');
  assert.equal(advise(jobByKey('front_pads_discs'), 'lots').call, 'diy');
  assert.equal(advise(jobByKey('front_pads_discs'), 'made up').call, 'garage', 'unknown experience counts as none');
  for (const j of JOBS) assert.ok(advise(j, 'none').why.length > 20);
});

test('safety-critical jobs say so, and brake jobs are marked safety-critical', () => {
  for (const j of JOBS.filter((x) => /brake/.test(x.key) || /pads/.test(x.key))) { assert.equal(j.safety, true, j.key); assert.ok(j.warn, j.key); }
});

test('a repair goes through the shared quote route', () => {
  const { errors, row } = quoteRequest({ name: 'Sam Driver', email: 'sam@example.com', postcode: 'm1 1ae', car: 'Ford Fiesta 2017', contact_ok: true,
    mods: [{ key: 'repair_front_pads', label: 'Repair: Front brake pads' }], source: 'repairs' });
  assert.deepEqual(errors, {});
  assert.equal(row.mods[0].key, 'repair_front_pads');
  assert.equal(row.source, 'repairs');
  assert.equal(quoteRequest({}).errors.mods, 'Pick at least one mod or repair first.');
});

test('the page is linked, honest and counts its events', () => {
  const html = read('public/repairs.html');
  assert.ok(EVENT_NAMES.includes('repair_viewed') && EVENT_NAMES.includes('repair_parts_opened'));
  assert.match(html, /modTrack\?\.\('repair_viewed'\)/);
  assert.match(html, /modTrack\?\.\('repair_parts_opened'\)/);
  assert.match(html, /\/api\/quotes/);
  assert.match(html, /don't have partner garages yet/);
  assert.match(html, /not an exact model/);
  assert.match(html, /name="website"/, 'quote form keeps the spam honeypot');
  assert.match(read('public/index.html'), /href="\/repairs"/);
  assert.match(read('public/sitemap.xml'), /\/repairs</);
  assert.match(read('server.mjs'), /'\/repairs': '\/repairs.html'/);
});
