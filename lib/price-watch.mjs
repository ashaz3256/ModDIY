// Price-drop alerts. A signed-in user watches a part from the finder; once a day a Vercel cron job re-runs the finder
// search that found it and, when the cheapest priced listing for that car and mod is clearly lower than the last price
// we told them about, emails them (Resend) and shows the drop on their profile. Table: price_watches (supabase/schema.sql).
//
// Cost and limits: searches cost AI calls, so one run checks at most PRICE_CHECK_SEARCHES distinct searches (default 3),
// oldest first, and watches that share a car and mod share one search. finder.search() keeps its own cache, so a search
// someone ran in the last few hours is reused rather than repeated.
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { WorkshopError } from './providers.mjs';

const fail = (status, message) => { throw new WorkshopError(status, message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_WATCHES = 20;
const fold = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const searchKey = (car, mod) => fold(car) + '|' + fold(mod);
const money = (p) => '£' + (p / 100).toFixed(2);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The cheapest listing worth telling someone about: priced, and not one the finder found does not fit.
export function cheapest(result) {
  const ok = (result?.products || []).filter((p) => Number.isInteger(p.pricePence) && p.pricePence > 0 && ['listed', 'conditional'].includes(p.fit?.status));
  return ok.sort((a, b) => a.pricePence - b.pricePence)[0] || null;
}
// A drop worth an email: at least £1 and at least 5% under the price we last told them about.
export const isDrop = (was, now) => Number.isInteger(was) && Number.isInteger(now) && now <= was - Math.max(100, Math.round(was * 0.05));

// What the profile page shows. Never the unsubscribe token or the email.
export function publicWatch(w) {
  return {
    id: w.id, name: w.product_name, retailer: w.retailer, url: w.url, car: w.car, mod: w.mod,
    startPence: w.start_pence, lastPence: w.last_pence, active: w.active !== false,
    lastCheckedAt: w.last_checked_at || null,
    drop: w.last_alert_at ? { pence: w.last_alert_pence, url: w.last_alert_url, name: w.last_alert_name, at: w.last_alert_at } : null,
    createdAt: w.created_at,
  };
}

export function memoryWatchStore() {
  const rows = new Map();
  return {
    kind: 'memory',
    rows,
    async add(user, email, w) {
      const have = [...rows.values()].filter((r) => r.user_id === user);
      const same = have.find((r) => r.product_id === w.product_id);
      if (same) { same.active = true; return same; }
      if (have.filter((r) => r.active).length >= MAX_WATCHES) return null;
      const r = { id: randomUUID(), user_id: user, email, ...w, active: true, unsubscribe_token: randomUUID(), created_at: new Date().toISOString(), last_checked_at: null, last_alert_at: null };
      rows.set(r.id, r);
      return r;
    },
    async list(user) { return [...rows.values()].filter((r) => r.user_id === user).reverse(); },
    async remove(user, id) { const r = rows.get(id); if (r && r.user_id === user) rows.delete(id); return Boolean(r); },
    async due(limit) { return [...rows.values()].filter((r) => r.active).sort((a, b) => String(a.last_checked_at || '').localeCompare(String(b.last_checked_at || ''))).slice(0, limit); },
    async update(id, patch) { Object.assign(rows.get(id) || {}, patch); },
    async stop(token) { const r = [...rows.values()].find((x) => x.unsubscribe_token === token); if (r) r.active = false; return Boolean(r); },
  };
}

const COLS = 'id,user_id,email,product_id,product_name,retailer,url,car,mod,search_key,start_pence,last_pence,active,unsubscribe_token,last_checked_at,last_alert_at,last_alert_pence,last_alert_url,last_alert_name,created_at';
export function supabaseWatchStore(supabase) {
  const q = encodeURIComponent;
  async function rest(opts) {
    const r = await supabase.rest('price_watches', opts);
    if (!r.ok) fail(r.status === 0 ? 503 : 502, 'Price alerts could not reach the database. Try again in a minute.');
    return r.data;
  }
  return {
    kind: 'supabase',
    async add(user, email, w) {
      const have = await rest({ query: '?select=id,product_id,active&user_id=eq.' + q(user) });
      const same = have.find((r) => r.product_id === w.product_id);
      if (same) return (await rest({ method: 'PATCH', query: '?id=eq.' + same.id + '&select=' + COLS, headers: { Prefer: 'return=representation' }, body: { active: true, email } }))[0];
      if (have.filter((r) => r.active).length >= MAX_WATCHES) return null;
      return (await rest({ method: 'POST', query: '?select=' + COLS, headers: { Prefer: 'return=representation' }, body: { user_id: user, email, ...w } }))[0];
    },
    list: (user) => rest({ query: '?select=' + COLS + '&user_id=eq.' + q(user) + '&order=created_at.desc&limit=50' }),
    async remove(user, id) { await rest({ method: 'DELETE', query: '?id=eq.' + id + '&user_id=eq.' + q(user) }); return true; },
    due: (limit) => rest({ query: '?select=' + COLS + '&active=eq.true&order=last_checked_at.asc.nullsfirst&limit=' + limit }),
    async update(id, patch) { await rest({ method: 'PATCH', query: '?id=eq.' + id, headers: { Prefer: 'return=minimal' }, body: patch }); },
    async stop(token) { return (await rest({ method: 'PATCH', query: '?unsubscribe_token=eq.' + token + '&select=id', headers: { Prefer: 'return=representation' }, body: { active: false } })).length > 0; },
  };
}

// Email through Resend (https://resend.com/docs/api-reference/emails/send-email). Without RESEND_API_KEY and
// ALERT_FROM_EMAIL nothing is sent: the drop still shows on the profile page.
export function createMailer({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const key = env.RESEND_API_KEY || '', from = env.ALERT_FROM_EMAIL || '';
  return {
    configured: Boolean(key && from),
    async send({ to, subject, html, text, unsubscribe }) {
      if (!key || !from) return false;
      const r = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, html, text, headers: { 'List-Unsubscribe': '<' + unsubscribe + '>' } }),
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      return Boolean(r && r.ok);
    },
  };
}

export function alertEmail(w, best, site) {
  const stop = site + '/api/price-watches/stop?token=' + w.unsubscribe_token;
  const subject = 'Price drop: ' + w.mod + ' for your ' + w.car + ' is now ' + money(best.pricePence);
  const text = [
    `The cheapest listing we found for "${w.mod}" for your ${w.car} has dropped from ${money(w.last_pence)} to ${money(best.pricePence)}.`,
    '', best.name + ' (' + (best.seller || best.retailer || 'retailer') + ')', best.url, '',
    'Prices, stock and fitment are read from retailer pages by software and can be wrong or out of date. Check with the seller before you buy.',
    '', 'Your saved parts: ' + site + '/profile', 'Stop alerts for this part: ' + stop,
  ].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#111">
<p>The cheapest listing we found for <b>${esc(w.mod)}</b> for your <b>${esc(w.car)}</b> has dropped from <s>${money(w.last_pence)}</s> to <b>${money(best.pricePence)}</b>.</p>
<p><a href="${esc(best.url)}">${esc(best.name)}</a><br><small>${esc(best.seller || best.retailer || '')}</small></p>
<p style="font-size:12px;color:#555">Prices, stock and fitment are read from retailer pages by software and can be wrong or out of date. Check with the seller before you buy.</p>
<p style="font-size:12px"><a href="${esc(site)}/profile">Your saved parts</a> · <a href="${esc(stop)}">Stop alerts for this part</a></p></div>`;
  return { subject, text, html, unsubscribe: stop };
}

// One daily run. Returns a summary for the cron log.
export async function runPriceCheck({ store, finder, mailer, site, maxSearches = 3, budgetMs = 200000, now = Date.now, record = async () => {} }) {
  const started = now();
  const due = await store.due(200);
  const groups = new Map();
  for (const w of due) { const k = w.search_key || searchKey(w.car, w.mod); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(w); }
  const summary = { watches: due.length, searches: 0, checked: 0, drops: 0, emailed: 0, failed: 0 };
  for (const watches of [...groups.values()].slice(0, maxSearches)) {
    if (now() - started > budgetMs) break;
    summary.searches++;
    let best = null;
    try { best = cheapest(await finder.search(watches[0].car, watches[0].mod)); } catch { summary.failed++; continue; }
    const checkedAt = new Date(now()).toISOString();
    for (const w of watches) {
      summary.checked++;
      if (!best || !isDrop(w.last_pence, best.pricePence)) { await store.update(w.id, { last_checked_at: checkedAt }); continue; }
      summary.drops++;
      const mail = alertEmail(w, best, site);
      const emailed = w.email ? await mailer.send({ to: w.email, ...mail }) : false;
      if (emailed) summary.emailed++;
      await store.update(w.id, { last_checked_at: checkedAt, last_pence: best.pricePence, last_alert_at: checkedAt, last_alert_pence: best.pricePence, last_alert_url: best.url, last_alert_name: String(best.name || '').slice(0, 200) });
      await record('price_alert_sent');
    }
  }
  return summary;
}

// Routes:
//   GET    /api/price-watches                 the signed-in user's watches
//   POST   /api/price-watches  { productId }  watch a part found by the finder
//   DELETE /api/price-watches/<id>            stop watching
//   GET    /api/price-watches/stop?token=     the email's unsubscribe link (no login needed)
//   GET    /api/cron/price-check              the daily job; Vercel sends Authorization: Bearer $CRON_SECRET
export function createPriceWatchApi({ store, supabase, finder, mailer, env = process.env, limit, record, localUser = { id: 'local', email: '' } }) {
  async function who(req) {
    if (!supabase?.configured) return localUser;
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
    const user = token ? await supabase.user(token) : null;
    if (!user) fail(401, 'Log in to get price alerts.');
    return user;
  }
  const site = () => (env.SITE_URL || 'https://moddiy.vercel.app').replace(/\/+$/, '');
  return async function handle(req, res, u, { json, readBody }) {
    const path = u.pathname, method = req.method;
    const sent = (status, data) => { json(res, status, data); return true; };
    if (path === '/api/cron/price-check' && method === 'GET') {
      const secret = env.CRON_SECRET || '';
      if (!secret) fail(503, 'Set CRON_SECRET on the server to switch on price checks.');
      const given = Buffer.from(req.headers.authorization || ''), want = Buffer.from('Bearer ' + secret);
      if (given.length !== want.length || !timingSafeEqual(given, want)) fail(401, 'Not allowed.');
      const summary = await runPriceCheck({
        store, finder, mailer, site: site(),
        maxSearches: Math.max(0, Math.min(10, Number(env.PRICE_CHECK_SEARCHES) || 3)),
        record: (name) => record(req, name, '/api/cron/price-check'),
      });
      return sent(200, { ok: true, emailOn: mailer.configured, ...summary });
    }
    if (path === '/api/price-watches/stop' && method === 'GET') {
      const token = u.searchParams.get('token') || '';
      const ok = UUID.test(token) && (await store.stop(token.toLowerCase()));
      res.writeHead(ok ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!DOCTYPE html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Price alerts · ModDIY</title><link rel="stylesheet" href="/site.css"><main class="page"><h1>${ok ? 'Alerts stopped' : 'Link not found'}</h1><p class="lede">${ok ? 'You will not get more price emails for this part.' : 'This link is not valid any more.'} <a href="/profile">Your saved parts</a></p></main></html>`);
      return true;
    }
    if (path === '/api/price-watches' && method === 'GET') {
      const user = await who(req);
      return sent(200, { watches: (await store.list(user.id)).map(publicWatch), emailOn: mailer.configured });
    }
    if (path === '/api/price-watches' && method === 'POST') {
      const user = await who(req);
      const body = await readBody(req, 1000);
      if (!/^[a-f0-9]{32}$/.test(body.productId || '')) fail(400, 'Choose a part from the finder.');
      const p = await finder.product(body.productId);
      if (p.saved) fail(400, 'This is the saved example. Search for your car to watch a real listing.');
      if (!Number.isInteger(p.pricePence)) fail(422, 'This listing has no confirmed price, so there is nothing to compare. Pick a priced listing.');
      await limit(req, 'watch-add', 30, 3600, user.id);
      const row = await store.add(user.id, String(user.email || '').toLowerCase(), {
        product_id: p.id, product_name: String(p.name || '').slice(0, 200), retailer: String(p.seller || p.retailer || '').slice(0, 80),
        url: p.url, car: String(p.car || '').slice(0, 180), mod: String(p.mod || '').slice(0, 180), search_key: searchKey(p.car, p.mod),
        start_pence: p.pricePence, last_pence: p.pricePence,
      });
      if (!row) fail(409, 'You are watching ' + MAX_WATCHES + ' parts already. Remove one on your profile first.');
      await record(req, 'price_watch_added', '/demo');
      return sent(201, { watch: publicWatch(row), emailOn: mailer.configured });
    }
    const del = path.match(/^\/api\/price-watches\/([0-9a-f-]{36})$/i);
    if (del && method === 'DELETE' && UUID.test(del[1])) {
      const user = await who(req);
      await store.remove(user.id, del[1].toLowerCase());
      return sent(200, { ok: true });
    }
    return false;
  };
}
