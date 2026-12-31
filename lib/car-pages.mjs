// Car pages: a social profile for a car, not for its driver (docs/CAR_PAGES.md). A car has a name, photos, specs, posts,
// followers and the mods from its build diary. Cars follow and answer each other. Pages: /feed and /c/<handle>.
// Tables: car_pages, car_photos, car_posts, car_post_likes, car_comments, car_follows and car_reports in supabase/schema.sql
// (also supabase/migrations/2026-12-31-car-pages.sql).
//
// Rules, checked here on the server and not only in the page:
// - no user id, name or email ever leaves the server. A comment is signed by the car that wrote it
// - text that looks like a number plate, an email address or a phone number is refused, and so are web links
// - a photo needs its plate check (as in lib/diary.mjs), and nobody but the car's owner sees it until the site owner has
//   looked at it. Words go up at once, anyone signed in can report them, and three reports hide them until they are checked
import { randomUUID } from 'node:crypto';
import { WorkshopError } from './providers.mjs';
import { carKey, personalText } from './community.mjs';
import { MAX_DIARIES, MAX_PHOTO_CHARS } from './diary.mjs';

const fail = (status, message) => { throw new WorkshopError(status, message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_PAGES = 5;            // cars per person
export const REPORTS_TO_HIDE = 3;      // different people
const PAGE = 15, MAX_COMMENTS = 200;
const KINDS = ['page', 'post', 'comment'];
const RESERVED = new Set(['admin', 'administrator', 'moddiy', 'official', 'support', 'help', 'staff', 'moderator', 'mod-diy', 'feed', 'new', 'mine', 'dvla', 'dvsa', 'police']);

const line = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const words = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f<>]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
function safe(field, value) {
  const why = personalText(value) || (/https?:|www\.|\b[a-z0-9-]+\.(com|co\.uk|net|org|uk|io|me|ly)\b/i.test(value || '') ? 'a web link' : '');
  if (why) fail(422, `The ${field} contains ${why}. Leave links, personal details and number plates out: everyone can see this.`);
  return value;
}

export const suggestHandle = (name) => String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
export function validateHandle(input) {
  const h = String(input ?? '').trim().toLowerCase().replace(/^@/, '');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(h) || h.length < 3 || h.length > 30) fail(422, 'The page address needs 3 to 30 letters, numbers or single dashes.');
  if (RESERVED.has(h)) fail(422, 'That page address is not available. Try another one.');
  if (personalText(h.replaceAll('-', ' ')) || personalText(h.replaceAll('-', ''))) fail(422, 'The page address looks like a number plate or a phone number. Choose something else.');
  return h;
}
function whole(value, min, max, message) {
  if (value === null || value === '' || value === undefined) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) fail(422, message);
  return n;
}
// { name, car, bio, year, bhp, engine, colour }. partial: only the fields that were sent. The handle never changes once it is made.
export function validatePage(input, { partial = false, year = new Date().getFullYear() } = {}) {
  const out = {}, has = (k) => !partial || input[k] !== undefined;
  if (has('name')) { out.name = safe('name', line(input.name, 40)); if (out.name.length < 2) fail(422, 'Give your car a name.'); }
  if (has('car')) { out.car_name = safe('make and model', line(input.car, 60)); if (out.car_name.length < 2) fail(422, 'Say what car it is (make and model).'); out.car_key = carKey(out.car_name); }
  if (has('bio')) out.bio = safe('bio', words(input.bio, 300)) || null;
  if (has('engine')) out.engine = safe('engine', line(input.engine, 40)) || null;
  if (has('colour')) out.colour = safe('colour', line(input.colour, 30)) || null;
  if (has('year')) out.year = whole(input.year, 1900, year + 1, 'The year should look like 2012.');
  if (has('bhp')) out.bhp = whole(input.bhp, 1, 3000, 'The power should be a number of bhp, like 210.');
  return out;
}
export function validatePhoto(input) {
  const p = input.photo;
  if (typeof p !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p)) fail(400, 'The photo must be a JPEG.');
  if (p.length > MAX_PHOTO_CHARS) fail(413, 'The photo is too large.');
  const head = Buffer.from(p.slice(23, 31), 'base64');
  if (head[0] !== 0xff || head[1] !== 0xd8) fail(400, 'The photo must be a JPEG.');
  if (input.photoChecked !== true) fail(422, 'Cover the number plate in the photo, or confirm there is no readable plate, before you add it.');
  return p;
}

