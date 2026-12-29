// "Email me this build" (docs/BUILD_EMAILS.md): a visitor types their email in the studio and gets their build and its
// parts list, with links that open the build again and search for the parts. Every email is kept in Supabase
// (public.build_emails), so it is not lost when sending is not set up yet: the owner can send the waiting ones later
// from /stats ("Send waiting build emails") and export the list as CSV.
//
// Rules, checked here on the server:
// - everything in the email is written here from the build's share link: the mods are looked up in our own menu
//   (data/mods-catalogue.json) and the links are made again on our own site address (SITE_URL). The only words a visitor
//   can put in it are the car's name, cut short and with no links
// - sending to visitors needs a verified sending domain (RESEND_API_KEY + NOTIFY_FROM): Resend's test sender only
//   delivers to the account owner. Without it the row is saved and the visitor is told it will arrive shortly
// - "send me updates" is a separate, unticked box (marketing_ok). Every email has a one-click unsubscribe link
// - rate limited per connection, per email address and for the whole site; spam traps as on the other forms
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildUrl } from '../../public/build-selection.js';
import { readShare, shareParams } from '../../public/share.js';
import { WorkshopError } from '../providers.mjs';
import { csvCell, EMAIL, text } from './validate.mjs';

const fail = (status, message) => { throw new WorkshopError(status, message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 24);
const MAX_COST = 10000000;
const SHARE_KEYS = ['shared', 'car', 'generic', 'demo', 'paint', 'mods', 'custom', 'cost'];
const MENU = JSON.parse(readFileSync(new URL('../../data/mods-catalogue.json', import.meta.url), 'utf8')).categories;
const CATS = MENU.map((c) => ({ id: c.id, any: c.any, opts: c.options.map((o) => [o.key]) }));
export const CSV_COLUMNS = ['created_at', 'email', 'car', 'mods', 'cost_pence', 'marketing_ok', 'unsubscribed_at', 'emailed_at', 'source'];

// The waitlist (lib/site/waitlist.mjs) shares this table. Its rows have a source of "waitlist" or "waitlist.<ref>" and no
// build in them, so they must never be listed or sent as builds.
export const isWaitlist = (row) => /^waitlist(\.|$)/.test(row?.source || '');
const NOT_WAITLIST = 'or=(source.is.null,source.not.like.waitlist*)';

export const siteUrl = (env = process.env) => String(env.SITE_URL || 'https://moddiy.co.uk').replace(/\/+$/, '');

// Keeps only the query keys a /b share link or a /build parts search uses, each cut to a sane length.
export function cleanQuery(v, keys, max = 1500) {
  if (typeof v !== 'string' || v.length > max * 2) return '';
  let q;
  try { q = new URLSearchParams(v.replace(/^[^?]*\?/, '')); } catch { return ''; }
  const out = new URLSearchParams();
  for (const k of keys) {
    const val = q.get(k);
    if (val !== null && val !== '') out.set(k, val.replace(/[\u0000-\u001f<>]/g, '').slice(0, 600));
  }
  const s = out.toString();
  return s.length <= max ? s : '';
}

// The car's name as it may appear in an email: short, and nothing that a mail app would turn into a link.
export const plainCar = (v) => { const s = text(v, 80).replace(/[<>]/g, ''); return /:\/\/|www\.|@|[a-z]\.[a-z]/i.test(s) ? '' : s.slice(0, 40).trim(); };

// A build from its share link: { car, mods: ['Wheels: Bronze'], share, parts }, or null when the link is not one of ours.
// Written for rows saved earlier too, so sending never depends on what was stored as words.
export function readBuild(query) {
  const s = readShare(new URLSearchParams(cleanQuery(query, SHARE_KEYS)), CATS);
  if (!s) return null;
  const car = plainCar(s.car), mods = [], parts = [];
  for (const c of MENU) {
    const key = s.picks[c.id]; if (!key) continue;
    const o = key === 'custom' ? { label: 'own colour' } : c.options.find((x) => x.key === key);
    mods.push(c.label + ': ' + o.label); parts.push({ mod: o.finderPhrase || (o.label + ' ' + c.label).toLowerCase() });
  }
  return mods.length ? { car, mods, share: shareParams({ ...s, car }).toString(), parts: buildUrl(car, parts).replace(/^[^?]*\?/, '') } : null;
}
const addressKey = (email) => hash(email.replace(/\+[^@]*(?=@)/, ''));   // me+1@ and me+2@ are the same person

// The row to save, and the fields the visitor must fix.
export function buildEmailRow(b) {
  const errors = {};
  const build = readBuild(b.share);
  const cost = Number(b.costPence);
  const row = {
    email: text(b.email, 200).toLowerCase(),
    car: plainCar(b.car) || build?.car || null,
    mods: build?.mods || [],
    share_query: build?.share || null,
    parts_query: build?.parts || null,
    cost_pence: Number.isSafeInteger(cost) && cost > 0 && cost <= MAX_COST ? cost : null,
    marketing_ok: b.marketing_ok === true,
    source: text(b.source, 60).replace(/[^a-z0-9_.-]/gi, '') || null,
  };
  if (!EMAIL.test(row.email)) errors.email = 'Enter a valid email so we can send you your build.';
  if (!build) errors.mods = 'Pick at least one mod first.';
  if (isWaitlist(row)) row.source = null;   // that name belongs to the waitlist
  return { row, errors };
}

const poundsOf = (p) => '£' + Math.ceil(p / 100).toLocaleString('en-GB');

// The email the visitor gets: plain text (reads fine everywhere, nothing to break) with their build, the parts list and
// the links back. Null when the row has no build we can read.
export function buildEmail(row, site) {
  const build = readBuild(row.share_query);
  if (!build) return null;
  const lines = [
    'Your ' + (plainCar(row.car) || build.car || 'car') + ' build on ModDIY',
    '',
    'Mods:',
    ...build.mods.map((m) => '- ' + m),
    '',
    ...(row.cost_pence ? ['Cheapest total we found: ' + poundsOf(row.cost_pence) + ' (prices change, so check before you buy)', ''] : []),
    'Open your build in 3D (no account needed):',
    site + '/b?' + build.share,
    '',
    'Parts list with prices and fitting guides for every mod:', site + '/build?' + build.parts, '',
    'Not sure about fitting it yourself? "Get this fitted near me" in the studio passes your build to local specialist shops.',
    '',
    '-- ',
    'You asked for this email on ' + site.replace(/^https?:\/\//, '') + '.',
    ...(row.marketing_ok ? ['You also asked for occasional updates about mods and price drops. Stop them any time: ' + site + '/api/build-emails/unsubscribe?t=' + row.token] : []),
  ];
  return { to: [row.email], subject: 'Your build and parts list', text: lines.join('\n') };
}

export function createBuildEmailRoutes({ supabase, notifier, limit, owner, env = process.env, now = () => new Date() }) {
  const canSend = () => Boolean(notifier.shopsConfigured);
  async function deliver(row) {
    const mail = canSend() && buildEmail(row, siteUrl(env));
    if (!mail) return false;
    const ok = await notifier.send(mail);
    if (ok && row.token && supabase.hasService) {
      await supabase.rest('build_emails', { method: 'PATCH', query: '?token=eq.' + row.token, body: { emailed_at: now().toISOString() }, headers: { Prefer: 'return=minimal' } }).catch(() => {});
    }
    return ok;
  }

  return async function handle(req, res, u, { json, readBody }) {
    const path = u.pathname, method = req.method;
    const sent = (status, data) => { json(res, status, data); return true; };

    if (method === 'POST' && path === '/api/build-emails') {
      const b = await readBody(req, 12000);
      if (b.website || (Number.isFinite(b.elapsed) && b.elapsed < 1500)) return sent(200, { ok: true, emailed: false });
      if (!supabase.hasService && !canSend()) fail(503, 'Emailing builds is not switched on yet. Use "Share my build" to copy the link instead.');
      const { row, errors } = buildEmailRow(b);
      if (Object.keys(errors).length) return sent(422, { error: 'Check the highlighted fields.', fields: errors });
      await limit(req, 'build-email-ip', 6, 3600);
      await limit(req, 'build-email-to', 4, 86400, addressKey(row.email));
      await limit(req, 'build-email-site', 200, 86400, 'all');
      row.token = randomUUID();
      const ins = supabase.hasService ? await supabase.rest('build_emails', { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } }) : { ok: false };
      const emailed = await deliver(row);
      if (!ins.ok && !emailed) fail(502, 'Your build could not be saved. Please try again in a minute.');
      return sent(201, { ok: true, emailed });
    }

    // the one-click link at the bottom of an email: that address's rows go, so there is nothing left to send updates to
    if (method === 'GET' && path === '/api/build-emails/unsubscribe') {
      const t = u.searchParams.get('t') || '';
      let done = false;
      if (UUID.test(t) && supabase.hasService) {
        const r = await supabase.rest('build_emails', { query: '?select=email&token=eq.' + t + '&limit=1' });
        const email = Array.isArray(r.data) ? r.data[0]?.email : null;
        if (email) {
          const p = await supabase.rest('build_emails', { method: 'DELETE', query: '?email=eq.' + encodeURIComponent(email) });
          done = p.ok;
        }
      }
      const msg = done ? 'You will not get any more update emails from ModDIY, and we have deleted your address from that list.' : 'That link did not work. Email us from the privacy page and we will take you off the list.';
      res.writeHead(done ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ModDIY emails</title><body style="font-family:system-ui,sans-serif;max-width:520px;margin:60px auto;padding:0 20px"><h1>${done ? 'Unsubscribed' : 'Not found'}</h1><p>${msg}</p><p><a href="/">Back to ModDIY</a></p></body>`);
      return true;
    }

    // owner only: the list (also as CSV for a mailing tool), and sending the ones that waited for email to be set up
    if (method === 'GET' && (path === '/api/build-emails' || path === '/api/build-emails/export.csv')) {
      await owner(req);
      const r = await supabase.rest('build_emails', { query: '?select=' + CSV_COLUMNS.join(',') + '&' + NOT_WAITLIST + '&order=created_at.desc&limit=10000' });
      if (!r.ok) fail(502, 'Could not read the build emails. Has supabase/schema.sql been run?');
      r.data = r.data.filter((x) => !isWaitlist(x));
      if (path.endsWith('.csv')) {
        const rows = r.data.map((x) => CSV_COLUMNS.map((c) => csvCell(c === 'mods' ? (x.mods || []).join('; ') : x[c])).join(','));
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="moddiy-build-emails.csv"', 'Cache-Control': 'no-store' });
        res.end('﻿' + [CSV_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n');
        return true;
      }
      const list = r.data.map((x) => Object.fromEntries(CSV_COLUMNS.map((c) => [c, x[c] ?? null])));
      return sent(200, {
        total: list.length,
        waiting: list.filter((x) => !x.emailed_at).length,
        updatesOk: list.filter((x) => x.marketing_ok).length,
        sendingOn: canSend(),
        emails: list.slice(0, 200),
      });
    }
    if (method === 'POST' && path === '/api/build-emails/send-waiting') {
      await owner(req);
      if (!canSend()) fail(503, 'Sending is not set up: add RESEND_API_KEY and NOTIFY_FROM (a verified domain) in Vercel first.');
      const r = await supabase.rest('build_emails', { query: '?select=*&emailed_at=is.null&' + NOT_WAITLIST + '&order=created_at.asc&limit=50' });
      if (!r.ok) fail(502, 'Could not read the build emails.');
      r.data = r.data.filter((x) => !isWaitlist(x));
      let sentCount = 0;
      for (const row of r.data.filter((x) => !x.emailed_at)) if (await deliver(row)) sentCount++;
      return sent(200, { ok: true, sent: sentCount, of: r.data.length });
    }
    return false;
  };
}
