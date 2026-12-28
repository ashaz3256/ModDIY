// The car library on the site (docs/CAR_LIBRARY.md): the picker at /cars, a page for each car, and the files the 3D view loads.
//
// Which cars there are is decided here, on the server, never by hiding things in the page:
// - normally only the cars in data/cars-public.json, which the pipeline writes from the owner's list and approvals, and each
//   one is checked against the list of cars that may be shown (data/cars-lock.json) again
// - every approved car, prototypes included, only when the server was started on somebody's own computer with
//   "npm run local:cars" (createApp's privateCars). On Vercel that option is refused
// A car the owner has switched off is gone from every answer below at once: the list, its page and its files.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { creditParts } from '../public/car-library.js';
import { lockOf } from './cars-lock.mjs';
import { WorkshopError } from './providers.mjs';
import { esc, lightPage } from './site/page.mjs';

const fail = (status, message) => { throw new WorkshopError(status, message); };
const TYPES = { '.glb': 'model/gltf-binary', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp' };
const FILES = new Set(['mobile.glb', 'high.glb', 'manifest.json', 'thumb.webp', 'front.webp', 'side.webp', 'rear.webp']);
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// ---------- the off switch: which cars the owner has taken down ----------
export function memoryCarFlags(off = []) {
  const set = new Set(off);
  return { kind: 'memory', async off() { return new Set(set); }, async set(slug, enabled) { if (enabled) set.delete(slug); else set.add(slug); } };
}
export function fileCarFlags(path) {
  const read = async () => { try { return JSON.parse(await readFile(path, 'utf8')).off || []; } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
  return { kind: 'file', async off() { return new Set(await read()); }, async set(slug, enabled) { const s = new Set(await read()); if (enabled) s.delete(slug); else s.add(slug); await mkdir(dirname(path), { recursive: true }); await writeFile(path + '.new', JSON.stringify({ off: [...s].sort() }, null, 1)); await rename(path + '.new', path); } };
}
// Table: car_flags in supabase/schema.sql. The answer is kept for a few seconds, so a car is gone everywhere within KEEP
const KEEP = 10000;
export function supabaseCarFlags(supabase, now = Date.now) {
  let kept = null, at = 0;
  return {
    kind: 'supabase',
    async off() {
      if (kept && now() - at < KEEP) return kept;
      const r = await supabase.rest('car_flags', { query: '?select=slug&enabled=is.false&limit=1000' });
      // if we cannot ask, a car that was taken down might be shown again: show none instead
      if (!r.ok) { console.error('car library: could not read car_flags', r.status); fail(503, 'The car library is not available right now. Try again in a minute.'); }
      kept = new Set(r.data.map((x) => x.slug)); at = now(); return kept;
    },
    async set(slug, enabled) {
      const r = await supabase.rest('car_flags', { method: 'POST', query: '?on_conflict=slug', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { slug, enabled, updated_at: new Date(now()).toISOString() } });
      if (!r.ok) fail(502, 'That could not be saved. The car has not changed.'); kept = null;
    },
  };
}

// root: the project folder. carsDir: where approved files are on this computer (.cars). privateCars: see above
export function createCarsApi({ root, carsDir, privateCars = null, flags, supabase, limit, owners = () => [], onVercel = Boolean(process.env.VERCEL) }) {
  if (privateCars && onVercel) throw new Error('Prototype cars cannot be switched on in a deployed build.');
  let read = null;
  async function listed() {
    if (privateCars) return privateCars();
    if (read && onVercel) return read;                                                   // it only changes when we deploy
    const get = async (f) => JSON.parse(await readFile(join(root, 'data', f), 'utf8'));
    const [list, lock] = await Promise.all([get('cars-public.json'), get('cars-lock.json').catch(() => null)]), locked = lockOf(lock);
    return (read = (list.cars || []).filter((c) => c.approved && SLUG.test(c.slug || '') && !locked(c)));
  }
  // the big files are not in git. Until there is storage for them the live site has none, so it has no cars to show either
  const fileOf = (car, name) => join(carsDir, 'out', car.uid, name), here = (car) => !onVercel && existsSync(fileOf(car, 'mobile.glb'));
  async function all() { return (await listed()).filter(here).sort((a, b) => a.name.localeCompare(b.name)); }
  async function shown() { const cars = await all(); if (!cars.length) return cars; const off = await flags.off(); return cars.filter((c) => !off.has(c.slug)); }
  async function one(slug) { const car = SLUG.test(slug) && (await shown()).find((c) => c.slug === slug); return car || null; }

  const card = (c) => ({ slug: c.slug, name: c.name, make: c.make, model: c.model, type: c.type, creator: c.creator, credit: c.credit, url: c.url, changes: c.changes, sources: c.sources || [], can: c.can, sizes: { mobile: c.files.mobile.bytes, high: c.files.high.bytes }, v: c.files.high.sha.slice(0, 10), ...(c.release === 'prototype' ? { prototype: true } : {}) });
  async function isOwner(req) {
    if (!supabase || !supabase.configured) return !onVercel;                             // no accounts on this computer: it is the owner's
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || '', user = token ? await supabase.user(token) : null;
    return Boolean(user?.email && (user.email_confirmed_at || user.confirmed_at) && owners().includes(String(user.email).toLowerCase()));
  }

  // GET /api/cars   GET /api/cars/<slug>   GET /api/cars/<slug>/files/<name>   POST /api/cars/<slug>/enabled { enabled }
  async function api(req, res, u, { json, readBody }) {
    const path = u.pathname; if (path !== '/api/cars' && !path.startsWith('/api/cars/')) return false;
    const parts = path.split('/').slice(3), sent = (status, data) => { json(res, status, data); return true; };
    if (req.method === 'GET' && !parts.length) {
      if (u.searchParams.get('all') === '1') {                                           // the owner's list, with what is switched off
        if (!(await isOwner(req))) fail(403, 'Only the site owner can see this.');
        const off = await flags.off(); return sent(200, { cars: (await all()).map((c) => ({ ...card(c), off: off.has(c.slug) })) });
      }
      return sent(200, { cars: (await shown()).map(card) });
    }
    if (req.method === 'POST' && parts.length === 2 && parts[1] === 'enabled') {
      await limit?.(req, 'car-flag', 60, 3600);
      if (!(await isOwner(req))) fail(403, 'Only the site owner can do this.');
      const body = await readBody(req); if (typeof body.enabled !== 'boolean') fail(400, 'Say whether the car is on or off.');
      if (!(await all()).some((c) => c.slug === parts[0])) fail(404, 'No such car.');
      await flags.set(parts[0], body.enabled); return sent(200, { slug: parts[0], enabled: body.enabled });
    }
    if (!['GET', 'HEAD'].includes(req.method)) fail(405, 'Method unavailable.');
    const car = await one(parts[0]); if (!car) fail(404, 'No such car.');
    if (parts.length === 1) return sent(200, { car: card(car) });
    if (parts.length !== 3 || parts[1] !== 'files' || !FILES.has(parts[2])) fail(404, 'No such file.');
    // asked about every time, so a car that was switched off is not shown from a copy; unchanged files are not sent again
    const name = parts[2], tag = '"' + car.files.high.sha.slice(0, 16) + car.files.mobile.sha.slice(0, 16) + '-' + name + '"', head = { 'Content-Type': TYPES[extname(name)], 'Cache-Control': 'private, no-cache', ETag: tag };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); res.end(); return true; }
    const data = await readFile(fileOf(car, name)); res.writeHead(200, { ...head, 'Content-Length': data.length }); res.end(req.method === 'HEAD' ? undefined : data); return true;
  }

  // GET /cars   GET /cars/<slug>   GET /cars/shape?car=<name> (a stand-in for a car we do not have). Null: not one of ours
  async function page(path, params) {
    if (path === '/cars') return listPage((await shown()).map(card));
    const slug = /^\/cars\/([a-z0-9-]{1,80})$/.exec(path)?.[1]; if (!slug) return null;
    if (slug === 'shape') return viewerPage(null, String(params.get('car') || '').replace(/[<>\u0000-\u001f]/g, '').slice(0, 60).trim());
    const car = await one(slug); if (!car) fail(404, 'No such car.');
    return viewerPage(card(car));
  }
  return { api, page, shown };
}