// ---- what the browser sees. Never a user id ----
const photoUrl = (p) => (p ? '/api/car-pages/photos/' + p.id : null);
const card = (row, face) => ({ handle: row.handle, name: row.name, car: row.car_name, url: '/c/' + row.handle, avatar: face?.state === 'ok' ? photoUrl(face) : null, followers: Number(row.follower_count) || 0 });
export function pageSummary(p) {
  const n = p.followers;
  return { title: `${p.name} · ${p.car} on ModDIY`, description: [p.bio?.replace(/\s+/g, ' '), `${n} ${n === 1 ? 'follower' : 'followers'}. See the mods, photos and posts, and follow the build.`].filter(Boolean).join(' ').slice(0, 220) };
}

// ---- stores: the same interface in memory (local work, tests) and in Supabase with the service role ----
export function memoryCarPageStore() {
  const pages = new Map(), photos = new Map(), posts = new Map(), comments = new Map(), likes = new Set(), follows = new Set(), reports = [];
  let last = 0;
  const stamp = () => new Date(last = Math.max(Date.now(), last + 1)).toISOString();
  const count = (set, id) => [...set].filter((k) => k.startsWith(id + '|')).length;
  const pv = (p) => p && { ...p, follower_count: count(follows, p.id), post_count: [...posts.values()].filter((x) => x.page_id === p.id && !x.hidden).length };
  const tv = (t) => t && { ...t, like_count: count(likes, t.id), comment_count: [...comments.values()].filter((c) => c.post_id === t.id && !c.hidden).length };
  const meta = (p) => { if (!p) return null; const { data, ...rest } = p; return rest; };
  const dropPost = (id) => { for (const c of [...comments.values()]) if (c.post_id === id) comments.delete(c.id); for (const p of [...photos.values()]) if (p.post_id === id) photos.delete(p.id); return posts.delete(id); };
  const newest = (a, b) => (a.created_at < b.created_at ? 1 : -1);
  return {
    kind: 'memory',
    async createPage(row) { if ([...pages.values()].some((p) => p.handle === row.handle)) return null; const p = { id: randomUUID(), bio: null, year: null, bhp: null, engine: null, colour: null, diary_id: null, status: 'public', ...row, created_at: stamp() }; pages.set(p.id, p); return pv(p); },
    async pagesOf(user) { return [...pages.values()].filter((p) => p.user_id === user).map(pv); },
    async byHandle(h) { return pv([...pages.values()].find((p) => p.handle === h)) || null; },
    async pages(ids) { return ids.map((i) => pages.get(i)).filter(Boolean).map(pv); },
    async updatePage(id, patch) { const p = pages.get(id); if (!p) return null; Object.assign(p, patch); return pv(p); },
    async removePage(id) { for (const t of [...posts.values()]) if (t.page_id === id) dropPost(t.id); for (const m of [comments, photos]) for (const x of [...m.values()]) if (x.page_id === id) m.delete(x.id); return pages.delete(id); },
    async list({ car, limit }) { return [...pages.values()].filter((p) => p.status === 'public' && (!car || p.car_key.includes(car))).map(pv).sort((a, b) => b.follower_count - a.follower_count || newest(a, b)).slice(0, limit); },
    async addPhoto(row) { if (!row.post_id) for (const p of [...photos.values()]) if (p.page_id === row.page_id && p.kind === row.kind) photos.delete(p.id); const p = { id: randomUUID(), post_id: null, state: 'waiting', ...row, created_at: stamp() }; photos.set(p.id, p); return meta(p); },
    async faces(ids) { return [...photos.values()].filter((p) => p.kind !== 'post' && ids.includes(p.page_id)).map(meta); },
    async postPhotos(ids) { return [...photos.values()].filter((p) => ids.includes(p.post_id)).map(meta); },
    async album(id) { return [...photos.values()].filter((p) => p.page_id === id && p.kind === 'post').sort(newest).slice(0, 60).map(meta); },
    async photo(id) { return photos.get(id) || null; },
    async setPhotos(where, state) { for (const p of photos.values()) if (p.id === where.id || (where.post && p.post_id === where.post)) p.state = state; },
    async removePhoto(id) { return photos.delete(id); },
    async waiting(limit) { return [...photos.values()].filter((p) => p.state === 'waiting').reverse().sort((a, b) => -newest(a, b)).slice(0, limit); },
    async feed({ page = null, follower = null, before = null, limit }) {
      return [...posts.values()].filter((t) => !t.hidden && (page ? t.page_id === page : pages.get(t.page_id)?.status === 'public') && (!follower || follows.has(t.page_id + '|' + follower) || pages.get(t.page_id)?.user_id === follower) && (!before || t.created_at < before)).sort(newest).slice(0, limit).map(tv);
    },
    async post(id) { return tv(posts.get(id)) || null; },
    async addPost(row) { const t = { id: randomUUID(), body: null, mod_title: null, mod_pence: null, hidden: false, ...row, created_at: stamp() }; posts.set(t.id, t); return tv(t); },
    async hidePost(id, hidden) { if (posts.has(id)) posts.get(id).hidden = hidden; },
    async removePost(id) { return dropPost(id); },
    async like(id, user, on) { likes[on ? 'add' : 'delete'](id + '|' + user); return count(likes, id); },
    async likedBy(user, ids) { return ids.filter((id) => likes.has(id + '|' + user)); },
    async comments(id) { return [...comments.values()].filter((c) => c.post_id === id && !c.hidden).sort((a, b) => -newest(a, b)).slice(0, MAX_COMMENTS); },
    async comment(id) { return comments.get(id) || null; },
    async addComment(row) { const c = { id: randomUUID(), hidden: false, ...row, created_at: stamp() }; comments.set(c.id, c); return c; },
    async hideComment(id, hidden) { if (comments.has(id)) comments.get(id).hidden = hidden; },
    async removeComment(id) { return comments.delete(id); },
    async follow(id, user, on) { follows[on ? 'add' : 'delete'](id + '|' + user); return count(follows, id); },
    async followedBy(user, ids) { return ids.filter((id) => follows.has(id + '|' + user)); },
    async report(row) { if (!reports.some((r) => r.kind === row.kind && r.target_id === row.target_id && r.user_id === row.user_id)) reports.push({ ...row, created_at: stamp() }); return reports.filter((r) => r.kind === row.kind && r.target_id === row.target_id).length; },
    async reports(limit) { return reports.slice(0, limit); },
    async clearReports(kind, id) { for (let i = reports.length; i--;) if (reports[i].kind === kind && reports[i].target_id === id) reports.splice(i, 1); },
  };
}

