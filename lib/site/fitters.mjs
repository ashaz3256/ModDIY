// Specialist mod fitters and the leads ModDIY passes them (docs/FITTERS.md).
// A driver who asks "Get this fitted near me" in the studio is matched to up to MAX_FITTERS approved shops that fit
// those kinds of mod and cover that postcode. Drivers never pay. Nothing is charged in code: the owner counts leads per
// fitter on /stats and bills by hand, if and when that is agreed with the shop.
import { readFileSync } from 'node:fs';
import { EMAIL, POSTCODE, text } from './validate.mjs';

// The trades a shop can sign up for, and which studio categories (data/mods-catalogue.json) each one fits.
export const TRADES = {
  wrap: { label: 'Wraps and paint protection', cats: ['wrap', 'roof', 'trim', 'stripes', 'mirrors'] },
  tint: { label: 'Window tint', cats: ['tint'] },
  wheels: { label: 'Wheels, tyres and calipers', cats: ['wheels', 'calipers'] },
  suspension: { label: 'Suspension and lowering', cats: ['stance'] },
  bodykit: { label: 'Body kits, spoilers and splitters', cats: ['front', 'rear', 'spoiler', 'splitter', 'skirts', 'boot', 'arches', 'grille', 'rack'] },
  lighting: { label: 'Lighting and ambient LEDs', cats: ['lights', 'ambient'] },
  interior: { label: 'Interior trim and upholstery', cats: ['seats', 'stitch', 'dash'] },
  audio: { label: 'Screens, audio and electrics', cats: ['screen'] },
  tuning: { label: 'Tuning, remaps and exhausts', cats: ['exhaust'] },
};
export const TRADE_KEYS = Object.keys(TRADES);
export const FITTER_STATUSES = ['pending', 'active', 'paused'];
// Greater Manchester postcode areas, offered as ticks on the sign-up page.
export const GM_AREAS = ['M', 'SK', 'OL', 'BL', 'WN', 'WA'];
export const MAX_FITTERS = 3;

// option key -> category id, from the same catalogue the studio uses
const CATALOGUE = JSON.parse(readFileSync(new URL('../../data/mods-catalogue.json', import.meta.url), 'utf8'));
const KEY_CAT = new Map(CATALOGUE.categories.flatMap((c) => c.options.map((o) => [o.key, c.id])));
const CAT_IDS = new Set(CATALOGUE.categories.map((c) => c.id));
const CAT_TRADE = new Map(Object.entries(TRADES).flatMap(([t, v]) => v.cats.map((c) => [c, t])));

// The trade a studio mod needs. Studio keys are option keys ("wrap_red", "lowered") or "<category>_custom" for a
// custom colour. Repairs ("repair_*") and anything unknown need no mod fitter: null.
export function tradeFor(key) {
  const k = String(key || '');
  const cat = KEY_CAT.get(k) || (k.endsWith('_custom') && CAT_IDS.has(k.slice(0, -7)) ? k.slice(0, -7) : null);
  return cat ? CAT_TRADE.get(cat) || null : null;
}
export const tradesFor = (mods) => [...new Set((mods || []).map((m) => tradeFor(m.key)).filter(Boolean))];

// "M14 5RT" -> { area: 'M', district: 'M14' }
export function outward(postcode) {
  const m = POSTCODE.exec(String(postcode || '').toUpperCase().replace(/\s+/g, ''));
  if (!m) return null;
  return { area: m[1].match(/^[A-Z]+/)[0], district: m[1] };
}
// Areas a shop covers: postcode areas ("M", "SK") or districts ("M14", "SK8"). Anything else is dropped.
const AREA = /^[A-Z]{1,2}(\d[A-Z\d]?)?$/;
export function cleanAreas(list) {
  const raw = Array.isArray(list) ? list : String(list || '').split(/[\s,;]+/);
  return [...new Set(raw.map((a) => text(a, 6).toUpperCase().replace(/\s+/g, '')).filter((a) => AREA.test(a)))].slice(0, 40);
}

