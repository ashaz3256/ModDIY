// The car pipeline (scripts/cars/, docs/CAR_LIBRARY.md): the owner's list, the skip rules, unsafe files, turning and sizing,
// finding the parts, and stopping and starting. The cars are made up (test/car-fixture.mjs); nothing here goes online.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { inOrder, readCars } from '../scripts/cars/csv.mjs';
import { detect, makeInk, manifestFor, SURE } from '../scripts/cars/detect.mjs';
import { checkGlb } from '../scripts/cars/glb-safe.mjs';
import { modelIO } from '../scripts/cars/io.mjs';
import { normalise } from '../scripts/cars/normalise.mjs';
import { boxOf, drawAll, midOf, pieces, sizeOf, triCount } from '../scripts/cars/pieces.mjs';
import { LEVELS, makeLevel } from '../scripts/cars/optimise.mjs';
import { CORNERS, gatherWheels, steer } from '../scripts/cars/wheels.mjs';
import { main, readFlags } from '../scripts/cars/run.mjs';
import { ask, download, recheck, Skip, Stop, whyNot } from '../scripts/cars/sketchfab.mjs';
import { openStore } from '../scripts/cars/store.mjs';
import { takeIn } from '../scripts/cars/inbox.mjs';
import { CSV_HEAD, csvRow, fakeCar, FAKE_SIZE, id, LIST, readyForReview } from './car-fixture.mjs';

const KEY = 'test-key-not-real', GOOD = { name: 'Hatch', isDownloadable: true, license: { slug: 'by', label: 'CC Attribution' }, tags: [], user: { username: 'nobody' } };
const reply = (status, body, headers = {}) => new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), { status, headers });
const folder = async (t) => { const dir = await mkdtemp(join(tmpdir(), 'moddiy-cars-')); t.after(() => rm(dir, { recursive: true, force: true })); return dir; };
// many loose slivers, each far from the next: nothing can be joined up
async function spikes(count) {
  const { Document } = await import('@gltf-transform/core'), doc = new Document(), buffer = doc.createBuffer(), at = new Float32Array(count * 9); let r = 7; const next = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) { const x = next() * 2, y = next(), z = next() * 4; at.set([x, y, z, x + 0.02, y, z + 0.004, x, y + 0.03, z + 0.01], i * 9); }
  const scene = doc.createScene('s'); doc.getRoot().setDefaultScene(scene); scene.addChild(doc.createNode('fur').setMesh(doc.createMesh('m').addPrimitive(doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(at).setBuffer(buffer)).setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from({ length: count * 3 }, (_, i) => i)).setBuffer(buffer)))));
  return doc;
}
const glb = async (options) => Buffer.from(await (await modelIO()).writeBinary(await fakeCar(options)));