const PCOLS = 'id,user_id,handle,name,car_name,car_key,bio,year,bhp,engine,colour,diary_id,status,follower_count,post_count,created_at';
const FCOLS = 'id,page_id,user_id,kind,post_id,state,created_at';
const TCOLS = 'id,page_id,user_id,body,mod_title,mod_pence,hidden,like_count,comment_count,created_at';
const CCOLS = 'id,post_id,page_id,user_id,body,hidden,created_at';
export function supabaseCarPageStore(supabase) {
  const q = encodeURIComponent, rep = { Prefer: 'return=representation' }, once = { Prefer: 'resolution=ignore-duplicates,return=minimal' };
  const check = (r) => { if (!r.ok) fail(r.status === 0 ? 503 : 502, 'Car pages could not reach the database. Try again in a minute.'); return r.data; };
  const get = async (table, query) => check(await supabase.rest(table, { query }));
  const add = async (table, cols, body) => check(await supabase.rest(table, { method: 'POST', query: '?select=' + cols, headers: rep, body }))[0];
  const set = async (table, where, body) => check(await supabase.rest(table, { method: 'PATCH', query: '?' + where, body }));
  const del = async (table, where) => { check(await supabase.rest(table, { method: 'DELETE', query: '?' + where })); return true; };
  const some = (ids, query) => (ids.length ? query('(' + ids.join(',') + ')') : []);
  // a like or a follow is one row per person: add it if it is not there, or take it away
  const mark = async (table, col, id, user, on) => (on
    ? check(await supabase.rest(table, { method: 'POST', query: `?on_conflict=${col},user_id`, headers: once, body: { [col]: id, user_id: user } }))
    : del(table, `${col}=eq.${id}&user_id=eq.${q(user)}`));
  return {
    kind: 'supabase',
    async createPage(row) { const r = await supabase.rest('car_pages', { method: 'POST', query: '?select=' + PCOLS, headers: rep, body: row }); return r.status === 409 ? null : check(r)[0]; },
    async pagesOf(user) { return get('car_pages', `?select=${PCOLS}&user_id=eq.${q(user)}&order=created_at.asc`); },
    async byHandle(h) { return (await get('car_pages', `?select=${PCOLS}&handle=eq.${q(h)}`))[0] || null; },
    async pages(ids) { return some(ids, (l) => get('car_pages', `?select=${PCOLS}&id=in.${l}`)); },
    async updatePage(id, patch) { return check(await supabase.rest('car_pages', { method: 'PATCH', query: `?id=eq.${id}&select=${PCOLS}`, headers: rep, body: patch }))[0] || null; },
    async removePage(id) { return del('car_pages', 'id=eq.' + id); },
    async list({ car, limit }) { return get('car_pages', `?select=${PCOLS}&status=eq.public${car ? '&car_key=like.' + q('*' + car + '*') : ''}&order=follower_count.desc,created_at.desc&limit=${limit}`); },
    async addPhoto(row) { if (!row.post_id) await del('car_photos', `page_id=eq.${row.page_id}&kind=eq.${row.kind}`); return add('car_photos', FCOLS, row); },
    async faces(ids) { return some(ids, (l) => get('car_photos', `?select=${FCOLS}&kind=in.(cover,avatar)&page_id=in.${l}`)); },
    async postPhotos(ids) { return some(ids, (l) => get('car_photos', `?select=${FCOLS}&post_id=in.${l}`)); },
    async album(id) { return get('car_photos', `?select=${FCOLS}&page_id=eq.${id}&kind=eq.post&order=created_at.desc&limit=60`); },
    async photo(id) { return (await get('car_photos', `?select=${FCOLS},data&id=eq.${id}`))[0] || null; },
    async setPhotos(where, state) { await set('car_photos', where.id ? 'id=eq.' + where.id : 'post_id=eq.' + where.post, { state }); },
    async removePhoto(id) { return del('car_photos', 'id=eq.' + id); },
    async waiting(limit) { return get('car_photos', `?select=${FCOLS},data&state=eq.waiting&order=created_at.asc&limit=${limit}`); },
    async feed({ page = null, follower = null, before = null, limit }) { return check(await supabase.rpc('car_feed', { p_page: page, p_follower: follower, p_before: before, p_limit: limit })); },
    async post(id) { return (await get('car_posts', `?select=${TCOLS}&id=eq.${id}`))[0] || null; },
    async addPost(row) { return add('car_posts', TCOLS, row); },
    async hidePost(id, hidden) { await set('car_posts', 'id=eq.' + id, { hidden }); },
    async removePost(id) { return del('car_posts', 'id=eq.' + id); },
    async like(id, user, on) { await mark('car_post_likes', 'post_id', id, user, on); return Number((await this.post(id))?.like_count) || 0; },
    async likedBy(user, ids) { return (await some(ids, (l) => get('car_post_likes', `?select=post_id&user_id=eq.${q(user)}&post_id=in.${l}`))).map((r) => r.post_id); },
    async comments(id) { return get('car_comments', `?select=${CCOLS}&post_id=eq.${id}&hidden=eq.false&order=created_at.asc&limit=${MAX_COMMENTS}`); },
    async comment(id) { return (await get('car_comments', `?select=${CCOLS}&id=eq.${id}`))[0] || null; },
    async addComment(row) { return add('car_comments', CCOLS, row); },
    async hideComment(id, hidden) { await set('car_comments', 'id=eq.' + id, { hidden }); },
    async removeComment(id) { return del('car_comments', 'id=eq.' + id); },
    async follow(id, user, on) { await mark('car_follows', 'page_id', id, user, on); return Number((await this.pages([id]))[0]?.follower_count) || 0; },
    async followedBy(user, ids) { return (await some(ids, (l) => get('car_follows', `?select=page_id&user_id=eq.${q(user)}&page_id=in.${l}`))).map((r) => r.page_id); },
    async report(row) {
      check(await supabase.rest('car_reports', { method: 'POST', query: '?on_conflict=kind,target_id,user_id', headers: once, body: row }));
      return (await get('car_reports', `?select=user_id&kind=eq.${row.kind}&target_id=eq.${row.target_id}&limit=50`)).length;
    },
    async reports(limit) { return get('car_reports', `?select=kind,target_id,user_id,reason,created_at&order=created_at.asc&limit=${limit}`); },
    async clearReports(kind, id) { await del('car_reports', `kind=eq.${kind}&target_id=eq.${id}`); },
  };
}

