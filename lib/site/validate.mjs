// Input checks for the site's forms. They mirror the database constraints in supabase/schema.sql.
import { MODELS } from '../../public/car-models.js';
// no brackets, commas, colons, semicolons or double quotes: those turn one address into several in a mail header
export const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;
export const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const oneOf = (v, list) => (list.includes(v) ? v : null);

export function loiRow(b, userId = null) {
  const errors = {};
  const row = {
    full_name: text(b.full_name, 120), role: text(b.role, 120), organisation: text(b.organisation, 160) || null,
    email: text(b.email, 200).toLowerCase(), phone: text(b.phone, 30) || null,
    customer_type: oneOf(b.customer_type, ['driver', 'garage', 'retailer', 'club', 'other']),
    intent: oneOf(b.intent, ['use', 'pay', 'partner', 'recommend']),
    price_gbp: null, price_period: null,
    notes: typeof b.notes === 'string' ? b.notes.replace(/\r/g, '').trim().slice(0, 1000) || null : null,
    signature: text(b.signature, 120), agreed: b.agreed === true,
    source: text(b.source, 60).replace(/[^a-z0-9_.-]/gi, '') || null,
  };
  if (row.full_name.length < 2) errors.full_name = 'Enter your full name.';
  if (row.role.length < 2) errors.role = 'Enter your role.';
  if (!EMAIL.test(row.email)) errors.email = 'Enter a valid email.';
  if (row.phone && !/^[+()\d\s-]{7,20}$/.test(row.phone)) errors.phone = 'Enter a valid phone number.';
  if (!row.customer_type) errors.customer_type = 'Choose one.';
  if (!row.intent) errors.intent = 'Choose one.';
  if (b.price_gbp !== null && b.price_gbp !== undefined && b.price_gbp !== '') {
    const p = Number(b.price_gbp);
    if (!(p >= 0 && p <= 100000)) errors.price_gbp = 'Enter an amount in pounds.';
    else {
      row.price_gbp = Math.round(p * 100) / 100;
      row.price_period = oneOf(b.price_period, ['month', 'build', 'year', 'once']);
      if (!row.price_period) errors.price_period = 'Choose one.';
    }
  }
  if (row.signature.toLowerCase() !== row.full_name.toLowerCase()) errors.signature = 'Type your full name exactly as above.';
  if (!row.agreed) errors.agreed = 'Tick the box to confirm.';
  if (userId) row.user_id = userId;
  return { row, errors };
}

export function carRequest(b) {
  const errors = {};
  const make = text(b.make, 40), model = text(b.model, 60), email = text(b.email, 200).toLowerCase();
  const year = Number(b.year);
  if (make.length < 2) errors.make = 'Enter the make, for example Volkswagen.';
  if (model.length < 1) errors.model = 'Enter the model, for example Golf GTI.';
  if (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1) errors.year = 'Enter a four-digit year from 1950.';
  if (!EMAIL.test(email)) errors.email = 'Enter a valid email so we can tell you when it is ready.';
  const key = [make, model, year].join('|').toLowerCase();
  return { row: { make, model, year, email, car_key: key }, errors };
}

// The public "Most requested cars" list: anyone can type anything into the form, so only cars we know are shown, by our own
// name for them, with the version after it if it is one of these ("golf gti!!" is shown as Golf GTI). The owner still sees every
// request as it was typed.
const VERSIONS = ['GTI', 'GTD', 'GTE', 'GT', 'R32', 'R', 'ST', 'RS', 'Type R', 'vRS', 'VXR', 'Cupra', 'Abarth', 'Cooper S', 'Cooper', 'JCW', 'SRi', 'M Sport', 'S Line', 'AMG', 'Nismo', 'STI', 'WRX'];
const plain = (v) => ' ' + String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
const MAKES = Object.entries(MODELS).map(([make, models]) => ({ make, key: plain(make), models: [...models].sort((a, b) => b.length - a.length).map((name) => ({ name, key: plain(name) })) }));
const makeName = (m) => (/^(BMW|MG|DS|MINI)$/.test(m) ? m : m.toLowerCase().replace(/(^|[\s-])([a-z])/g, (x) => x.toUpperCase()));
const NICKNAMES = { ' vw ': ' volkswagen ', ' mercedes ': ' mercedes benz ', ' merc ': ' mercedes benz ', ' landrover ': ' land rover ', ' alfa ': ' alfa romeo ' };
export function topCars(rows, max = 10) {
  const seen = new Map();
  for (const c of rows) {
    const key = plain(c.make), m = MAKES.find((x) => x.key === (NICKNAMES[key] || key)), typed = plain(c.model), model = m?.models.find((x) => typed.includes(x.key));
    if (!model) continue;
    const rest = typed.slice(typed.indexOf(model.key) + model.key.length - 1), version = VERSIONS.find((v) => rest.startsWith(plain(v))), name = model.name + (version ? ' ' + version : '');
    const id = m.make + '|' + name + '|' + c.year, one = seen.get(id) || { make: makeName(m.make), model: name, year: c.year, count: 0 };
    one.count += Number(c.requests); seen.set(id, one);
  }
  return [...seen.values()].sort((a, b) => b.count - a.count).slice(0, max);
}

