// Public shop pages for mod fitters (docs/SHOP_PAGES.md): a page per active shop at /shops/<slug> with what it fits,
// the prices it chooses to show, photos of finished builds and reviews from drivers. Shops edit their own page at
// /my-shop after logging in with the email they signed up with. Gives shops a reason to want ModDIY leads.
//
// Rules, checked here on the server:
// - only active, listed shops are shown. The contact name and email never leave the server; the phone only if the shop
//   ticks "show my phone"; the postcode only as its district (M12), never in full
// - prices are the shop's own "from" guide prices. The site never promises a price or a quote
// - build photos must be JPEGs, and the shop confirms no number plates or faces are visible
// - reviews: a signed-in driver with a confirmed email, one per driver per shop (writing again replaces it), not the
//   shop's own login, no emails, phone numbers or plates, rate limited. "Verified job" when ModDIY passed that driver's
//   request to that shop. Three reports from different connections hide a review until the owner looks at it on /stats
import { randomBytes } from 'node:crypto';
import { WorkshopError } from '../providers.mjs';
import { personalText } from '../community.mjs';
import { outward, TRADES, TRADE_KEYS } from './fitters.mjs';
import { clientId } from './ratelimit.mjs';
import { text, webLink } from './validate.mjs';

const fail = (status, message) => { throw new WorkshopError(status, message); };
const bearer = (req) => /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// a shop may put its own phone or email in its text; only number plates are refused there
const plateIn = (s) => Boolean(personalText(String(s || '').replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, ' ').replace(/(?:\+?44|\b0)\s?\d(?:[\s-]?\d){8,10}/g, ' ')));
const para = (v, max) => (typeof v === 'string' ? v.replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '');
export const MAX_BUILDS = 12;
export const MAX_IMAGE_CHARS = 400000;  // a 1280 px JPEG at 0.8 is usually 150-250 KB
export const REPORTS_TO_HIDE = 3;
const SHOP_COLS = 'id,slug,business_name,phone,link,postcode,areas,trades,about,prices,show_phone,listed,status,created_at';
const REVIEW_COLS = 'id,created_at,updated_at,fitter_id,reviewer_name,rating,body,car,verified,reply,replied_at,hidden,hidden_by,reports';

// "Northern Wraps & Tint Ltd" -> "northern-wraps-tint-ltd-3f9a"; the random end keeps two shops with one name apart
export function slugFor(name, suffix = randomBytes(2).toString('hex')) {
  const base = String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
  return (base || 'shop') + '-' + suffix;
}

// The shop's own edits: about text, guide prices for the trades it fits, phone shown or not, listed or not.
export function profilePatch(b, shop) {
  const errors = {}, patch = {};
  if (b.about !== undefined) {
    patch.about = para(b.about, 800) || null;
    if (plateIn(patch.about)) errors.about = 'Leave customers\' number plates out of your description.';
  }
  if (b.prices !== undefined) {
    const out = {};
    for (const [trade, p] of Object.entries(b.prices && typeof b.prices === 'object' ? b.prices : {})) {
      if (!(shop.trades || []).includes(trade) || !p || typeof p !== 'object') continue;
      const from = p.from === '' || p.from == null ? null : Number(p.from);
      const note = text(p.note, 80);
      if (from !== null && !(Number.isFinite(from) && from >= 1 && from <= 100000)) { errors['price_' + trade] = 'Enter a price in pounds, or leave it empty.'; continue; }
      if (from === null && !note) continue;
      out[trade] = { from: from === null ? null : Math.round(from), note: note || null };
    }
    patch.prices = out;
  }
  if (typeof b.show_phone === 'boolean') patch.show_phone = b.show_phone;
  if (typeof b.listed === 'boolean') patch.listed = b.listed;
  if (b.link !== undefined) {
    const link = webLink(text(b.link, 200));
    if (link && !/^(https?:\/\/\S+\.\S+|@?[A-Za-z0-9_.]{2,30})$/.test(link)) errors.link = 'Enter your website (https://…) or Instagram handle (@yourshop).';
    patch.link = link || null;
  }
  if (b.phone !== undefined) {
    const phone = text(b.phone, 30);
    if (phone && !/^[+()\d\s-]{7,20}$/.test(phone)) errors.phone = 'Enter a valid phone number, or leave it empty.';
    patch.phone = phone || null;
  }
  return { patch, errors };
}

