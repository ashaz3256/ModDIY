// The review page: looks at every prepared car and lets the owner approve or reject it. It is its own small server, on this
// computer only. It is not part of server.mjs, so there is nothing of it on the live site to find.
//   npm run cars:review      then open http://localhost:4300
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadCars, inOrder } from './csv.mjs';
import { finish } from './finish.mjs';
import { approval, shownName, writeRelease } from './release.mjs';
import { openStore, ROOT } from './store.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json; charset=utf-8', '.css': 'text/css', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.hdr': 'image/vnd.radiance', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const FILES = new Set(['high.glb', 'mobile.glb', 'manifest.json', 'thumb.webp', 'front.webp', 'side.webp', 'rear.webp', 'corner.webp', 'parts.webp', 'parts-rear.webp', 'mobile.webp']);
const HERE = fileURLToPath(new URL('.', import.meta.url)), PUBLIC = join(ROOT, 'public');
class Bad extends Error { constructor(status, message) { super(message); this.status = status; } }

// draw: takes the final pictures on approval (left out in tests). release: where the public list and the lock are written
export function createReviewServer(store = openStore(), { cars = loadCars, draw = null, release = {} } = {}) {
  let busy = Promise.resolve();                                                          // approvals are done one at a time
  const send = (res, status, data, type = '.json') => { res.writeHead(status, { 'Content-Type': TYPES[type], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' }); res.end(type === '.json' && !Buffer.isBuffer(data) ? JSON.stringify(data) : data); };
  async function line(car, reviews) {
    const s = await store.state(car.uid), r = s.report, v = reviews[car.uid], ok = approval(v, s);
    return { uid: car.uid, name: shownName(car), slug: car.slug, make: car.make, type: car.type, release: car.release, status: ok ? 'approved' : v && v.decision === 'rejected' && r && v.key === r.key ? 'rejected' : r ? 'review' : s.status || 'waiting', why: s.why || '', flags: r ? r.flags.length : 0, viewOnly: !!(r && r.viewOnly), changed: !!(v && v.decision === 'approved' && !ok) };
  }
  async function decide(uid, b) {
    const all = await cars(), car = all.find((c) => c.uid === uid), state = await store.state(uid), r = state.report; if (!car || !r) throw new Bad(404, 'This car has not been prepared yet.');
    if (b.key !== r.key) throw new Bad(409, 'This car was prepared again since you opened the page. Reload and look once more.');
    const reviews = await store.reviews(), at = new Date().toISOString(), note = String(b.note || '').slice(0, 500);
    if (b.decision === 'rejected') reviews[uid] = { decision: 'rejected', key: r.key, note, at };
    else if (b.decision === 'waiting') delete reviews[uid];
    else if (b.decision === 'approved') {
      const known = new Set(r.badges.map((x) => x.key)), off = [].concat(b.remove || []); if (off.some((k) => !known.has(k))) throw new Bad(400, 'Unknown badge.');
      const parts = Object.fromEntries(['paint', 'wheels', 'ride'].map((k) => [k, !!(b.parts && b.parts[k] && r.can[k])])), remove = r.badges.filter((x) => off.includes(x.key)).flatMap((x) => x.nodes);
      const files = await finish(store, uid, { remove, allowed: parts, draw: draw && ((dir) => draw(uid, dir, remove)) });
      reviews[uid] = { decision: 'approved', key: r.key, parts, remove, removed: off, files, note, at };
    } else throw new Bad(400, 'Choose approve or reject.');
    await store.saveReviews(reviews); await store.log({ uid, name: car.name, outcome: 'review: ' + b.decision, ...(note ? { why: note } : {}) });
    await writeRelease(all, store, release);
    return line(car, reviews);
  }
  return createServer(async (req, res) => {
    try {
      // only this computer, asked for by name: a web page elsewhere cannot use the owner's browser to reach in
      const host = String(req.headers.host || '').replace(/:\d+$/, ''), from = req.headers.origin; if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) throw new Bad(403, 'Open this page as localhost.');
      const u = new URL(req.url, 'http://localhost'), path = decodeURIComponent(u.pathname);
      if (req.method === 'POST') {
        if (from !== 'http://' + req.headers.host || !/^application\/json/.test(req.headers['content-type'] || '')) throw new Bad(403, 'Not from the review page.');
        const uid = /^\/api\/review\/([0-9a-f]{32})$/.exec(path)?.[1]; if (!uid) throw new Bad(404, 'No such page.');
        let text = ''; for await (const c of req) { text += c; if (text.length > 20000) throw new Bad(413, 'Too much.'); }
        let body; try { body = JSON.parse(text); } catch { throw new Bad(400, 'Could not read that.'); }
        const job = busy.then(() => decide(uid, body)); busy = job.catch(() => {}); return send(res, 200, await job);
      }
      if (req.method !== 'GET') throw new Bad(405, 'Not available.');
      if (path === '/') return send(res, 200, await readFile(join(HERE, 'review.html')), '.html');
      if (path === '/preview') return send(res, 200, await readFile(join(HERE, 'preview.html')), '.html');
      if (path === '/api/mods-catalogue') return send(res, 200, await readFile(join(ROOT, 'data/mods-catalogue.json')));
      if (path === '/api/review') { const reviews = await store.reviews(), list = []; for (const c of inOrder(await cars())) list.push(await line(c, reviews)); return send(res, 200, { cars: list }); }
      const one = /^\/api\/review\/([0-9a-f]{32})$/.exec(path)?.[1];
      if (one) {
        const car = (await cars()).find((c) => c.uid === one), reviews = await store.reviews(); if (!car) throw new Bad(404, 'No such car.'); const s = await store.state(one);
        return send(res, 200, { ...(await line(car, reviews)), credit: car.credit_line, url: car.sketchfab_url, creator: car.creator, page: s.steps.check || null, report: s.report || null, review: reviews[one] || null });
      }
      const file = /^\/files\/([0-9a-f]{32})\/([a-z-]+\.[a-z]+)$/.exec(path); if (file) { if (!FILES.has(file[2])) throw new Bad(404, 'No such file.'); return send(res, 200, await readFile(store.work(file[1], file[2])), extname(file[2])); }
      const full = resolve(PUBLIC, '.' + path); if (!full.startsWith(PUBLIC + sep) || !TYPES[extname(full)]) throw new Bad(404, 'No such page.');
      return send(res, 200, await readFile(full), extname(full));
    } catch (e) { const status = e.status || (['ENOENT', 'EISDIR'].includes(e.code) ? 404 : 500); if (status === 500) console.error(e); if (!res.headersSent) send(res, status, { error: status === 500 ? 'Something went wrong: ' + e.message : e.message }); }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.REVIEW_PORT || 4300), store = await openStore().ready(), { default: sharp } = await import('sharp'), { openBrowser, takePictures } = await import('./pictures.mjs');
  const draw = async (uid, dir, hide) => { const browser = await openBrowser(); try { await takePictures({ base: 'http://127.0.0.1:' + port, uid, dir, sharp, browser, hide }); } finally { await browser.close(); } };
  createReviewServer(store, { draw }).listen(port, '127.0.0.1', () => console.log('Review the cars at http://localhost:' + port + '   (this computer only; Ctrl+C to stop)'));
}
