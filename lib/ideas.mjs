// Mod ideas by car and budget: "Best mods for a Golf Mk6 under £300" (/ideas, docs/IDEAS.md).
// Plain data plus small pure helpers. scripts/build-ideas.mjs turns it into static pages in public/ideas/, so Google
// reads finished HTML and Vercel serves the pages as plain files.
//
// Rules for this file:
// - Every £ figure comes from a named, linked UK source in SOURCES, read in the month in CHECKED. No made-up numbers.
// - A mod with no sourced price gets no £ figure: its card sends people to live prices in the parts finder instead,
//   and it never counts towards a budget.
// - Car facts are kept to what is safe to state (generation, years built, body styles). Nothing about prices per car.
//   Sourced per-car notes (wheel fitment, known faults) live in lib/ideas-car-notes.mjs.

export const CHECKED = 'December 2026';
export const SITE = 'https://moddiy.co.uk';

export const SOURCES = {
  halfordsCaliper: { name: 'Halfords: Red Brake Caliper Paint 400ml (£10.99)', url: 'https://www.halfords.com/motoring/paints-and-body-repair/specialist-and-decorative-paints/halfords-red-brake-caliper-paint-400ml-259059.html' },
  halfordsTint: { name: 'Halfords: Simply Window Tint Dark Smoke Film 76x152cm (£14.99)', url: 'https://www.halfords.com/motoring/car-accessories/exterior-styling/simply-window-tint-dark-smoke-film-76x152cm-708590.html' },
  tintPrices: { name: 'window-tint.co.uk: car window tinting prices (VW Golf 5-door, £200 to £300 front and rear)', url: 'https://window-tint.co.uk/content/car-window-tinting-prices.html' },
  chromeDelete: { name: 'Signatia: chrome delete cost in the UK (£150 to £800, Aug 2026)', url: 'https://signatia.co.uk/chrome-delete-cost-worth-it/' },
  roofWrap: { name: 'Auto Wrap Manchester: car wrap cost UK 2026 (roof wrap from £245 + VAT)', url: 'https://autowrapmanchester.co.uk/how-much-does-a-car-wrap-cost/' },
  fullWrap: { name: 'Complete Graphics: how much does a car wrap cost, 2026 guide (£1,800 to £4,000)', url: 'https://www.complete-graphics.co.uk/vehicle-wrapping/how-much-does-it-cost-to-wrap-a-car' },
  wheelRefurb: { name: 'Thames Autos: alloy wheel refurbishment cost UK 2026, citing Auto Express (£50 to £120 a wheel)', url: 'https://thamesautos.co.uk/alloy-wheel-repair-cost-uk/' },
  springsFitted: { name: 'AUTODOC: lowering springs installation cost UK (£275 to £600 with labour and alignment)', url: 'https://www.autodoc.co.uk/info/how-much-should-it-cost-to-have-lowering-springs-installed' },
  carplay: { name: 'Halfords: Apple CarPlay stereos (units usually start at around £200, fitting extra)', url: 'https://www.halfords.com/technology/car-audio/apple-carplay/' },
};

// Budgets get a page each per car. Whole pounds.
export const BUDGETS = [100, 300, 500, 1000];