const STYLE = '<link rel="stylesheet" href="/cars.css">', IMPORTS = '<script type="importmap">{ "imports": { "three": "/vendor/three/build/three.module.js", "three/addons/": "/vendor/three/examples/jsm/" } }</script>';
export const fileUrl = (c, name) => `/api/cars/${c.slug}/files/${name}?v=${c.v}`;
const does = (c) => { const l = [c.can.paint && 'paint', c.can.wheels && 'wheels', c.can.ride && 'ride height'].filter(Boolean); return l.length ? 'Change the ' + (l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' : '') + l.at(-1) : 'View only'; };
const cardHtml = (c) => `<li data-make="${esc(c.make)}" data-type="${esc(c.type)}" data-name="${esc(c.name)}"><a href="/cars/${c.slug}"><img src="${fileUrl(c, 'thumb.webp')}" alt="" width="640" height="400" loading="lazy" decoding="async"><b>${esc(c.name)}</b><span>${esc(does(c))}</span>${c.prototype ? '<em>Prototype, this computer only</em>' : ''}</a></li>`;
const options = (list) => [...new Set(list)].sort().map((v) => `<option>${esc(v)}</option>`).join('');

function listPage(cars) {
  const body = cars.length ? `<h1>Pick a car</h1>
<p class="lede">Change the paint, wheels and ride height in 3D.</p>
<div class="find" role="search">
  <div><label for="q">Search</label><input id="q" type="search" autocomplete="off" placeholder="e.g. Audi A3"></div>
  <div><label for="make">Make</label><select id="make"><option value="">All makes</option>${options(cars.map((c) => c.make))}</select></div>
  <div><label for="type">Type</label><select id="type"><option value="">All types</option>${options(cars.map((c) => c.type))}</select></div>
</div>
<p id="count" class="soft" role="status">${cars.length} ${cars.length === 1 ? 'car' : 'cars'}</p>
<ul class="cars" id="cars">${cars.map(cardHtml).join('')}</ul>
<section class="none" id="none" hidden><h2 id="noneHead">We don’t have that car yet</h2><p id="noneText"></p><p class="row"><a class="btn" id="noneShape" href="/cars/shape">See a similar shape</a> <a class="btn ghost" id="noneAsk" href="/request-car">Request this car</a></p></section>
<p class="soft">Can’t see yours? <a href="/request-car">Request your car</a>. Requests help us choose what to add. The models are by artists on Sketchfab: <a href="/credits#library">see the credits</a>.</p>`
    : `<h1>The car library isn’t open yet</h1><p class="lede">We are checking each 3D car before it goes up.</p><p class="row"><a class="btn" href="/request-car">Request your car</a> <a class="btn ghost" href="/cars/shape">See a car by body shape</a></p>`;
  // /cars#owner: the site owner's switches (public/cars.js asks the server, which checks who is asking)
  const owner = '\n<section id="owner" class="owner" hidden><h2>Cars on the site</h2><p class="soft">Only you can see this. A car you take down is gone within a few seconds.</p><ul id="switches"></ul><p id="ownerSays" role="status"></p></section>';
  return lightPage({ title: 'Pick a car to try mods on in 3D | ModDIY', description: 'Choose a car and change its paint, wheels and ride height in 3D.', path: '/cars', type: 'website', style: STYLE + (cars.length ? '' : '\n<meta name="robots" content="noindex">'), body: body + owner, end: '<script type="module" src="/cars.js"></script>\n' });
}

// car: a card, or null for a stand-in shape; wanted: what the visitor typed
function viewerPage(car, wanted = '') {
  const mail = car && `mailto:hello@moddiy.co.uk?subject=${encodeURIComponent('Report a model: ' + car.name)}&body=${encodeURIComponent('What is wrong with this model?\n\n\nPage: https://moddiy.co.uk/cars/' + car.slug)}`;
  const start = JSON.stringify(car ? { car } : { shape: true, wanted }).replace(/</g, '\\u003c');
  const body = `<p class="back"><a href="/cars">All cars</a></p>
<h1 id="name">${esc(car ? car.name : wanted ? 'A shape like the ' + wanted : 'A car by body shape')}</h1>
<p class="near" id="near"${car ? ' hidden' : ''}><b>This is an approximation.</b> <span id="nearText">We don’t have a 3D model of this exact car, so this is the closest body shape.</span></p>
<div class="try"><div class="stage"><div id="view" role="img" aria-label="3D view of the car. Drag to turn it."></div><p id="wait" role="status">Loading the car…</p></div>
<div class="views" role="group" aria-label="Look at"><button type="button" data-view="front34">Front</button><button type="button" data-view="side">Side</button><button type="button" data-view="rear34">Rear</button><button type="button" data-view="wheel">Wheel</button></div>
<div class="mods" id="mods">
  <fieldset id="shapes" hidden><legend>Body shape</legend><div class="chips" id="shapeList"></div></fieldset>
  <fieldset id="paint" hidden><legend>Paint</legend><div class="swatches" id="paints"></div></fieldset>
  <fieldset id="wheels" hidden><legend>Wheels</legend><div class="chips" id="wheelList"></div></fieldset>
  <fieldset id="ride" hidden><legend>Ride height <output id="rideSays" for="rideBar">Standard</output></legend><input type="range" id="rideBar" step="5" value="0" aria-label="Ride height in millimetres"></fieldset>
  <p id="only" hidden>You can look round this car, but not change it: its parts could not be told apart well enough.</p>
</div>
<p class="row"><button type="button" class="btn ghost" id="reset" hidden>Put it back to standard</button> <a class="btn ghost" id="ask" href="/request-car">Request your car</a></p></div>
<section class="credit" id="credit"${car ? '' : ' hidden'}><h2>Who made this model</h2><p id="creditLine">${car ? creditParts(car.credit, car.sources).map((p) => (p.href ? `<a href="${esc(p.href)}" rel="noopener">${esc(p.text)}</a>` : esc(p.text))).join('') : ''}</p><p id="changes" class="soft">${car ? esc(car.changes) : ''}</p><p><a id="source" href="${car ? esc(car.url) : '#'}" rel="noopener">See the original on Sketchfab</a> <a href="/credits#library">All credits</a> <a id="report" href="${car ? esc(mail) : '#'}">Report a model</a></p></section>
<p class="soft">Not made or endorsed by any car maker. Before you fit anything, <a href="/mod-check">check the mod is legal</a>.</p>
<section id="more" hidden><h2>Other cars</h2><ul class="cars small" id="others"></ul></section>`;
  return lightPage({ title: (car ? car.name + ' in 3D: try paint, wheels and ride height' : 'See a car by body shape') + ' | ModDIY', description: car ? `Turn the ${car.name} round in 3D${car.can.paint || car.can.wheels ? ' and try other paint, wheels and ride heights' : ''}.` : 'A stand-in in the shape and size of your car.', path: car ? '/cars/' + car.slug : '/cars/shape', type: 'website', style: STYLE + (car && !car.prototype ? '' : '\n<meta name="robots" content="noindex">') + '\n' + IMPORTS, body, end: `<script type="application/json" id="start">${start}</script>\n<script type="module" src="/car-viewer.js"></script>\n` });
}