test('the list: every row is checked, and a slip in it stops the run instead of being guessed at', () => {
  const cars = readCars(LIST); assert.equal(cars.length, 4); assert.deepEqual(cars.map((c) => c.release), ['public', 'public', 'prototype', 'public']);
  assert.equal(cars[0].slug, 'testa-hatch-1998'); assert.match(cars[0].credit_line, /^"Testa Hatch 1998" \(https/);
  const bad = (row, why) => assert.throws(() => readCars(CSV_HEAD + '\n' + row), why);
  bad(csvRow(1, 'A', 'B', 'Public'), /line 2: release must be/); bad(csvRow(1, 'A', 'B', ''), /release must be/); bad(csvRow(1, 'A', 'B', 'public').replace(/CC BY 4\.0/, 'CC BY-NC 4.0'), /licence/); bad(csvRow(1, 'A', 'B', 'public') + '\n' + csvRow(1, 'C', 'D', 'prototype'), /listed twice/); bad(csvRow(1, 'A', 'B', 'public') + ',extra', /columns/);
  assert.throws(() => readCars(LIST.replace('release,', 'status,')), /no "release" column/);
  // two cars with one name get different addresses
  const twins = readCars([CSV_HEAD, csvRow(1, 'A', 'B', 'public'), csvRow(2, 'A', 'B', 'prototype')].join('\n')); assert.notEqual(twins[0].slug, twins[1].slug);
  // the owner's order: start_with, then public, then prototype
  assert.deepEqual(inOrder(readCars([CSV_HEAD, csvRow(1, 'P', 'P', 'prototype'), csvRow(2, 'Q', 'Q', 'public'), csvRow(3, 'S', 'S', 'public', { start: '1' })].join('\n'))).map((c) => c.make), ['S', 'Q', 'P']);
});

test('skip rules: not downloadable, not CC BY, or tagged NoAI', async () => {
  assert.deepEqual(whyNot(GOOD), []);
  assert.match(whyNot({ ...GOOD, isDownloadable: false })[0], /no longer be downloaded/);
  for (const slug of ['by-nc', 'by-sa', 'by-nd', 'ed', 'st']) assert.match(whyNot({ ...GOOD, license: { slug, label: slug } })[0], /not CC BY/, slug);
  assert.match(whyNot({ ...GOOD, license: null })[0], /not CC BY/); assert.match(whyNot({ ...GOOD, license: { label: 'CC Attribution-NonCommercial' } })[0], /not CC BY/);
  for (const tag of [{ slug: 'noai' }, { name: 'NoAI' }, 'no-ai']) assert.match(whyNot({ ...GOOD, tags: [tag] })[0], /NoAI/);
  assert.equal((await recheck(id(1), { fetchImpl: async () => reply(200, GOOD) })).licence, 'CC BY 4.0');
  await assert.rejects(recheck(id(1), { fetchImpl: async () => reply(200, { ...GOOD, tags: ['NoAI'] }) }), (e) => e instanceof Skip && /NoAI/.test(e.message));
  await assert.rejects(recheck(id(1), { fetchImpl: async () => reply(404, {}) }), Skip);
});

test('Sketchfab saying "too many" is waited out, for as long as it asks, and not for ever', async () => {
  const waits = [], wait = async (ms) => { waits.push(ms); }; let n = 0;
  const res = await ask('https://api.sketchfab.com/x', { wait, fetchImpl: async () => (n++ < 3 ? reply(429, '', n === 1 ? { 'retry-after': '7' } : {}) : reply(200, 'ok')) });
  assert.equal(res.status, 200); assert.deepEqual(waits, [7000, 60000, 120000]);
  await assert.rejects(ask('https://api.sketchfab.com/x', { wait, tries: 3, fetchImpl: async () => reply(429, '') }), (e) => e instanceof Stop && /3 times/.test(e.message));
});

test('a download: the key goes to Sketchfab only, and never into an error or a file', async (t) => {
  const dir = await folder(t), path = join(dir, 'a.glb'), asked = [], bytes = await glb();
  const fetchImpl = async (url, o) => { asked.push({ url, key: (o.headers || {}).Authorization }); return /api\.sketchfab/.test(url) ? reply(200, { glb: { url: 'https://files.example/a.glb?sig=abc', size: bytes.length }, source: { url: 'https://files.example/a.zip' } }) : reply(200, new Uint8Array(bytes)); };
  assert.equal((await download(id(1), path, { token: KEY, fetchImpl })).bytes, bytes.length); assert.ok(bytes.equals(await readFile(path)));
  assert.deepEqual(asked, [{ url: 'https://api.sketchfab.com/v3/models/' + id(1) + '/download', key: 'Token ' + KEY }, { url: 'https://files.example/a.glb?sig=abc', key: undefined }]);
  const fails = async (fetchBad, kind, options = {}) => { const e = await download(id(1), join(dir, 'b.glb'), { token: KEY, fetchImpl: fetchBad, wait: async () => {}, ...options }).then(() => null, (x) => x); assert.ok(e instanceof kind, String(e)); assert.ok(!String(e.stack).includes(KEY)); assert.ok(!existsSync(join(dir, 'b.glb')) && !existsSync(join(dir, 'b.glb.part'))); };
  await fails(async () => reply(401, { detail: KEY }), Stop); await fails(async () => reply(500, ''), Stop); await fails(async () => { throw new Error('offline ' + KEY); }, Stop);
  await fails(async () => reply(200, { source: { url: 'https://files.example/a.zip' } }), Skip);             // only a zip on offer: left alone
  await fails(fetchImpl, Skip, { maxBytes: 100 });
  await assert.rejects(download(id(1), path, { token: '', fetchImpl: () => assert.fail('asked without a key') }), /SKETCHFAB_API_TOKEN is empty/);
});

test('a downloaded file is not trusted: anything odd is refused before it is opened', async () => {
  const good = await glb(), ok = checkGlb(good); assert.equal(ok.triangles, 1108); assert.match(ok.source.url, new RegExp(id(0)));
  // the same file with its description changed
  const n = good.readUInt32LE(12), rest = good.subarray(20 + n), edited = (change) => { const j = JSON.parse(good.toString('utf8', 20, 20 + n)); change(j); let text = Buffer.from(JSON.stringify(j)); text = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 32)]); const head = Buffer.alloc(20); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + text.length + rest.length, 8); head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4e4f534a, 16); return Buffer.concat([head, text, rest]); };
  assert.equal(checkGlb(edited(() => {})).triangles, 1108);
  const bad = (buf, why) => assert.throws(() => checkGlb(buf), why);
  bad(Buffer.from('PK\u0003\u0004 a zip file, not a model at all'), /not a \.glb/); bad(good.subarray(0, good.length - 100), /it says it is/); bad(Buffer.concat([good, Buffer.from('extra')]), /it says it is/);
  bad(edited((j) => { j.images[0] = { uri: 'https://example.com/track.png' }; }), /picture points to another file/); bad(edited((j) => { j.buffers[0].uri = '../../.env'; }), /points to another file/);
  bad(edited((j) => { j.accessors[0].count = 1e6; }), /reaches outside/); bad(edited((j) => { j.accessors[0].count = 1e9; }), /too many points/); bad(edited((j) => { j.bufferViews[0].byteLength = 1e9; }), /reaches outside/);
  bad(edited((j) => { j.nodes[0].children = [0]; }), /contain each other|not there/); bad(edited((j) => { j.extensionsRequired = ['EVIL_run_code']; }), /do not know/); bad(edited((j) => { j.meshes = []; }), /no shape/);
});