// Popular UK first cars and modding favourites. `finder` is what we type into the parts finder and studio for this car.
// `bodies` lists the body styles, because tint kits, side skirts and spoilers differ between them.
export const CARS = [
  { slug: 'vw-golf-mk6', name: 'Volkswagen Golf Mk6', short: 'Golf Mk6', finder: 'Volkswagen Golf Mk6', years: '2008 to 2012', bodies: '3-door and 5-door hatchback, estate', shape: 'hatch', exact3d: true },
  { slug: 'vw-golf-mk7', name: 'Volkswagen Golf Mk7', short: 'Golf Mk7', finder: 'Volkswagen Golf Mk7', years: '2012 to 2019', bodies: '3-door and 5-door hatchback, estate', shape: 'hatch' },
  { slug: 'vw-polo-6r', name: 'Volkswagen Polo 6R', short: 'Polo 6R', finder: 'Volkswagen Polo 6R', years: '2009 to 2017 (6C facelift from 2014)', bodies: '3-door and 5-door hatchback', shape: 'hatch' },
  { slug: 'ford-fiesta-mk7', name: 'Ford Fiesta Mk7', short: 'Fiesta Mk7', finder: 'Ford Fiesta Mk7', years: '2008 to 2017', bodies: '3-door and 5-door hatchback', shape: 'hatch' },
  { slug: 'ford-fiesta-mk8', name: 'Ford Fiesta Mk8', short: 'Fiesta Mk8', finder: 'Ford Fiesta Mk8', years: '2017 to 2023', bodies: '3-door and 5-door hatchback', shape: 'hatch' },
  { slug: 'ford-focus-mk3', name: 'Ford Focus Mk3', short: 'Focus Mk3', finder: 'Ford Focus Mk3', years: '2011 to 2018', bodies: '5-door hatchback, estate', shape: 'hatch' },
  { slug: 'vauxhall-corsa-d', name: 'Vauxhall Corsa D', short: 'Corsa D', finder: 'Vauxhall Corsa D', years: '2006 to 2014', bodies: '3-door and 5-door hatchback', shape: 'hatch' },
  { slug: 'vauxhall-corsa-e', name: 'Vauxhall Corsa E', short: 'Corsa E', finder: 'Vauxhall Corsa E', years: '2014 to 2019', bodies: '3-door and 5-door hatchback', shape: 'hatch' },
  { slug: 'seat-leon-mk3', name: 'SEAT Leon Mk3', short: 'Leon Mk3', finder: 'SEAT Leon Mk3', years: '2012 to 2020', bodies: '5-door hatchback, 3-door SC, ST estate', shape: 'hatch' },
  { slug: 'bmw-1-series-f20', name: 'BMW 1 Series F20', short: '1 Series F20', finder: 'BMW 1 Series F20', years: '2011 to 2019', bodies: '5-door hatchback (the 3-door is the F21)', shape: 'hatch' },
  { slug: 'audi-a3-8v', name: 'Audi A3 8V', short: 'A3 8V', finder: 'Audi A3 8V', years: '2012 to 2020', bodies: '3-door, 5-door Sportback, saloon, cabriolet', shape: 'hatch' },
  { slug: 'mini-r56', name: 'MINI Hatch R56', short: 'MINI R56', finder: 'MINI Cooper R56', years: '2006 to 2013', bodies: '3-door hatchback', shape: 'hatch' },
];

// The mods. `key` and `cat` are from data/mods-catalogue.json (so the studio, finder phrase and road-legal rules
// match). `price` is in whole pounds: `from` is the lowest figure the source gives for this job on a small car, `to`
// the highest (or null). `group`: only one mod per group goes into a plan (DIY tint or fitted tint, not both).
// `pick`: order the plan adds mods in, cheapest-impact first. Mods without a price never enter a plan.
export const MODS = [
  { id: 'calipers', key: 'calipers_red', cat: 'calipers', who: 'diy', pick: 1,
    title: 'Paint your brake calipers', why: 'A bright caliper behind the spokes is one of the cheapest ways to make a car look sportier.',
    price: { from: 11, to: null, each: 'a tin', source: 'halfordsCaliper', note: 'One tin of caliper paint, plus brake cleaner and masking. The wheels have to come off, so you also need a jack, axle stands and a torque wrench. Never done that? Use a wheel shop.' } },
  { id: 'tint-diy', key: 'tint_rear', cat: 'tint', who: 'diy', pick: 2, group: 'tint',
    title: 'Tint the rear windows yourself', why: 'Darker rear glass changes the whole side view and keeps the back seats cooler.',
    price: { from: 15, to: null, each: 'a roll', source: 'halfordsTint', note: 'One roll of film, 76 x 152 cm. Bigger cars may need two.' } },
  { id: 'chrome-delete', key: 'chrome_delete', cat: 'trim', who: 'pro', pick: 3, group: 'chrome',
    title: 'Chrome delete, fitted', why: 'Gloss black over the window and grille chrome gives an instant modern, blacked-out look.',
    price: { from: 150, to: 800, source: 'chromeDelete', note: 'Small jobs start at the low end; full packages on big cars reach the top.' } },
  { id: 'roof', key: 'roof_black', cat: 'roof', who: 'pro', pick: 4,
    title: 'Gloss black roof wrap', why: 'A contrast roof is the classic hot-hatch look, and vinyl comes off again when you sell.',
    price: { from: 294, to: null, source: 'roofWrap', note: 'From £245 + VAT (£294 with VAT) at a Manchester wrap shop.' } },
  { id: 'wheels', key: 'wheels_gloss_black', cat: 'wheels', who: 'pro', pick: 5,
    title: 'Refurbish your wheels in a new colour', why: 'Gloss black or bronze wheels with fresh edges make the car look newer and lower.',
    price: { from: 200, to: 480, source: 'wheelRefurb', note: '£50 to £120 a wheel, so £200 to £480 for four.' } },
  { id: 'lowered', key: 'lowered', cat: 'stance', who: 'pro', pick: 6,
    title: 'Lowering springs, fitted', why: 'Closing the gap above the tyres is the mod most people notice first.',
    price: { from: 275, to: 600, source: 'springsFitted', note: 'Includes fitting and a wheel alignment.' } },
  { id: 'carplay', key: 'carplay_screen', cat: 'screen', who: 'pro', pick: 7,
    title: 'Apple CarPlay touchscreen', why: 'Maps, music and calls on a big screen make an older car feel years newer inside.',
    price: { from: 200, to: null, source: 'carplay', note: 'Units usually start around £200. Fitting and a fitting kit for your car cost extra.' } },
  { id: 'tint-pro', key: 'tint_rear', cat: 'tint', who: 'pro', pick: 8, group: 'tint',
    title: 'Window tint, fitted by a pro', why: 'Bubble-free, cut to fit, and usually with a warranty.',
    price: { from: 200, to: 300, source: 'tintPrices', note: 'The guide\'s figure is for front and rear windows on a 5-door Golf-size car.' } },
  { id: 'wrap', key: 'wrap_satin_black', cat: 'wrap', who: 'pro', pick: 9,
    title: 'Full colour-change wrap', why: 'A whole new colour without a respray, and your paint is protected underneath.',
    price: { from: 1800, to: 4000, source: 'fullWrap', note: 'Most cars, standard finishes. Chrome and special films cost more.' } },
  // No sourced price: these send people to live prices in the parts finder.
  { id: 'ambient', key: 'ambient_white', cat: 'ambient', who: 'diy', title: 'Ambient LED lighting', why: 'Soft footwell and dash lighting is a cheap, easy interior upgrade that looks great at night.' },
  { id: 'front-lip', key: 'front_lip', cat: 'splitter', who: 'diy', title: 'Gloss black front lip', why: 'A lip under the bumper makes the front look lower and more aggressive.' },
  { id: 'side-skirts', key: 'side_blades', cat: 'skirts', who: 'diy', title: 'Side skirt extensions', why: 'Blades under the sills carry the low look along the side of the car.' },
  { id: 'spoiler', key: 'spoiler', cat: 'spoiler', who: 'diy', title: 'Roof spoiler extension', why: 'A small extension on the roof spoiler finishes the back of a hatchback.' },
  { id: 'chrome-diy', key: 'chrome_delete', cat: 'trim', who: 'diy', group: 'chrome', title: 'Chrome delete, DIY vinyl', why: 'Do the window trims yourself with gloss black vinyl and a heat gun.' },
];

