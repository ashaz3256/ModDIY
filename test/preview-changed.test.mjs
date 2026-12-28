// A picture that comes back the same as the photo is noticed (lib/studio/changed.mjs), tried once more, and never called ready. No AI is called here.
import test from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { changedShare, unchanged } from '../lib/studio/changed.mjs';
import { POST } from '../lib/studio/preview.js';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { fixture } from './finder-fixture.mjs';

let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let street = ''; for (let i = 0; i < 260; i++) street += `<rect x="${rnd() * 1280}" y="${rnd() * 860}" width="${10 + rnd() * 70}" height="${8 + rnd() * 40}" fill="hsl(${rnd() * 360} 18% ${35 + rnd() * 40}%)"/>`;
const car = (wheel) => `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="860"><rect width="1280" height="860" fill="#8a9198"/>${street}<rect x="230" y="330" width="820" height="230" rx="70" fill="#b3222c"/>${[400, 880].map((x) => `<circle cx="${x}" cy="560" r="70" fill="#16181b"/><circle cx="${x}" cy="560" r="46" fill="${wheel}"/>`).join('')}</svg>`;
const photo = await sharp(Buffer.from(car('#c9ccd0'))).jpeg({ quality: 88 }).toBuffer();
// what the AI sends back: another size, and moved a little
const back = (svg) => sharp(Buffer.from(svg)).extract({ left: 9, top: 6, width: 1262, height: 846 }).resize(1248, 832, { fit: 'fill' }).png().toBuffer();
const same = await back(car('#c9ccd0')), bronze = await back(car('#8c6239')), file = (b) => ({ mediaType: 'image/png', base64: b.toString('base64') });

test('new wheels are seen, and the same photo moved and resized is not taken for a change', () => {
  assert.ok(changedShare(photo, bronze) > 0.004); assert.ok(changedShare(photo, same) < 0.0012);
  assert.equal(unchanged(photo, same, ['wheels_bronze']), true); assert.equal(unchanged(photo, bronze, ['wheels_bronze', 'lowered']), false);
  assert.equal(unchanged(photo, same, ['lowered']), false, 'a lowered car is too small a change to judge');
  assert.equal(changedShare(photo, Buffer.from('not a picture')), null); assert.equal(unchanged(photo, Buffer.from('not a picture'), ['wheels_bronze']), false);
});

let n = 0;
async function ask(pictures, { mods = ['wheels_bronze'], again = async () => {} } = {}) {
  const seen = [], counted = { first: 0, again: 0 };
  const r = await POST(new Request('http://localhost/api/preview', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': 'changed-' + n++ }, body: JSON.stringify({ image: 'data:image/jpeg;base64,' + photo.toString('base64'), angle: 'front', mods }) }),
    { charge: async () => { counted.first++; }, again: async () => { counted.again++; await again(); }, make: async (a) => { seen.push(a); const p = pictures[seen.length - 1]; if (p instanceof Error) throw p; return p && file(p); } });
  return { status: r.status, body: await r.json(), seen, counted };
}

test('an unchanged picture is tried once more, with the better model, and counted once against the visitor', async () => {
  const r = await ask([same, bronze]);
  assert.equal(r.status, 200); assert.equal(r.seen.length, 2); assert.deepEqual(r.counted, { first: 1, again: 1 }); assert.equal(r.body.faint, undefined);
  assert.equal(r.body.image, 'data:image/png;base64,' + bronze.toString('base64')); assert.match(r.seen[1].prompt, /came back the same/); assert.notEqual(r.seen[0].model, r.seen[1].model);
});

test('a good picture is not made twice, and one that stays the same is owned up to', async () => {
  const good = await ask([bronze]); assert.equal(good.seen.length, 1); assert.equal(good.counted.again, 0); assert.equal(good.body.faint, undefined);
  const twice = await ask([same, same, bronze]); assert.equal(twice.seen.length, 2, 'never a third'); assert.equal(twice.body.faint, true);
  const broken = await ask([same, new Error('busy')]); assert.equal(broken.status, 200); assert.equal(broken.body.faint, true);
  const full = await ask([same, bronze], { again: async () => { throw new Error('the site has made all it can today'); } }); assert.equal(full.seen.length, 1); assert.equal(full.body.faint, true);
  const low = await ask([same], { mods: ['lowered'] }); assert.equal(low.seen.length, 1); assert.equal(low.body.faint, undefined);
});

test('the page says when little changed, and keeps what was typed or chosen before it had loaded', () => {
  const html = readFileSync(new URL('../public/garage.html', import.meta.url), 'utf8');
  assert.match(html, /faint \? 'The AI hardly changed anything this time\./); assert.match(html, /onsubmit="this\.dataset\.early=1;return false"/); assert.match(html, /if \(early && !photo\) take\(early\)/);
  assert.match(readFileSync(new URL('../server.mjs', import.meta.url), 'utf8'), /again: \(\) => chargeSite\(req, site\)/);
});

// the whole way through the server, with the AI swapped for a stand-in: this is what counts a picture and what refuses one
async function server(t, pictures) {
  let made = 0; const app = createApp(await readCatalogue(), { ...fixture(), makePicture: async () => file(pictures[made++ % pictures.length]) }).listen(0, '127.0.0.1'); await once(app, 'listening'); t.after(() => new Promise((ok) => { app.close(ok); app.closeAllConnections(); }));
  const send = async (from) => { const r = await fetch('http://127.0.0.1:' + app.address().port + '/api/preview', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': from }, body: JSON.stringify({ image: 'data:image/jpeg;base64,' + photo.toString('base64'), angle: 'front', mods: ['wheels_bronze'] }) }); return { status: r.status, ...(await r.json()) }; };
  return { send, made: () => made };
}
test('through the server: three pictures a day without an account, then a login is asked for', async (t) => {
  const { send, made } = await server(t, [bronze]), all = []; for (let i = 0; i < 4; i++) all.push(await send('10.8.0.1'));
  assert.deepEqual(all.map((r) => r.status), [200, 200, 200, 429]); assert.ok(all[0].image.startsWith('data:image/png')); assert.equal(all[3].code, 'login'); assert.equal(made(), 3, 'nothing is drawn, or paid for, once it says no');
});
test('through the server: a second try counts for the site, not for the visitor', async (t) => {
  const old = process.env.PREVIEW_DAILY_MAX; process.env.PREVIEW_DAILY_MAX = '3'; t.after(() => { if (old === undefined) delete process.env.PREVIEW_DAILY_MAX; else process.env.PREVIEW_DAILY_MAX = old; });
  const { send, made } = await server(t, [same, bronze, same, bronze]), a = await send('10.8.1.1'); assert.equal(a.status, 200); assert.equal(a.faint, undefined); assert.equal(made(), 2);
  const b = await send('10.8.1.1'); assert.equal(b.status, 200); assert.equal(b.faint, true, 'the site is full, so no second try'); assert.equal(made(), 3);
  const c = await send('10.8.1.2'); assert.equal(c.status, 429); assert.equal(c.code, 'busy'); assert.equal(made(), 3);
});
