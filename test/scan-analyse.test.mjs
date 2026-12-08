import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { analyseScan, analysisSchema, instructions, INSTRUCTIONS, SHOTS } from '../lib/scan/analyse.mjs';
import { readCars, VISIBLE_MODS } from '../lib/scan/catalogue.mjs';
import { srgbToLab, fromHex } from '../lib/scan/colour.mjs';

// The demo photos in public/demo (our own car, plates blanked) stand in for a scan. No paid calls: the model's
// answer is a hand-written fixture.
const demo = (n) => readFileSync(new URL('../public/demo/golf-' + n + '.jpg', import.meta.url));
const url = (buf) => 'data:image/jpeg;base64,' + buf.toString('base64');
function wheelCrop() {
  const side = jpeg.decode(demo('left'), { useTArray: true, formatAsRGBA: true });
  const x0 = Math.round(side.width * 0.09), y0 = Math.round(side.height * 0.6), w = Math.round(side.width * 0.27), h = Math.round(side.height * 0.33);
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) side.data.subarray(((y0 + y) * side.width + x0) * 4, ((y0 + y) * side.width + x0 + w) * 4).forEach((v, i) => (data[y * w * 4 + i] = v));
  return jpeg.encode({ data, width: w, height: h }, 85).data;
}
const photos = { front34: url(demo('front')), side: url(demo('left')), rear34: url(demo('rear')), wheel: url(wheelCrop()) };
const answer = JSON.parse(readFileSync(new URL('./fixtures/scan/golf-demo-answer.json', import.meta.url), 'utf8'));
function fakeProviders(reply = answer) {
  const calls = [];
  return { calls, chat: async (instructions, payload, options) => { calls.push({ instructions, payload, options }); options.onUsage?.({ provider: 'fake', input_tokens: 6000, output_tokens: 900 }); return structuredClone(reply); } };
}

test('every mod the scan can report is a real studio mod key', () => {
  const preview = readFileSync(new URL('../lib/studio/preview.js', import.meta.url), 'utf8');
  for (const key of [...VISIBLE_MODS, 'lowered']) assert.match(preview, new RegExp('\\n\\s+' + key + ': \\{'), key);
});

test('car ids come from cars.json and the schema is strict', () => {
  const ids = readCars().map((c) => c.id);
  assert.deepEqual(ids, ['vw-golf-mk6', 'bmw-m5-f90', 'bmw-1-series-f20']);
  const schema = analysisSchema(ids);
  const walk = (s) => {
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
      Object.values(s.properties).forEach(walk);
    }
    if (s.type === 'array') walk(s.items);
  };
  walk(schema);
  assert.deepEqual(schema.properties.car.properties.carId.enum, [...ids, 'none']);
});