export function buildRow(b, shop) {
  const errors = {};
  const row = {
    fitter_id: shop.id, title: text(b.title, 80), car: text(b.car, 60) || null,
    trades: [...new Set((Array.isArray(b.trades) ? b.trades : []).filter((t) => TRADE_KEYS.includes(t)))],
    image: typeof b.image === 'string' ? b.image : '',
  };
  if (row.title.length < 2) errors.title = 'Say what was done, for example "Satin black wrap and 35% tint".';
  for (const [field, v] of [['title', row.title], ['car', row.car]]) { const why = personalText(v); if (why) errors[field] = 'This contains ' + why + '. Leave it out.'; }
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(row.image)) errors.image = 'Choose a photo.';
  else if (row.image.length > MAX_IMAGE_CHARS) errors.image = 'That photo is too large. Try a smaller one.';
  else { const head = Buffer.from(row.image.slice(23, 31), 'base64'); if (head[0] !== 0xff || head[1] !== 0xd8) errors.image = 'The photo must be a JPEG.'; }
  if (b.confirm !== true) errors.confirm = 'Tick the box to confirm.';
  return { row, errors };
}

export function reviewRow(b) {
  const errors = {};
  const rating = Number(b.rating);
  const row = { rating, body: para(b.body, 1000), car: text(b.car, 60) || null, reviewer_name: text(b.reviewer_name, 40) || null };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'Pick 1 to 5 stars.';
  if (row.body.length < 20) errors.body = 'Write at least a sentence (20 characters or more) about the job.';
  for (const [field, v] of [['body', row.body], ['car', row.car], ['reviewer_name', row.reviewer_name]]) {
    const why = personalText(v);
    if (why) errors[field] = 'This contains ' + why + '. Leave personal details and plates out of reviews.';
  }
  if (/https?:\/\/|www\./i.test(row.body)) errors.body = 'Leave links out of reviews.';
  return { row, errors };
}

// average of visible reviews, to one decimal place
export function ratingOf(reviews) {
  const shown = reviews.filter((r) => !r.hidden);
  return { count: shown.length, average: shown.length ? Math.round((shown.reduce((n, r) => n + r.rating, 0) / shown.length) * 10) / 10 : null };
}