test('every car ends up the same: metres, nose forwards, centred, tyres on the ground', async () => {
  for (const options of [{}, { size: 100 }, { size: 0.01, nose: -1 }, { nose: -1 }]) {
    const doc = await fakeCar(options), r = normalise(doc, FAKE_SIZE), list = pieces(doc), box = boxOf(list), say = JSON.stringify(options);
    assert.ok(Math.abs(r.measured.length - FAKE_SIZE.length) < 3, say + ' length ' + r.measured.length); assert.deepEqual(r.flags, [], say);
    assert.ok(Math.abs(box.min[1]) < 0.002, say + ' stands at ' + box.min[1]); assert.ok(Math.abs(box.min[2] + box.max[2]) < 0.02 && Math.abs(box.min[0] + box.max[0]) < 0.02, say + ' centred');
    assert.ok(list.filter((p) => /Headlight/.test(p.name)).every((p) => p.min[2] > 1.8), say + ' faces +z');
  }
  // no real length known, or the wrong one: a person is asked to look
  assert.ok(normalise(await fakeCar(), null).flags.some((f) => f.kind === 'size' && /guess/.test(f.text))); assert.ok(normalise(await fakeCar(), { length: 4020, height: 1700 }).flags.some((f) => /height/.test(f.text)));
  assert.ok(normalise(await fakeCar({ named: false }), FAKE_SIZE).flags.some((f) => f.kind === 'facing'));
});

test('parts are found with how sure we are, and an unsure car can only be looked at', async () => {
  const look = async (options) => { const doc = await fakeCar(options); normalise(doc, FAKE_SIZE); const list = pieces(doc), d = detect(list, drawAll(list), FAKE_SIZE, await makeInk(doc, sharp)); return { ...d, manifest: manifestFor({ slug: 'x', name: 'X', credit_line: 'c', type: 'Hatchback' }, d.parts, boxOf(list)) }; };
  const good = await look({}); for (const k of ['paint', 'glass', 'wheels']) assert.ok(good.parts[k].sure >= SURE, k + ' ' + good.parts[k].sure); for (const k of ['bumpers', 'spoiler']) assert.ok(good.parts[k].sure < SURE);
  assert.equal(good.parts.paint.material, 'Body_Paint'); assert.deepEqual([...good.manifest.mods.outside].sort(), ['stance', 'wheels', 'wrap']);
  assert.deepEqual(good.badges.map((b) => [b.kind, b.end, b.remove]), [['plate', 'front', true], ['badge', 'front', true]]); assert.deepEqual((await look({ plate: false, badge: false })).badges, []);
  // no names to go on: nothing about it may be changed
  const poor = await look({ named: false }); for (const k of ['paint', 'glass', 'wheels']) assert.ok(poor.parts[k].sure < SURE, k); assert.deepEqual(poor.manifest.mods.outside, []);
});