test('the demo Golf becomes a build record with measured paint and ride height', async () => {
  const providers = fakeProviders();
  const { build, details } = await analyseScan({ photos, carName: 'VW Golf Mk6' }, { providers });
  const call = providers.calls[0];
  assert.equal(call.options.photos.length, 4);
  assert.deepEqual(call.options.photos, SHOTS.map((s) => photos[s]));
  assert.ok(call.options.schema);
  assert.equal(call.payload.ownerSaysTheCarIs, 'VW Golf Mk6');
  assert.match(call.instructions, /Do not report a paint colour/);

  assert.deepEqual(Object.keys(build), ['schema', 'car', 'source', 'paint', 'wheels', 'rideOffsetMm', 'variants', 'tint', 'mods', 'confidence', 'confirmedByUser']);
  assert.equal(build.schema, 1);
  assert.equal(build.car, 'vw-golf-mk6');
  assert.equal(build.source, 'scan');
  assert.equal(build.paint.finish, 'metallic');
  // the demo car is silver: the measured colour must be a nearly neutral grey. Its lightness depends on exposure,
  // which can only be corrected when a white reference is in shot (none in the side and rear demo photos), so the
  // bound is loose here; the real-photo eval (step 5) measures lightness error. See docs/STATUS.md.
  const [L, a, b] = srgbToLab(fromHex(build.paint.hex));
  assert.ok(L > 45 && L < 90 && Math.hypot(a, b) < 6, build.paint.hex + ' ' + [L, a, b].map((v) => v.toFixed(1)));
  assert.equal(details.paint.photosUsed, 3);
  assert.ok(Number.isInteger(build.rideOffsetMm) && build.rideOffsetMm % 5 === 0 && build.rideOffsetMm >= -150 && build.rideOffsetMm <= 80);
  assert.equal(details.ride.length, 2);
  assert.equal(build.wheels.style, 'aftermarket');
  assert.match(build.wheels.hex, /^#[0-9a-f]{6}$/);
  assert.deepEqual(build.variants, { frontBumper: 'standard' });
  assert.deepEqual(build.tint, { rear: true });
  for (const k of ['car', 'paint', 'wheels', 'rideOffsetMm', 'variants']) assert.ok(build.confidence[k] >= 0 && build.confidence[k] <= 1, k);
  assert.ok(build.confidence.paint >= 0.6, 'paint confidence ' + build.confidence.paint);
  assert.deepEqual(build.confirmedByUser, []);
  assert.equal(details.usage[0].input_tokens, 6000);
});

test('the scan does not ask about the front bumper: no model has a GTI or R bumper', async () => {
  const ids = readCars().map((c) => c.id);
  assert.equal(analysisSchema(ids).properties.frontBumper, undefined);
  assert.ok(!analysisSchema(ids).required.includes('frontBumper'));
  assert.doesNotMatch(JSON.stringify(analysisSchema(ids)), /gti|"r"/);
  assert.doesNotMatch(INSTRUCTIONS, /bumper variant/);
  // a model that answers "gti" or "r" anyway (an old saved answer does) still gives a standard bumper, with nothing to check
  for (const value of ['gti', 'r']) {
    const reply = structuredClone(answer);
    reply.frontBumper = { value, confidence: 0.3 };
    const providers = fakeProviders(reply);
    const { build } = await analyseScan({ photos }, { providers });
    assert.equal(build.car, 'vw-golf-mk6');
    assert.deepEqual(build.variants, { frontBumper: 'standard' });
    assert.equal(build.confidence.variants, 1);
    assert.equal(providers.calls[0].options.schema.properties.frontBumper, undefined);
    assert.doesNotMatch(providers.calls[0].instructions, /bumper variant/);
  }
  // the question comes back only when a car is given a variant
  assert.deepEqual(analysisSchema(ids, ['standard', 'sport']).properties.frontBumper.properties.value.enum, ['standard', 'sport']);
  assert.match(instructions(true), /the front bumper variant, whether the rear glass/);
  assert.match(instructions(false), /factory or aftermarket, whether the rear glass/);
});

test('the model cannot set the paint colour, an unsupported car or an unknown mod', async () => {
  const reply = structuredClone(answer);
  reply.paintHex = '#ff00ff';
  reply.car.carId = 'ferrari-f40';
  reply.frontBumper.value = 'r';
  reply.mods.value = ['spoiler', 'rocket_boosters', 'spoiler'];
  const { build } = await analyseScan({ photos }, { providers: fakeProviders(reply) });
  assert.notEqual(build.paint.hex, '#ff00ff');
  assert.equal(build.car, null);
  assert.equal(build.confidence.car, 0);
  assert.equal(build.variants.frontBumper, 'standard'); // bumper variants only exist for a known car
  assert.equal(build.rideOffsetMm, 0); // no car spec, no ride height
  assert.deepEqual(build.mods, ['spoiler']);
});

test('no body regions: no colour and zero paint confidence, so the user is asked', async () => {
  const reply = structuredClone(answer);
  reply.regions.bodyPanels = [];
  const { build } = await analyseScan({ photos }, { providers: fakeProviders(reply) });
  assert.equal(build.paint.hex, null);
  assert.equal(build.confidence.paint, 0);
});

test('POST /api/scan/analyse validates input and returns the build', async (t) => {
  const server = createApp(await readCatalogue(), { providers: fakeProviders() }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }));
  const post = (body) => fetch('http://127.0.0.1:' + server.address().port + '/api/scan/analyse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let r = await post({ photos: { ...photos, wheel: undefined } });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /wheel/);
  r = await post({ photos: { ...photos, side: 'data:image/png;base64,AAAA' } });
  assert.equal(r.status, 400);
  r = await post({ photos: { ...photos, rear34: 'data:image/jpeg;base64,' + Buffer.from('not a jpeg').toString('base64') } });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /could not be read/);
  r = await post({ photos, carName: 'Golf' });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.build.car, 'vw-golf-mk6');
});
