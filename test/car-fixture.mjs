// A plain car made here out of boxes and drums, for the car pipeline's tests: no real model is needed or stored.
// It is 4 m long with its nose towards +z and its tyres on the ground, unless the options say otherwise.
import { Document } from '@gltf-transform/core';
import sharp from 'sharp';

const quad = (a, b, c, d) => [a, b, c, a, c, d];
function box([x, y, z], [w, h, l]) {
  const X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - l / 2, z + l / 2], p = (i, j, k) => [X[i], Y[j], Z[k]];
  return [quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)), quad(p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0)), quad(p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1)), quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)), quad(p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0)), quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1))].flat();
}
function drum(r, w, n = 32) {
  const out = [], at = (i, x) => [x, Math.sin(i / n * 2 * Math.PI) * r, Math.cos(i / n * 2 * Math.PI) * r];
  for (let i = 0; i < n; i++) { out.push(...quad(at(i, -w / 2), at(i + 1, -w / 2), at(i + 1, w / 2), at(i, w / 2))); for (const s of [-1, 1]) { const m = [s * w / 2, 0, 0]; out.push(...(s > 0 ? [m, at(i, w / 2), at(i + 1, w / 2)] : [m, at(i + 1, -w / 2), at(i, -w / 2)])); } }
  return out;
}
// named: false gives every part a name that says nothing. size: how many units to a metre. nose: 1 or -1. plate, badge: put them on
// shared: the four tyres are one piece and the rims another, as in many downloads. steer: degrees the front wheels are turned.
// extras: a painted shadow on the floor, rubber round the doors, the black edge of the windscreen called a sticker, a long name on the tail
// grille: a mesh of small cells across the nose with a wide badge set in it, a knob for the rear wiper, two characters on the tail, and
// two strips lying on the ground beside the car
export async function fakeCar({ uid = '0'.repeat(32), named = true, size = 1, nose = 1, plate = true, badge = true, shared = false, steer = 0, extras = false, grille = false } = {}) {
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('Scene'), top = doc.createNode(named ? 'Car' : 'a').setScale([size, size, size * nose]), name = (n, i) => (named ? n : 'thing' + i);
  if (nose < 0) top.setScale([-size, size, -size]);
  scene.addChild(top); doc.getRoot().setDefaultScene(scene); doc.getRoot().getAsset().extras = { title: 'Test car', author: 'Nobody', license: 'CC BY 4.0', source: 'https://sketchfab.com/3d-models/test-' + uid };
  // black writing on white, as on a plate
  const writing = await sharp({ create: { width: 64, height: 16, channels: 3, background: '#fff' } }).composite([2, 16, 30, 44].map((left) => ({ input: { create: { width: 8, height: 12, channels: 3, background: '#000' } }, left, top: 2 }))).png().toBuffer();
  const mats = {}, mat = (n, color, i) => (mats[n] ||= doc.createMaterial(name(n, i)).setBaseColorFactor(color).setMetallicFactor(0).setRoughnessFactor(0.5));
  mat('Body_Paint', [0.8, 0.1, 0.1, 1], 1); mat('Window_Glass', [0.1, 0.1, 0.1, 0.4], 2).setAlphaMode('BLEND'); mat('Tyre_Rubber', [0.02, 0.02, 0.02, 1], 3); mat('Rim_Silver', [0.7, 0.7, 0.7, 1], 4); mat('Chrome', [0.9, 0.9, 0.9, 1], 5); mat('Print', [1, 1, 1, 1], 6).setBaseColorTexture(doc.createTexture('print').setImage(new Uint8Array(writing)).setMimeType('image/png'));
  let n = 10;
  const add = (label, material, points, parent = top, at = null, uv = null) => {
    const accessor = (type, list) => doc.createAccessor().setType(type).setBuffer(buffer).setArray(new Float32Array(list.flat())), normals = [];
    for (let i = 0; i < points.length; i += 3) { const [a, b, c] = points.slice(i, i + 3), u = b.map((v, d) => v - a[d]), v = c.map((w, d) => w - a[d]), x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...x) || 1; for (let k = 0; k < 3; k++) normals.push(x.map((q) => q / l)); }
    const prim = doc.createPrimitive().setAttribute('POSITION', accessor('VEC3', points)).setAttribute('NORMAL', accessor('VEC3', normals)).setMaterial(mats[material]).setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(Uint32Array.from(points.keys()))); if (uv) prim.setAttribute('TEXCOORD_0', accessor('VEC2', uv));
    const node = doc.createNode(name(label, n++)).setMesh(doc.createMesh('m' + n).addPrimitive(prim)); if (at) node.setTranslation(at); parent.addChild(node); return node;
  };
  add('Body', 'Body_Paint', [...box([0, 0.25, 0], [1.7, 0.6, 4]), ...box([0, 1.3, -0.3], [1.4, 0.06, 1.6])]);
  add('Windows', 'Window_Glass', box([0, 0.85, -0.35], [1.38, 0.45, 1.7])); add('Headlight_left', 'Chrome', box([0.65, 0.6, 1.99], [0.3, 0.14, 0.06])); add('Headlight_right', 'Chrome', box([-0.65, 0.6, 1.99], [0.3, 0.14, 0.06]));
  const all = { tyre: [], rim: [] }, a = steer * Math.PI / 180;
  for (const [c, x, z] of [['FL', 0.78, 1.25], ['FR', -0.78, 1.25], ['RL', 0.78, -1.25], ['RR', -0.78, -1.25]]) {
    const turned = (points) => (c[0] === 'F' && steer ? points.map(([p, q, r]) => [p * Math.cos(a) + r * Math.sin(a), q, r * Math.cos(a) - p * Math.sin(a)]) : points);
    if (shared) { for (const [k, d] of [['tyre', drum(0.31, 0.2)], ['rim', drum(0.2, 0.22)]]) all[k].push(...turned(d).map(([p, q, r]) => [p + x, q + 0.31, r + z])); continue; }
    const hub = doc.createNode(name('Wheel_' + c, n++)).setTranslation([x, 0.31, z]); top.addChild(hub); add('Tyre_' + c, 'Tyre_Rubber', turned(drum(0.31, 0.2)), hub); add('Rim_' + c, 'Rim_Silver', turned(drum(0.2, 0.22)), hub);
  }
  if (shared) { add('Tyres', 'Tyre_Rubber', all.tyre); add('Rims', 'Rim_Silver', all.rim); }
  if (extras) {
    const f = 0.001, s = [[-1, f, -2.2], [1, f, -2.2], [1, f, 2.2], [-1, f, 2.2]]; add('Ground_shadow', 'Chrome', quad(...s)); add('Door_rubber', 'Tyre_Rubber', box([0, 0.4, 0], [1.72, 0.02, 1.6])); add('Windscreen_sticker', 'Window_Glass', box([0, 0.84, 0.51], [1.36, 0.03, 0.02]));
    add('Script', 'Chrome', [0, 1, 2, 3, 4].flatMap((i) => box([-0.5 + i * 0.03, 0.7, -2.004], i < 4 ? [0.02, 0.03, 0.01] : [0.02, 0.006, 0.01])));
  }
  if (grille) {
    const cells = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 15; c++) cells.push(...box([-0.49 + c * 0.07, 0.5 + r * 0.04, 2.004], [c === 14 ? 0.03 : 0.06, 0.03, 0.02]));
    const o = [[-0.12, 0.56], [0.12, 0.56], [0.12, 0.64], [-0.12, 0.64]].map(([x, y]) => [x, y, 2.06]), n4 = [[-0.1, 0.58], [0.1, 0.58], [0.1, 0.62], [-0.1, 0.62]].map(([x, y]) => [x, y, 2.06]), hoop = [0, 1, 2, 3].flatMap((i) => quad(o[i], o[(i + 1) % 4], n4[(i + 1) % 4], n4[i]));
    add('Mesh', 'Chrome', [...cells, ...hoop]); add('Knob', 'Rim_Silver', box([0, 0.8, -2.02], [0.05, 0.045, 0.05]));
    add('Two', 'Chrome', [-0.5, -0.455].flatMap((x) => box([x, 0.72, -2.006], [0.036, 0.03, 0.012]))); add('Strip_a', 'Chrome', box([1.1, 0.004, 0], [0.12, 0.002, 0.8])); add('Strip_b', 'Chrome', box([-1.1, 0.004, 0], [0.12, 0.002, 0.8]));
    // a plain cover on the nose, an air intake the width of a plate, and a tall bar of the grille beside the middle
    add('Cover', 'Rim_Silver', box([0, 0.72, 2.01], [0.28, 0.1, 0.01])); add('Intake', 'Tyre_Rubber', box([0, 0.3, 2.012], [0.5, 0.14, 0.01])); add('Bar', 'Rim_Silver', box([0.01, 0.28, 2.03], [0.04, 0.15, 0.01]));
  }
  if (plate) { const f = box([0, 0.4, 2.006], [0.52, 0.11, 0.01]); add('Panel', 'Print', f, top, null, f.map(([x, y]) => [(x + 0.26) / 0.52, 1 - (y - 0.4) / 0.11])); }
  if (badge) add('Front_part', 'Chrome', box([0, 0.68, 2.01], [0.08, 0.06, 0.02]));
  return doc;
}
export const FAKE_SIZE = { length: 4020, width: 1760, height: 1360, wheelbase: 2500 };

