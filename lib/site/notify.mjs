// Emails the owner when something needs them (a fitting quote request). Optional: with RESEND_API_KEY unset it does
// nothing and returns false, and the request is still saved in Supabase and shown on /stats.
// Resend's test sender (onboarding@resend.dev) only delivers to the email the Resend account was made with, which is
// enough for owner alerts; set NOTIFY_FROM to a verified address on your own domain to send from that instead.
export function createNotifier(env = process.env, fetchImpl = globalThis.fetch) {
  const key = env.RESEND_API_KEY || '';
  const to = (env.OWNER_EMAILS || '').split(/[\s,;]+/).filter(Boolean);
  const from = env.NOTIFY_FROM || 'ModDIY <onboarding@resend.dev>';
  return {
    configured: Boolean(key && to.length),
    // Emails to fitters need a verified sending domain: Resend's test sender only delivers to the account's own email.
    shopsConfigured: Boolean(key && env.NOTIFY_FROM),
    // `to` is for fitter leads; without it the email goes to the owner (OWNER_EMAILS).
    async send({ subject, text, replyTo, to: toWho }) {
      const rcpt = toWho || to;
      if (!key || !rcpt.length) return false;
      try {
        const r = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
          body: JSON.stringify({ from, to: rcpt, subject: String(subject).slice(0, 180), text, ...(replyTo ? { reply_to: replyTo } : {}) }),
          signal: AbortSignal.timeout(8000),
        });
        return r.ok;
      } catch {
        return false;
      }
    },
  };
}

// The owner's email for one quote request: everything needed to ring round garages, nothing else.
export function quoteEmail(row, origin = '', shops = []) {
  const lines = [
    'New "Get this fitted" request',
    '',
    'Car: ' + row.car,
    'Postcode: ' + row.postcode,
    'When: ' + ({ asap: 'As soon as possible', month: 'Within a month', later: 'Just getting prices' }[row.timing] || row.timing),
    '',
    'Mods:',
    ...row.mods.map((m) => '- ' + m.label),
    '',
    'Name: ' + row.name,
    'Email: ' + row.email,
    'Phone: ' + (row.phone || '(none)'),
    ...(row.notes ? ['', 'Notes:', row.notes] : []),
    '',
    shops.length ? 'Passed to: ' + shops.join(', ') : 'No fitter matched: find one by hand.',
    '',
    'All requests: ' + (origin || 'https://moddiy.vercel.app') + '/stats',
  ];
  return { subject: 'Fitting request: ' + row.car + ', ' + row.postcode + ' (' + row.mods.length + (row.mods.length === 1 ? ' mod)' : ' mods)'), text: lines.join('\n'), replyTo: row.email };
}
