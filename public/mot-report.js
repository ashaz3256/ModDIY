// The numbers behind the MOT report at /mot and the car pages (lib/mot-pages.mjs). Pure functions, no DOM.
// Every figure is a share of real tests in mot-stats.json. Nothing here predicts one car's result: the words say "cars like
// yours", never "your car will".
import { AGE_BANDS, MILE_BANDS, STAT_LABELS, makeKey, statsFor } from './mot-stats.js';
import { EASY } from './mot-checks.js';

export const inHundred = (p) => (p >= 0.95 ? `${Math.round(p)} in 100` : 'Fewer than 1 in 100');
export const titleCase = (s) => (s === 'KIA' ? 'Kia' : s.length <= 3 ? s : s.toLowerCase().replace(/(^|[\s-])[a-z]/g, (c) => c.toUpperCase()));
export const ageLabel = (band) => AGE_BANDS.find((b) => b.id === band).label;
const EASY_KEYS = new Set(EASY.flatMap((e) => e.covers));

// The day the figures are for: the next test, because that is the one people want to pass. registered: 'YYYY-MM' or null.
// A car with no MOT yet has its first at three years old (four in Northern Ireland).
export function nextTest({ registered = null, expiry = null } = {}, today = new Date()) {
  const due = expiry ? new Date(expiry + 'T12:00:00') : null;
  if (due && due > today) return due;
  if (!due && registered) { const [y, m] = registered.split('-').map(Number), first = new Date(y + 3, m - 1, 15); if (first > today) return first; }
  return today;
}

// One car's report, or null when there are no figures for its age:
// { of, band, n, fail, miles, average, dots: { easy, garage, pass }, easy: [{ ...EASY, share }], garage: [{ key, label, share }] }
export function reportFor(data, { make, model = '', since, miles = null }, day = new Date()) {
  const s = statsFor(data, make, model, since, day, miles); if (!s) return null;
  const all = data.ages[s.band], fail = Math.round(s.fail), easy = Math.min(fail, Math.round(s.easy[0]));
  return {
    of: s.of, band: s.band, n: s.n, fail: s.fail, miles: s.miles || null, ageFail: s.ageFail ?? s.fail,
    average: all.fail,
    dots: { easy, garage: fail - easy, pass: 100 - fail },
    // the likeliest first, but only by a clear difference: the last four are all under 1 in 100
    easy: EASY.map((e, i) => ({ ...e, share: s.easy[i + 1] })).sort((a, b) => b.share - a.share),
    garage: s.top.filter(([k]) => !EASY_KEYS.has(k)).slice(0, 5).map(([key, share]) => ({ key, label: STAT_LABELS[key], share })),
  };
}
// 100 cars as 100 dots: failed on something you can check at home, failed on something else, passed
export const dotsHtml = ({ easy, garage, pass }, label) => `<div class="dots" role="img" aria-label="${label}">${'<i class="e"></i>'.repeat(easy)}${'<i class="g"></i>'.repeat(garage)}${'<i></i>'.repeat(pass)}</div>`;
export const milesLabel = (id) => MILE_BANDS.find((b) => b.id === id)?.label || '';

// ---------- comparing models: the ranking (/mot/ranking) and each car's page ----------
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const makeSlug = (make) => slug(make);
export const carSlug = (make, model) => slug(make + ' ' + model);
// "Mazda Mazda3" and "Mini Hatch" read better as people say them
export const carName = (make, model) => { const m = titleCase(make); return model.toLowerCase().startsWith(m.toLowerCase()) ? model : `${m} ${model}`; };

// every model with figures at an age, the best first: [{ make, model, fail, n }]. Only tests of the same age are compared.
export function ranking(data, band) {
  const rows = [];
  for (const [make, models] of Object.entries(data.makes)) for (const [model, ages] of Object.entries(models)) if (ages[band]) rows.push({ make, model, fail: ages[band].fail, n: ages[band].n });
  return rows.sort((a, b) => a.fail - b.fail || (carName(a.make, a.model) < carName(b.make, b.model) ? -1 : 1));
}
// where one model comes: { place, of, better } (better: the share of models it beats, in percent), or null
export function placeOf(data, make, model, band) {
  const rows = ranking(data, band), i = rows.findIndex((r) => r.make === makeKey(make) && r.model === model);
  return i < 0 ? null : { place: i + 1, of: rows.length, better: Math.round((100 * (rows.length - 1 - i)) / (rows.length - 1)) };
}
// what one model fails on more than other cars its age: [{ key, label, share, usual, times }], the biggest gap first.
// Kept to reasons that affect at least 1 in 100 and are at least 1.4 times as common, so small wobbles are not news.
export function standsOut(data, make, model, band) {
  const row = data.makes?.[makeKey(make)]?.[model]?.[band], usual = Object.fromEntries(data.ages[band]?.top || []); if (!row) return [];
  return row.top.filter(([k, share]) => share >= 1 && usual[k] && share >= 1.4 * usual[k])
    .map(([key, share]) => ({ key, label: STAT_LABELS[key], share, usual: usual[key], times: Math.round((10 * share) / usual[key]) / 10 })).sort((a, b) => b.times - a.times);
}
