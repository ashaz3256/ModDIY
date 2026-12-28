// Nothing goes live until the owner approves it, and a prototype car can never be in a public build: the review page, the
// public list, the lock, and the check that Vercel runs as its build command. Made-up cars, temporary folders, no network.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { appendFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkRelease } from '../scripts/check-release.mjs';
import { readCars } from '../scripts/cars/csv.mjs';
import { checkGlb } from '../scripts/cars/glb-safe.mjs';
import { modelIO } from '../scripts/cars/io.mjs';
import { writeRelease } from '../scripts/cars/release.mjs';
import { createReviewServer } from '../scripts/cars/review.mjs';
import { openStore } from '../scripts/cars/store.mjs';
import { id, LIST, readyForReview } from './car-fixture.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url)), cars = readCars(LIST), [hatch, wagon, secret, waiting] = cars;
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
let made, reports = {};                                                                  // the cars are prepared once and copied for each test
before(async () => { made = await mkdtemp(join(tmpdir(), 'moddiy-made-')); const store = openStore(join(made, '.cars')); for (const c of cars) reports[c.uid] = await readyForReview(store, c, { named: c !== wagon }); });
after(() => rm(made, { recursive: true, force: true }));

// a small copy of the project as Vercel would get it, with the owner's private folder beside it
async function project(t) {
  const dir = await mkdtemp(join(tmpdir(), 'moddiy-build-')), root = join(dir, 'site'); t.after(() => rm(dir, { recursive: true, force: true }));
  for (const d of ['public/models', 'data', 'lib', 'scripts']) await mkdir(join(root, d), { recursive: true });
  for (const f of ['scripts/check-release.mjs', 'lib/cars-lock.mjs']) await cp(join(REPO, f), join(root, f));
  await writeFile(join(root, 'package.json'), '{"type":"module"}'); await writeFile(join(root, 'data/our-models.json'), '{"files":{}}'); await writeFile(join(root, 'server.mjs'), '// the server'); await writeFile(join(root, 'public/index.html'), '<a href="/cars">Cars</a>'); await writeFile(join(root, 'public/sitemap.xml'), '<urlset><url><loc>https://moddiy.co.uk/cars</loc></url></urlset>');
  await cp(join(made, '.cars'), join(dir, '.cars'), { recursive: true });
  const store = openStore(join(dir, '.cars')), release = { publicFile: join(root, 'data/cars-public.json'), lockFile: join(root, 'data/cars-lock.json') };
  let list = cars; const server = createReviewServer(store, { cars: async () => list, release }).listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }));
  const base = 'http://127.0.0.1:' + server.address().port, call = async (path, body, headers = {}) => { const r = await fetch(base + path, body === undefined ? { headers } : { method: 'POST', headers: { 'content-type': 'application/json', origin: base, ...headers }, body: JSON.stringify(body) }); return { status: r.status, data: /json/.test(r.headers.get('content-type') || '') ? await r.json() : await r.text() }; };
  const approve = (car, extra = {}) => call('/api/review/' + car.uid, { decision: 'approved', key: reports[car.uid].key, parts: { paint: true, wheels: true, ride: true }, remove: reports[car.uid].badges.map((b) => b.key), ...extra });
  // exactly what vercel.json tells Vercel to run
  const build = (env = {}) => new Promise((ok) => execFile(process.execPath, ['scripts/check-release.mjs'], { cwd: root, env: { ...process.env, VERCEL: '1', ...env } }, (e, out, err) => ok({ code: e ? e.code : 0, says: out + err })));
  return { dir, root, store, release, base, call, approve, build, set: (l) => { list = l; }, write: () => writeRelease(list, store, release), shown: async () => (await json(release.publicFile)).cars.map((c) => c.slug) };
}

test('nothing is public until it is approved, and a prototype is not public even then', async (t) => {
  const p = await project(t); await p.write(); assert.deepEqual(await p.shown(), [], 'prepared is not approved');
  for (const c of [hatch, wagon, secret]) assert.equal((await p.approve(c)).data.status, 'approved', c.name);
  assert.deepEqual(await p.shown(), ['testa-hatch-1998', 'testa-wagon']); assert.ok(!(await readFile(p.release.publicFile, 'utf8')).match(/secret|hidden/i));
  const lock = await readFile(p.release.lockFile, 'utf8'); assert.ok(!/secret|hidden/i.test(lock) && !lock.includes(secret.uid), 'the lock does not name it either'); assert.equal(JSON.parse(lock).heldBack, 1); assert.equal(JSON.parse(lock).allowed, 3);
  // nor can it be worked out: a Sketchfab id is public, so anyone could fingerprint them all and look for a match
  const { mark } = await import('../lib/cars-lock.mjs'); for (const print of [mark('uid', secret.uid), mark('slug', secret.slug), mark('file', createHash('sha256').update(await readFile(p.store.original(secret.uid))).digest('hex')), createHash('sha256').update('moddiy-prototype|uid|' + secret.uid).digest('hex')]) assert.ok(!lock.includes(print));
  // an unsure car: whatever was ticked, only looking round it is allowed
  const list = (await json(p.release.publicFile)).cars; assert.deepEqual(list.find((c) => c.slug === 'testa-wagon').can, { paint: false, wheels: false, ride: null }); assert.deepEqual(list.find((c) => c.slug === 'testa-hatch-1998').can.ride.lowest.stock, -30);
  assert.equal((await json(p.store.out(wagon.uid, 'manifest.json'))).viewOnly, true); assert.deepEqual((await json(p.store.out(hatch.uid, 'manifest.json'))).mods.outside.sort(), ['stance', 'wheels', 'wrap']);
  // rejecting takes it straight off again
  assert.equal((await p.call('/api/review/' + hatch.uid, { decision: 'rejected', key: reports[hatch.uid].key, note: 'no' })).data.status, 'rejected'); assert.deepEqual(await p.shown(), ['testa-wagon']);
});