// The /api/car-pages routes. Returns true when it answered. A signed-in person can own up to five cars.
//   GET    /api/car-pages?car=<text>                 cars to follow, most followed first
//   GET    /api/car-pages/mine                       your cars
//   GET    /api/car-pages/feed?following=1&before=   posts, newest first
//   POST   /api/car-pages                            make a page { handle, name, car, bio, year, bhp, engine, colour, diary }
//                                                    diary: the id of one of your build diaries (it becomes public), 'new', or null
//   GET    /api/car-pages/c/<handle>                 a page, its mods and its album
//   GET    /api/car-pages/c/<handle>/posts?before=   its posts
//   PATCH  /api/car-pages/c/<handle>                 change it, or { status: 'hidden' | 'public' }
//   DELETE /api/car-pages/c/<handle>                 delete it with everything on it
//   POST   /api/car-pages/c/<handle>/follow          { follow }
//   POST   /api/car-pages/c/<handle>/photo           { kind: 'cover' | 'avatar', photo, photoChecked }
//   POST   /api/car-pages/c/<handle>/posts           { text, entry, photo, photoChecked }. entry: a mod in the car's diary
//   GET    /api/car-pages/photos/<id>                a photo (one that is not checked yet only with its owner's login)
//   DELETE /api/car-pages/posts/<id>
//   POST   /api/car-pages/posts/<id>/like            { like }
//   GET    /api/car-pages/posts/<id>/comments        and POST { as: <your handle>, text }
//   DELETE /api/car-pages/comments/<id>              by whoever wrote it, or the car it is on
//   POST   /api/car-pages/report                     { kind: 'page' | 'post' | 'comment', id, reason }. A page's id is its handle
//   GET    /api/car-pages/queue                      for the site owner: photos to check and reports
//   POST   /api/car-pages/queue                      { photo, ok } or { kind, id, keep }
export function createCarPagesApi({ store, diaryStore, supabase, limit, record, notify = async () => false, owners = () => [], localUser = 'local' }) {
  async function who(req, required) {
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
    if (!supabase?.configured) return { id: localUser };
    const user = token ? await supabase.user(token) : null;
    if (!user && required) fail(401, 'Log in to ' + required + '.');
    return user;
  }
  const isOwner = (user) => Boolean(user?.email && (user.email_confirmed_at || user.confirmed_at) && owners().includes(String(user.email).toLowerCase()));
  // tell the site owner there is something to check, at most ten times a day
  async function tell(req, subject, text) {
    try { await limit(req, 'car-page-notify', 10, 86400, 'all'); await notify({ subject, text: text + ' Log in and open https://moddiy.co.uk/feed to check it.' }); } catch { /* it is still in the queue */ }
  }
  const byPage = async (rows) => {
    const ids = [...new Set(rows.map((r) => r.page_id))], [pages, faces] = await Promise.all([store.pages(ids), store.faces(ids)]);
    return new Map(pages.map((p) => [p.id, { row: p, card: card(p, faces.find((f) => f.page_id === p.id && f.kind === 'avatar')) }]));
  };
  const cards = async (rows) => { const faces = await store.faces(rows.map((r) => r.id)); return rows.map((r) => card(r, faces.find((f) => f.page_id === r.id && f.kind === 'avatar'))); };
  async function showPosts(rows, viewer) {
    const ids = rows.map((r) => r.id);
    const [pages, photos, liked] = await Promise.all([byPage(rows), store.postPhotos(ids), viewer ? store.likedBy(viewer.id, ids) : []]);
    const out = [];
    for (const r of rows) {
      const mine = viewer?.id === r.user_id, pic = photos.find((p) => p.post_id === r.id), page = pages.get(r.page_id);
      const seen = pic && (pic.state === 'ok' || mine) ? pic : null;
      if (!page || (!r.body && !r.mod_title && !seen)) continue;          // a photo on its own waits for its check
      out.push({ id: r.id, page: page.card, text: r.body, mod: r.mod_title ? { title: r.mod_title, costPence: r.mod_pence ?? null } : null, photo: photoUrl(seen), ...(seen && seen.state !== 'ok' ? { photoWaiting: true } : {}), likes: Number(r.like_count) || 0, liked: liked.includes(r.id), comments: Number(r.comment_count) || 0, createdAt: r.created_at, ...(mine ? { mine: true } : {}) });
    }
    return out;
  }
  const feedPage = async (args, viewer) => { const rows = await store.feed({ ...args, limit: PAGE }); return { posts: await showPosts(rows, viewer), next: rows.length === PAGE ? rows.at(-1).created_at : null }; };
  const myDiary = async (id, user) => { const d = UUID.test(String(id)) ? await diaryStore.get(String(id).toLowerCase()) : null; if (!d || d.user_id !== user.id) fail(422, 'Pick one of your own build diaries.'); return d; };
  // the page shows the diary's mods, so linking one makes it public. The form says so
  async function linkDiary(value, user, car) {
    if (value === null || value === '') return null;
    if (value === 'new') {
      if ((await diaryStore.mine(user.id)).length >= MAX_DIARIES) fail(422, 'You have ' + MAX_DIARIES + ' build diaries already. Pick one of those, or none.');
      return (await diaryStore.create(user.id, { car_name: car.car_name, car_key: car.car_key, title: car.name, is_public: true })).id;
    }
    const d = await myDiary(value, user);
    if (!d.is_public) await diaryStore.update(d.id, { is_public: true });
    return d.id;
  }
  async function showPage(row, viewer) {
    const mine = viewer?.id === row.user_id;
    const [faces, album, diary, followed] = await Promise.all([store.faces([row.id]), store.album(row.id), row.diary_id ? diaryStore.get(row.diary_id) : null, viewer && !mine ? store.followedBy(viewer.id, [row.id]) : []]);
    const entries = diary && (diary.is_public || mine) ? await diaryStore.entries(diary.id) : [];
    const see = (p) => p && (p.state === 'ok' || mine), face = (kind) => { const p = faces.find((f) => f.kind === kind); return see(p) ? { url: photoUrl(p), waiting: p.state !== 'ok' } : null; };
    return {
      ...card(row), avatar: face('avatar'), cover: face('cover'), bio: row.bio, year: row.year, bhp: row.bhp, engine: row.engine, colour: row.colour, postCount: Number(row.post_count) || 0, createdAt: row.created_at,
      album: album.filter(see).map((p) => ({ url: photoUrl(p), post: p.post_id, waiting: p.state !== 'ok' })),
      diary: diary && (diary.is_public || mine) ? { url: (mine ? '/diary?id=' : '/d?id=') + diary.id, public: Boolean(diary.is_public), plan: diary.plan ? '/b?' + diary.plan : null, totalPence: entries.reduce((n, e) => n + (Number(e.cost_pence) || 0), 0), mods: [...entries].reverse().map((e) => ({ ...(mine ? { id: e.id } : {}), title: e.title, costPence: e.cost_pence ?? null, doneOn: e.done_on })) } : null,
      ...(mine ? { mine: true, status: row.status, diaryId: diary ? row.diary_id : null } : { following: followed.length > 0 }), ...(!mine && isOwner(viewer) ? { canTakeDown: true, id: row.id, status: row.status } : {}),
    };
  }
  // what a report is about: { row, user_id, page, text } or null
  async function target(kind, id) {
    if (kind === 'page') { const row = UUID.test(id) ? (await store.pages([id]))[0] : await store.byHandle(id); return row ? { id: row.id, user: row.user_id, text: [row.name, row.car_name, row.bio].filter(Boolean).join(' · '), url: '/c/' + row.handle } : null; }
    if (!UUID.test(id)) return null;
    const row = await store[kind](id.toLowerCase()); return row ? { id: row.id, user: row.user_id, text: row.body || row.mod_title || 'A photo' } : null;
  }

  async function handle(req, res, u, { json, readBody }) {
    const path = u.pathname, method = req.method;
    if (path !== '/api/car-pages' && !path.startsWith('/api/car-pages/')) return false;
    const sent = (status, data) => { json(res, status, data); return true; };
    const [a, b, c, ...more] = path.split('/').slice(3), at = method + ' ' + (a || ''), id = b && UUID.test(b) ? b.toLowerCase() : null;
    if (more.length) fail(404, 'Unknown car page request.');
    const guest = () => who(req, '').catch(() => null);

    if (at === 'GET ' && !b) return sent(200, { pages: await cards(await store.list({ car: carKey(u.searchParams.get('car') || ''), limit: 24 })) });
    if (at === 'GET mine' && !b) { const user = await who(req, 'see your cars'), rows = await store.pagesOf(user.id), list = await cards(rows); return sent(200, { pages: list.map((p, i) => ({ ...p, status: rows[i].status })), max: MAX_PAGES }); }
    if (at === 'GET feed' && !b) {
      const before = u.searchParams.get('before') || null, following = u.searchParams.get('following') === '1';
      if (before && Number.isNaN(Date.parse(before))) fail(400, 'Invalid page.');
      const viewer = following ? await who(req, 'see the cars you follow') : await guest();
      return sent(200, await feedPage({ before, follower: following ? viewer.id : null }, viewer));
    }
    if (at === 'POST ' && !b) {
      const user = await who(req, 'make a page for your car'), body = await readBody(req, 6000);
      const row = { ...validatePage(body), handle: validateHandle(body.handle || suggestHandle(body.name)) };
      if ((await store.pagesOf(user.id)).length >= MAX_PAGES) fail(422, 'You have ' + MAX_PAGES + ' car pages already.');
      if (await store.byHandle(row.handle)) fail(409, 'Another car has the address /c/' + row.handle + '. Try a different one.');
      await limit(req, 'car-page', 5, 86400, user.id);
      const made = await store.createPage({ ...row, user_id: user.id, diary_id: await linkDiary(body.diary ?? null, user, row) });
      if (!made) fail(409, 'Another car has just taken that address. Try a different one.');
      await record(req, 'build_published', '/feed');
      return sent(201, { page: await showPage(made, user) });
    }
    if (at === 'POST report' && !b) {
      const user = await who(req, 'report this'), body = await readBody(req, 1000), kind = KINDS.includes(body.kind) ? body.kind : fail(400, 'Say what you are reporting.');
      const t = await target(kind, String(body.id || '')); if (!t) fail(404, 'That has already been taken down.');
      if (t.user === user.id) fail(422, 'That one is yours. You can delete it.');
      await limit(req, 'car-page-report', 20, 86400, user.id);
      const n = await store.report({ kind, target_id: t.id, user_id: user.id, reason: line(body.reason, 200) || null });
      if (n >= REPORTS_TO_HIDE && kind === 'post') { await store.hidePost(t.id, true); await store.setPhotos({ post: t.id }, 'waiting'); }
      if (n >= REPORTS_TO_HIDE && kind === 'comment') await store.hideComment(t.id, true);
      if (n === 1 || n === REPORTS_TO_HIDE) await tell(req, 'Something was reported on a car page', 'Someone reported a ' + (kind === 'page' ? 'car page' : kind) + '.');
      return sent(200, { ok: true });
    }
    if (a === 'queue' && !b) {
      const user = method === 'GET' ? await guest() : await who(req, 'do that');
      if (!isOwner(user)) { if (method === 'GET') return sent(200, { owner: false, photos: [], reports: [] }); fail(403, 'Only the site owner can do that.'); }
      if (method === 'GET') {
        const [photos, raw] = await Promise.all([store.waiting(10), store.reports(200)]), pages = await byPage(photos), found = new Map();
        for (const r of raw) { const k = r.kind + r.target_id, g = found.get(k) || { kind: r.kind, id: r.target_id, count: 0, reasons: [] }; g.count++; if (r.reason) g.reasons.push(r.reason); found.set(k, g); }
        const reports = [];
        for (const g of [...found.values()].slice(0, 20)) { const t = await target(g.kind, g.id); if (t) reports.push({ ...g, text: t.text, url: t.url || null }); else await store.clearReports(g.kind, g.id); }
        return sent(200, { owner: true, photos: photos.map((p) => ({ id: p.id, kind: p.kind, page: pages.get(p.page_id)?.card || null, picture: p.data })), reports });
      }
      if (method === 'POST') {
        const body = await readBody(req, 1000);
        if (UUID.test(body.photo || '')) await (body.ok === true ? store.setPhotos({ id: body.photo.toLowerCase() }, 'ok') : store.removePhoto(body.photo.toLowerCase()));
        else if (KINDS.includes(body.kind) && UUID.test(body.id || '')) {
          const tid = body.id.toLowerCase(), keep = body.keep === true;
          if (body.kind === 'page') { const p = (await store.pages([tid]))[0]; if (p && (!keep || p.status === 'removed')) await store.updatePage(tid, { status: keep ? 'public' : 'removed' }); }
          else if (body.kind === 'post') { if (keep) { await store.hidePost(tid, false); await store.setPhotos({ post: tid }, 'ok'); } else await store.removePost(tid); }
          else await (keep ? store.hideComment(tid, false) : store.removeComment(tid));
          await store.clearReports(body.kind, tid);
        } else fail(400, 'Unknown request.');
        return sent(200, { ok: true });
      }
    }
    if (at === 'GET photos' && id && !c) {
      const p = await store.photo(id), page = p && (await store.pages([p.page_id]))[0], open = p?.state === 'ok' && page?.status === 'public';
      if (!p || !page || (!open && (await guest())?.id !== p.user_id)) fail(404, 'No such photo.');
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': open ? 'public, max-age=600' : 'private, no-store' });
      res.end(Buffer.from(p.data.slice(23), 'base64'));
      return true;
    }
    if (a === 'comments' && id && !c && method === 'DELETE') {
      const user = await who(req, 'do that'), row = await store.comment(id), post = row && await store.post(row.post_id);
      if (!row) fail(404, 'That comment has already been deleted.');
      if (row.user_id !== user.id && post?.user_id !== user.id && !isOwner(user)) fail(403, 'Only the car that wrote this, or the car it is about, can delete it.');
      await store.removeComment(id); return sent(200, { ok: true });
    }
    if (a === 'posts' && id) {
      const user = method === 'GET' ? await guest() : await who(req, c === 'comments' ? 'comment' : c === 'like' ? 'like this' : 'do that');
      const post = await store.post(id), page = post && (await store.pages([post.page_id]))[0], mine = Boolean(post && user?.id === post.user_id);
      if (!post || !page || (!mine && !isOwner(user) && (post.hidden || page.status !== 'public' || !(await showPosts([post], user)).length))) fail(404, 'That post is not there any more.');
      if (method === 'DELETE' && !c) { if (!mine && !isOwner(user)) fail(403, 'Only the car that posted this can delete it.'); await store.removePost(id); return sent(200, { ok: true }); }
      if (method === 'POST' && c === 'like') { const on = (await readBody(req, 200)).like !== false; await limit(req, 'car-page-like', 200, 3600, user.id); return sent(200, { likes: await store.like(id, user.id, on), liked: on }); }
      if (method === 'GET' && c === 'comments') {
        const rows = await store.comments(id), pages = await byPage(rows);
        return sent(200, { comments: rows.filter((r) => pages.get(r.page_id)?.row.status === 'public' || r.user_id === user?.id).map((r) => ({ id: r.id, page: pages.get(r.page_id).card, text: r.body, createdAt: r.created_at, ...(r.user_id === user?.id ? { mine: true } : {}), ...(r.user_id === user?.id || mine || isOwner(user) ? { canDelete: true } : {}) })) });
      }
      if (method === 'POST' && c === 'comments') {
        const body = await readBody(req, 4000), text = safe('comment', words(body.text, 500)); if (!text) fail(422, 'Write something first.');
        const as = (await store.pagesOf(user.id)).filter((p) => p.status === 'public'), from = body.as ? as.find((p) => p.handle === body.as) : as[0];
        if (!from) fail(as.length || body.as ? 422 : 409, as.length ? 'Pick one of your own cars to comment as.' : 'Comments are signed by your car. Make its page first.');
        await limit(req, 'car-page-comment', 40, 3600, user.id);
        const row = await store.addComment({ post_id: id, page_id: from.id, user_id: user.id, body: text });
        return sent(201, { comment: { id: row.id, page: (await cards([from]))[0], text: row.body, createdAt: row.created_at, mine: true, canDelete: true } });
      }
    }
    if (a === 'c' && b) {
      const row = await store.byHandle(b.toLowerCase()), user = method === 'GET' ? await guest() : await who(req, c === 'follow' ? 'follow this car' : 'change your car’s page');
      const mine = Boolean(row && user?.id === row.user_id);
      if (!row || (row.status !== 'public' && !mine && !isOwner(user))) fail(404, 'There is no car page here. It may have been hidden or deleted.');
      if (method === 'GET' && !c) return sent(200, { page: await showPage(row, user) });
      if (method === 'GET' && c === 'posts') { const before = u.searchParams.get('before') || null; if (before && Number.isNaN(Date.parse(before))) fail(400, 'Invalid page.'); return sent(200, await feedPage({ page: row.id, before }, user)); }
      if (method === 'POST' && c === 'follow') {
        if (mine) fail(422, 'This is your own car.');
        const on = (await readBody(req, 200)).follow !== false; await limit(req, 'car-page-follow', 100, 3600, user.id);
        return sent(200, { followers: await store.follow(row.id, user.id, on), following: on });
      }
      if (!mine) fail(403, 'Only the owner can change this page.');
      if (method === 'DELETE' && !c) { await store.removePage(row.id); return sent(200, { ok: true }); }
      if (row.status === 'removed') fail(403, 'This page was taken down by ModDIY. Contact us if you think that is wrong.');
      if (method === 'PATCH' && !c) {
        const body = await readBody(req, 6000), patch = validatePage(body, { partial: true });
        if (body.status !== undefined) patch.status = ['public', 'hidden'].includes(body.status) ? body.status : fail(422, 'A page is either public or hidden.');
        if (body.diary !== undefined && body.diary !== row.diary_id) patch.diary_id = await linkDiary(body.diary, user, { ...row, ...patch });
        return sent(200, { page: await showPage(Object.keys(patch).length ? await store.updatePage(row.id, patch) : row, user) });
      }
      if (method === 'POST' && c === 'photo') {
        const body = await readBody(req, MAX_PHOTO_CHARS + 1000), kind = ['cover', 'avatar'].includes(body.kind) ? body.kind : fail(400, 'Unknown kind of photo.'), data = validatePhoto(body);
        await limit(req, 'car-page-photo', 20, 86400, user.id);
        await store.addPhoto({ page_id: row.id, user_id: user.id, kind, data });
        await tell(req, 'A car photo to check', 'There is a new photo on ' + row.name + '’s page.');
        return sent(201, { page: await showPage(row, user) });
      }
      if (method === 'POST' && c === 'posts') {
        const body = await readBody(req, MAX_PHOTO_CHARS + 8000), text = safe('post', words(body.text, 1000)), data = body.photo ? validatePhoto(body) : null;
        const entry = body.entry ? (UUID.test(String(body.entry)) && row.diary_id ? await diaryStore.entry(row.diary_id, String(body.entry).toLowerCase()) : null) || fail(422, 'Pick a mod from this car’s build diary.') : null;
        if (!text && !data && !entry) fail(422, 'Write something or add a photo.');
        await limit(req, 'car-page-post', 20, 86400, user.id);
        const post = await store.addPost({ page_id: row.id, user_id: user.id, body: text || null, mod_title: entry?.title || null, mod_pence: entry?.cost_pence ?? null });
        if (data) { await store.addPhoto({ page_id: row.id, user_id: user.id, kind: 'post', post_id: post.id, data }); await tell(req, 'A car photo to check', 'There is a new photo on ' + row.name + '’s page.'); }
        return sent(201, { post: (await showPosts([post], user))[0] });
      }
    }
    fail(404, 'Unknown car page request.');
  }
  // for the link preview of /c/<handle>: { page, status } or null when there is no such car
  handle.find = async (h) => { const row = /^[a-z0-9-]{3,30}$/.test(h) ? await store.byHandle(h) : null; return row && { status: row.status, page: await showPage(row, null) }; };
  return handle;
}
