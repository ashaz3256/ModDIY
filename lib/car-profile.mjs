// Car profiles: the social side of a build diary (lib/diary.mjs). The diary is the page and its entries are the posts;
// this adds the "about this car" details, the cover photo, followers, likes on posts and the public list at
// /car-profiles. Tables: car_profiles, car_follows and car_post_likes (supabase/migrations/2026-12-31-car-profiles.sql).
// Docs: docs/CAR_PROFILES.md.
//
// - A public diary was only ever promised to "anyone with the link", so a car is never listed unless its owner asks,
//   and the site owner looks at it first. A new cover photo or name sends it back to be looked at again.
// - No user id, name or email leaves the server. Followers are a number, never a list of people.
// - Until the tables exist the profile still opens: reads answer ready: false and the page hides the social parts.
import { WorkshopError } from './providers.mjs';
import { personalText } from './community.mjs';
import { ENGINES, TURBO } from '../public/warm-up.js';

const fail = (status, message) => { throw new WorkshopError(status, message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tidy = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const PAGE = 24;

// { about, details: { make, engine, turbo, year, colour, size } }: only the fields sent
export function validateProfile(input, { year = new Date().getFullYear() } = {}) {
  if (!input || typeof input !== 'object') fail(400, 'Send the car’s details.');
  const out = {};
  if (input.about !== undefined) out.about = tidy(input.about, 300) || null;
  if (input.details !== undefined) {
    const d = input.details && typeof input.details === 'object' ? input.details : {}, details = {};
    for (const [k, max] of [['make', 30], ['colour', 20]]) { const v = tidy(d[k], max); if (v) details[k] = v; }
    if (d.engine) { if (!Object.hasOwn(ENGINES, d.engine)) fail(422, 'Pick what the car runs on.'); details.engine = d.engine; }
    if (d.turbo) { if (!Object.hasOwn(TURBO, d.turbo)) fail(422, 'Pick if the car has a turbo.'); details.turbo = d.turbo; }
    if (d.year) { const y = Number(d.year); if (!Number.isInteger(y) || y < 1900 || y > year + 1) fail(422, 'Check the year.'); details.year = y; }
    if (d.size) { const s = Number(d.size); if (!(s >= 0.4 && s <= 9)) fail(422, 'Type the engine size in litres, e.g. 2.0.'); details.size = s.toFixed(1); }
    out.details = details;
  }
  for (const v of [out.about, out.details?.make, out.details?.colour]) {
    const why = personalText(v || '');
    if (why) fail(422, `That contains ${why}. Leave personal details and plates out: a profile can be made public.`);
  }
  return out;
}

export function memoryProfileStore() {
  const profiles = new Map(), follows = new Set(), likes = new Map();
  return {
    async get(id) { return profiles.get(id) || null; },
    async save(id, patch) { const p = { diary_id: id, about: null, details: {}, cover_entry: null, listing: 'off', listed_at: null, ...profiles.get(id), ...patch }; profiles.set(id, p); return p; },
    async listed({ before, limit }) { return [...profiles.values()].filter((p) => p.listing === 'shown' && (!before || p.listed_at < before)).sort((a, b) => (a.listed_at < b.listed_at ? 1 : -1)).slice(0, limit); },
    async waiting(limit) { return [...profiles.values()].filter((p) => p.listing === 'waiting').slice(0, limit); },
    async many(ids) { return ids.map((id) => profiles.get(id)).filter(Boolean); },
    async follow(id, user, on) { if (on) follows.add(id + '|' + user); else follows.delete(id + '|' + user); },
    async following(user) { return [...follows].filter((k) => k.endsWith('|' + user)).map((k) => k.split('|')[0]); },
    async isFollowing(id, user) { return follows.has(id + '|' + user); },
    async followers(ids) { return Object.fromEntries(ids.map((id) => [id, [...follows].filter((k) => k.startsWith(id + '|')).length])); },
    async like(id, entry, user, on) { if (on) likes.set(entry + '|' + user, id); else likes.delete(entry + '|' + user); },
    async likes(id) { const n = {}; for (const [k, d] of likes) if (d === id) { const e = k.split('|')[0]; n[e] = (n[e] || 0) + 1; } return n; },
    async likedBy(id, user) { return [...likes].filter(([k, d]) => d === id && k.endsWith('|' + user)).map(([k]) => k.split('|')[0]); },
  };
}

const COLS = 'diary_id,about,details,cover_entry,listing,listed_at';
export function supabaseProfileStore(supabase) {
  const q = encodeURIComponent;
  async function rest(table, opts) {
    const r = await supabase.rest(table, opts);
    if (!r.ok) fail(r.status === 0 ? 503 : 502, 'Car profiles could not reach the database. Try again in a minute.');
    return r.data;
  }
  const quiet = { Prefer: 'resolution=ignore-duplicates,return=minimal' };
  return {
    async get(id) { return (await rest('car_profiles', { query: '?select=' + COLS + '&diary_id=eq.' + id }))[0] || null; },
    async save(id, patch) { return (await rest('car_profiles', { method: 'POST', query: '?on_conflict=diary_id&select=' + COLS, headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: { diary_id: id, ...patch } }))[0]; },
    async listed({ before, limit }) { return rest('car_profiles', { query: '?select=' + COLS + '&listing=eq.shown' + (before ? '&listed_at=lt.' + q(before) : '') + '&order=listed_at.desc&limit=' + limit }); },
    async waiting(limit) { return rest('car_profiles', { query: '?select=' + COLS + '&listing=eq.waiting&limit=' + limit }); },
    async many(ids) { return ids.length ? rest('car_profiles', { query: '?select=' + COLS + '&diary_id=in.(' + ids.join(',') + ')' }) : []; },
    async follow(id, user, on) {
      if (on) await rest('car_follows', { method: 'POST', query: '?on_conflict=diary_id,user_id', headers: quiet, body: { diary_id: id, user_id: user } });
      else await rest('car_follows', { method: 'DELETE', query: '?diary_id=eq.' + id + '&user_id=eq.' + q(user) });
    },
    async following(user) { return (await rest('car_follows', { query: '?select=diary_id&user_id=eq.' + q(user) + '&order=created_at.desc&limit=100' })).map((r) => r.diary_id); },
    async isFollowing(id, user) { return (await rest('car_follows', { query: '?select=diary_id&diary_id=eq.' + id + '&user_id=eq.' + q(user) })).length > 0; },
    async followers(ids) { return ids.length ? Object.fromEntries((await rest('car_follow_counts', { query: '?select=diary_id,n&diary_id=in.(' + ids.join(',') + ')' })).map((r) => [r.diary_id, Number(r.n)])) : {}; },
    async like(id, entry, user, on) {
      if (on) await rest('car_post_likes', { method: 'POST', query: '?on_conflict=entry_id,user_id', headers: quiet, body: { diary_id: id, entry_id: entry, user_id: user } });
      else await rest('car_post_likes', { method: 'DELETE', query: '?entry_id=eq.' + entry + '&user_id=eq.' + q(user) });
    },
    async likes(id) { return Object.fromEntries((await rest('car_like_counts', { query: '?select=entry_id,n&diary_id=eq.' + id })).map((r) => [r.entry_id, Number(r.n)])); },
    async likedBy(id, user) { return (await rest('car_post_likes', { query: '?select=entry_id&diary_id=eq.' + id + '&user_id=eq.' + q(user) })).map((r) => r.entry_id); },
  };
}

// Called by the diary when its name or a photo changes: a listed car goes back to be looked at. Never stops the save.
export const profileChanged = (store) => async (id, entry = null) => {
  try {
    const p = await store.get(id);
    if (p?.listing === 'shown' && (!entry || p.cover_entry === entry)) await store.save(id, { listing: 'waiting' });
  } catch { /* no profile tables yet */ }
};

// The /api/car-profiles routes. Returns true when it answered.
//   GET   /api/car-profiles?before=<iso>      cars whose owner asked to be listed, once looked at
//   GET   /api/car-profiles?following=1       public cars the signed-in user follows
//   GET   /api/car-profiles/waiting           cars the site owner has not looked at yet
//   GET   /api/car-profiles/<diary>           about, cover, followers and likes, for the diary page
//   PATCH /api/car-profiles/<diary>           its owner: { about, details, cover, listed }
//   POST  /api/car-profiles/<diary>/follow    { on }
//   POST  /api/car-profiles/<diary>/like      { entry, on }
//   POST  /api/car-profiles/<diary>/listing   the site owner: { show }
export function createProfileApi({ store, diaryStore, supabase, limit, record, owners = () => [], notify = async () => false, localUser = 'local' }) {
  async function who(req, required) {
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
    if (!supabase?.configured) return { id: localUser };
    const user = token ? await supabase.user(token) : null;
    if (!user && required) fail(401, 'Log in to ' + required + '.');
    return user;
  }
  const isOwner = (user) => Boolean(user?.email && (user.email_confirmed_at || user.confirmed_at) && owners().includes(String(user.email).toLowerCase()));
  const photoUrl = (id, entry) => (entry ? '/api/diary/' + id + '/entries/' + entry + '/photo' : null);
  // the cards on the list, in the order given; a diary that is private again drops out
  async function cards(profiles) {
    const ids = profiles.map((p) => p.diary_id);
    const [diaries, followers] = await Promise.all([diaryStore.many(ids), store.followers(ids)]);
    const by = new Map(diaries.filter((d) => d.is_public).map((d) => [d.id, d]));
    return profiles.filter((p) => by.has(p.diary_id)).map((p) => {
      const d = by.get(p.diary_id);
      return { id: d.id, car: d.car_name, title: d.title || null, about: p.about || null, cover: photoUrl(d.id, p.cover_entry), posts: Number(d.entry_count) || 0, followers: followers[d.id] || 0 };
    });
  }
  return async function handle(req, res, u, { json, readBody }) {
    const path = u.pathname, method = req.method;
    if (path !== '/api/car-profiles' && !path.startsWith('/api/car-profiles/')) return false;
    const sent = (status, data) => { json(res, status, data); return true; };
    const parts = path.split('/').slice(3);

    if (method === 'GET' && !parts.length) {
      if (u.searchParams.get('following') === '1') {
        const user = await who(req, 'see the cars you follow'), ids = await store.following(user.id);
        const have = new Map((await store.many(ids)).map((p) => [p.diary_id, p]));
        return sent(200, { cars: await cards(ids.map((id) => have.get(id) || { diary_id: id })), next: null });
      }
      const before = u.searchParams.get('before') || '';
      if (before && Number.isNaN(Date.parse(before))) fail(400, 'Invalid page.');
      const rows = await store.listed({ before, limit: PAGE });
      return sent(200, { cars: await cards(rows), next: rows.length === PAGE ? rows.at(-1).listed_at : null });
    }
    if (method === 'GET' && parts[0] === 'waiting' && parts.length === 1) {
      if (!isOwner(await who(req, '').catch(() => null))) return sent(200, { owner: false, cars: [] });
      return sent(200, { owner: true, cars: await cards(await store.waiting(20)) });
    }

    const id = UUID.test(parts[0] || '') ? parts[0].toLowerCase() : null;
    const row = id ? await diaryStore.get(id) : null;
    const viewer = method === 'GET' ? await who(req, '').catch(() => null) : await who(req, 'do that');
    const mine = Boolean(row && viewer && row.user_id === viewer.id);
    if (!row || (!row.is_public && !mine)) fail(404, 'This car profile is private or has been deleted.');

    if (method === 'GET' && parts.length === 1) {
      try {
        const [p, followers, likes, following, liked] = await Promise.all([store.get(id), store.followers([id]), store.likes(id), viewer ? store.isFollowing(id, viewer.id) : false, viewer ? store.likedBy(id, viewer.id) : []]);
        return sent(200, { ready: true, about: p?.about || null, details: p?.details || {}, cover: p?.cover_entry || null, followers: followers[id] || 0, following, likes, liked, ...(mine ? { listing: p?.listing || 'off' } : {}) });
      } catch { return sent(200, { ready: false }); }
    }
    if (method === 'PATCH' && parts.length === 1) {
      if (!mine) fail(403, 'Only the owner can change this profile.');
      const input = await readBody(req, 4000), patch = validateProfile(input), was = await store.get(id);
      if (input.cover !== undefined) {
        const entry = UUID.test(String(input.cover || '')) ? await diaryStore.entry(id, String(input.cover).toLowerCase()) : null;
        if (!entry?.has_photo) fail(422, 'Pick a post that has a photo.');
        patch.cover_entry = entry.id;
      }
      const cover = patch.cover_entry || was?.cover_entry;
      if (input.listed === false && was?.listing !== 'removed') patch.listing = 'off';
      else if (input.listed === true) {
        if (was?.listing === 'removed') fail(403, 'ModDIY took this car off the list. Contact us to have it shown again.');
        if (!row.is_public) fail(422, 'Make the profile public first.');
        if (!cover || !(await diaryStore.entry(id, cover))?.has_photo) fail(422, 'Add a post with a photo first, so people can see the car.');
        if (was?.listing !== 'shown') patch.listing = 'waiting';
      }
      if (was?.listing === 'shown' && !patch.listing && ((patch.cover_entry && patch.cover_entry !== was.cover_entry) || (patch.about !== undefined && patch.about !== was.about))) patch.listing = 'waiting';
      await limit(req, 'car-profile', 60, 86400, viewer.id);
      const p = await store.save(id, patch);
      if (p.listing === 'waiting' && was?.listing !== 'waiting') await notify({ subject: 'A car profile to check', text: 'Someone wants their ' + row.car_name + ' on the car profiles page. Nobody sees it there until you say so. Log in and open https://moddiy.co.uk/car-profiles to check it.' });
      return sent(200, { about: p.about || null, details: p.details || {}, cover: p.cover_entry || null, listing: p.listing });
    }
    if (method === 'POST' && parts.length === 2 && ['follow', 'like', 'listing'].includes(parts[1])) {
      const input = await readBody(req, 400), on = input.on !== false;
      if (parts[1] === 'listing') {
        if (!isOwner(viewer)) fail(403, 'Only ModDIY can do that.');
        if (!(await store.get(id))) fail(404, 'That car has not asked to be listed.');
        const p = await store.save(id, input.show === true ? { listing: 'shown', listed_at: new Date().toISOString() } : { listing: 'removed' });
        return sent(200, { listing: p.listing });
      }
      if (!row.is_public) fail(422, 'Make the profile public first.');
      if (parts[1] === 'follow') {
        if (mine) fail(422, 'This is your own car.');
        await limit(req, 'car-follow', 60, 3600, viewer.id);
        await store.follow(id, viewer.id, on);
        return sent(200, { following: on, followers: (await store.followers([id]))[id] || 0 });
      }
      const entry = UUID.test(String(input.entry || '')) ? String(input.entry).toLowerCase() : null;
      if (!entry || !(await diaryStore.entry(id, entry))) fail(404, 'That post has been deleted.');
      await limit(req, 'car-like', 120, 3600, viewer.id);
      await store.like(id, entry, viewer.id, on);
      if (on) await record(req, 'build_liked', '/diary');
      return sent(200, { liked: on, likes: (await store.likes(id))[entry] || 0 });
    }
    fail(404, 'Unknown car profile request.');
  };
}