const district = (postcode) => outward(String(postcode || '').replace(/\s+/g, ''))?.district || '';
const linkOut = (link) => (!link ? null : /^https?:\/\//.test(link) ? { url: link, label: link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') } : { url: 'https://instagram.com/' + link.replace(/^@/, ''), label: '@' + link.replace(/^@/, '') });
// What the public sees of a shop. Never the contact name, email, full postcode, notes or owner note.
export function publicShop(f, reviews = []) {
  return {
    slug: f.slug, name: f.business_name, district: district(f.postcode), areas: f.areas || [],
    trades: (f.trades || []).map((t) => ({ key: t, label: TRADES[t]?.label || t, ...(f.prices?.[t] || {}) })),
    about: f.about || null, link: linkOut(f.link), phone: f.show_phone ? f.phone || null : null,
    rating: ratingOf(reviews), since: String(f.created_at || '').slice(0, 7),
  };
}
export const publicReview = (r) => ({ id: r.id, rating: r.rating, body: r.body, car: r.car, name: r.reviewer_name || 'ModDIY driver', verified: r.verified, reply: r.reply || null, date: String(r.updated_at || r.created_at).slice(0, 10) });
const publicBuild = (slug) => (b) => ({ id: b.id, title: b.title, car: b.car, trades: b.trades, image: '/api/shops/' + slug + '/builds/' + b.id + '.jpg' });

// Search the list by trade and postcode area/district (?trade=tint&near=M14).
export function filterShops(shops, { trade, near } = {}) {
  const n = String(near || '').toUpperCase().replace(/\s+/g, '');
  const part = /^([A-Z]{1,2})(\d[A-Z\d]?)?$/.exec(n);
  const where = !n ? null : outward(n) || (part ? { area: part[1], district: part[2] ? part[1] + part[2] : '' } : null);
  if (n && !where) return [];
  return shops.filter((s) => (!trade || (s.trades || []).includes(trade))
    && (!where || (s.areas || []).some((a) => a === where.district || a === where.area)));
}

// Routes. site: { supabase, limit, owner, needDb } from lib/site/routes.mjs.
export function createShopRoutes({ supabase, limit, owner, needDb, now = () => new Date() }) {
  const rows = async (table, query) => { const r = await supabase.rest(table, { query }); if (!r.ok) fail(502, 'The shop list could not be loaded. Try again in a minute.'); return Array.isArray(r.data) ? r.data : []; };
  const shown = (f) => f && f.status === 'active' && f.listed !== false && f.slug;
  async function shopBySlug(slug) {
    if (!SLUG.test(slug)) fail(404, 'No such shop.');
    const f = (await rows('fitters', '?select=' + SHOP_COLS + '&slug=eq.' + slug))[0];
    if (!shown(f)) fail(404, 'No such shop.');
    return f;
  }
  // the signed-in shop: a confirmed login whose email is the email the shop signed up with
  async function myShop(req) {
    const user = await supabase.user(bearer(req));
    if (!user) fail(401, 'Log in with the email your shop signed up with.');
    if (!(user.email_confirmed_at || user.confirmed_at)) fail(403, 'Confirm your email first, then log in again.');
    const email = encodeURIComponent(String(user.email || '').toLowerCase());
    const f = (await rows('fitters', '?select=' + SHOP_COLS + ',email&email=eq.' + email + '&order=status.asc,created_at.asc&limit=1'))[0];
    if (!f) fail(404, 'No shop has signed up with ' + user.email + '. List your shop at /fitters, or log in with the email you used.');
    if (!f.slug) { f.slug = slugFor(f.business_name); await supabase.rest('fitters', { method: 'PATCH', query: '?id=eq.' + f.id, body: { slug: f.slug }, headers: { Prefer: 'return=minimal' } }); }
    return { f, user };
  }

  // for the page's title and preview text: the shop, or null (never throws)
  handle.find = (slug) => shopBySlug(slug).catch(() => null);
  return handle;
  async function handle(req, res, u, { json, readBody }) {
    const path = u.pathname, method = req.method;
    const sent = (status, data) => { json(res, status, data); return true; };
    if (!path.startsWith('/api/shops') && !path.startsWith('/api/my-shop') && !path.startsWith('/api/shop-reviews')) return false;

    // ---- public ----
    if (method === 'GET' && path === '/api/shops') {
      if (!supabase.configured) return sent(200, { shops: [], trades: Object.fromEntries(Object.entries(TRADES).map(([k, v]) => [k, v.label])) });
      const [fs, rv] = await Promise.all([
        rows('fitters', '?select=' + SHOP_COLS + '&status=eq.active&limit=1000'),
        rows('fitter_reviews', '?select=fitter_id,rating,hidden&hidden=eq.false&limit=20000'),
      ]);
      const trade = TRADE_KEYS.includes(u.searchParams.get('trade')) ? u.searchParams.get('trade') : '';
      const near = /^[A-Z]{1,2}(\d[A-Z\d]?)?( ?\d[A-Z]{2})?$/i.test(u.searchParams.get('near') || '') ? u.searchParams.get('near').trim() : '';
      const list = filterShops(fs.filter(shown), { trade, near })
        .map((f) => publicShop(f, rv.filter((r) => r.fitter_id === f.id)))
        .sort((a, b) => (b.rating.count ? b.rating.average : 0) - (a.rating.count ? a.rating.average : 0) || b.rating.count - a.rating.count || a.name.localeCompare(b.name));
      return sent(200, { shops: list.map(({ about, phone, link, ...s }) => ({ ...s, about: about ? about.slice(0, 160) : null })), trades: Object.fromEntries(Object.entries(TRADES).map(([k, v]) => [k, v.label])) });
    }
    const pub = path.match(/^\/api\/shops\/([a-z0-9-]{1,60})(?:\/(reviews|builds\/([0-9a-f-]{36})\.jpg))?$/);
    if (pub && method === 'GET' && !pub[2]) {
      needDb();
      const f = await shopBySlug(pub[1]);
      const [rv, bs] = await Promise.all([
        rows('fitter_reviews', '?select=' + REVIEW_COLS + '&fitter_id=eq.' + f.id + '&hidden=eq.false&order=created_at.desc&limit=200'),
        rows('fitter_builds', '?select=id,title,car,trades,created_at&fitter_id=eq.' + f.id + '&hidden=eq.false&order=created_at.desc&limit=' + MAX_BUILDS),
      ]);
      return sent(200, { shop: publicShop(f, rv), reviews: rv.map(publicReview), builds: bs.map(publicBuild(f.slug)) });
    }
    if (pub && method === 'GET' && pub[3]) {
      needDb();
      const f = await shopBySlug(pub[1]);
      const b = (await rows('fitter_builds', '?select=image,hidden&id=eq.' + pub[3] + '&fitter_id=eq.' + f.id))[0];
      if (!b || b.hidden) fail(404, 'No such photo.');
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
      res.end(Buffer.from(b.image.slice(23), 'base64'));
      return true;
    }
    // a driver writes (or rewrites) their review of a shop
    if (pub && method === 'POST' && pub[2] === 'reviews') {
      needDb();
      const b = await readBody(req, 6000);
      if (b.website || (Number.isFinite(b.elapsed) && b.elapsed < 5000)) return sent(200, { ok: true });
      const user = await supabase.user(bearer(req));
      if (!user) fail(401, 'Log in to write a review.');
      if (!(user.email_confirmed_at || user.confirmed_at)) fail(403, 'Confirm your email first, then log in again.');
      const f = await shopBySlug(pub[1]);
      const email = String(user.email || '').toLowerCase();
      const own = await rows('fitters', '?select=id&email=eq.' + encodeURIComponent(email) + '&id=eq.' + f.id);
      if (own.length) fail(403, 'You can\'t review your own shop.');
      const { row, errors } = reviewRow(b);
      if (Object.keys(errors).length) return sent(422, { error: 'Check the highlighted fields.', fields: errors });
      await limit(req, 'review-user', 5, 86400, user.id);
      await limit(req, 'review-ip', 10, 86400);
      // verified: ModDIY passed one of this driver's requests to this shop
      const [qs, ls] = await Promise.all([
        rows('quote_requests', '?select=id&email=eq.' + encodeURIComponent(email) + '&limit=200'),
        rows('fitter_leads', '?select=quote_id&fitter_id=eq.' + f.id + '&limit=10000'),
      ]);
      const mine = new Set(qs.map((q) => q.id));
      row.verified = ls.some((l) => mine.has(l.quote_id));
      const at = now().toISOString();
      const old = (await rows('fitter_reviews', '?select=id,hidden_by&fitter_id=eq.' + f.id + '&user_id=eq.' + user.id))[0];
      // a rewrite starts clean, but a review that is hidden stays hidden until the owner has looked at it
      const r = old
        ? await supabase.rest('fitter_reviews', { method: 'PATCH', query: '?id=eq.' + old.id, body: { ...row, updated_at: at, reports: 0, ...(['owner', 'reports'].includes(old.hidden_by) ? {} : { hidden: false, hidden_by: null }), reply: null, replied_at: null }, headers: { Prefer: 'return=minimal' } })
        : await supabase.rest('fitter_reviews', { method: 'POST', body: { ...row, fitter_id: f.id, user_id: user.id }, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Your review could not be saved. Please try again in a minute.');
      return sent(old ? 200 : 201, { ok: true, verified: row.verified, replaced: Boolean(old) });
    }
    // anyone can report a review once per connection; enough reports hide it until the owner looks
    const rep = path.match(/^\/api\/shop-reviews\/([0-9a-f-]{36})\/report$/i);
    if (rep && method === 'POST') {
      needDb();
      await limit(req, 'review-report-ip', 20, 86400);
      const r = (await rows('fitter_reviews', '?select=id,reports,hidden,hidden_by&id=eq.' + rep[1]))[0];
      if (!r) fail(404, 'No such review.');
      const first = await limit(req, 'report:' + r.id, 1, 30 * 86400, clientId(req)).then(() => true, () => false);
      if (first && !r.hidden && r.hidden_by !== 'cleared') {
        const reports = (r.reports || 0) + 1;
        const hide = reports >= REPORTS_TO_HIDE;
        await supabase.rest('fitter_reviews', { method: 'PATCH', query: '?id=eq.' + r.id, body: { reports, ...(hide ? { hidden: true, hidden_by: 'reports' } : {}) }, headers: { Prefer: 'return=minimal' } });
      } else if (first) {
        await supabase.rest('fitter_reviews', { method: 'PATCH', query: '?id=eq.' + r.id, body: { reports: (r.reports || 0) + 1 }, headers: { Prefer: 'return=minimal' } });
      }
      return sent(200, { ok: true });
    }

    // ---- the shop's own page editor (/my-shop) ----
    if (path === '/api/my-shop' && method === 'GET') {
      needDb();
      const { f } = await myShop(req);
      const [rv, bs] = await Promise.all([
        rows('fitter_reviews', '?select=' + REVIEW_COLS + '&fitter_id=eq.' + f.id + '&order=created_at.desc&limit=500'),
        rows('fitter_builds', '?select=id,title,car,trades,hidden,created_at&fitter_id=eq.' + f.id + '&order=created_at.desc&limit=' + MAX_BUILDS),
      ]);
      return sent(200, {
        shop: { ...publicShop(f, rv), status: f.status, listed: f.listed !== false, show_phone: Boolean(f.show_phone), phone_saved: f.phone || '', link_saved: f.link || '', prices: f.prices || {}, live: Boolean(shown(f)) },
        reviews: rv.map((r) => ({ ...publicReview(r), hidden: r.hidden })),
        builds: bs.map((b) => ({ ...publicBuild(f.slug)(b), hidden: b.hidden })),
        trades: Object.fromEntries((f.trades || []).map((t) => [t, TRADES[t]?.label || t])),
      });
    }
    if (path === '/api/my-shop' && method === 'PATCH') {
      needDb();
      const { f } = await myShop(req);
      const { patch, errors } = profilePatch(await readBody(req, 8000), f);
      if (Object.keys(errors).length) return sent(422, { error: 'Check the highlighted fields.', fields: errors });
      if (!Object.keys(patch).length) fail(400, 'Nothing to change.');
      await limit(req, 'shop-edit', 60, 3600, f.id);
      const r = await supabase.rest('fitters', { method: 'PATCH', query: '?id=eq.' + f.id, body: patch, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Could not save. Please try again in a minute.');
      return sent(200, { ok: true });
    }
    if (path === '/api/my-shop/builds' && method === 'POST') {
      needDb();
      const { f } = await myShop(req);
      const { row, errors } = buildRow(await readBody(req, MAX_IMAGE_CHARS + 4000), f);
      if (Object.keys(errors).length) return sent(422, { error: 'Check the highlighted fields.', fields: errors });
      const have = await rows('fitter_builds', '?select=id&fitter_id=eq.' + f.id + '&limit=100');
      if (have.length >= MAX_BUILDS) fail(409, 'You can show up to ' + MAX_BUILDS + ' builds. Delete one first.');
      await limit(req, 'shop-build', 30, 86400, f.id);
      const r = await supabase.rest('fitter_builds', { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Could not save the photo. Please try again in a minute.');
      return sent(201, { ok: true });
    }
    const mb = path.match(/^\/api\/my-shop\/builds\/([0-9a-f-]{36})$/i);
    if (mb && method === 'DELETE') {
      needDb();
      const { f } = await myShop(req);
      const r = await supabase.rest('fitter_builds', { method: 'DELETE', query: '?id=eq.' + mb[1] + '&fitter_id=eq.' + f.id });
      if (!r.ok) fail(502, 'Could not delete the photo.');
      return sent(200, { ok: true });
    }
    // one public reply per review, from the shop
    const mr = path.match(/^\/api\/my-shop\/reviews\/([0-9a-f-]{36})\/reply$/i);
    if (mr && method === 'POST') {
      needDb();
      const { f } = await myShop(req);
      const b = await readBody(req, 3000);
      const reply = para(b.reply, 600);
      if (plateIn(reply)) return sent(422, { error: 'Check the reply.', fields: { reply: 'Leave customers\' number plates out of replies.' } });
      await limit(req, 'shop-reply', 30, 86400, f.id);
      const own = await rows('fitter_reviews', '?select=id&id=eq.' + mr[1] + '&fitter_id=eq.' + f.id);
      if (!own.length) fail(404, 'No such review.');
      const r = await supabase.rest('fitter_reviews', { method: 'PATCH', query: '?id=eq.' + mr[1] + '&fitter_id=eq.' + f.id, body: { reply: reply || null, replied_at: reply ? now().toISOString() : null }, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Could not save the reply.');
      return sent(200, { ok: true });
    }

    // ---- the site owner: every review, reported ones first; hide or show ----
    if (path === '/api/shop-reviews' && method === 'GET') {
      await owner(req);
      const [rv, fs] = await Promise.all([
        rows('fitter_reviews', '?select=' + REVIEW_COLS + '&order=created_at.desc&limit=2000'),
        rows('fitters', '?select=id,business_name,slug&limit=1000'),
      ]);
      const names = Object.fromEntries(fs.map((f) => [f.id, { name: f.business_name, slug: f.slug }]));
      const list = rv.map((r) => ({ ...publicReview(r), shop: names[r.fitter_id]?.name || '(removed shop)', slug: names[r.fitter_id]?.slug || null, hidden: r.hidden, hidden_by: r.hidden_by, reports: r.reports || 0 }))
        .sort((a, b) => Number(b.hidden_by === 'reports') - Number(a.hidden_by === 'reports') || b.reports - a.reports);
      return sent(200, { reviews: list });
    }
    const or = path.match(/^\/api\/shop-reviews\/([0-9a-f-]{36})$/i);
    if (or && method === 'PATCH') {
      await owner(req);
      const b = await readBody(req, 500);
      if (typeof b.hidden !== 'boolean') fail(400, 'Send hidden: true or false.');
      // showing a reported review again clears it, so new reports don't hide it again
      const r = await supabase.rest('fitter_reviews', { method: 'PATCH', query: '?id=eq.' + or[1], body: b.hidden ? { hidden: true, hidden_by: 'owner' } : { hidden: false, hidden_by: 'cleared' }, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Could not update the review.');
      return sent(200, { ok: true });
    }
    return false;
  }
}

// Title and preview text for /shops/<slug>, put into public/shop.html by the server (so links shared on WhatsApp or
// found on Google show the shop's name).
const attr = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SHORT = { wrap: 'wraps', tint: 'tint', wheels: 'wheels', suspension: 'suspension', bodykit: 'body kits', lighting: 'lighting', interior: 'interiors', audio: 'audio', tuning: 'tuning' };
export function shopMeta(html, f, origin = 'https://moddiy.co.uk') {
  if (!f) return html;
  const p = publicShop(f);
  const title = p.name + ' · ' + p.trades.map((t) => SHORT[t.key] || t.key).slice(0, 3).join(', ') + ' in ' + (p.district || 'Greater Manchester') + ' · ModDIY';
  const description = (p.about || p.name + ' fits ' + p.trades.map((t) => t.label.toLowerCase()).join('; ') + '. See their finished builds, prices and reviews from drivers.').slice(0, 200);
  const url = origin + '/shops/' + p.slug;
  const meta = `<title>${attr(title)}</title>
<meta name="description" content="${attr(description)}"><link rel="canonical" href="${attr(url)}">
<meta property="og:title" content="${attr(title)}"><meta property="og:description" content="${attr(description)}"><meta property="og:url" content="${attr(url)}">`;
  return Buffer.from(html.toString('utf8').replace(/<title>[^<]*<\/title>/, () => meta));
}
export { SHOP_COLS };
