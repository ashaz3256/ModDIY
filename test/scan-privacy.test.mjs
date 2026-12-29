import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { analyseScan, scrubText } from '../lib/scan/analyse.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { useScan } from '../lib/scan/limit.mjs';
import { pickPeople } from '../public/scan/photo-check.js';
import { carCrop, coarsen, fillPlate, grow, pixelate, toRect, UNKNOWN_PLATE_COLUMNS } from '../public/scan/privacy.js';
import { createApp } from '../server.mjs';

const image = (w, h, f) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...f(x, y), 255], (y * w + x) * 4);
  return { data, width: w, height: h };
};
const px = (im, x, y) => Array.from(im.data.slice((y * im.width + x) * 4, (y * im.width + x) * 4 + 3));

test('boxes: normalised and pixel boxes become clamped rects; grow stays inside the image', () => {
  assert.deepEqual(toRect({ x0: 0.25, y0: 0.5, x1: 0.75, y1: 1.2 }, 100, 80), { x: 25, y: 40, width: 50, height: 40 });
  assert.deepEqual(toRect({ x: -5, y: 10, width: 20, height: 20 }, 100, 80), { x: 0, y: 10, width: 15, height: 20 });
  assert.deepEqual(grow({ x: 0, y: 0, width: 100, height: 80 }, 0.2, 100, 80), { x: 0, y: 0, width: 100, height: 80 });
  assert.deepEqual(carCrop(null, 100, 80), { x: 0, y: 0, width: 100, height: 80 });
  assert.deepEqual(carCrop({ x0: 0.2, y0: 0.2, x1: 0.8, y1: 0.7 }, 100, 100), { x: 16, y: 17, width: 68, height: 56 });
});

test('pixelate removes fine detail (a face) inside the box only', () => {
  // a checkerboard "face" at 40..80, plain grey elsewhere
  const im = image(120, 120, (x, y) => (x >= 40 && x < 80 && y >= 40 && y < 80 ? ((x + y) % 2 ? [250, 250, 250] : [0, 0, 0]) : [90, 90, 90]));
  pixelate(im, { x: 40, y: 40, width: 40, height: 40 });
  const inside = new Set();
  for (let y = 40; y < 48; y++) for (let x = 40; x < 48; x++) inside.add(px(im, x, y).join());
  assert.equal(inside.size, 1, 'one flat block, no checkerboard left');
  assert.deepEqual(px(im, 10, 10), [90, 90, 90]);
});

test('fillPlate leaves no plate characters, keeps the plate colour', () => {
  // white plate with black "characters" every few columns
  const im = image(60, 20, (x, y) => (y >= 5 && y < 15 && x >= 5 && x < 55 && x % 4 === 0 ? [10, 10, 10] : [240, 238, 232]));
  fillPlate(im, { x: 5, y: 5, width: 50, height: 10 });
  for (let x = 5; x < 55; x++) assert.deepEqual(px(im, x, 9), [240, 238, 232]);
});

test('coarsen: a thumbnail whose plates are not known keeps no plate characters', () => {
  // a 360 px thumbnail with a plate a sixth of its width: 7 black characters on white
  const W = 360, H = 240, plate = { x: 150, y: 170, width: 60, height: 14 };
  const im = image(W, H, (x, y) => {
    const inPlate = x >= plate.x && x < plate.x + plate.width && y >= plate.y && y < plate.y + plate.height;
    if (!inPlate) return [140, 142, 146];
    const k = Math.floor((x - plate.x) / (plate.width / 7)), off = (x - plate.x) % (plate.width / 7);
    return off > 2 && off < 6 && y > plate.y + 2 && y < plate.y + plate.height - 2 && k < 7 ? [10, 10, 10] : [245, 245, 240];
  });
  coarsen(im);
  const block = Math.ceil(W / UNKNOWN_PLATE_COLUMNS);
  assert.ok(plate.width / block < 7, 'fewer blocks across the plate than characters on it');
  // every block is one flat colour, so nothing smaller than a block (a character stroke) is left
  for (let by = 0; by < H; by += block) for (let bx = 0; bx < W; bx += block) {
    const seen = new Set();
    for (let y = by; y < Math.min(by + block, H); y++) for (let x = bx; x < Math.min(bx + block, W); x++) seen.add(px(im, x, y).join());
    assert.equal(seen.size, 1, 'block at ' + bx + ',' + by + ' is flat');
  }
});

