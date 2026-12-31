// Build diaries: one diary per car, where a signed-in user logs each mod they actually did, with the date, what it
// cost and a photo. A diary is private until its owner makes it public; a public one has a share link (/d?id=...) and
// can point at the owner's planned build (/b link) and their community post. Tables: build_diaries and diary_entries
// in supabase/schema.sql (also supabase/migrations/2026-12-15-build-diaries.sql). Docs: docs/DIARY.md.
//
// Privacy rules (checked here, on the server, not only in the page):
// - no user id, name or email ever leaves the server with a diary
// - text that looks like a UK number plate, an email address or a phone number is refused (personalText)
// - photos are the owner's own photos of their car, so they can show the number plate. The page shrinks each photo,
//   strips its location data (re-drawn on a canvas), pixelates people it finds, and makes the owner either cover the
//   plate or confirm there is no readable plate before it uploads. The server refuses a photo without that check.
// - a private diary and its photos are only ever sent to their owner.
import { randomUUID } from 'node:crypto';
import { WorkshopError } from './providers.mjs';
import { carKey, personalText } from './community.mjs';

const fail = (status, message) => { throw new WorkshopError(status, message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_PHOTO_CHARS = 400000;   // a 1280px JPEG at 0.8 is about 150-280 KB, so ~300 KB of bytes is plenty
export const MAX_DIARIES = 10;           // per person
export const MAX_ENTRIES = 100;          // per diary
const MAX_COST = 10000000;               // £100,000 in pence: more is not a real price for one mod
const PLAN_KEYS = ['shared', 'car', 'generic', 'demo', 'paint', 'mods', 'custom', 'cost'];

const tidy = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
// a note keeps its line breaks
const tidyNote = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f<>]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
function noPersonal(fields) {
  for (const [field, value] of fields) {
    const why = personalText(value);
    if (why) fail(422, `The ${field} contains ${why}. Leave personal details and plates out: a diary can be made public.`);
  }
}

// A planned build: a ModDIY share link (/b?shared=1&...) or its query string. Only the share keys are kept, so a
// stored link can only ever open the studio. Returns the query string ('shared=1&car=...') or null.
export function cleanPlan(input) {
  if (input == null || input === '') return null;
  let u;
  try { u = new URL(String(input).trim(), 'https://moddiy.co.uk'); } catch { fail(422, 'Paste the link from "Share my build" in the 3D studio.'); }
  if (!['/b', '/studio'].includes(u.pathname) || u.searchParams.get('shared') !== '1') fail(422, 'Paste the link from "Share my build" in the 3D studio.');
  const q = new URLSearchParams();
  for (const k of PLAN_KEYS) { const v = u.searchParams.get(k); if (v != null) q.set(k, tidy(v, 400)); }
  const why = personalText(q.get('car') || '');
  if (why) fail(422, `The planned build's car name contains ${why}.`);
  const s = q.toString();
  if (s.length > 1500) fail(422, 'That build link is too long.');
  return s;
}

// What a diary can be created or changed with: { car, title, public, plan, community }. partial: only the fields sent.
export function validateDiary(input, { partial = false } = {}) {
  if (!input || typeof input !== 'object') fail(400, 'Send a diary.');
  const out = {};
  if (!partial || input.car !== undefined) {
    const car = tidy(input.car, 60);
    if (car.length < 2) fail(422, 'Name the car (make and model).');
    out.car_name = car; out.car_key = carKey(car);
  }
  if (!partial || input.title !== undefined) out.title = tidy(input.title, 60) || null;
  noPersonal([['car name', out.car_name || ''], ['title', out.title || '']]);
  if (input.public !== undefined) out.is_public = Boolean(input.public);
  if (input.plan !== undefined) out.plan = cleanPlan(input.plan);
  if (input.community !== undefined) {
    if (input.community && !UUID.test(String(input.community))) fail(422, 'Pick one of your community posts.');
    out.community_id = input.community ? String(input.community).toLowerCase() : null;
  }
  return out;
}

// One logged mod: { title, category, note, costPence, doneOn, photo, photoChecked }.
// categories: the mods catalogue's category ids. today: 'YYYY-MM-DD' (no date after it is allowed).
export function validateEntry(input, { categories = [], today = new Date().toISOString().slice(0, 10), partial = false } = {}) {
  if (!input || typeof input !== 'object') fail(400, 'Send a diary entry.');
  const out = {};
  if (!partial || input.title !== undefined) {
    out.title = tidy(input.title, 80);
    if (out.title.length < 2) fail(422, 'Say what you did, e.g. "Fitted 18in bronze wheels".');
  }
  if (input.note !== undefined) out.note = tidyNote(input.note, 1000) || null;
  noPersonal([['title', out.title || ''], ['note', out.note || '']]);
  if (input.category !== undefined) {
    if (input.category && !categories.includes(input.category)) fail(422, 'Unknown mod type.');
    out.category = input.category || null;
  }
  if (input.costPence !== undefined) {
    const c = input.costPence;
    if (c !== null && c !== '' && (!Number.isSafeInteger(c) || c < 0 || c > MAX_COST)) fail(422, 'The cost must be between £0 and £100,000.');
    out.cost_pence = c === '' ? null : c;
  }
  if (!partial || input.doneOn !== undefined) {
    const d = String(input.doneOn || today);
    if (!DATE.test(d) || Number.isNaN(Date.parse(d + 'T00:00:00Z'))) fail(422, 'Pick the date you did it.');
    if (d > today) fail(422, 'The date cannot be in the future.');
    if (d < '1950-01-01') fail(422, 'Pick the date you did it.');
    out.done_on = d;
  }
  if (input.photo !== undefined) {
    if (input.photo === null || input.photo === '') out.photo = null;
    else {
      if (typeof input.photo !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(input.photo)) fail(400, 'The photo must be a JPEG.');
      if (input.photo.length > MAX_PHOTO_CHARS) fail(413, 'The photo is too large.');
      const head = Buffer.from(input.photo.slice(23, 31), 'base64');
      if (head[0] !== 0xff || head[1] !== 0xd8) fail(400, 'The photo must be a JPEG.');
      // the page sets this only after the owner covered the plate or said there is none to cover
      if (input.photoChecked !== true) fail(422, 'Cover the number plate in the photo, or confirm there is no readable plate, before you add it.');
      out.photo = input.photo;
    }
  }
  return out;
}

const sumCost = (entries) => entries.reduce((n, e) => n + (Number(e.cost_pence) || 0), 0);

// What the browser sees. Never the user id. viewer: the signed-in user's id, to mark their own diary.
export function publicDiary(row, entries = [], { viewer = null, labels = {} } = {}) {
  const mine = Boolean(viewer && viewer === row.user_id);
  return {
    id: row.id,
    car: row.car_name,
    title: row.title || null,
    public: Boolean(row.is_public),
    plan: row.plan ? '/b?' + row.plan : null,
    community: row.community_id ? '/community#' + row.community_id : null,
    totalPence: row.total_pence != null ? Number(row.total_pence) : sumCost(entries),
    entryCount: row.entry_count != null ? Number(row.entry_count) : entries.length,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(mine ? { mine: true, communityId: row.community_id || null } : {}),
    entries: entries.map((e) => publicEntry(row.id, e, labels)),
  };
}
export function publicEntry(diaryId, e, labels = {}) {
  return {
    id: e.id,
    title: e.title,
    category: e.category || null,
    categoryLabel: e.category ? labels[e.category] || null : null,
    note: e.note || null,
    costPence: e.cost_pence ?? null,
    doneOn: e.done_on,
    photo: e.has_photo ?? Boolean(e.photo) ? '/api/diary/' + diaryId + '/entries/' + e.id + '/photo' : null,
    createdAt: e.created_at,
  };
}
// entries in the order they happened, oldest first (a build's story), ties by when they were logged
const byDate = (a, b) => (a.done_on === b.done_on ? (a.created_at < b.created_at ? -1 : 1) : a.done_on < b.done_on ? -1 : 1);

// ---- stores: the same interface in memory (local work, tests) and in Supabase with the service role ----
export function memoryDiaryStore() {
  const diaries = new Map(), entries = new Map();
  let tick = 0;
  const stamp = () => new Date(Date.now() + tick++).toISOString();
  const of = (id) => [...entries.values()].filter((e) => e.diary_id === id);
  const view = (d) => { const es = of(d.id); return { ...d, entry_count: es.length, total_pence: sumCost(es) }; };
  const ev = (e) => ({ ...e, has_photo: Boolean(e.photo) });
  return {
    kind: 'memory',
    async create(user, d) { const r = { id: randomUUID(), user_id: user, title: null, is_public: false, plan: null, community_id: null, ...d, created_at: stamp(), updated_at: stamp() }; diaries.set(r.id, r); return view(r); },
    async mine(user) { return [...diaries.values()].filter((d) => d.user_id === user).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).map(view); },
    async get(id) { const d = diaries.get(id); return d ? view(d) : null; },
    async update(id, patch) { const d = diaries.get(id); if (!d) return null; Object.assign(d, patch, { updated_at: stamp() }); return view(d); },
    async remove(id) { for (const e of of(id)) entries.delete(e.id); return diaries.delete(id); },
    async entries(id) { return of(id).sort(byDate).map(ev); },
    async addEntry(diaryId, user, e) { const r = { id: randomUUID(), diary_id: diaryId, user_id: user, category: null, note: null, cost_pence: null, photo: null, ...e, created_at: stamp() }; entries.set(r.id, r); diaries.get(diaryId).updated_at = stamp(); return ev(r); },
    async entry(diaryId, id) { const e = entries.get(id); return e && e.diary_id === diaryId ? ev(e) : null; },
    async updateEntry(diaryId, id, patch) { const e = entries.get(id); if (!e || e.diary_id !== diaryId) return null; Object.assign(e, patch); diaries.get(diaryId).updated_at = stamp(); return ev(e); },
    async removeEntry(diaryId, id) { const e = entries.get(id); if (!e || e.diary_id !== diaryId) return false; return entries.delete(id); },
    async photo(diaryId, id) { const e = entries.get(id); return e && e.diary_id === diaryId ? e.photo : null; },
    async many(ids) { return ids.map((id) => diaries.get(id)).filter(Boolean).map(view); },
    async forCommunity(ids) { return [...diaries.values()].filter((d) => d.is_public && ids.includes(d.community_id)).map((d) => ({ id: d.id, community_id: d.community_id })); },
  };
}