test('changing a row to "public" or back to "prototype" takes effect on the next run', async (t) => {
  const p = await project(t); await p.approve(secret); assert.deepEqual(await p.shown(), []);
  p.set(readCars(LIST.replace(',,prototype,', ',,public,'))); await p.write(); assert.deepEqual(await p.shown(), ['secreta-hidden-gt']); assert.equal((await p.build()).code, 0);
  p.set(cars); await p.write(); assert.deepEqual(await p.shown(), []);
});

test('approving takes the ticked badges and plates out of the files themselves', async (t) => {
  const p = await project(t), names = async (level, folder) => (await (await modelIO()).readBinary(new Uint8Array(await readFile(p.store[folder](hatch.uid, level + '.glb'))))).getRoot().listNodes().map((n) => n.getName());
  const plate = reports[hatch.uid].badges.find((b) => b.kind === 'plate'), badge = reports[hatch.uid].badges.find((b) => b.kind === 'badge'); assert.ok(plate.nodes.length && badge.nodes.length);
  await p.approve(hatch, { remove: [plate.key] });
  for (const level of ['mobile', 'high']) { const now = await names(level, 'out'); assert.ok(plate.nodes.every((n) => !now.includes(n)), level + ' plate'); assert.ok(badge.nodes.every((n) => now.includes(n)), level + ' badge was left on'); assert.ok(checkGlb(await readFile(p.store.out(hatch.uid, level + '.glb'))).triangles < checkGlb(await readFile(p.store.work(hatch.uid, level + '.glb'))).triangles); assert.ok(!(await readFile(p.store.out(hatch.uid, level + '.glb'))).includes('image/png'), 'the writing on the plate went with it'); }
});

test('an approval is for those exact files: prepared again with a different result, the car needs a new look', async (t) => {
  const p = await project(t); await p.approve(hatch); assert.deepEqual(await p.shown(), ['testa-hatch-1998']);
  const state = await p.store.state(hatch.uid); state.report.key = 'f'.repeat(128); await p.store.saveState(hatch.uid, state); await p.write(); assert.deepEqual(await p.shown(), []);
  const r = await p.approve(hatch); assert.equal(r.status, 409); assert.match(r.data.error, /prepared again/);
});

test('the review page only answers this computer, from its own page', async (t) => {
  const p = await project(t), body = { decision: 'approved', key: reports[hatch.uid].key }, path = '/api/review/' + hatch.uid;
  assert.equal((await p.call(path, body, { origin: 'https://evil.example' })).status, 403); assert.equal((await p.call(path, body, { 'content-type': 'text/plain' })).status, 403);
  // (fetch will not send a false Host, so this one is written out by hand)
  const { request } = await import('node:http'), u = new URL(p.base); const status = await new Promise((ok, no) => request({ host: u.hostname, port: u.port, path: '/api/review', headers: { host: 'moddiy.example' } }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no).end()); assert.equal(status, 403);
  for (const f of ['/files/' + hatch.uid + '/report.json', '/files/' + hatch.uid + '/..%2f..%2freviews.json', '/..%2f.env', '/../server.mjs', '/api/review/' + id(9)]) assert.equal((await p.call(f)).status, 404, f);
  assert.equal((await p.call(path, { ...body, remove: ['made_up'] })).status, 400); assert.deepEqual(await p.store.reviews(), {});
  // none of it is on the site
  for (const f of ['public/review.html', 'public/scripts']) assert.ok(!existsSync(join(REPO, f))); assert.ok(!/review\.mjs|createReviewServer/.test(await readFile(join(REPO, 'server.mjs'), 'utf8')));
});

