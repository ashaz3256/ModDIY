// The car manifests and the code that reads them (public/engine/manifest.js). No browser needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { checkManifest, matcher, triangleTest, islandTest, tuningFor, TUNING } from '../public/engine/manifest.js';
import { CATS, flags, FINISHES } from '../public/engine/mods.js';

const MODELS = new URL('../public/models/', import.meta.url);
const json = path => JSON.parse(readFileSync(new URL(path, MODELS), 'utf8'));
const cars = json('cars.json');
const copy = o => JSON.parse(JSON.stringify(o));

test('every car in cars.json has the id the build schema names and a manifest that matches it', () => {
  assert.deepEqual(cars.map(c => c.id), ['vw-golf-mk6', 'bmw-m5-f90', 'bmw-1-series-f20', 'ford-fiesta-mk7', 'audi-a3-8y', 'honda-civic-ek9']);
  for (const car of cars) {
    assert.match(car.id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    const m = checkManifest(json(car.manifest));
    assert.equal(m.id, car.id);
    assert.equal(m.file, car.file);
    assert.ok(existsSync(new URL(m.file, MODELS)), m.file + ' is missing');
    for (const o of m.wheels.options) if (o.file) assert.ok(existsSync(new URL(o.file, MODELS)), o.file + ' is missing');
  }
});

test('every category in the mod menu says what part of a car it works on', () => {
  for (const c of CATS) {
    assert.ok(c.needs && Object.keys(c.needs).length === 1, c.id + ' needs exactly one thing');
    assert.ok(['role', 'attach', 'ride', 'lights'].includes(Object.keys(c.needs)[0]), c.id);
  }
  assert.deepEqual(flags('wrap', { wrap: 'wrap_satin_black' }), { satin: true });
  assert.deepEqual(flags('wrap', { wrap: 'wrap_red' }), {});
  assert.deepEqual(flags('wrap', { wrap: 'custom' }), {});
  assert.deepEqual(flags('splitter', {}), {});
  assert.equal(flags('dash', { dash: 'dash_silver' }).finish, 'silver');
});

test('a manifest only offers mods the studio knows, and has the parts those mods need', () => {
  const known = CATS.map(c => c.id);
  const needs = { wrap: 'paint', wheels: 'rims', calipers: 'calipers', roof: 'roof', tint: 'glassRear', trim: 'trim', lights: 'headlights', seats: 'seats', stitch: 'stitching', dash: 'dashTrim' };
  for (const [id, role] of Object.entries(needs)) assert.equal(CATS.find(c => c.id === id).needs.role, role, 'the menu and this test agree on what ' + id + ' works on');
  for (const car of cars) {
    const m = json(car.manifest);
    for (const id of [...m.mods.outside, ...(m.mods.inside || [])]) {
      assert.ok(known.includes(id), car.id + ' offers unknown mod ' + id);
      if (needs[id]) assert.ok(m.roles[needs[id]], car.id + ' offers ' + id + ' but has no ' + needs[id] + ' role');
    }
    for (const part of ['splitter', 'skirts', 'spoiler']) {
      const offered = m.mods.outside.includes(part), kind = m.attach[part].kind;
      assert.equal(offered, kind !== 'none', car.id + ': ' + part + ' is ' + kind + ' but offered=' + offered);
    }
  }
});

test('checkManifest refuses a mod the car has no part for', () => {
  const good = json(cars[0].manifest);
  const broken = change => { const m = copy(good); change(m); return () => checkManifest(m); };
  assert.throws(broken(m => { m.mods.outside.push('neon'); }), /"neon" is not a category/);
  assert.throws(broken(m => { delete m.roles.calipers; }), /"calipers" needs a role "calipers"/);
  assert.throws(broken(m => { m.attach.skirts.kind = 'none'; }), /"skirts" needs attach\.skirts/);
  assert.throws(broken(m => { m.ride.loweredMm = 0; }), /"stance" needs ride\.loweredMm/);
  assert.throws(broken(m => { m.ride.loweredMm = m.ride.minMm - 5; }), /lower than ride\.minMm/);
  assert.throws(broken(m => { m.ride.minMm = 30; }), /zero or negative/);
  assert.throws(broken(m => { m.ride.maxMm = -1; }), /zero or positive/);
  assert.throws(broken(m => { m.ride.minMm = 'low'; }), /ride\.minMm must be a number/);
  assert.throws(broken(m => { m.mods.outside.push('front'); }), /"front" needs attach\.bumper/);
  assert.throws(broken(m => { m.mods.outside.push('rear'); }), /"rear" needs attach\.diffuser/);
});

test('checkManifest says what is wrong in plain words', () => {
  const good = json(cars[0].manifest);
  const broken = change => { const m = copy(good); change(m); return () => checkManifest(m); };
  assert.throws(broken(m => { m.colour = 'red'; }), /unknown key "colour"/);
  assert.throws(broken(m => { m.schema = 2; }), /schema must be 1/);
  assert.throws(broken(m => { delete m.file; }), /"file" is missing/);
  assert.throws(broken(m => { m.frame.forward = 'up'; }), /frame\.forward/);
  assert.throws(broken(m => { m.look = 'shiny'; }), /look must be/);
  assert.throws(broken(m => { m.fallback = 'nope'; }), /fallback/);
  assert.throws(broken(m => { m.roles.paint = [{ materal: 'x' }]; }), /unknown selector key "materal"/);
  assert.throws(broken(m => { m.roles.paint = [{ material: '(' }]; }), /not a valid pattern/);
  assert.throws(broken(m => { m.roles.paint = [{ palette: 'gold' }]; }), /palette has no "gold"/);
  assert.throws(broken(m => { m.roles.badges[0].where = { minW: 1 }; }), /unknown test "minW"/);
  assert.throws(broken(m => { m.attach.spoiler.role = 'wing'; }), /no role "wing"/);
  assert.throws(broken(m => { m.attach.spoiler.kind = 'generated'; }), /only the splitter and skirts/);
  assert.throws(broken(m => { delete m.tuning.blades; }), /tuning\.blades\.from/);
  assert.throws(broken(m => { delete m.wheels.hubs.RR; }), /FL, FR, RL and RR/);
  assert.throws(broken(m => { m.wheels.default = 'gold'; }), /wheels\.default/);
  assert.throws(broken(m => { m.lights.glow[0].role = 'neon'; }), /no role "neon"/);
  assert.throws(broken(m => { m.mods.outside = []; }), /mods\.outside/);
  assert.throws(() => checkManifest(null), /not an object/);
});

test('selectors match on material, mesh or parent, parent only, any node above, and not', () => {
  const mesh = { name: 'door_1', parent: 'door', material: 'Paint', path: ['door_1', 'door', 'body', 'Scene'] };
  assert.ok(matcher({ material: '^Paint$' })(mesh));
  assert.ok(!matcher({ material: '^Paint_roof$' })(mesh));
  assert.ok(matcher({ mesh: '^door$' })(mesh), 'mesh also looks at the parent name');
  assert.ok(!matcher({ name: '^door$' })(mesh), 'name looks at the mesh only');
  assert.ok(matcher({ parent: '^door$' })(mesh));
  assert.ok(matcher({ node: '^body$' })(mesh));
  assert.ok(!matcher({ node: '^roof$' })(mesh));
  assert.ok(matcher({ material: '^Paint', mesh: 'door' })(mesh), 'all keys must match');
  assert.ok(!matcher({ material: '^Paint', mesh: 'wing' })(mesh));
  assert.ok(!matcher({ material: '^Paint', not: { node: '^body$' } })(mesh));
  assert.ok(matcher({})(mesh));
});

test('triangle tests work on corners, centre and facing', () => {
  const flat = [[0, 1.4, 0], [1, 1.4, 0], [0, 1.4, 1]], wall = [[0, 0, 0], [0, 1, 0], [0, 0, 1]];
  assert.ok(triangleTest({ minY: 1.3 })(...flat));
  assert.ok(!triangleTest({ minY: 1.3 })(...wall));
  assert.ok(triangleTest({ maxAbsX: 1 })(...flat));
  assert.ok(!triangleTest({ maxAbsX: 0.5 })(...flat));
  assert.ok(!triangleTest({ maxZ: 0.5 })(...flat));
  assert.ok(triangleTest({ minX: 0, maxX: 1, minZ: 0, maxZ: 1, maxY: 2 })(...flat));
  assert.ok(triangleTest({ centreZ: [0.2, null] })(...flat));
  assert.ok(!triangleTest({ centreZ: [null, 0.2] })(...flat));
  assert.ok(triangleTest({ centreX: [0, 0.5], centreY: [1, 2] })(...flat));
  assert.ok(triangleTest({ normalUp: 0.55 })(...flat), 'a flat panel faces up');
  assert.ok(!triangleTest({ normalUp: 0.55 })(...wall), 'a wall does not');
  assert.ok(triangleTest({})(...wall), 'no tests takes everything');
});

test('islands picks connected pieces by size and place, joining pieces that only touch', () => {
  // piece A: two triangles sharing an edge (4 corners). piece B: one triangle far away. piece C touches A at a doubled corner
  const points = [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1], [10, 0, 10], [11, 0, 10], [10, 0, 11], [1, 0, 1.0001], [2, 0, 1], [1, 0, 2]];
  const index = [0, 1, 2, 1, 3, 2, 4, 5, 6, 7, 8, 9];
  const big = islandTest(points, index, { minVerts: 5 });
  assert.deepEqual(points.map((_, i) => big(i)), [true, true, true, true, false, false, false, true, true, true]);
  const far = islandTest(points, index, { centreX: [9, 12] });
  assert.deepEqual(points.map((_, i) => far(i)), [false, false, false, false, true, true, true, false, false, false]);
  const none = islandTest(points, index, { maxVerts: 3 });
  assert.ok(!none(0) && !none(4), 'maxVerts is exclusive');
  assert.ok(islandTest(points, index, { maxY: 0.5 })(0));
  assert.ok(!islandTest(points, index, { maxY: 0 })(0));
});