// ---------- a made-up owner's list, and cars taken as far as "ready for review" without a browser ----------
export const id = (n) => n.toString(16).padStart(2, '0').repeat(16);
export const csvRow = (n, make, model, release, { type = 'Hatchback', start = '' } = {}) => [id(n), make, model, start, release, type, 1108, 'Nobody', 'https://sketchfab.com/3d-models/' + id(n), 1, `"""${make} ${model}"" (https://sketchfab.com/3d-models/${id(n)}) by Nobody, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)"`].join(',');
export const CSV_HEAD = 'uid,make,model,start_with,release,type,faces,creator,sketchfab_url,glb_mb,credit_line';
export const LIST = [CSV_HEAD, csvRow(1, 'Testa', 'Hatch 1998', 'public', { start: '1' }), csvRow(2, 'Testa', 'Wagon', 'public', { type: 'Estate' }), csvRow(3, 'Secreta', 'Hidden GT', 'prototype', { type: 'Coupe' }), csvRow(4, 'Molto', 'Waiting', 'public')].join('\n') + '\n';

// What scripts/cars/run.mjs leaves behind for one car, minus the pictures and the ride height, which need a browser and the 3D engine
export async function readyForReview(store, car, options = {}) {
  const [{ modelIO }, { normalise }, { pieces, drawAll, boxOf, triCount }, { detect, makeInk, splitFlags, manifestFor, SURE }, { pack }, { sha, writeJson, writeSafe }, { mkdir }, { gatherWheels }] = await Promise.all([import('../scripts/cars/io.mjs'), import('../scripts/cars/normalise.mjs'), import('../scripts/cars/pieces.mjs'), import('../scripts/cars/detect.mjs'), import('../scripts/cars/optimise.mjs'), import('../scripts/cars/store.mjs'), import('node:fs/promises'), import('../scripts/cars/wheels.mjs')]);
  await store.ready(); const io = await modelIO(), doc = await fakeCar({ uid: car.uid, ...options }), raw = Buffer.from(await io.writeBinary(doc)); await writeSafe(store.original(car.uid), raw);
  const size = normalise(doc, FAKE_SIZE); gatherWheels(doc); let list = pieces(doc); const found = detect(list, drawAll(list), FAKE_SIZE, await makeInk(doc, sharp)), badges = splitFlags(doc, list, found.badges); list = pieces(doc);
  const manifest = manifestFor(car, found.parts, boxOf(list)), parts = Object.fromEntries(Object.entries(found.parts).map(([k, p]) => [k, { sure: p.sure, why: p.why, ok: p.sure >= SURE }])), can = { paint: parts.paint.ok, wheels: parts.wheels.ok, ride: parts.wheels.ok }; if (!manifest.mods.outside.length) manifest.viewOnly = true;
  await mkdir(store.work(car.uid), { recursive: true }); await writeJson(store.work(car.uid, 'manifest.json'), manifest); const levels = {}, hash = [];
  // (the two versions differ a little, so one can be told from the other)
  for (const level of ['high', 'mobile']) { doc.getRoot().getAsset().generator = 'test ' + level + ' ' + car.uid; const bytes = await pack(io, doc); await writeSafe(store.work(car.uid, level + '.glb'), bytes); levels[level] = { triangles: triCount(list), bytes: bytes.length }; hash.push(sha(bytes)); }
  for (const f of ['thumb', 'front', 'side', 'rear', 'corner', 'parts', 'parts-rear', 'mobile']) await writeSafe(store.work(car.uid, f + '.webp'), await sharp({ create: { width: 32, height: 20, channels: 3, background: { r: car.uid.charCodeAt(0), g: f.length * 9, b: 90 } } }).webp().toBuffer());
  const { VERSION } = await import('../scripts/cars/run.mjs'), report = { version: VERSION, original: sha(raw), at: new Date().toISOString(), was: { triangles: triCount(list), bytes: raw.length, pictures: [] }, looks: 0, size, levels, parts, can, viewOnly: !Object.values(can).some(Boolean), ride: can.ride ? { lowest: { stock: -30, 'multi-spoke': -20 }, highest: 40 } : null, badges, flags: [], key: hash.join('') };
  await store.saveState(car.uid, { uid: car.uid, steps: { get: { sha: sha(raw) }, check: { checked: new Date().toISOString() } }, status: 'review', report }); return report;
}
