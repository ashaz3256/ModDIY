// The waitlist (docs/WAITLIST.md): /waitlist asks for an email and, if they like, their car. It is where the promo videos
// send people, so it must work the moment it is live. Sign-ups are kept in public.build_emails, which already has what a
// waitlist needs (consent, an unsubscribe token, deletion with the account), with a source of "waitlist" or
// "waitlist.<ref>". No SQL to run. lib/site/build-emails.mjs leaves these rows alone.
import { createHash, randomUUID } from 'node:crypto';
import { WorkshopError } from '../providers.mjs';
import { isWaitlist, siteUrl } from './build-emails.mjs';
import { csvCell, EMAIL, text } from './validate.mjs';

const fail = (status, message) => { throw new WorkshopError(status, message); };
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 24);
const ONLY_WAITLIST = 'source=like.waitlist*';
export const CSV_COLUMNS = ['created_at', 'email', 'car', 'source', 'unsubscribe_link'];

// The row to save, and the fields the visitor must fix.
export function waitlistRow(b) {
  const email = text(b.email, 200).toLowerCase(), ref = text(b.source, 50).toLowerCase().replace(/[^a-z0-9_.-]/g, '');
  return {
    row: { email, car: text(b.car, 80) || null, mods: [], marketing_ok: true, source: ref ? 'waitlist.' + ref : 'waitlist' },
    errors: EMAIL.test(email) ? {} : { email: 'Enter a valid email so we can tell you when it is ready.' },
  };
}

const count = (list) => Object.entries(list.reduce((a, k) => { a[k] = (a[k] || 0) + 1; return a; }, {}))
  .map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

export function createWaitlistRoutes({ supabase, limit, owner, env = process.env }) {
  // Everyone still on the list, one row per email, newest first. Supabase answers with at most 1,000 rows however many are
  // asked for, so this reads page after page until it has them all.
  async function people() {
    const all = [];
    for (;;) {
      const r = await supabase.rest('build_emails', { query: '?select=created_at,email,car,source,token,marketing_ok&' + ONLY_WAITLIST + '&order=created_at.desc,id&limit=1000&offset=' + all.length, headers: { prefer: 'count=exact' } });
      if (!r.ok || !Array.isArray(r.data)) fail(502, 'Could not read the waitlist. Has supabase/schema.sql been run?');
      all.push(...r.data);
      if (!r.data.length || all.length >= r.total) break;
    }
    const seen = new Set();
    return all.filter((x) => isWaitlist(x) && x.marketing_ok && !seen.has(x.email) && seen.add(x.email));
  }

  return async function handle(req, res, u, { json, readBody }) {
    const path = u.pathname, method = req.method;
    const sent = (status, data) => { json(res, status, data); return true; };

    if (method === 'POST' && path === '/api/waitlist') {
      const b = await readBody(req, 2000);
      if (b.website) return sent(200, { ok: true });   // the hidden field: only a script fills it in
      if (!supabase.hasService) fail(503, 'The waitlist is not switched on yet. Email hello@moddiy.co.uk and we will add you.');
      const { row, errors } = waitlistRow(b);
      if (Object.keys(errors).length) return sent(422, { error: 'Check the highlighted field.', fields: errors });
      // Phones on one mobile network share a connection, so the limit per connection is generous.
      await limit(req, 'waitlist-ip', 40, 3600);
      await limit(req, 'waitlist-to', 5, 86400, hash(row.email));
      // Joining twice keeps one row, and joins again someone who had unsubscribed. The answer is the same either way, so
      // the form cannot be used to find out who is on the list. If the check fails, save: twice is better than not at all.
      const had = await supabase.rest('build_emails', { query: '?select=token,source&email=eq.' + encodeURIComponent(row.email) + '&' + ONLY_WAITLIST + '&limit=1' });
      const old = had.ok && Array.isArray(had.data) ? had.data.find((x) => isWaitlist(x) && x.token) : null;
      const r = old
        ? await supabase.rest('build_emails', { method: 'PATCH', query: '?token=eq.' + old.token, body: { marketing_ok: true, unsubscribed_at: null, ...(row.car ? { car: row.car } : {}) }, headers: { Prefer: 'return=minimal' } })
        : await supabase.rest('build_emails', { method: 'POST', body: { ...row, token: randomUUID() }, headers: { Prefer: 'return=minimal' } });
      if (!r.ok) fail(502, 'We could not add you just now. Please try again in a minute.');
      return sent(201, { ok: true });
    }

    // owner only: how many, where they came from and what they drive, and the list for a mailing tool
    if (method === 'GET' && path === '/api/waitlist') {
      await owner(req);
      const list = await people();
      return sent(200, {
        total: list.length,
        bySource: count(list.map((x) => x.source.slice('waitlist.'.length) || '(no ref)')),
        cars: count(list.filter((x) => x.car).map((x) => x.car.toLowerCase())).slice(0, 30),
      });
    }
    if (method === 'GET' && path === '/api/waitlist/export.csv') {
      await owner(req);
      const link = siteUrl(env) + '/api/build-emails/unsubscribe?t=';
      const rows = (await people()).map((x) => CSV_COLUMNS.map((c) => csvCell(c === 'unsubscribe_link' ? link + x.token : x[c])).join(','));
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="moddiy-waitlist.csv"', 'Cache-Control': 'no-store' });
      res.end('\uFEFF' + [CSV_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n');
      return true;
    }
    return false;
  };
}