const DCOLS = 'id,user_id,car_name,car_key,title,is_public,plan,community_id,entry_count,total_pence,created_at,updated_at';
const ECOLS = 'id,diary_id,title,category,note,cost_pence,done_on,has_photo,created_at';
export function supabaseDiaryStore(supabase) {
  const q = encodeURIComponent;
  async function rest(table, opts) {
    const r = await supabase.rest(table, opts);
    if (!r.ok) fail(r.status === 0 ? 503 : 502, 'Build diaries could not reach the database. Try again in a minute.');
    return r.data;
  }
  const rep = { Prefer: 'return=representation' };
  return {
    kind: 'supabase',
    async create(user, d) { return (await rest('build_diaries', { method: 'POST', query: '?select=' + DCOLS, headers: rep, body: { user_id: user, ...d } }))[0]; },
    async mine(user) { return rest('build_diaries', { query: '?select=' + DCOLS + '&user_id=eq.' + q(user) + '&order=updated_at.desc&limit=50' }); },
    async get(id) { return (await rest('build_diaries', { query: '?select=' + DCOLS + '&id=eq.' + id }))[0] || null; },
    async update(id, patch) { return (await rest('build_diaries', { method: 'PATCH', query: '?id=eq.' + id + '&select=' + DCOLS, headers: rep, body: patch }))[0] || null; },
    async remove(id) { await rest('build_diaries', { method: 'DELETE', query: '?id=eq.' + id }); return true; },
    async entries(id) { return rest('diary_entries', { query: '?select=' + ECOLS + '&diary_id=eq.' + id + '&order=done_on.asc,created_at.asc&limit=' + MAX_ENTRIES }); },
    async addEntry(diaryId, user, e) { return (await rest('diary_entries', { method: 'POST', query: '?select=' + ECOLS, headers: rep, body: { diary_id: diaryId, user_id: user, ...e } }))[0]; },
    async entry(diaryId, id) { return (await rest('diary_entries', { query: '?select=' + ECOLS + '&diary_id=eq.' + diaryId + '&id=eq.' + id }))[0] || null; },
    async updateEntry(diaryId, id, patch) { return (await rest('diary_entries', { method: 'PATCH', query: '?diary_id=eq.' + diaryId + '&id=eq.' + id + '&select=' + ECOLS, headers: rep, body: patch }))[0] || null; },
    async removeEntry(diaryId, id) { return (await rest('diary_entries', { method: 'DELETE', query: '?diary_id=eq.' + diaryId + '&id=eq.' + id + '&select=id', headers: rep })).length > 0; },
    async photo(diaryId, id) { return (await rest('diary_entries', { query: '?select=photo&diary_id=eq.' + diaryId + '&id=eq.' + id }))[0]?.photo || null; },
    async many(ids) { return ids.length ? rest('build_diaries', { query: '?select=' + DCOLS + '&id=in.(' + ids.join(',') + ')' }) : []; },
    async forCommunity(ids) { return ids.length ? rest('build_diaries', { query: '?select=id,community_id&is_public=eq.true&community_id=in.(' + ids.join(',') + ')' }) : []; },
  };
}