test('wheels: one piece for all four is cut into one per corner, turned front wheels are set straight, and nothing else moves', async () => {
  for (const options of [{}, { shared: true }, { steer: 25 }, { shared: true, steer: -20 }, { shared: true, size: 100, nose: -1 }]) {
    const say = JSON.stringify(options), doc = await fakeCar(options); normalise(doc, FAKE_SIZE); const before = pieces(doc), body = before.find((p) => p.name === 'Body'), made = gatherWheels(doc), list = pieces(doc);
    assert.equal(made.ok, true, say); assert.equal(triCount(list), triCount(before), say + ' lost triangles'); assert.equal(made.split, options.shared ? 2 : 0, say);
    assert.deepEqual(Object.keys(made.turned), options.steer ? ['FL', 'FR'] : [], say); for (const d of Object.values(made.turned)) assert.ok(Math.abs(Math.abs(d) - Math.abs(options.steer)) < 1, say + ' turned ' + d);
    for (const c of CORNERS) {
      const wheel = list.filter((p) => p.path.includes('wheel_' + c)), box = boxOf(wheel), s = sizeOf(box), m = midOf(box); assert.equal(wheel.length, 2, say + c);
      // round, upright, straight ahead, on the ground and at its own corner
      assert.ok(Math.abs(steer(wheel)) < 1 && Math.abs(s[1] - 0.62) < 0.01 && Math.abs(s[2] - 0.62) < 0.01 && Math.abs(s[0] - 0.22) < 0.01, say + c + ' ' + s); assert.ok(Math.abs(box.min[1]) < 0.002, say + c); assert.ok(Math.abs(Math.abs(m[0]) - 0.78) < 0.02 && Math.sign(m[0]) === (c[1] === 'L' ? 1 : -1) && Math.sign(m[2]) === (c[0] === 'F' ? 1 : -1), say + c + ' ' + m);
    }
    const after = list.find((p) => p.name === 'Body'); for (let d = 0; d < 3; d++) assert.ok(Math.abs(after.min[d] - body.min[d]) < 1e-5 && Math.abs(after.max[d] - body.max[d]) < 1e-5, say + ' moved the body');
    assert.equal(detect(list, drawAll(list), FAKE_SIZE).parts.wheels.sure, 1, say);
  }
});

test('things that only sound like wheels, badges or part of the car are not taken for them', async () => {
  const doc = await fakeCar({ extras: true, shared: true }), size = normalise(doc, FAKE_SIZE); assert.ok(size.flags.some((f) => f.kind === 'stray' && /Ground_shadow/.test(f.text))); assert.ok(!pieces(doc).some((p) => p.name === 'Ground_shadow'));
  assert.equal(gatherWheels(doc).ok, true); const list = pieces(doc), { parts, badges } = detect(list, drawAll(list), FAKE_SIZE, await makeInk(doc, sharp)); assert.ok(!parts.wheels.pieces.some((p) => p.name === 'Door_rubber')); assert.equal(parts.wheels.sure, 1);
  assert.ok(!badges.some((b) => b.items.some((i) => i.piece === 'Windscreen_sticker')), 'the edge of the windscreen is not a badge');
  // the thin last letter is too small to be seen, but goes with its word
  const word = badges.find((b) => b.items.some((i) => i.piece === 'Script')); assert.equal(word.end, 'rear'); assert.equal(word.items.find((i) => i.piece === 'Script').parts.length, 5);
  // only windows with something behind the front seats are listed as rear glass, or the engine warns about each one
  assert.deepEqual(manifestFor({ uid: id(1), slug: 'x', name: 'X' }, parts, boxOf(list)).roles.glassRear.map((r) => r.mesh), ['^(Windows)$']);
});

test('slimming keeps how a surface catches the light, and a phone never gets the full-size model', async () => {
  const { Document } = await import('@gltf-transform/core'), doc = new Document(), buffer = doc.createBuffer(), N = 260, at = [], normal = [], index = [], lean = (x) => 0.6 * Math.sin(x * 4);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = i / N * 2 - 1, a = lean(x); at.push(x, j / N, 0); normal.push(Math.sin(a), 0, Math.cos(a)); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; index.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); }
  const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer), scene = doc.createScene('s'); doc.getRoot().setDefaultScene(scene);
  scene.addChild(doc.createNode('door').setMesh(doc.createMesh('m').addPrimitive(doc.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(at))).setAttribute('NORMAL', acc('VEC3', new Float32Array(normal))).setIndices(acc('SCALAR', new Uint32Array(index))))));
  const made = await makeLevel(doc, 'mobile', sharp), p = pieces(made.doc)[0], n = p.prim.getAttribute('NORMAL'), e = []; assert.ok(made.triangles <= 80000 * 1.02 && made.triangles < triCount(pieces(doc)));
  // a flat door: slimmed by shape alone it would be two triangles, and lit as if it were flat
  let worst = 0; for (let t = 0; t < p.idx.length; t += 3) { let nx = 0, x = 0; for (let k = 0; k < 3; k++) { n.getElement(p.idx[t + k], e); nx += e[0] / 3; x += p.pos[p.idx[t + k] * 3] / 3; } worst = Math.max(worst, Math.abs(nx - Math.sin(lean(x)))); } assert.ok(worst < 0.1, 'the light on it is off by ' + worst);
  // spiky fur cannot be slimmed without changing shape: the closest try is kept and said, never the whole thing
  const fur = await makeLevel(await spikes(260000), 'mobile', sharp); assert.ok(fur.triangles <= 80000 * 2.5 * 1.02, String(fur.triangles)); assert.equal(fur.bent, fur.off.worst > LEVELS.mobile.moved || fur.off.outline > LEVELS.mobile.outline); assert.ok(fur.bent || fur.over);
});