// Sign-up form -> row for public.fitters. Mirrors the checks in supabase/schema.sql.
export function fitterRow(b) {
  const errors = {};
  const postcode = text(b.postcode, 10).toUpperCase().replace(/\s+/g, ' ');
  const pc = POSTCODE.exec(postcode.replace(' ', ''));
  const link = text(b.link, 200);
  const row = {
    business_name: text(b.business_name, 120), contact_name: text(b.contact_name, 120),
    email: text(b.email, 200).toLowerCase(), phone: text(b.phone, 30) || null,
    link: link || null,
    postcode: pc ? pc[1] + ' ' + pc[2] : postcode,
    areas: cleanAreas(b.areas),
    trades: [...new Set((Array.isArray(b.trades) ? b.trades : []).filter((t) => TRADE_KEYS.includes(t)))],
    notes: typeof b.notes === 'string' ? b.notes.replace(/\r/g, '').trim().slice(0, 1000) || null : null,
    agreed: b.agreed === true,
  };
  if (row.business_name.length < 2) errors.business_name = 'Enter the name of your shop.';
  if (row.contact_name.length < 2) errors.contact_name = 'Enter your name.';
  if (!EMAIL.test(row.email)) errors.email = 'Enter the email leads should go to.';
  if (row.phone && !/^[+()\d\s-]{7,20}$/.test(row.phone)) errors.phone = 'Enter a valid phone number, or leave it empty.';
  if (row.link && !/^(https?:\/\/\S+\.\S+|@?[A-Za-z0-9_.]{2,30})$/.test(row.link)) errors.link = 'Enter your website (https://…) or Instagram handle (@yourshop).';
  if (!pc) errors.postcode = 'Enter your shop postcode, for example M12 4AB.';
  if (!row.trades.length) errors.trades = 'Tick at least one thing you fit.';
  if (!row.agreed) errors.agreed = 'Tick the box to confirm.';
  // a shop always covers its own postcode area
  if (pc) { const own = outward(row.postcode).area; if (!row.areas.includes(own)) row.areas.unshift(own); }
  return { row, errors };
}

// Pick the shops for one request: active, covering the postcode, fitting at least one of the build's trades.
// Best first: most trades covered, then a district match over a whole-area match, then the shop with fewer leads so
// far (so leads spread out), then the oldest sign-up.
export function matchFitters(quote, fitters, { leadCounts = {}, max = MAX_FITTERS } = {}) {
  const need = tradesFor(quote.mods);
  const where = outward(quote.postcode);
  if (!need.length || !where) return [];
  return fitters
    .filter((f) => f.status === 'active')
    .map((f) => {
      const areas = f.areas || [];
      const place = areas.includes(where.district) ? 2 : areas.includes(where.area) ? 1 : 0;
      const trades = need.filter((t) => (f.trades || []).includes(t));
      return { f, place, trades };
    })
    .filter((x) => x.place && x.trades.length)
    .sort((a, b) => b.trades.length - a.trades.length || b.place - a.place
      || (leadCounts[a.f.id] || 0) - (leadCounts[b.f.id] || 0) || String(a.f.created_at).localeCompare(String(b.f.created_at)))
    .slice(0, max)
    .map(({ f, trades }) => ({ fitter: f, trades }));
}

// The email to a shop for one lead: what the driver wants, and how to reach them. No prices, nothing promised.
export function leadEmail(quote, fitter, trades) {
  const lines = [
    'Hi ' + fitter.contact_name.split(' ')[0] + ',',
    '',
    'A driver near you designed this build on ModDIY and asked to get it fitted. You are one of up to ' + MAX_FITTERS + ' local shops we have passed it to.',
    '',
    'Car: ' + quote.car,
    'Area: ' + quote.postcode,
    'When: ' + ({ asap: 'As soon as possible', month: 'Within a month', later: 'Just looking into it' }[quote.timing] || quote.timing),
    '',
    'What they want fitted:',
    ...quote.mods.filter((m) => trades.includes(tradeFor(m.key))).map((m) => '- ' + m.label),
    ...(quote.notes ? ['', 'Their note:', quote.notes] : []),
    '',
    'Name: ' + quote.name,
    'Email: ' + quote.email,
    'Phone: ' + (quote.phone || '(not given)'),
    '',
    'Please contact them directly. Reply to this email to reach them.',
    '',
    'You get these because ' + fitter.business_name + ' is listed on ModDIY. To pause leads or change what you fit, reply to ModDIY at the address you signed up with.',
  ];
  return { to: [fitter.email], subject: 'ModDIY lead: ' + quote.car + ', ' + outward(quote.postcode).district, text: lines.join('\n'), replyTo: quote.email };
}

// The owner's alert for a new shop sign-up, so it can be checked and switched on.
export function fitterEmail(row, origin = '') {
  return {
    subject: 'New fitter sign-up: ' + row.business_name,
    text: [
      'New fitter sign-up (pending until you switch it on at /stats)',
      '',
      'Shop: ' + row.business_name, 'Contact: ' + row.contact_name, 'Email: ' + row.email, 'Phone: ' + (row.phone || '(none)'),
      'Website or Instagram: ' + (row.link || '(none)'), 'Postcode: ' + row.postcode, 'Areas: ' + row.areas.join(', '),
      'Fits: ' + row.trades.map((t) => TRADES[t].label).join('; '),
      ...(row.notes ? ['', 'Notes:', row.notes] : []),
      '', 'Check and switch on: ' + (origin || 'https://moddiy.co.uk') + '/stats',
    ].join('\n'),
    replyTo: row.email,
  };
}