test('tuning: a manifest overrides single numbers and keeps the rest of the defaults', () => {
  const t = tuningFor({ tuning: { wrap: { roughness: 0.3 }, rims: { replace: true }, tint: { color: null } } });
  assert.deepEqual(t.wrap, { ...TUNING.wrap, roughness: 0.3 });
  assert.equal(t.rims.metalness, undefined, '"replace" drops the defaults for that finish');
  assert.equal(t.tint.opacity, TUNING.tint.opacity);
  assert.equal(t.tint.color, null);
  assert.deepEqual(tuningFor({}).seats, TUNING.seats);
});

test('paint finishes: the menu, the build schema and the engine numbers list the same four', () => {
  assert.deepEqual(FINISHES.map(f => f[0]), ['gloss', 'metallic', 'satin', 'matte']);
  assert.deepEqual(Object.keys(TUNING.finish), FINISHES.map(f => f[0]));
  for (const f of Object.values(TUNING.finish)) for (const k of ['metalness', 'roughness', 'clearcoat']) assert.ok(f[k] >= 0 && f[k] <= 1);
  assert.ok(TUNING.finish.matte.roughness > TUNING.finish.satin.roughness && TUNING.finish.satin.roughness > TUNING.finish.gloss.roughness);
  assert.deepEqual(CATS.filter(c => c.finish).map(c => c.id), ['wheels', 'wrap']);
});