export const priced = (m) => !!m.price;
export const pounds = (n) => '£' + Number(n).toLocaleString('en-GB');
export function priceText(m) {
  if (!m.price) return '';
  const p = m.price;
  return p.to ? pounds(p.from) + ' to ' + pounds(p.to) : 'From ' + pounds(p.from) + (p.each ? ' ' + p.each : '');
}
export const pageSlug = (car, budget) => car.slug + '-under-' + budget;
export const pagePath = (car, budget) => '/ideas/' + pageSlug(car, budget);

// The plan for a budget: walk the priced mods in `pick` order and add each one whose starting price still fits, one per
// group. `total` is the sum of starting prices, never more than the budget. `alsoFits` are priced mods that fit the
// budget on their own but not alongside the plan. `later` are priced mods that start above the budget.
export function planFor(budget) {
  const plan = [];
  const groups = new Set();
  let total = 0;
  for (const m of MODS.filter(priced).sort((a, b) => a.pick - b.pick)) {
    if (m.group && groups.has(m.group)) continue;
    if (total + m.price.from > budget) continue;
    plan.push(m);
    total += m.price.from;
    if (m.group) groups.add(m.group);
  }
  const inPlan = new Set(plan.map((m) => m.id));
  const alsoFits = MODS.filter((m) => priced(m) && !inPlan.has(m.id) && m.price.from <= budget && !(m.group && plan.some((p) => p.group === m.group)));
  const later = MODS.filter((m) => priced(m) && m.price.from > budget).sort((a, b) => a.price.from - b.price.from);
  const live = MODS.filter((m) => !priced(m) && !(m.group && plan.some((p) => p.group === m.group)));
  return { plan, total, alsoFits, later, live };
}

// Links into the rest of the site. `ref=ideas` lets /stats count visits that came from these pages.
export function finderUrl(car, phrase) {
  return '/build?' + new URLSearchParams(phrase ? { car: car.finder, mod: phrase, ref: 'ideas' } : { car: car.finder, ref: 'ideas' });
}
export function studioUrl(car) {
  return '/studio?' + new URLSearchParams({ car: car.finder, ref: 'ideas' });
}