test('a grille is not a row of letters, a wiper is not a badge, and strips beside the car go', async () => {
  const doc = await fakeCar({ grille: true, badge: false }), size = normalise(doc, FAKE_SIZE); gatherWheels(doc);
  assert.match(size.flags.find((f) => f.kind === 'stray').text, /^2 flat sheets on the ground taken out: Strip_a, Strip_b/); assert.ok(!pieces(doc).some((p) => /Strip/.test(p.name))); assert.ok(pieces(doc).some((p) => p.name === 'Rim_FL'), 'the wheels stay');
  const list = pieces(doc), { badges } = detect(list, drawAll(list), FAKE_SIZE, await makeInk(doc, sharp)), of = (piece) => badges.filter((b) => b.items.some((i) => i.piece === piece));
  // one badge out of the whole mesh: the wide one, and none of the 60 cells with it
  assert.equal(of('Mesh').length, 1); assert.equal(of('Mesh')[0].kind, 'badge'); assert.ok([240, 80].every((n, d) => Math.abs(of('Mesh')[0].size[d] - n) < 8), 'the wide badge alone, not ' + of('Mesh')[0].size);
  assert.equal(of('Mesh')[0].items.find((i) => i.piece === 'Mesh').parts.length, 1); assert.deepEqual(of('Knob'), []);
  for (const plain of ['Cover', 'Intake', 'Bar']) assert.deepEqual(of(plain), [], plain + ' is not a badge or a plate');
  assert.equal(of('Two')[0].end, 'rear'); assert.equal(of('Two')[0].items[0].parts.length, 2); assert.deepEqual(badges.filter((b) => b.kind === 'plate').map((b) => b.items[0].piece), ['Panel']);
});

test('taking badges off: the rest of the piece stays, a piece that was all badge goes, and a shape used twice is only cut once', async () => {
  const { splitFlags } = await import('../scripts/cars/detect.mjs'), { pack } = await import('../scripts/cars/optimise.mjs'), { triCount, islands } = await import('../scripts/cars/pieces.mjs'), io = await modelIO();
  const doc = await fakeCar(); normalise(doc, FAKE_SIZE); let list = pieces(doc); const before = triCount(list), body = list.find((p) => p.name === 'Body'), rim = list.filter((p) => /^Rim_/.test(p.name)), n = islands(body).list.length; assert.ok(n >= 2);
  rim[1].node.setMesh(rim[0].node.getMesh());                                             // two wheels now share one shape
  list = pieces(doc); const flags = splitFlags(doc, list, [{ key: 'a', items: [{ piece: 'Panel', parts: islands(list.find((p) => p.name === 'Panel')).list.map((_, i) => i) }] }, { key: 'b', items: [{ piece: 'Body', parts: [0] }, { piece: rim[0].name, parts: [0] }] }]);
  assert.deepEqual(flags.map((f) => f.nodes), [['flag_a_1'], ['flag_b_1', 'flag_b_2']]);
  const now = pieces(doc), tris = (name) => triCount(now.filter((p) => p.name === name)); assert.equal(triCount(now), before, 'nothing lost'); assert.equal(tris('Panel'), 0); assert.ok(tris('Body') > 0 && tris('Body') < body.tris); assert.equal(tris(rim[1].name), rim[0].tris, 'the other wheel is whole');
  assert.equal(checkGlb(await pack(io, doc)).triangles, before);
});

