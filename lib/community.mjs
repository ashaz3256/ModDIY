// Community builds feed: a signed-in user publishes a studio build (car name, picks and a 3D snapshot) to a public
// feed where others can like it and filter by car. Tables: community_builds and community_likes in supabase/schema.sql.
//
// Privacy rules (checked here, on the server, not only in the page):
// - nothing that names the person is stored with a post or shown: no user id, name or email ever leaves the server
// - titles and car names that look like a UK number plate, an email address or a phone number are refused
// - the picture must be a JPEG. The studio's page only sends its own snapshot of the 3D car, but the server cannot tell what a
//   picture shows, so nobody else sees any post with a picture until the site owner has looked at it: it is stored hidden with no
//   hidden_by, which means "waiting". A studio build with no picture goes up at once
// - "How hot is your car?" entries (/hot, docs/HOT.md) can be a real photo or an AI picture of a real car. The page blurs people
//   and has the owner cover the plate, and the server refuses one without that check
// Moderation: the person who posted can hide, show again or delete their post; the site owner (OWNER_EMAILS) can hide any.
import { randomUUID } from 'node:crypto';
import { WorkshopError } from './providers.mjs';
import { BOARDS, contestAt, contestBefore, KINDS, kindOf } from '../public/contest.js';

const fail = (status, message) => { throw new WorkshopError(status, message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX = /^#[0-9a-f]{6}$/i;
const FINISHES = ['gloss', 'metallic', 'satin', 'matte'];
const FINISH_CATS = ['wheels', 'wrap'];   // the categories whose colour takes a finish (engine.finish in public/engine/mods.js)
export const MAX_IMAGE_CHARS = 300000;   // a 960 x 600 JPEG at 0.8 is about 60-120 KB, so ~220 KB of bytes is plenty
const PAGE = 24;

// Current UK plates (AB12 CDE). Plates never use I or Q in the last three letters, and a few model badges have the
// same shape ("SL 55 AMG"), so those are let through. Older plate styles clash with too many model names (M3 CSL,
// GTI 16V, C200 AMG) to refuse safely; the page also tells people to leave plates out.
const PLATE = /\b([A-Z]{2})\s?([0-9]{2})\s?([A-HJ-PR-Z]{3})\b/gi;
const BADGES = new Set(['AMG', 'CSL', 'GTS', 'RSR', 'GTR', 'CDX', 'XDR']);
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /(?:\+?44|\b0)\s?\d(?:[\s-]?\d){8,10}/;
export function personalText(s) {
  const t = String(s || '');
  if (EMAIL.test(t)) return 'an email address';
  if (PHONE.test(t)) return 'a phone number';
  for (const m of t.matchAll(PLATE)) if (!BADGES.has(m[3].toUpperCase())) return 'something that looks like a number plate';
  return '';
}

const tidy = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
// The key the feed filters on: "VW Golf Mk6" and "vw  golf mk6" are the same car.
export const carKey = (name) => tidy(name, 60).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

// catalogue: data/mods-catalogue.json. Returns a clean post or throws a 400/422 that says what is wrong.
export function validatePost(input, catalogue) {
  if (!input || typeof input !== 'object') fail(400, 'Send a build to publish.');
  const car = tidy(input.car, 60);
  if (car.length < 2) fail(422, 'Name the car (make and model).');
  const title = tidy(input.title, 60);
  for (const [field, value] of [['car name', car], ['title', title]]) {
    const why = personalText(value);
    if (why) fail(422, `The ${field} contains ${why}. Leave personal details and plates out of public posts.`);
  }
  const cats = new Map(catalogue.categories.map((c) => [c.id, c]));
  const picks = {}, custom = {}, finish = {};
  for (const [cat, key] of Object.entries(input.picks || {})) {
    if (key == null) continue;
    const c = cats.get(cat);
    if (!c) fail(400, 'Unknown mod category: ' + tidy(cat, 30) + '.');
    if (key === 'custom') {
      if (!c.any) fail(400, 'This category has no custom colour.');
      if (!HEX.test(input.custom?.[cat] || '')) fail(400, 'A custom colour must look like #c8141b.');
      custom[cat] = input.custom[cat].toLowerCase();
    } else if (!c.options.some((o) => o.key === key)) fail(400, 'Unknown mod: ' + tidy(key, 40) + '.');
    picks[cat] = key;
  }
  for (const [cat, f] of Object.entries(input.finish || {})) if (picks[cat] && FINISH_CATS.includes(cat) && FINISHES.includes(f)) finish[cat] = f;
  const kind = input.kind === undefined || input.kind === '3d' ? '3d' : input.kind;
  if (kind !== '3d') {
    if (!Object.hasOwn(KINDS, kind)) fail(400, 'Unknown kind of entry.');
    if (!input.image) fail(422, 'Add a photo of your car.');
    if (input.photoChecked !== true) fail(422, 'Cover the number plate in the photo, or confirm there is no readable plate, before you send it.');
  } else if (!Object.keys(picks).length) fail(422, 'Pick at least one mod before you publish.');
  let image = null;
  if (input.image != null && input.image !== '') {
    if (typeof input.image !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(input.image)) fail(400, 'The picture must be a JPEG snapshot of the 3D studio.');
    if (input.image.length > MAX_IMAGE_CHARS) fail(413, 'The snapshot is too large.');
    const head = Buffer.from(input.image.slice(23, 31), 'base64');
    if (head[0] !== 0xff || head[1] !== 0xd8) fail(400, 'The picture must be a JPEG snapshot of the 3D studio.');
    image = input.image;
  }
  return { car, car_key: carKey(car), title: title || null, picks: { picks, custom, finish, ...(kind === '3d' ? {} : { contest: { kind } }) }, image, ...(image ? { hidden: true } : {}) };
}

// The labels for a post's picks, in catalogue order: [{ category, label, option }]
export function describePicks(stored, catalogue) {
  const out = [];
  for (const c of catalogue.categories) {
    const key = stored?.picks?.[c.id];
    if (!key) continue;
    const o = key === 'custom' ? { label: 'Custom colour ' + (stored.custom?.[c.id] || '') } : c.options.find((x) => x.key === key);
    if (o) out.push({ category: c.id, categoryLabel: c.label, key, label: o.label.trim() });
  }
  return out;
}

// Sent in with a picture and not looked at yet.
export const isWaiting = (row) => Boolean(row.hidden && !row.hidden_by);

// What the public sees. Never the user id.
export function publicPost(row, catalogue, { viewer = null, liked = false } = {}) {
  return {
    id: row.id,
    car: row.car_name,
    title: row.title || null,
    kind: kindOf(row.picks),
    picks: row.picks,
    mods: describePicks(row.picks, catalogue),
    likes: Number(row.like_count) || 0,
    liked: Boolean(liked),
    image: row.has_image ?? Boolean(row.image) ? '/api/community/' + row.id + '/image' : null,
    createdAt: row.created_at,
    ...(viewer && viewer === row.user_id ? { mine: true, hidden: Boolean(row.hidden), hiddenBy: row.hidden_by || null, waiting: isWaiting(row) } : {}),
  };
}

// ---- stores: the same interface in memory (local work, tests) and in Supabase with the service role ----
export function memoryCommunityStore() {
  const rows = new Map(), likes = new Set();
  const count = (id) => [...likes].filter((k) => k.startsWith(id + '|')).length;
  const view = (r) => ({ ...r, like_count: count(r.id), has_image: Boolean(r.image) });
  return {
    kind: 'memory',
    async insert(user, post) {
      const r = { id: randomUUID(), user_id: user, car_name: post.car, car_key: post.car_key, title: post.title, picks: post.picks, image: post.image, hidden: Boolean(post.hidden), hidden_by: null, created_at: new Date(Date.now() + rows.size).toISOString() };
      rows.set(r.id, r);
      return view(r);
    },
    async list({ car, before, limit = PAGE, user } = {}) {
      return [...rows.values()]
        .filter((r) => (user ? r.user_id === user : !r.hidden) && (!car || r.car_key.includes(car)) && (!before || r.created_at < before))
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, limit).map(view);
    },
    // the cars in a competition: everything shown that was sent in between two dates, most votes first
    async between(from, to, limit) {
      return [...rows.values()].filter((r) => !r.hidden && r.image && (!from || r.created_at >= from) && r.created_at < to).map(view)
        .sort((a, b) => b.like_count - a.like_count || (a.created_at < b.created_at ? -1 : 1)).slice(0, limit);
    },
    async waiting(limit) { return [...rows.values()].filter((r) => r.hidden && !r.hidden_by).slice(0, limit).map(view); },
    async get(id) { const r = rows.get(id); return r ? view(r) : null; },
    async image(id) { const r = rows.get(id); return r && !r.hidden ? r.image : null; },
    async cars() {
      const m = new Map();
      for (const r of rows.values()) if (!r.hidden) { const g = m.get(r.car_key) || { key: r.car_key, name: r.car_name, posts: 0 }; g.posts++; m.set(r.car_key, g); }
      return [...m.values()].sort((a, b) => b.posts - a.posts).slice(0, 40);
    },
    async setHidden(id, hidden, by) { const r = rows.get(id); if (r) { r.hidden = hidden; r.hidden_by = hidden ? by : null; } return Boolean(r); },
    async remove(id) { for (const k of [...likes]) if (k.startsWith(id + '|')) likes.delete(k); return rows.delete(id); },
    async like(id, user, on) { if (on) likes.add(id + '|' + user); else likes.delete(id + '|' + user); return count(id); },
    async likedBy(user, ids) { return ids.filter((id) => likes.has(id + '|' + user)); },
    async removeUser(user) { for (const r of [...rows.values()]) if (r.user_id === user) this.remove(r.id); for (const k of [...likes]) if (k.endsWith('|' + user)) likes.delete(k); },
  };
}

const COLS = 'id,user_id,car_name,car_key,title,picks,hidden,hidden_by,like_count,has_image,created_at';
export function supabaseCommunityStore(supabase) {
  const q = encodeURIComponent;
  async function rest(table, opts) {
    const r = await supabase.rest(table, opts);
    if (!r.ok) fail(r.status === 0 ? 503 : 502, 'The community feed could not reach the database. Try again in a minute.');
    return r.data;
  }
  return {
    kind: 'supabase',
    async insert(user, post) {
      const [r] = await rest('community_builds', {
        method: 'POST', query: '?select=' + COLS, headers: { Prefer: 'return=representation' },
        body: { user_id: user, car_name: post.car, car_key: post.car_key, title: post.title, picks: post.picks, image: post.image, hidden: Boolean(post.hidden) },
      });
      return r;
    },
    async list({ car, before, limit = PAGE, user } = {}) {
      let query = '?select=' + COLS + '&order=created_at.desc&limit=' + limit;
      query += user ? '&user_id=eq.' + q(user) : '&hidden=eq.false';
      if (car) query += '&car_key=like.' + q('*' + car + '*');        // carKey() leaves only letters, numbers and spaces
      if (before) query += '&created_at=lt.' + q(before);
      return rest('community_builds', { query });
    },
    async between(from, to, limit) {
      return rest('community_builds', { query: '?select=' + COLS + '&hidden=eq.false&has_image=eq.true' + (from ? '&created_at=gte.' + q(from) : '') + '&created_at=lt.' + q(to) + '&order=like_count.desc,created_at.asc&limit=' + limit });
    },
    async waiting(limit) { return rest('community_builds', { query: '?select=' + COLS + ',image&hidden=eq.true&hidden_by=is.null&order=created_at.asc&limit=' + limit }); },
    async get(id) { return (await rest('community_builds', { query: '?select=' + COLS + '&id=eq.' + id }))[0] || null; },
    async image(id) { return (await rest('community_builds', { query: '?select=image&hidden=eq.false&id=eq.' + id }))[0]?.image || null; },
    async cars() {
      const r = await supabase.rpc('community_cars', { p_limit: 40 });
      return Array.isArray(r.data) ? r.data.map((c) => ({ key: c.car_key, name: c.car_name, posts: Number(c.posts) })) : [];
    },
    async setHidden(id, hidden, by) {
      const rows = await rest('community_builds', { method: 'PATCH', query: '?id=eq.' + id + '&select=id', headers: { Prefer: 'return=representation' }, body: { hidden, hidden_by: hidden ? by : null } });
      return rows.length > 0;
    },
    async remove(id) { await rest('community_builds', { method: 'DELETE', query: '?id=eq.' + id }); return true; },
    async like(id, user, on) {
      if (on) await rest('community_likes', { method: 'POST', query: '?on_conflict=build_id,user_id', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: { build_id: id, user_id: user } });
      else await rest('community_likes', { method: 'DELETE', query: '?build_id=eq.' + id + '&user_id=eq.' + q(user) });
      return Number((await rest('community_builds', { query: '?select=like_count&id=eq.' + id }))[0]?.like_count) || 0;
    },
    async likedBy(user, ids) {
      if (!ids.length) return [];
      const rows = await rest('community_likes', { query: '?select=build_id&user_id=eq.' + q(user) + '&build_id=in.(' + ids.join(',') + ')' });
      return rows.map((r) => r.build_id);
    },
  };
}

// The /api/community routes. Returns true when it answered.
//   GET    /api/community?car=<key>&before=<iso>   the public feed, newest first
//   GET    /api/community/cars                       cars with posts, for the filter
//   GET    /api/community/contest?board=real|dream   this month's cars, most votes first, and last month's winner
//   GET    /api/community/waiting                    entries the site owner has not looked at yet, with their pictures
//   GET    /api/community/mine                       the signed-in user's posts, hidden ones too
//   GET    /api/community/<id>                       one post (a hidden one only for its owner)
//   GET    /api/community/<id>/image                 its snapshot
//   POST   /api/community                            publish { car, title, picks, custom, finish, image }
//   POST   /api/community/<id>/like  { like }        like or unlike
//   POST   /api/community/<id>/hide  { hidden }      the poster, or the site owner, hides or shows a post
//   DELETE /api/community/<id>                       the poster deletes it
export function createCommunityApi({ store, supabase, catalogue, limit, record, owners = () => [], notify = async () => false, now = Date.now, localUser = 'local' }) {
  // who is asking: the Supabase user, or one local user when accounts are not set up (local work and tests)
  async function who(req, required) {
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
    if (!supabase?.configured) return { id: localUser, email: '' };
    const user = token ? await supabase.user(token) : null;
    if (!user && required) fail(401, 'Log in to ' + required + '.');
    return user;
  }
  const isOwner = (user) => Boolean(user?.email && (user.email_confirmed_at || user.confirmed_at) && owners().includes(String(user.email).toLowerCase()));

  return async function handle(req, res, u, { json, readBody }) {
    const path = u.pathname, method = req.method;
    if (path !== '/api/community' && !path.startsWith('/api/community/')) return false;
    const sent = (status, data) => { json(res, status, data); return true; };
    const cat = await catalogue();
    const parts = path.split('/').slice(3);   // ['', 'api', 'community', ...]
    const id = parts[0] && UUID.test(parts[0]) ? parts[0].toLowerCase() : null;

    if (method === 'GET' && !parts.length) {
      const car = carKey(u.searchParams.get('car') || '');
      const before = u.searchParams.get('before') || '';
      if (before && Number.isNaN(Date.parse(before))) fail(400, 'Invalid page.');
      const rows = await store.list({ car, before, limit: PAGE });
      const viewer = await who(req, '').catch(() => null);
      const liked = viewer ? new Set(await store.likedBy(viewer.id, rows.map((r) => r.id))) : new Set();
      const posts = rows.map((r) => publicPost(r, cat, { liked: liked.has(r.id) }));
      return sent(200, { posts, next: rows.length === PAGE ? rows[rows.length - 1].created_at : null });
    }
    if (method === 'GET' && parts[0] === 'cars' && parts.length === 1) return sent(200, { cars: await store.cars() });
    if (method === 'GET' && parts[0] === 'contest' && parts.length === 1) {
      const board = Object.hasOwn(BOARDS, u.searchParams.get('board') || '') ? u.searchParams.get('board') : 'real';
      const contest = contestAt(now()), before = contestBefore(contest);
      const on = (rows) => rows.filter((r) => BOARDS[board].includes(kindOf(r.picks)));
      const [cars, last, viewer] = await Promise.all([store.between(contest.from, contest.to, 200), before ? store.between(before.from, before.to, 200) : [], who(req, '').catch(() => null)]);
      const rows = on(cars), liked = viewer ? new Set(await store.likedBy(viewer.id, rows.map((r) => r.id))) : new Set();
      const winner = on(last).find((r) => r.like_count > 0);
      return sent(200, { contest, board, entries: rows.map((r) => publicPost(r, cat, { viewer: viewer?.id, liked: liked.has(r.id) })), last: winner ? { name: before.name, winner: publicPost(winner, cat) } : null });
    }
    if (method === 'GET' && parts[0] === 'waiting' && parts.length === 1) {
      const viewer = await who(req, '').catch(() => null);
      if (!isOwner(viewer)) return sent(200, { owner: false, entries: [] });
      const rows = (await store.waiting(10)).filter(isWaiting);
      return sent(200, { owner: true, entries: rows.map((r) => ({ id: r.id, car: r.car_name, title: r.title, kind: kindOf(r.picks), picture: r.image })) });
    }
    if (method === 'GET' && parts[0] === 'mine' && parts.length === 1) {
      const user = await who(req, 'see your posts');
      const rows = await store.list({ user: user.id, limit: 50 });
      return sent(200, { posts: rows.map((r) => publicPost(r, cat, { viewer: user.id })) });
    }
    if (method === 'POST' && !parts.length) {
      const user = await who(req, 'share your build');
      const body = await readBody(req, MAX_IMAGE_CHARS + 8000);
      const post = validatePost(body, cat);
      await limit(req, 'community-post', 10, 86400, user.id);
      const row = await store.insert(user.id, post);
      const studio = kindOf(post.picks) === '3d';
      await record(req, 'build_published', studio ? '/community' : '/hot');
      if (post.hidden) await notify({ subject: studio ? 'A studio build to check for the community page' : 'A car to check for How hot is your car?', text: 'Someone sent in a ' + post.car + (studio ? ' from the 3D studio' : '') + '. Nobody else can see it until you say so. Log in and open https://moddiy.co.uk/hot to check it.' });
      return sent(201, { post: publicPost(row, cat, { viewer: user.id }) });
    }
    if (!id) fail(404, 'No community build with that id.');
    const row = await store.get(id);
    const viewer = method === 'GET' ? await who(req, '').catch(() => null) : await who(req, 'do that');
    const mine = Boolean(row && viewer && row.user_id === viewer.id);
    if (!row || (row.hidden && !mine && !isOwner(viewer))) fail(404, 'This build is not in the community feed.');

    if (method === 'GET' && parts.length === 1) {
      const liked = viewer ? (await store.likedBy(viewer.id, [id])).length > 0 : false;
      return sent(200, { post: publicPost(row, cat, { viewer: viewer?.id, liked }) });
    }
    if (method === 'GET' && parts[1] === 'image' && parts.length === 2) {
      const image = row.hidden ? null : await store.image(id);
      if (!image) fail(404, 'No picture for this build.');
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' });
      res.end(Buffer.from(image.slice(23), 'base64'));
      return true;
    }
    if (method === 'POST' && parts[1] === 'like' && parts.length === 2) {
      const body = await readBody(req, 200);
      if (mine && kindOf(row.picks) !== '3d') fail(403, 'You can’t vote for your own car.');
      await limit(req, 'community-like', 120, 3600, viewer.id);
      const likes = await store.like(id, viewer.id, body.like !== false);
      if (body.like !== false) await record(req, 'build_liked', kindOf(row.picks) === '3d' ? '/community' : '/hot');
      return sent(200, { likes, liked: body.like !== false });
    }
    if (method === 'POST' && parts[1] === 'hide' && parts.length === 2) {
      if (!mine && !isOwner(viewer)) fail(403, 'Only the person who posted this build can hide it.');
      const body = await readBody(req, 200);
      if (isWaiting(row) && !isOwner(viewer)) fail(403, 'We check each photo before it goes up. You can delete it if you have changed your mind.');
      // a post the site owner hid stays hidden until the owner shows it again
      if (!body.hidden && row.hidden_by === 'moderator' && !isOwner(viewer)) fail(403, 'This build was hidden by ModDIY. Contact us to have it shown again.');
      await store.setHidden(id, Boolean(body.hidden), mine && !isOwner(viewer) ? 'owner' : 'moderator');
      return sent(200, { hidden: Boolean(body.hidden) });
    }
    if (method === 'DELETE' && parts.length === 1) {
      if (!mine) fail(403, 'Only the person who posted this build can delete it.');
      await store.remove(id);
      return sent(200, { ok: true });
    }
    fail(404, 'Unknown community request.');
  };
}