test('PROOF: a build with a prototype car in it fails, however it got there', async (t) => {
  assert.equal((await json(join(REPO, 'vercel.json'))).buildCommand, 'node scripts/check-release.mjs', 'Vercel runs the check');
  const p = await project(t); for (const c of [hatch, wagon, secret]) await p.approve(c);
  const clean = await p.build(); assert.equal(clean.code, 0, clean.says);
  const put = (file, data) => writeFile(join(p.root, file), data), publicFile = await json(p.release.publicFile), entry = { ...publicFile.cars[0], uid: secret.uid, slug: secret.slug, name: secret.name };
  const ways = {
    'on the public list': () => put('data/cars-public.json', JSON.stringify({ cars: [...publicFile.cars, entry] })),
    'on the public list under another page name': () => put('data/cars-public.json', JSON.stringify({ cars: [{ ...entry, slug: 'something-else' }] })),
    'on the public list under another id': () => put('data/cars-public.json', JSON.stringify({ cars: [{ ...entry, uid: id(77) }] })),
    'a car nobody approved': () => put('data/cars-public.json', JSON.stringify({ cars: [{ ...publicFile.cars[0], approved: '' }] })),
    'its file, renamed': async () => put('public/models/family-car.glb', await readFile(p.store.out(secret.uid, 'mobile.glb'))),
    'its file, renamed to look like a picture': async () => put('public/models/x.png', await readFile(p.store.work(secret.uid, 'high.glb'))),
    'its picture': async () => put('public/thumb.webp', await readFile(p.store.out(secret.uid, 'thumb.webp'))),
    'its original download': async () => put('public/models/a.glb', await readFile(p.store.original(secret.uid))),
    'packed again, so the file is not one we know': async () => { const io = await modelIO(), doc = await io.readBinary(new Uint8Array(await readFile(p.store.work(secret.uid, 'high.glb')))); doc.getRoot().getAsset().generator = 'other'; return put('public/models/b.glb', await io.writeBinary(doc)); },
    'rebuilt, with its credit taken out and a new name': async () => { const io = await modelIO(), doc = await io.readBinary(new Uint8Array(await readFile(p.store.work(secret.uid, 'high.glb')))); doc.getRoot().getAsset().extras = {}; return put('public/models/parts.bin', await io.writeBinary(doc)); },
    'in an archive': () => put('public/models/cars.zip', 'PK'), 'no list of our own 3D files': () => rm(join(p.root, 'data/our-models.json')),
    'a credit that names it': () => put('public/credits.html', '<a href="' + secret.sketchfab_url + '">credit</a>'),
    'a link to its page': () => put('public/index.html', '<a href="/cars/' + secret.slug + '">look</a>'),
    'in the sitemap': () => put('public/sitemap.xml', '<urlset><url><loc>https://moddiy.co.uk/cars/' + secret.slug + '</loc></url></urlset>'),
    'a car in the sitemap that is not public': () => put('public/sitemap.xml', '<urlset><url><loc>https://moddiy.co.uk/cars/' + waiting.slug + '</loc></url></urlset>'),
    'in the server code': () => appendFile(join(p.root, 'server.mjs'), '\nconst x = "' + secret.uid + '";'),
    'a file named after it': () => put('public/models/' + secret.uid + '.txt', 'hello'),
    'the owner’s list deployed': () => put('data/moddiy-cars.csv', LIST),
    'the private folder deployed': () => cp(join(p.dir, '.cars'), join(p.root, '.cars'), { recursive: true }),
    'the folder of hand downloads deployed': () => cp(join(p.dir, '.cars/originals'), join(p.root, 'car-downloads'), { recursive: true }),
    'no lock': () => rm(p.release.lockFile), 'a damaged lock': () => put('data/cars-lock.json', '{"uids":['), 'a lock with a car added by hand': async () => { const l = await json(p.release.lockFile); return put('data/cars-lock.json', JSON.stringify({ ...l, uids: [...l.uids, 'f'.repeat(64)] })); },
    'a car nobody has heard of': () => put('public/credits.html', 'https://sketchfab.com/3d-models/' + id(99)), 'a lock with a car taken out': async () => { const l = await json(p.release.lockFile); return put('data/cars-lock.json', JSON.stringify({ ...l, uids: [] })); }, 'no public list': () => rm(p.release.publicFile),
  };
  const keep = join(p.dir, 'keep'); await cp(p.root, keep, { recursive: true });
  for (const [how, leak] of Object.entries(ways)) {
    await leak(); const found = await checkRelease(p.root, { deployed: true }); assert.ok(found.length, 'not noticed: ' + how); assert.ok(!found.some((f) => f.why.includes(secret.uid)), 'the message gives the whole id away: ' + how);
    if (how === 'its file, renamed' || how === 'a damaged lock') { const b = await p.build(); assert.equal(b.code, 1, how); assert.match(b.says, /STOPPED/); }
    await rm(p.root, { recursive: true, force: true }); await cp(keep, p.root, { recursive: true });
  }
  assert.equal((await p.build()).code, 0, 'and it passes again once each is taken out');
});

test('this project: there is no prototype in it', async () => {
  assert.deepEqual(await checkRelease(REPO), []);
  const ignore = await readFile(join(REPO, '.gitignore'), 'utf8'); for (const line of ['.cars/', 'data/moddiy-cars.csv', '.env']) assert.ok(ignore.split(/\r?\n/).includes(line), line + ' is not ignored by git');
});