test('the command: its options, dry run, no downloads unless told, skips logged, and one bad car never stops the rest', async (t) => {
  assert.deepEqual(readFlags(['--uid', 'BB523221', '--limit=3', '--dry-run']), { uid: 'bb523221', limit: 3, dryRun: true, allowDownload: false, redo: false });
  for (const a of [['--limit', '0'], ['--limit', 'ten'], ['--uid', '../x'], ['--force']]) assert.throws(() => readFlags(a));
  const dir = await folder(t), store = openStore(join(dir, 'cars')), cars = readCars(LIST), said = [], asked = [], real = globalThis.fetch;
  const release = { publicFile: join(dir, 'public.json'), lockFile: join(dir, 'lock.json') }, go = (...argv) => main(argv, { store, cars, release, log: (s) => said.push(s), env: { SKETCHFAB_API_TOKEN: KEY } });
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (url) => { asked.push(String(url)); return assert.fail('went online: ' + url); };
  assert.deepEqual((await go('--dry-run')).count, { waiting: 4 }); assert.ok(!existsSync(store.root), 'a dry run writes nothing');
  assert.deepEqual((await go()).count, { waiting: 4 }); assert.deepEqual(asked, []);
  // with downloads on: every licence is asked about first, and a car that fails is skipped without its file being touched
  globalThis.fetch = async (url) => { asked.push(String(url)); return reply(200, { ...GOOD, ...(url.endsWith(id(1)) ? { isDownloadable: false } : url.endsWith(id(2)) ? { license: { slug: 'by-nc', label: 'CC BY-NC' } } : { tags: [{ slug: 'noai' }] }) }); };
  const r = await go('--allow-download'); assert.deepEqual(r.count, { skipped: 4 }); assert.ok(!asked.some((u) => /download/.test(u))); assert.equal(asked.length, 4);
  const log = await readFile(store.at('log.jsonl'), 'utf8'); assert.match(log, /no longer be downloaded/); assert.match(log, /not CC BY/); assert.match(log, /NoAI/); assert.ok(!(log + said.join('\n')).includes(KEY));
  // run again: it remembers, and asks nothing
  asked.length = 0; assert.deepEqual((await go('--allow-download')).count, { skipped: 4 }); assert.deepEqual(asked, []);
  // a car already prepared is not done again
  await readyForReview(store, cars[0]); assert.deepEqual((await go('--uid', id(1).slice(0, 8))).count, { ready: 1 });
  // preparing cars never makes one public: only an approval does
  assert.deepEqual(JSON.parse(await readFile(release.publicFile, 'utf8')).cars, []);
});

test('files downloaded by hand: matched to the list by the page they name, copied, and anything else is said and left alone', async (t) => {
  const dir = await folder(t), store = openStore(join(dir, 'cars')), cars = readCars(LIST), said = [], log = (s) => said.push(s), io = await modelIO(), made = async (uid) => Buffer.from(await io.writeBinary(await fakeCar({ uid })));
  assert.deepEqual(await takeIn(cars, store, { log }), [], 'no folder yet is fine');
  await store.ready(); const put = (name, data) => writeFile(join(store.inbox, name), data), good = await made(id(1));
  await put('my car (1).glb', good); await put('stranger.glb', await made(id(9))); await put('car.zip', 'PK'); await put('half.glb.crdownload', 'x'); await put('broken.glb', 'hello'); await put('.DS_Store', '');
  // an address that only looks like Sketchfab's does not count
  const doc = await fakeCar({ uid: id(2) }); doc.getRoot().getAsset().extras.source = 'https://sketchfab.com.example/3d-models/x-' + id(2); await put('trick.glb', Buffer.from(await io.writeBinary(doc)));
  assert.deepEqual((await takeIn(cars, store, { log, dryRun: true })).map((c) => c.uid), [id(1)]); assert.ok(!existsSync(store.original(id(1))), 'a dry run copies nothing');
  said.length = 0; assert.deepEqual((await takeIn(cars, store, { log })).map((c) => c.uid), [id(1)]);
  assert.ok((await readFile(store.original(id(1)))).equals(good)); assert.ok((await readFile(join(store.inbox, 'my car (1).glb'))).equals(good), 'the download itself is left where it was');
  for (const [file, why] of [['stranger.glb', /not a car on your list/], ['car.zip', /choose GLB/], ['half.glb.crdownload', /still downloading/], ['broken.glb', /unsafe or damaged/], ['trick.glb', /does not say which/]]) assert.match(said.find((l) => l.includes(file)) || '', why, file);
  assert.equal(existsSync(store.original(id(2))), false); assert.deepEqual(await takeIn(cars, store, { log }), [], 'and only once');
});