export function dataRequest(b) {
  const errors = {};
  const email = text(b.email, 200).toLowerCase();
  const kind = oneOf(b.kind, ['delete', 'export', 'other']);
  if (!EMAIL.test(email)) errors.email = 'Enter the email address the data was given under.';
  if (!kind) errors.kind = 'Choose what you need.';
  return { row: { email, kind, details: typeof b.details === 'string' ? b.details.trim().slice(0, 1000) || null : null }, errors };
}

export function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s().-]+$/.test(s)) s = "'" + s; // stop spreadsheet formulas in submitted text from running
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// A UK postcode, loosely: outward code, optional space, inward code. Stored upper case with one space.
export const POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?) ?(\d[A-Z]{2})$/;
export const QUOTE_STATUSES = ['new', 'contacted', 'quoted', 'booked', 'closed'];

// "Get fitting quotes" from the studio (docs/QUOTES.md). The mods arrive as [{ key, label }] from the build sheet.
export function quoteRequest(b, userId = null) {
  const errors = {};
  const postcode = text(b.postcode, 10).toUpperCase().replace(/\s+/g, ' ');
  const pc = POSTCODE.exec(postcode.replace(' ', ''));
  const mods = (Array.isArray(b.mods) ? b.mods : []).slice(0, 25)
    .map((m) => ({ key: text(m?.key, 40).toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, ''), label: text(m?.label, 80) }))
    .filter((m) => m.key && m.label);
  const row = {
    name: text(b.name, 120), email: text(b.email, 200).toLowerCase(), phone: text(b.phone, 30) || null,
    postcode: pc ? pc[1] + ' ' + pc[2] : postcode,
    car: text(b.car, 80), mods,
    timing: oneOf(b.timing, ['asap', 'month', 'later']) || 'later',
    notes: typeof b.notes === 'string' ? b.notes.replace(/\r/g, '').trim().slice(0, 1000) || null : null,
    contact_ok: b.contact_ok === true,
    // the driver agreed to their name and contact details going to local fitters (studio form, docs/FITTERS.md)
    share_ok: b.contact_ok === true && b.share_ok === true,
    source: text(b.source, 60).replace(/[^a-z0-9_.-]/gi, '') || null,
  };
  if (row.name.length < 2) errors.name = 'Enter your name.';
  if (!EMAIL.test(row.email)) errors.email = 'Enter a valid email so we can send you the quotes.';
  if (row.phone && !/^[+()\d\s-]{7,20}$/.test(row.phone)) errors.phone = 'Enter a valid phone number, or leave it empty.';
  if (!pc) errors.postcode = 'Enter a UK postcode, for example M1 1AE.';
  if (row.car.length < 2) errors.car = 'Enter your car, for example Ford Fiesta 2017.';
  if (!mods.length) errors.mods = 'Pick at least one mod or repair first.';
  if (!row.contact_ok) errors.contact_ok = 'Tick the box so we can contact you about this.';
  if (userId) row.user_id = userId;
  return { row, errors };
}

// "www.myshop.co.uk" and "facebook.com/myshop" typed without https:// are websites, not Instagram names
export const webLink = (link) => link.replace(/^(?=(?:www\.|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|co\.uk|uk|net|org|shop)(?:\/|$)))/i, 'https://');