// The /api/diary routes. Returns true when it answered.
//   GET    /api/diary/mine                          the signed-in user's diaries (no entries)
//   GET    /api/diary/for-community?ids=a,b         public diaries linked to these community posts: { links: { post: diary } }
//   POST   /api/diary                               start a diary { car, title }
//   GET    /api/diary/<id>                          a diary and its entries (a private one only for its owner)
//   PATCH  /api/diary/<id>                          { car, title, public, plan, community } (the site owner: { public: false })
//   DELETE /api/diary/<id>                          delete it and every entry (the site owner can too, when it is public)
//   POST   /api/diary/<id>/entries                  log a mod { title, category, note, costPence, doneOn, photo, photoChecked }
//   PATCH  /api/diary/<id>/entries/<eid>            change one
//   DELETE /api/diary/<id>/entries/<eid>            delete one
//   GET    /api/diary/<id>/entries/<eid>/photo      its photo (a private diary's only with the owner's login)
export function createDiaryApi({ store, supabase, catalogue, limit, record, communityStore = null, changed = async () => {}, owners = () => [], localUser = 'local', today = () => new Date().toISOString().slice(0, 10) }) {
  async function who(req, required) {
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
    if (!supabase?.configured) return { id: localUser };
    const user = token ? await supabase.user(token) : null;
    if (!user && required) fail(401, 'Log in to ' + required + '.');
    return user;
  }
  const isOwner = (user) => Boolean(user?.email && (user.email_confirmed_at || user.confirmed_at) && owners().includes(String(user.email).toLowerCase()));
  return async function handle(req, res, u, { json, readBody }) {
    const path = u.pathname, method = req.method;
    if (path !== '/api/diary' && !path.startsWith('/api/diary/')) return false;
    const sent = (status, data) => { json(res, status, data); return true; };
    const cat = await catalogue();
    const categories = cat.categories.map((c) => c.id);
    const labels = Object.fromEntries(cat.categories.map((c) => [c.id, c.label]));
    const parts = path.split('/').slice(3);   // ['', 'api', 'diary', ...]

    if (method === 'GET' && parts[0] === 'mine' && parts.length === 1) {
      const user = await who(req, 'see your build diaries');
      return sent(200, { diaries: (await store.mine(user.id)).map((d) => publicDiary(d, [], { viewer: user.id })) });
    }
    if (method === 'GET' && parts[0] === 'for-community' && parts.length === 1) {
      const ids = String(u.searchParams.get('ids') || '').split(',').map((s) => s.toLowerCase()).filter((s) => UUID.test(s)).slice(0, 50);
      const links = {};
      for (const r of await store.forCommunity(ids)) links[r.community_id] = '/d?id=' + r.id;
      return sent(200, { links });
    }
    if (method === 'POST' && !parts.length) {
      const user = await who(req, 'start a build diary');
      const body = await readBody(req, 4000);
      const d = validateDiary({ car: body.car, title: body.title });
      await limit(req, 'diary-create', 10, 86400, user.id);
      if ((await store.mine(user.id)).length >= MAX_DIARIES) fail(422, 'You have ' + MAX_DIARIES + ' diaries already. Delete one you no longer need first.');
      const row = await store.create(user.id, d);
      return sent(201, { diary: publicDiary(row, [], { viewer: user.id }) });
    }

    const id = parts[0] && UUID.test(parts[0]) ? parts[0].toLowerCase() : null;
    if (!id) fail(404, 'No build diary with that id.');
    const row = await store.get(id);
    const viewer = method === 'GET' ? await who(req, '').catch(() => null) : await who(req, 'change your diary');
    const mine = Boolean(row && viewer && row.user_id === viewer.id);
    if (!row || (!row.is_public && !mine)) fail(404, 'This build diary is private or has been deleted.');
    const ownerOnly = () => { if (!mine) fail(403, 'Only the owner can change this diary.'); };

    if (method === 'GET' && parts.length === 1) {
      return sent(200, { diary: publicDiary(row, await store.entries(id), { viewer: viewer?.id, labels }), ...(!mine && isOwner(viewer) ? { canTakeDown: true } : {}) });
    }
    if (method === 'PATCH' && parts.length === 1) {
      const sentIn = await readBody(req, 6000);
      // the site owner can take a public diary off the site, and change nothing else in it
      const takeDown = !mine && isOwner(viewer) && Object.keys(sentIn).length === 1 && sentIn.public === false;
      if (!takeDown) ownerOnly();
      const patch = validateDiary(sentIn, { partial: true });
      if (patch.community_id) {
        const post = communityStore ? await communityStore.get(patch.community_id) : null;
        if (!post || post.user_id !== viewer.id) fail(422, 'Pick one of your own community posts.');
      }
      const updated = await store.update(id, patch);
      if (updated.car_name !== row.car_name || updated.title !== row.title) await changed(id);   // a listed car is looked at again (lib/car-profile.mjs)
      if (patch.is_public && !row.is_public) await record(req, 'build_shared', '/diary');
      return sent(200, { diary: publicDiary(updated, await store.entries(id), { viewer: viewer.id, labels }) });
    }
    if (method === 'DELETE' && parts.length === 1) {
      if (!isOwner(viewer)) ownerOnly();   // the site owner can take down a public diary, and only that
      await store.remove(id);
      return sent(200, { ok: true });
    }
    if (parts[1] !== 'entries') fail(404, 'Unknown diary request.');
    if (method === 'POST' && parts.length === 2) {
      ownerOnly();
      const e = validateEntry(await readBody(req, MAX_PHOTO_CHARS + 8000), { categories, today: today() });
      await limit(req, 'diary-entry', 60, 86400, viewer.id);
      if (Number(row.entry_count) >= MAX_ENTRIES) fail(422, 'This diary is full (' + MAX_ENTRIES + ' entries). Start a new one for the next stage of the build.');
      const added = await store.addEntry(id, viewer.id, e);
      return sent(201, { entry: publicEntry(id, added, labels) });
    }
    const eid = parts[2] && UUID.test(parts[2]) ? parts[2].toLowerCase() : null;
    if (!eid) fail(404, 'No diary entry with that id.');
    if (method === 'GET' && parts[3] === 'photo' && parts.length === 4) {
      const photo = await store.photo(id, eid);
      if (!photo) fail(404, 'No photo for this entry.');
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': row.is_public ? 'public, max-age=600' : 'private, no-store' });
      res.end(Buffer.from(photo.slice(23), 'base64'));
      return true;
    }
    if (parts.length !== 3) fail(404, 'Unknown diary request.');
    ownerOnly();
    if (method === 'PATCH') {
      const patch = validateEntry(await readBody(req, MAX_PHOTO_CHARS + 8000), { categories, today: today(), partial: true });
      const e = await store.updateEntry(id, eid, patch);
      if (!e) fail(404, 'No diary entry with that id.');
      if (patch.photo !== undefined) await changed(id, eid);
      return sent(200, { entry: publicEntry(id, e, labels) });
    }
    if (method === 'DELETE') {
      if (!(await store.removeEntry(id, eid))) fail(404, 'No diary entry with that id.');
      return sent(200, { ok: true });
    }
    fail(404, 'Unknown diary request.');
  };
}

// The words on a public diary's link preview (WhatsApp, iMessage, X).
export function diarySummary(d) {
  const n = d.entryCount;
  const cost = d.totalPence ? ' · £' + Math.round(d.totalPence / 100).toLocaleString('en-GB') + ' spent' : '';
  return {
    title: `${d.title || d.car} · car profile on ModDIY`,
    description: `${d.car}: ${n} ${n === 1 ? 'mod' : 'mods'} done${cost}. Every step with photos and costs.`,
  };
}
