// Wheel fitment check for the parts finder (docs/FITMENT_CHECK.md). Before someone clicks through to buy wheels, compare
// what the listing states (bolt pattern, centre bore, bolt thread) with the sourced figures for their car.
//
// Rules for this file:
// - Car figures come only from lib/ideas-car-notes.mjs (Wheel-Size.com European listings, with sources). No figure is
//   typed in here except the variant exceptions below, which repeat what those notes already say with the same source.
// - When we cannot tell which car it is, or the listing does not say, we say "check yours". We never guess a fit.
// - Width, offset (ET) and tyre size decide whether a wheel clears the arches and brakes. We have no sourced data for
//   those, so a matching bolt pattern is never shown as a confirmed fit.

import { CARS } from './ideas.mjs';
import { CAR_NOTES, CAR_SOURCES } from './ideas-car-notes.mjs';

const fold = (v) =>
  String(v ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

// How each car on the site is named in free text. `gens` are generation words; `make` is optional in the text.
const FAMILIES = {
  'vw-golf-mk6': { model: /\bgolf\b/, gens: /\bmk\s?6\b|\b5k\b/ },
  'vw-golf-mk7': { model: /\bgolf\b/, gens: /\bmk\s?7(?:\.5)?\b|\b5g\b/ },
  'vw-polo-6r': { model: /\bpolo\b/, gens: /\b6r\b|\b6c\b|\bmk\s?5\b/ },
  'ford-fiesta-mk7': { model: /\bfiesta\b/, gens: /\bmk\s?7(?:\.5)?\b/ },
  'ford-fiesta-mk8': { model: /\bfiesta\b/, gens: /\bmk\s?8(?:\.5)?\b/ },
  'ford-focus-mk3': { model: /\bfocus\b/, gens: /\bmk\s?3(?:\.5)?\b/ },
  'vauxhall-corsa-d': { model: /\bcorsa\b/, gens: /\bcorsa[ -]?d\b/ },
  'vauxhall-corsa-e': { model: /\bcorsa\b/, gens: /\bcorsa[ -]?e\b/ },
  'seat-leon-mk3': { model: /\bleon\b/, gens: /\bmk\s?3\b|\b5f\b/ },
  'bmw-1-series-f20': { model: /\b1[ -]?series\b|\b1[1-3]\d[di]\b|\bm1[34]\di\b/, gens: /\bf2[01]\b/ },
  'audi-a3-8v': { model: /\ba3\b/, gens: /\b8v\b/ },
  // R55 Clubman, R57 convertible and the Countryman are not in our data, so they never match.
  'mini-r56': { model: /\bmini\b|\bcooper\b/, gens: /\br56\b/, not: /\bclubman\b|\bconvertible\b|\bcabrio|\bcountryman\b|\bpaceman\b|\br5[57-9]\b|\br60\b|\bf5[4-7]\b/ },
};

// Variants that Wheel-Size.com lists on a different fitment (already stated in CAR_NOTES[...].wheels.extra).
const EXCEPTIONS = {
  'vauxhall-corsa-d': [{ label: '1.7 CDTi', when: /\b1\.7\s*cdti\b/, pcd: '5x110', bore: 65.1, sources: ['wsCorsaD'] }],
  'vauxhall-corsa-e': [{ label: '148 hp 1.4 Turbo', when: /\b148\s*(?:hp|bhp|ps)\b/, pcd: '5x110', bore: 65.1, sources: ['wsCorsaE'] }],
};

const yearsOf = (text) => (String(text).match(/\b(?:19|20)\d{2}\b/g) || []).map(Number);
const carYears = (slug) => {
  const [from, to] = yearsOf(CARS.find((c) => c.slug === slug).years);
  return [from, to ?? from];
};
const boreMm = (text) => Number(/(\d+(?:\.\d+)?)/.exec(text)[1]);
const threadOf = (text) => {
  const m = /m\s?(\d{2})\s*x\s*(\d(?:\.\d+)?)/i.exec(text);
  return m ? `M${m[1]} x ${m[2]}` : '';
};
const sameSpec = (a, b) => a.pcd === b.pcd && a.bore === b.bore && a.thread === b.thread;

function specFor(slug) {
  const car = CARS.find((c) => c.slug === slug),
    w = CAR_NOTES[slug].wheels;
  return {
    slug,
    name: car.short,
    pcd: w.pcd,
    bore: boreMm(w.bore),
    thread: threadOf(w.thread),
    fastener: /nut/i.test(w.thread) ? 'nuts' : 'bolts',
    note: w.extra,
    sources: w.sources.map((id) => CAR_SOURCES[id]),
    exceptions: EXCEPTIONS[slug] || [],
  };
}

// The sourced wheel figures for a free-text car ("2016 VW Golf GTI, five-door"), or null when we cannot tell which car
// it is. Needs a generation word or a year; a year that fits several generations only counts if they all match.
export function carWheelSpec(car) {
  const text = fold(car);
  const families = Object.entries(FAMILIES).filter(([, f]) => f.model.test(text) && !(f.not && f.not.test(text)));
  if (!families.length) return null;
  let picked = families.filter(([, f]) => f.gens.test(text)).map(([slug]) => slug);
  const years = [...new Set(yearsOf(text))];
  // A generation word from another generation of the same model (say "Golf Mk8") means it is not one of ours.
  const otherGen = /\bmk\s?\d|\b[efgr]\d{2}\b|\b8[pvy]\b|\b6r\b|\b6c\b|\b5[gkf]\b/.test(text);
  let byYear = false;
  if (!picked.length && !otherGen && years.length === 1) {
    // A year on the first or last year of a generation could be the generation before or after, which we have no
    // data for. Use it only when the neighbouring generation is one of ours too (a 2012 Golf: Mk6 or Mk7).
    const y = years[0];
    const covering = families.map(([slug]) => slug).filter((slug) => {
      const [from, to] = carYears(slug);
      return y >= from && y <= to;
    });
    picked = covering.filter((slug) => {
      const [from, to] = carYears(slug);
      return (y > from && y < to) || covering.length > 1;
    });
    byYear = picked.length > 0;
  }
  if (!picked.length) return null;
  const specs = picked.map(specFor);
  if (!specs.every((s) => sameSpec(s, specs[0]))) return null;
  const spec = specs[0];
  if (specs.length > 1) spec.name = specs.map((s) => s.name).join(' or ');
  spec.byYear = byYear;
  const variant = spec.exceptions.find((e) => e.when.test(text));
  if (variant)
    return { ...spec, name: spec.name + ' ' + variant.label, pcd: variant.pcd, bore: variant.bore, thread: '', variant: variant.label, exceptions: [] };
  return spec;
}

// What a listing states. Bolt patterns are lug count x 3-digit circle ("5x112", "5 x 112", "5x100/112"), so rim sizes
// such as "8x18" or "8Jx18" are never read as one. A wheel drilled for two patterns lists both.
export function listingWheelSpec(text) {
  const t = fold(text).replace(/×/g, 'x');
  const pcds = new Set();
  for (const m of t.matchAll(/\b(?:pcd\s*[:=-]?\s*)?([456])\s*[x/]\s*(\d{3}(?:\.\d)?)((?:\s*(?:\/|&|and|,)\s*(?:[456]\s*[x/]\s*)?\d{3}(?:\.\d)?)*)/g)) {
    const lugs = m[1];
    for (const circle of [m[2], ...(m[3].match(/(?:[456]\s*[x/]\s*)?\d{3}(?:\.\d)?/g) || [])]) {
      const parts = circle.match(/^(?:([456])\s*[x/]\s*)?(\d{3}(?:\.\d)?)$/);
      if (!parts) continue;
      const d = Number(parts[2]);
      if (d >= 98 && d <= 165) pcds.add(`${parts[1] || lugs}x${parts[2].replace(/\.0$/, '')}`);
    }
  }
  const bores = [
    ...[...t.matchAll(/(?:\bc\.?\s?b\.?|cent(?:re|er)\s*bore|hub\s*bore|\bbore)\s*(?:\(mm\))?\s*[:=-]?\s*(\d{2}(?:\.\d{1,2})?)\s*(?:mm)?/g)].map((m) => Number(m[1])),
    ...[...t.matchAll(/(\d{2}(?:\.\d{1,2})?)\s*mm\s*(?:c\.?\s?b\b|cent(?:re|er)\s*bore|hub\s*bore)/g)].map((m) => Number(m[1])),
  ].filter((b) => b >= 50 && b <= 80);
  const threads = [...t.matchAll(/\bm\s?(1[24])\s*x\s*(1\.25|1\.5)\b/g)].map((m) => `M${m[1]} x ${m[2]}`);
  return { pcds: [...pcds], bore: bores.length ? Math.min(...bores) : null, threads: [...new Set(threads)] };
}

// Is this a search for road wheels (not paint, refurb, caps, nuts, spacers or a steering wheel)?
export function isWheelSearch(mod) {
  const t = fold(mod);
  return (
    /\b(?:alloys?|wheels?|rims?)\b/.test(t) &&
    !/\b(?:steering|refurb\w*|paint\w*|wrap\w*|caps?|covers?|trims?|nuts?|bolts?|locking|spacers?|arch\w*|bearings?|alignment|tyres? only|stickers?|decals?)\b/.test(t)
  );
}

const sourceLine = (spec) => spec.sources.map((s) => s.name).join('; ');

// Compare one listing with one car. Returns { status, headline, lines[], car, sources } where status is:
//   'match'   the listing's bolt pattern (and centre bore, if stated) suits the car: still check width and offset
//   'rings'   bolt pattern matches but the wheel's bore is bigger, so it needs hub-centric spigot rings
//   'wont-fit' bolt pattern differs, or the bore is smaller than the car's hub
//   'check'   the listing does not say, or the car has a variant on another fitment
//   'unknown-car' we have no sourced figures for this car
export function checkWheelFit(car, listingText) {
  const spec = typeof car === 'string' ? carWheelSpec(car) : car;
  const listing = listingWheelSpec(listingText);
  if (!spec)
    return {
      status: 'unknown-car',
      headline: 'Check yours: we have no checked wheel data for this car yet',
      lines: [
        listing.pcds.length ? `This wheel is ${listing.pcds.join(' / ')}${listing.bore ? `, centre bore ${listing.bore} mm` : ''}.` : 'This listing does not state a bolt pattern (PCD).',
        'Look up your bolt pattern (PCD) and centre bore in your handbook or on Wheel-Size.com and compare before you buy.',
      ],
      listing,
      sources: [],
    };
  const base = { car: spec, listing, sources: spec.sources };
  const needs = `Your ${spec.name} needs ${spec.pcd}${spec.bore ? `, ${spec.bore} mm centre bore` : ''}${spec.thread ? `, ${spec.thread} wheel ${spec.fastener}` : ''}.`;
  const tail = 'Bolt pattern only: check the width, offset (ET) and tyre size with the seller before you buy.';
  if (!listing.pcds.length)
    return {
      ...base,
      status: 'check',
      headline: 'Check yours: this listing does not state a bolt pattern',
      lines: [needs, 'Ask the seller for the PCD and centre bore before you buy.'],
    };
  if (!listing.pcds.includes(spec.pcd)) {
    const variant = spec.exceptions.find((e) => listing.pcds.includes(e.pcd));
    if (variant)
      return {
        ...base,
        status: 'check',
        headline: `Only for the ${variant.label}: check yours`,
        lines: [
          `This wheel is ${listing.pcds.join(' / ')}. Most ${spec.name}s are ${spec.pcd}, but Wheel-Size.com lists the ${variant.label} on ${variant.pcd}.`,
          'Check the bolt pattern on your own car before you buy.',
        ],
      };
    return {
      ...base,
      status: 'wont-fit',
      headline: `Won't bolt on: ${listing.pcds.join(' / ')} is not ${spec.pcd}`,
      lines: [needs, `This wheel is drilled ${listing.pcds.join(' / ')}.`],
    };
  }
  const lines = [needs];
  if (spec.byYear) lines.push(`We took your car to be a ${spec.name} from its year. If that is wrong, add the generation (for example Mk7) to your car.`);
  let status = 'match',
    headline = `Bolt pattern ${spec.pcd} matches your ${spec.name}`;
  if (listing.bore == null) {
    lines.push(`The listing does not state the centre bore. Ask the seller: it must be ${spec.bore} mm, or larger with spigot rings.`);
  } else if (listing.bore + 0.05 < spec.bore) {
    status = 'wont-fit';
    headline = `Won't fit: centre bore ${listing.bore} mm is smaller than your hub`;
    lines.push(`This wheel's centre bore is ${listing.bore} mm, so it will not go over the ${spec.bore} mm hub.`);
  } else if (listing.bore - 0.05 > spec.bore) {
    status = 'rings';
    headline = `Bolt pattern matches. Needs spigot rings (${listing.bore} to ${spec.bore} mm)`;
    lines.push(`This wheel's centre bore is ${listing.bore} mm, so fit hub-centric spigot rings, ${listing.bore} mm outside and ${spec.bore} mm inside.`);
  } else lines.push(`Centre bore ${listing.bore} mm matches.`);
  const wrongThread = spec.thread && listing.threads.length && !listing.threads.includes(spec.thread);
  if (wrongThread)
    lines.push(`The ${listing.threads.join(' / ')} ${spec.fastener} mentioned in this listing are not your ${spec.thread}. Use ${spec.fastener} for your car.`);
  if (status !== 'wont-fit') lines.push(tail);
  return { ...base, status, headline, lines };
}

// For the browser: the minimum to draw the check, plus the source links.
export function wheelFitCard(result) {
  if (!result) return null;
  return {
    status: result.status,
    headline: result.headline,
    lines: result.lines,
    sources: result.sources.map((s) => ({ name: s.name, url: s.url })),
    sourceNote: result.car ? 'Car figures: ' + sourceLine(result.car) : '',
  };
}
