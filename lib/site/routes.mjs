// Server routes for the site pages: letters of intent, car requests, data requests, account deletion, event counts,
// owner stats and the status banner. server.mjs calls handle() first; it returns true when it answered the request.
import { createHash } from 'node:crypto';
import { WorkshopError } from '../providers.mjs';
import { createSupabase } from './supabase.mjs';
import { clientId, createRateLimiter } from './ratelimit.mjs';
import { topCars, carRequest, csvCell, dataRequest, loiRow, quoteRequest, QUOTE_STATUSES, text } from './validate.mjs';
import { createNotifier, quoteEmail } from './notify.mjs';
import { FITTER_STATUSES, fitterEmail, fitterRow, leadEmail, matchFitters, TRADES } from './fitters.mjs';
import { createShopRoutes, slugFor } from './shops.mjs';
import { createBuildEmailRoutes, isWaitlist } from './build-emails.mjs';
import { createWaitlistRoutes } from './waitlist.mjs';

export const EVENT_NAMES = ['visit', 'build_started', 'build_saved', 'scan_started', 'scan_finished', 'letter_signed', 'car_requested', 'parts_opened', 'part_clicked', 'build_published', 'build_liked', 'price_watch_added', 'price_alert_sent', 'reg_looked_up', 'build_priced', 'build_shared', 'share_opened', 'legal_checked', 'quote_opened', 'quote_requested', 'repair_viewed', 'repair_parts_opened', 'video_made', 'video_shared', 'fitter_signed_up', 'lead_matched', 'insurance_clicked'];
// counted by the server when it happens, never on a page's word
export const SERVER_EVENTS = ['scan_started', 'scan_finished', 'letter_signed', 'car_requested', 'quote_requested', 'fitter_signed_up', 'lead_matched', 'build_published', 'build_liked', 'price_watch_added'];
// The steps from a link to a build plan, counted per ?ref= on /stats. They are kept as build_started with a path of their own, so
// the database needs no change: it only takes the names above. The page sends them with modTrack('build_started', <step>).
export const STEPS = { '/garage/photo': 'photo', '/garage/picture': 'picture', '/plan/opened': 'plan' };
const LOI_COLUMNS = ['created_at', 'full_name', 'role', 'organisation', 'email', 'phone', 'customer_type', 'intent', 'price_gbp', 'price_period', 'notes', 'source'];
const fail = (status, message) => { throw new WorkshopError(status, message); };
const bearer = (req) => /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 24);
const tally = (rows, key) => Object.entries(rows.reduce((a, r) => { const k = r[key] || '(none)'; a[k] = (a[k] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

export function createSiteApi({ env = process.env, supabase = createSupabase(env), limiter = createRateLimiter(supabase), notifier = createNotifier(env), now = () => new Date() } = {}) {
  const owners = () => (env.OWNER_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  const needDb = () => { if (!supabase.configured) fail(503, 'This is not switched on yet: the database is not connected.'); };
  async function limit(req, action, n, windowSec, who = clientId(req)) {
    const r = await limiter.hit(action + ':' + who, { limit: n, windowSec });
    if (!r.ok) fail(429, 'Too many tries. Please wait ' + (r.retryAfter > 90 ? Math.ceil(r.retryAfter / 60) + ' minutes' : r.retryAfter + ' seconds') + ' and try again.');
  }
  async function owner(req) {
    const token = bearer(req);
    if (!token) fail(401, 'Log in as the site owner.');
    if (!owners().length) fail(403, 'No owner is set up. Set OWNER_EMAILS on the server.');
    if (!supabase.hasService) fail(503, 'Owner pages need SUPABASE_SERVICE_ROLE_KEY on the server.');
    const user = await supabase.user(token);
    if (!user) fail(401, 'Your session has ended. Log in again.');
    const confirmed = Boolean(user.email_confirmed_at || user.confirmed_at);
    if (!confirmed || !owners().includes(String(user.email || '').toLowerCase())) fail(403, 'This page is for the site owner only.');
    return user;
  }
  // A visitor id that changes every day and cannot be reversed: enough to count unique visitors, not to follow anyone.
  function visitor(req) {
    const day = now().toISOString().slice(0, 10);
    return createHash('sha256').update([clientId(req, env.RATE_LIMIT_SALT || 'moddiy'), req.headers['user-agent'] || '', day].join('|')).digest('hex').slice(0, 16);
  }
  // Counts one event. Never throws: a counting problem must not break a page.
  async function record(req, name, path = '', ref = '') {
    if (req.headers.dnt === '1' || req.headers['sec-gpc'] === '1') return;            // the privacy page promises this
    if (!EVENT_NAMES.includes(name) || !supabase.hasService) return;
    const p = String(path).split('?')[0];
    await supabase.rest('site_events', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: { name, path: p.startsWith('/') ? p.slice(0, 80) : null, ref: String(ref).replace(/[^a-z0-9_.-]/gi, '').slice(0, 40) || null, visitor: visitor(req) },
    }).catch(() => {});
  }

  // Matches one saved request to active fitters, saves a lead per shop, and emails each shop when a verified sending
  // domain is set up (NOTIFY_FROM). Otherwise the leads wait on /stats for the owner to forward by hand.
  async function passToFitters(req, quote) {
    const fr = await supabase.rest('fitters', { query: '?select=*&status=eq.active&limit=1000' });
    if (!fr.ok || !Array.isArray(fr.data) || !fr.data.length) return [];
    const since = new Date(now().getTime() - 30 * 86400000).toISOString();
    const lr = await supabase.rest('fitter_leads', { query: '?select=fitter_id&created_at=gte.' + since + '&limit=10000' });
    const leadCounts = {};
    for (const l of Array.isArray(lr.data) ? lr.data : []) leadCounts[l.fitter_id] = (leadCounts[l.fitter_id] || 0) + 1;
    const picks = matchFitters(quote, fr.data, { leadCounts });
    const names = [];
    for (const { fitter, trades } of picks) {
      const mailed = notifier.shopsConfigured ? await notifier.send(leadEmail(quote, fitter, trades)) : false;
      const r = await supabase.rest('fitter_leads', {
        method: 'POST', headers: { Prefer: 'return=minimal' },
        body: { quote_id: quote.id, fitter_id: fitter.id, trades, sent_via: mailed ? 'email' : null, sent_at: mailed ? now().toISOString() : null },
      });
      if (!r.ok && !mailed) continue;
      names.push(fitter.business_name);
      await record(req, 'lead_matched', '/studio', quote.source || '');
    }
    return names;
  }

  // public shop pages, the shop's own editor and review moderation (lib/site/shops.mjs, docs/SHOP_PAGES.md)
  const shopApi = createShopRoutes({ supabase, limit, owner, needDb, now });
  // "Email me this build" from the studio (lib/site/build-emails.mjs, docs/BUILD_EMAILS.md)
  const buildEmailApi = createBuildEmailRoutes({ supabase, notifier, limit, owner, env, now });
  // the waitlist the promo videos point at (lib/site/waitlist.mjs, docs/WAITLIST.md)
  const waitlistApi = createWaitlistRoutes({ supabase, notifier, limit, owner, env, now });

  async function handle(req, res, u, { json, readBody, signedInCarRequest }) {
    const path = u.pathname, method = req.method;
    const sent = (status, data) => { json(res, status, data); return true; };
    if (await shopApi(req, res, u, { json, readBody })) return true;
    if (path.startsWith('/api/build-emails') && await buildEmailApi(req, res, u, { json, readBody })) return true;
    if (path.startsWith('/api/waitlist') && await waitlistApi(req, res, u, { json, readBody })) return true;

    if (method === 'GET' && path === '/api/site-status') {
      const message = (env.SITE_BANNER || '').trim().slice(0, 300);
      const level = ['info', 'warn', 'bad'].includes(env.SITE_BANNER_LEVEL) ? env.SITE_BANNER_LEVEL : 'info';
      return sent(200, { banner: message ? { message, level } : null });
    }

    if (method === 'POST' && path === '/api/events') {
      const b = await readBody(req, 2000);
      await limit(req, 'events', 120, 60);
      // some events are only true when the server itself has done the thing: from a page they are left out
      if (!SERVER_EVENTS.includes(b.name)) await record(req, b.name, typeof b.path === 'string' ? b.path : '', typeof b.ref === 'string' ? b.ref : '');
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }

    if (method === 'POST' && path === '/api/loi') {
      needDb();
      const b = await readBody(req, 8000);
      // Spam checks. A filled hidden field or a form sent in under three seconds is a script: answer "saved" and keep nothing.
      if (b.website || (Number.isFinite(b.elapsed) && b.elapsed < 3000)) return sent(200, { ok: true });
      const user = await supabase.user(bearer(req));
      const { row, errors } = loiRow(b, user?.id);
      if (Object.keys(errors).length) return sent(422, { error: 'Check the highlighted fields.', fields: errors });
      await limit(req, 'loi-ip', 5, 3600);
      await limit(req, 'loi-email', 2, 86400, hash(row.email));
      const r = await supabase.rest('letters_of_intent', { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Your letter could not be saved. Please try again in a minute.');
      await record(req, 'letter_signed', '/loi', row.source || '');
      return sent(201, { ok: true });
    }
    if (method === 'GET' && path === '/api/loi/export.csv') {
      await owner(req);
      const r = await supabase.rest('letters_of_intent', { query: '?select=*&order=created_at.desc&limit=10000' });
      if (!r.ok) fail(502, 'Could not read the letters.');
      const csv = [LOI_COLUMNS.join(','), ...r.data.map((l) => LOI_COLUMNS.map((c) => csvCell(l[c])).join(','))].join('\r\n') + '\r\n';
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="moddiy-letters-of-intent.csv"', 'Cache-Control': 'no-store' });
      res.end('﻿' + csv);
      return true;
    }
    if (method === 'GET' && path === '/api/loi/stats') {
      await owner(req);
      const r = await supabase.rest('letters_of_intent', { query: '?select=customer_type,source,intent,created_at&limit=10000' });
      if (!r.ok) fail(502, 'Could not read the letters.');
      return sent(200, { total: r.data.length, byRole: tally(r.data, 'customer_type'), bySource: tally(r.data, 'source'), byIntent: tally(r.data, 'intent') });
    }

    if (method === 'POST' && path === '/api/car-requests') {
      const b = await readBody(req, 4000);
      if (b.website) return sent(200, { ok: true });
      // no email: a signed-in request from /scan, saved under the user's account (docs/CAR_REQUESTS.md)
      if (b.email === undefined && signedInCarRequest) { const out = await signedInCarRequest(b); return sent(out.status, out.data); }
      needDb();
      const { row, errors } = carRequest(b);
      if (Object.keys(errors).length) return sent(422, { error: 'Check the highlighted fields.', fields: errors });
      await limit(req, 'car-ip', 8, 3600);
      // one request per person per car, so one email cannot push a car up the list
      const r = await supabase.rest('car_requests', { method: 'POST', body: row, query: '?on_conflict=car_key,email', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } });
      if (!r.ok) fail(502, 'Your request could not be saved. Please try again in a minute.');
      await record(req, 'car_requested', '/request-car');
      return sent(201, { ok: true });
    }
    if (method === 'GET' && path === '/api/car-requests/top') {
      if (!supabase.configured) return sent(200, { cars: [], total: 0, available: false });
      const r = await supabase.rpc('top_car_requests', { p_limit: 50 }, { key: env.SUPABASE_ANON_KEY });
      if (!r.ok || !Array.isArray(r.data)) return sent(200, { cars: [], total: 0, available: false });
      const cars = topCars(r.data);
      return sent(200, { cars, total: cars.reduce((n, c) => n + c.count, 0), available: true });
    }

    // "Get fitting quotes" (docs/QUOTES.md). Saved in Supabase and emailed to the owner; either one is enough, so a
    // request is not lost if the table is missing or email is not set up. There are no partner garages yet: the owner
    // finds local garages by hand and replies.
    if (method === 'POST' && path === '/api/quotes') {
      const b = await readBody(req, 8000);
      if (b.website || (Number.isFinite(b.elapsed) && b.elapsed < 3000)) return sent(200, { ok: true });
      if (!supabase.configured && !notifier.configured) fail(503, 'Requests are not switched on yet. Email us instead.');
      const user = await supabase.user(bearer(req));
      const { row, errors } = quoteRequest(b, user?.id);
      if (Object.keys(errors).length) return sent(422, { error: 'Check the highlighted fields.', fields: errors });
      await limit(req, 'quote-ip', 5, 3600);
      await limit(req, 'quote-email', 3, 86400, hash(row.email));
      const ins = supabase.configured ? await supabase.rest('quote_requests', { method: 'POST', body: row, headers: { Prefer: 'return=representation' } }) : { ok: false };
      const saved = ins.ok;
      const id = Array.isArray(ins.data) ? ins.data[0]?.id : ins.data?.id;
      const repairs = String(row.source || '').startsWith('repairs');
      // pass the build to up to three local mod fitters (docs/FITTERS.md); never lets a problem here fail the request
      const shops = saved && id && row.share_ok && !repairs ? await passToFitters(req, { ...row, id }).catch(() => []) : [];
      const mailed = await notifier.send(quoteEmail(row, req.headers.host ? 'https://' + req.headers.host : '', shops));
      if (!saved && !mailed) fail(502, 'Your request could not be sent. Please try again in a minute.');
      await record(req, 'quote_requested', repairs ? '/repairs' : '/studio', row.source || '');
      return sent(201, { ok: true, matched: shops.length });
    }
    if (method === 'GET' && path === '/api/quotes') {
      await owner(req);
      const r = await supabase.rest('quote_requests', { query: '?select=*&order=created_at.desc&limit=500' });
      if (!r.ok) fail(502, 'Could not read the quote requests. Has supabase/schema.sql been run?');
      return sent(200, { quotes: r.data, statuses: QUOTE_STATUSES });
    }
    const quoteId = path.match(/^\/api\/quotes\/([0-9a-f-]{36})$/i)?.[1];
    if (method === 'PATCH' && quoteId) {
      await owner(req);
      const b = await readBody(req, 2000);
      const patch = {};
      if (b.status !== undefined) { if (!QUOTE_STATUSES.includes(b.status)) fail(400, 'Unknown status.'); patch.status = b.status; }
      if (b.owner_note !== undefined) patch.owner_note = typeof b.owner_note === 'string' ? b.owner_note.trim().slice(0, 1000) || null : null;
      if (!Object.keys(patch).length) fail(400, 'Nothing to change.');
      const r = await supabase.rest('quote_requests', { method: 'PATCH', query: '?id=eq.' + quoteId, body: patch, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Could not update the request.');
      return sent(200, { ok: true });
    }

    // Mod fitters (docs/FITTERS.md): shops sign up on /fitters, the owner checks and switches them on at /stats.
    if (method === 'POST' && path === '/api/fitters') {
      needDb();
      const b = await readBody(req, 6000);
      if (b.website || (Number.isFinite(b.elapsed) && b.elapsed < 3000)) return sent(200, { ok: true });
      const { row, errors } = fitterRow(b);
      if (Object.keys(errors).length) return sent(422, { error: 'Check the highlighted fields.', fields: errors });
      await limit(req, 'fitter-ip', 5, 3600);
      await limit(req, 'fitter-email', 2, 86400, hash(row.email));
      // the shop's public page address (/shops/<slug>), shown once the owner switches the shop on
      const r = await supabase.rest('fitters', { method: 'POST', body: { ...row, slug: slugFor(row.business_name) }, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Your sign-up could not be saved. Please try again in a minute.');
      await notifier.send(fitterEmail(row, req.headers.host ? 'https://' + req.headers.host : ''));
      await record(req, 'fitter_signed_up', '/fitters', text(b.source));
      return sent(201, { ok: true });
    }
    if (method === 'GET' && path === '/api/fitters') {
      await owner(req);
      const [f, l] = await Promise.all([
        supabase.rest('fitters', { query: '?select=*&order=created_at.desc&limit=1000' }),
        supabase.rest('fitter_leads', { query: '?select=*&order=created_at.desc&limit=5000' }),
      ]);
      if (!f.ok || !l.ok) fail(502, 'Could not read the fitters. Has supabase/schema.sql been run?');
      return sent(200, { fitters: f.data, leads: l.data, statuses: FITTER_STATUSES, trades: Object.fromEntries(Object.entries(TRADES).map(([k, v]) => [k, v.label])), emailsOn: Boolean(notifier.shopsConfigured) });
    }
    const fitterId = path.match(/^\/api\/fitters\/([0-9a-f-]{36})$/i)?.[1];
    if (method === 'PATCH' && fitterId) {
      await owner(req);
      const b = await readBody(req, 2000);
      const patch = {};
      if (b.status !== undefined) { if (!FITTER_STATUSES.includes(b.status)) fail(400, 'Unknown status.'); patch.status = b.status; }
      if (b.owner_note !== undefined) patch.owner_note = typeof b.owner_note === 'string' ? b.owner_note.trim().slice(0, 1000) || null : null;
      if (!Object.keys(patch).length) fail(400, 'Nothing to change.');
      const r = await supabase.rest('fitters', { method: 'PATCH', query: '?id=eq.' + fitterId, body: patch, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Could not update the fitter.');
      return sent(200, { ok: true });
    }
    // the owner marks a lead as forwarded by hand, or as billed (billing itself happens outside the site)
    const leadId = path.match(/^\/api\/fitter-leads\/([0-9a-f-]{36})$/i)?.[1];
    if (method === 'PATCH' && leadId) {
      await owner(req);
      const b = await readBody(req, 1000);
      const patch = {};
      const at = now().toISOString();
      if (typeof b.sent === 'boolean') Object.assign(patch, b.sent ? { sent_via: 'manual', sent_at: at } : { sent_via: null, sent_at: null });
      if (typeof b.billed === 'boolean') patch.billed_at = b.billed ? at : null;
      if (!Object.keys(patch).length) fail(400, 'Nothing to change.');
      const r = await supabase.rest('fitter_leads', { method: 'PATCH', query: '?id=eq.' + leadId, body: patch, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Could not update the lead.');
      return sent(200, { ok: true });
    }

    if (method === 'POST' && path === '/api/data-requests') {
      needDb();
      const b = await readBody(req, 4000);
      if (b.website) return sent(200, { ok: true });
      const { row, errors } = dataRequest(b);
      if (Object.keys(errors).length) return sent(422, { error: 'Check the highlighted fields.', fields: errors });
      await limit(req, 'data-ip', 5, 3600);
      const r = await supabase.rest('data_requests', { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'Your request could not be saved. Please try again in a minute.');
      await Promise.resolve(notifier.send({ subject: 'Data request: ' + row.kind, text: 'Email: ' + row.email + '\nWants: ' + row.kind + '\n' + (row.details || ''), replyTo: row.email })).catch(() => {});
      return sent(201, { ok: true });
    }

    // A signed-in user deleting their own account and the data tied to it.
    if (method === 'POST' && path === '/api/account/delete') {
      needDb();
      if (!supabase.hasService) fail(503, 'Account deletion is not switched on yet. Use the request form on the privacy page.');
      const user = await supabase.user(bearer(req));
      if (!user) fail(401, 'Log in again, then retry.');
      const b = await readBody(req, 1000);
      if (b.confirm !== 'DELETE') fail(400, 'Type DELETE to confirm.');
      await limit(req, 'delete', 5, 3600);
      // ilike finds the address whatever its capitals. In it _ % and * stand for other letters, so they are marked as themselves
      const email = encodeURIComponent(String(user.email || '').toLowerCase().replace(/[\\%_*]/g, '\\$&'));
      const id = encodeURIComponent(user.id);
      const steps = [
        supabase.rest('scans', { method: 'DELETE', query: '?user_id=eq.' + id }),
        supabase.rest('letters_of_intent', { method: 'DELETE', query: '?user_id=eq.' + id }),
        // a database made before quote requests existed has no such table: nothing to delete there
        supabase.rest('quote_requests', { method: 'DELETE', query: '?user_id=eq.' + id }).then((r) => (r.status === 404 ? { ok: true } : r)),
        supabase.rest('fitter_reviews', { method: 'DELETE', query: '?user_id=eq.' + id }).then((r) => (r.status === 404 ? { ok: true } : r)),
      ];
      if (email) steps.push(
        supabase.rest('letters_of_intent', { method: 'DELETE', query: '?email=ilike.' + email }),
        supabase.rest('car_requests', { method: 'DELETE', query: '?email=ilike.' + email }),
        supabase.rest('quote_requests', { method: 'DELETE', query: '?email=ilike.' + email }).then((r) => (r.status === 404 ? { ok: true } : r)),
        supabase.rest('fitters', { method: 'DELETE', query: '?email=ilike.' + email }).then((r) => (r.status === 404 ? { ok: true } : r)),
        supabase.rest('build_emails', { method: 'DELETE', query: '?email=ilike.' + email }).then((r) => (r.status === 404 ? { ok: true } : r)),
      );
      const done = await Promise.all(steps);
      if (done.some((r) => !r.ok)) fail(502, 'Some of your data could not be deleted. Nothing else was changed. Try again, or send a request from the privacy page.');
      const gone = await supabase.deleteAuthUser(user.id);
      if (!gone.ok) fail(502, 'Your data was deleted but the login could not be removed. Send a request from the privacy page.');
      return sent(200, { ok: true });
    }

    if (method === 'GET' && path === '/api/stats') {
      await owner(req);
      const days = Math.min(90, Math.max(1, Number(u.searchParams.get('days')) || 30));
      const from = new Date(now().getTime() - days * 86400000).toISOString().slice(0, 10);
      // The MOT report, the quote checker and /repairs share event names (a new name needs a database change), so they are
      // told apart by the page they came from. Counted by the database: a list would stop at its row limit.
      const hits = async (name, ...pages) => (await supabase.rest('site_events', { query: `?select=id&name=eq.${name}&path=in.(${pages.map((p) => encodeURIComponent(p)).join(',')})&day=gte.${from}&limit=1`, headers: { prefer: 'count=exact' } })).total;
      // every row of a list, a thousand at a time (Supabase sends no more than that at once), or null if it cannot be read
      const all = async (table, query) => {
        const out = [];
        for (;;) {
          const r = await supabase.rest(table, { query: `${query}&order=id&limit=1000&offset=${out.length}`, headers: { prefer: 'count=exact' } });
          if (!r.ok || !Array.isArray(r.data)) return null;
          out.push(...r.data);
          if (!r.data.length || out.length >= r.total) return out;
        }
      };
      const stepPaths = Object.keys(STEPS);
      const [ev, scans, letters, cars, quotes, refs, invited, buildEmails, waitlist, steps, shares, joined, stepsInAll, plates, motReports, quotesChecked] = await Promise.all([
        supabase.rpc('site_stats', { p_from: from }),
        supabase.rest('scans', { query: '?select=status,created_at&limit=10000' }),
        supabase.rest('letters_of_intent', { query: '?select=created_at&limit=10000' }),
        supabase.rest('car_requests', { query: '?select=created_at&limit=10000' }),
        supabase.rest('quote_requests', { query: '?select=created_at&limit=10000' }),
        // where visitors came from (?ref=tiktok and so on): a database without site_ref_stats() just shows none
        supabase.rpc('site_ref_stats', { p_from: from }),
        // accounts made from a friend's invite link (lib/referrals.mjs); a database without the table shows 0
        supabase.rest('referrals', { query: '?select=created_at&limit=10000' }),
        supabase.rest('build_emails', { query: '?select=created_at,source&limit=10000' }),
        supabase.rest('build_emails', { query: '?select=id&source=like.waitlist*&limit=1', headers: { prefer: 'count=exact' } }),
        all('site_events', `?select=ref,path,visitor&name=eq.build_started&path=in.(${stepPaths.map((p) => encodeURIComponent(p)).join(',')})&ref=not.is.null&day=gte.${from}`),
        all('site_events', `?select=ref,visitor&name=in.(build_shared,video_shared)&ref=not.is.null&day=gte.${from}`),
        // who joined comes from the waitlist itself, so it is right even for somebody whose browser asks not to be counted
        all('build_emails', `?select=source,email&source=like.waitlist*&created_at=gte.${from}`),
        hits('build_started', ...stepPaths),
        hits('reg_looked_up', '/mot', '/quote-check'), hits('repair_viewed', '/mot'), hits('repair_viewed', '/quote-check'),
      ]);
      const rows = Array.isArray(ev.data) ? ev.data : [];
      const totals = Object.fromEntries(EVENT_NAMES.map((n) => [n, 0]));
      for (const r of rows) if (r.name in totals) totals[r.name] += Number(r.events);
      totals.build_started = Math.max(0, totals.build_started - stepsInAll);   // the steps are not builds
      const s = Array.isArray(scans.data) ? scans.data : [];
      return sent(200, {
        days,
        eventsAvailable: ev.ok,
        // what people from each source went on to do, biggest first. refsAvailable: false when part of it could not be read
        refs: refTable(Array.isArray(refs?.data) ? refs.data : [], { steps, shares, joined }),
        refsAvailable: Boolean(refs?.ok && steps && shares && joined),
        totals,
        tools: { plates, motReports, quotesChecked, repairsViewed: Math.max(0, totals.repair_viewed - motReports - quotesChecked) },
        daily: rows.map((r) => ({ day: r.day, name: r.name, events: Number(r.events), visitors: Number(r.visitors) })),
        // These come from the real tables, so they count even where a page never called modTrack().
        tables: {
          scansStarted: s.length,
          scansFinished: s.filter((x) => ['model_ready', 'sample_shown', 'analysed', 'build_saved'].includes(x.status)).length,
          letters: Array.isArray(letters.data) ? letters.data.length : 0,
          carRequests: Array.isArray(cars.data) ? cars.data.length : 0,
          quoteRequests: Array.isArray(quotes.data) ? quotes.data.length : 0,
          friendsJoined: Array.isArray(invited?.data) ? invited.data.length : 0,
          // one table, two lists: the waitlist's rows are marked by their source
          buildEmails: Array.isArray(buildEmails?.data) ? buildEmails.data.filter((x) => !isWaitlist(x)).length : 0,
          waitlist: waitlist?.ok ? waitlist.total : 0,
        },
      });
    }
    return false;
  }
  return { handle, record, limit, shops: shopApi };
}

// One row per source (?ref=) from site_ref_stats() rows ({ ref, name, events, visitors }): visits, distinct visitors,
// builds started and builds shared, biggest first. Rows with no ref are left out. Personal invite links (?ref=f-<code>)
// are added up as one 'friend invites' row, so /stats does not list every driver's code.
// With { steps, shares, joined } (rows from site_events and the waitlist) each row also has photo, picture, plan, sharers and
// joined. Those count people, not taps: visitor changes every day, so somebody counts once a day however often they do it.
const refName = (r) => (/^f-[a-z0-9]{8}$/.test(r) ? 'friend invites' : r);   // every personal invite link (lib/referrals.mjs) as one row
export function refTable(rows, more = null) {
  const by = new Map(), blank = (ref) => ({ ref, visits: 0, visitors: 0, builds: 0, shared: 0, ...(more ? { photo: 0, picture: 0, plan: 0, sharers: 0, joined: 0 } : {}) });
  const at = (ref) => { const k = refName(String(ref)); if (!by.has(k)) by.set(k, blank(k)); return by.get(k); };
  for (const r of rows) {
    if (!r.ref) continue;
    const row = at(r.ref), n = Number(r.events) || 0;
    if (r.name === 'visit') { row.visits += n; row.visitors += Number(r.visitors) || 0; }
    if (r.name === 'build_started') row.builds += n;
    if (r.name === 'build_shared' || r.name === 'video_shared') row.shared += n;
  }
  if (more) {
    const seen = new Set(), once = (ref, what, who) => { const k = JSON.stringify([refName(String(ref)), what, who]); if (seen.has(k)) return; seen.add(k); at(ref)[what]++; };
    for (const r of more.steps || []) if (r.ref && STEPS[r.path]) { once(r.ref, STEPS[r.path], r.visitor); at(r.ref).builds--; }
    for (const r of more.shares || []) if (r.ref) once(r.ref, 'sharers', r.visitor);
    for (const r of more.joined || []) { const ref = String(r.source || '').slice('waitlist.'.length); if (ref) once(ref, 'joined', r.email); }
    for (const row of by.values()) row.builds = Math.max(0, row.builds);
  }
  return [...by.values()].sort((a, b) => (more ? b.visitors - a.visitors : 0) || b.visits - a.visits || a.ref.localeCompare(b.ref)).slice(0, 30);
}