// The scan page itself (public/scan.html): what goes into storage or over the network has been through the privacy
// helpers first. Read as text: the page needs a camera and a browser to run.
test('scan page: people are pixelated before a photo is kept; kept thumbnails hide plates; nothing else keeps a photo', () => {
  const html = readFileSync(new URL('../public/scan.html', import.meta.url), 'utf8');
  const add = html.slice(html.indexOf('async function add('), html.indexOf('function fromFile('));
  assert.ok(add.indexOf('hidePeople(') > 0 && add.indexOf('hidePeople(') < add.indexOf('shots[at] = dataUrl'), 'people are hidden before the photo goes into the slot');
  const kept = html.slice(html.indexOf('async function keptThumbnail('), html.indexOf('async function add('));
  assert.match(kept, /fillPlate\(/); assert.match(kept, /if \(!plates\?\.length\)[^\n]*coarsen\(/);
  // every place the page stores something: a photo only ever as the output of keptThumbnail
  const stores = [...html.matchAll(/(sessionStorage|localStorage)\.setItem\(([^\n]*)/g)].map((m) => m[2]);
  assert.ok(stores.length >= 3);
  for (const line of stores) if (/photo|shot|image|toDataURL/i.test(line)) assert.match(line, /[{ ,]photo[,} ]/, 'stores a photo only as the kept thumbnail: ' + line);
  const photoVars = [...html.matchAll(/const photo = ([^;]*);/g)].map((m) => m[1]);
  assert.ok(photoVars.length >= 2 && photoVars.every((v) => /^await keptThumbnail\(/.test(v)), 'every stored photo comes from keptThumbnail');
  assert.ok(!/(sessionStorage|localStorage)\.setItem\([^\n]*(shots|images)\[/.test(html), 'no raw photo is stored');
  assert.ok(!/indexedDB/.test(html), 'no other browser storage');
});

test('people detections become boxes; cars and weak detections are ignored', () => {
  const det = (name, score, x) => ({ categories: [{ categoryName: name, score }], boundingBox: { originX: x, originY: 5, width: 10, height: 30 } });
  assert.deepEqual(pickPeople([det('person', 0.8, 1), det('person', 0.1, 2), det('car', 0.9, 3)]), [{ x: 1, y: 5, width: 10, height: 30 }]);
  assert.deepEqual(pickPeople(undefined), []);
});

test('free text from the model never carries a plate', () => {
  assert.equal(scrubText('plate AB12 CDE seen, KX61ZPT behind'), 'plate [plate] seen, [plate] behind');
  assert.equal(scrubText('Mk6 GTI, 18in five-spoke, 2012'), 'Mk6 GTI, 18in five-spoke, 2012');
  assert.equal(scrubText('x'.repeat(400)).length, 300);
});

test('the scan returns plate boxes to hide and scrubs notes', async () => {
  const answer = JSON.parse(readFileSync(new URL('./fixtures/scan/golf-demo-answer.json', import.meta.url), 'utf8'));
  answer.notes = 'Plate AB12 CDE readable';
  answer.regions.plates = [{ photo: 'front34', box: { x0: 0.4, y0: 0.6, x1: 0.5, y1: 0.65 } }, { photo: 'nope', box: { x0: 0, y0: 0, x1: 1, y1: 1 } }];
  const jpg = (n) => 'data:image/jpeg;base64,' + readFileSync(new URL('./fixtures/golf/golf-' + n + '.jpg', import.meta.url)).toString('base64');
  const photos = { front34: jpg('front'), side: jpg('left'), rear34: jpg('rear'), wheel: jpg('right') };
  const out = await analyseScan({ photos }, { providers: { chat: async () => structuredClone(answer) } });
  const { details } = out;
  assert.equal(details.notes, 'Plate [plate] readable');
  assert.ok(!JSON.stringify(out).includes('data:image'), 'no photo comes back from the scan (the server keeps none)');
  assert.deepEqual(details.privacy.plates, [{ photo: 'front34', box: { x0: 0.4, y0: 0.6, x1: 0.5, y1: 0.65 } }]);
});

// a fake Supabase that answers the use_scan() call
const supa = (used, { ok = true } = {}) => {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url: String(url), body: init?.body && JSON.parse(init.body), auth: init?.headers?.authorization });
    return { ok, json: async () => used };
  };
  f.calls = calls;
  return f;
};
const cfg = { supabaseUrl: 'https://db.example.test', supabaseAnonKey: 'anon' };

test('daily limit: counted in Supabase with the user token; over the limit is 429; unknown is refused', async () => {
  let f = supa(3);
  assert.deepEqual(await useScan({ ...cfg, token: 'tok', limit: 10, fetchImpl: f }), { used: 3, limit: 10 });
  assert.equal(f.calls[0].url, 'https://db.example.test/rest/v1/rpc/use_scan');
  assert.deepEqual(f.calls[0].body, { day_limit: 10 });
  assert.equal(f.calls[0].auth, 'Bearer tok');
  await assert.rejects(useScan({ ...cfg, token: 'tok', limit: 10, fetchImpl: supa(-1) }), (e) => e.status === 429 && /10 scans/.test(e.message));
  await assert.rejects(useScan({ ...cfg, token: 'tok', fetchImpl: supa(0, { ok: false }) }), (e) => e.status === 503);
  await assert.rejects(useScan({ ...cfg, token: 'tok', fetchImpl: async () => { throw new Error('down'); } }), (e) => e.status === 503);
  await assert.rejects(useScan({ ...cfg, token: '', fetchImpl: supa(1) }), (e) => e.status === 401);
  assert.equal(await useScan({ supabaseUrl: '', supabaseAnonKey: '', token: '', fetchImpl: supa(1) }), null);
});

test('POST /api/scan/analyse: signed in, limited per day, and no model call once the limit is reached', async (t) => {
  const realFetch = globalThis.fetch;
  let used = 1;
  const fake = async (url, init) => {
    const u = new URL(String(url));
    if (u.hostname !== 'db.example.test') return realFetch(url, init);
    if (u.pathname === '/auth/v1/user') return { ok: init.headers.authorization === 'Bearer good', json: async () => ({ id: 'u1' }) };
    if (u.pathname === '/rest/v1/rpc/use_scan') return { ok: true, json: async () => used };
    return { ok: false, json: async () => ({}) };
  };
  globalThis.fetch = fake;
  process.env.SUPABASE_URL = cfg.supabaseUrl;
  process.env.SUPABASE_ANON_KEY = 'anon';
  let modelCalls = 0;
  const answer = JSON.parse(readFileSync(new URL('./fixtures/scan/golf-demo-answer.json', import.meta.url), 'utf8'));
  const server = createApp(await readCatalogue(), { providers: { chat: async () => { modelCalls++; return structuredClone(answer); } }, fetchImpl: fake }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    globalThis.fetch = realFetch;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    return new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
  });
  const jpg = (n) => 'data:image/jpeg;base64,' + readFileSync(new URL('./fixtures/golf/golf-' + n + '.jpg', import.meta.url)).toString('base64');
  const photos = { front34: jpg('front'), side: jpg('left'), rear34: jpg('rear'), wheel: jpg('right') };
  const post = (token) => realFetch('http://127.0.0.1:' + server.address().port + '/api/scan/analyse', {
    method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ photos }),
  });
  assert.equal((await post()).status, 401);
  assert.equal((await post('bad')).status, 401);
  assert.equal((await post('good')).status, 200);
  assert.equal(modelCalls, 1);
  used = -1;
  const r = await post('good');
  assert.equal(r.status, 429);
  assert.match((await r.json()).error, /scans for today/);
  assert.equal(modelCalls, 1, 'no paid call over the limit');
});
