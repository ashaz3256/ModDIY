// "Your build plan" (/plan, docs/BUILD_PLAN.md): every mod someone picked, in a sensible fitting order, with who should fit
// it, how long it takes, the tools in one list, the MOT, legal and insurance lines, and prices.
// Plain functions, no network and no AI call. Nothing new is claimed here: each fact comes from the file that already owns it.
//   guides, time, tools, DIY or fitter   public/install-guides.js     prices (named source only)   lib/ideas.mjs
//   MOT, law, insurance, DVLA            public/road-legal.js         trades                        lib/site/fitters.mjs
import { readFileSync } from 'node:fs';
import { personalText } from './community.mjs';
import { MODS as PRICED, SOURCES as PRICE_SOURCES, priceText, pounds } from './ideas.mjs';
import { TRADES, tradeFor } from './site/fitters.mjs';
import { EXPERIENCE, advise, guideByKey, guidePath } from '../public/install-guides.js';
import { LEGAL_ID, colourOption, modName } from '../public/mod-ask.js';
import { guideForMod } from '../public/mod-guides.js';
import { ruleFor } from '../public/road-legal.js';

const CATALOGUE = JSON.parse(readFileSync(new URL('../data/mods-catalogue.json', import.meta.url), 'utf8'));
const CATS = new Map(CATALOGUE.categories.map((c) => [c.id, c]));
const BY_KEY = new Map(CATALOGUE.categories.flatMap((c) => c.options.map((o) => [o.key, { cat: c, option: o }])));
export const MOST = 24;

// The order to fit things in. Ride height and wheels, then body parts, then colour over the top, then glass and the cabin
const STAGES = [
  { id: 'low', cats: ['stance', 'calipers', 'arches', 'wheels'] },
  { id: 'body', cats: ['lights', 'front', 'grille', 'splitter', 'skirts', 'rear', 'exhaust', 'spoiler', 'boot'] },
  { id: 'colour', cats: ['wrap', 'roof', 'trim', 'stripes', 'mirrors'] },
  { id: 'inside', cats: ['tint', 'screen', 'dash', 'stitch', 'seats', 'ambient'] },
  { id: 'last', cats: ['rack'] },
];
const PLACE = new Map(STAGES.flatMap((s) => s.cats).map((c, i) => [c, i])), STAGE = new Map(STAGES.flatMap((s) => s.cats.map((c) => [c, s.id])));
const COLOUR = STAGES[2].cats;

// why it goes here, given what else is in the plan (has: a set of category ids)
function whyHere(cat, has) {
  const any = (l) => l.some((c) => has.has(c)), body = any(STAGES[1].cats) || has.has('arches');
  if (cat === 'stance') return any(['wheels', 'splitter', 'skirts', 'front', 'arches']) ? 'First, because it changes the room round the wheels and under the bumpers. Have the wheel alignment and headlight aim set straight after.' : 'Have the wheel alignment and headlight aim set straight after.';
  if (cat === 'calipers') return has.has('wheels') ? 'The wheels come off for this, so do it while they are away being refurbished, or before new ones go on.' : 'The wheels come off for this.';
  if (cat === 'arches') return has.has('wheels') ? 'Before the wheels, so you can check that nothing touches.' : any(COLOUR) ? 'Before any new colour goes on.' : '';
  if (cat === 'wheels') return has.has('stance') ? 'After the ride height is set, so you can check the tyres clear the arches.' : '';
  if (STAGE.get(cat) === 'body') return any(COLOUR) ? 'Body parts go on before any new colour, so it can be worked over or round them.' : '';
  if (cat === 'wrap') return body ? 'After the body parts are on.' : '';
  if (COLOUR.includes(cat)) return has.has('wrap') ? 'With or after the main wrap. Ask the wrap shop to price them together.' : '';
  if (cat === 'tint') return any(COLOUR) || body ? 'After the dusty work outside: dust under the film shows as bubbles.' : '';
  if (cat === 'ambient') return has.has('screen') || has.has('dash') ? 'After the screen and dash trim, so nothing has to come apart twice.' : '';
  return '';
}

// What we say when there is no DIY guide of ours for it. call: 'fitter' is always a shop job; 'maybe' depends on the part
const NO_GUIDE = {
  front: { call: 'fitter', say: 'A body shop job. Ask whether the price covers painting it to match and moving any sensors across.' },
  wheels: { call: 'fitter', say: 'A wheel refurbisher strips and repaints the wheels you have. Or buy a set in this colour and have them fitted.' },
  wrap: { call: 'fitter', say: 'A wrap shop job. Ask how long they need the car for.' },
  arches: { call: 'fitter', say: 'A body shop job. The body may need cutting or drilling.' },
  screen: { call: 'fitter', say: 'A car audio shop can fit the right kit for your dash.' },
  wing: { call: 'fitter', say: 'Wings that bolt through the boot lid are a body shop job.' },
};
const FOLLOW = { call: 'maybe', say: 'We have no guide for this one yet. Follow the instructions that come with the part, or ask a shop.' };

// "Felt squeegee, heat gun, knifeless tape" is three tools. Written out so the same tool on two jobs is listed once; a line that is
// not here is shown as the guide has it
const SPLIT = {
  'Felt-edged squeegee': ['Felt squeegee'], 'Knifeless tape, or a snap-off knife with fresh blades': ['Knifeless tape'], 'IPA and microfibre cloths': ['Isopropyl alcohol (IPA)', 'Microfibre cloths'],
  'Felt squeegee, heat gun, knifeless tape': ['Felt squeegee', 'Heat gun', 'Knifeless tape'], 'IPA, clay bar, microfibre cloths': ['Isopropyl alcohol (IPA)', 'Clay bar', 'Microfibre cloths'],
  'Drill and bits, self-tapping screws': ['Drill and bits', 'Self-tapping screws'], 'Drill, self-tapping screws': ['Drill and bits', 'Self-tapping screws'], 'Drill, screws, trim clips': ['Drill and bits', 'Self-tapping screws', 'Trim clips'],
  'IPA, masking tape, a marker': ['Isopropyl alcohol (IPA)', 'Masking tape', 'Marker pen'], 'IPA, masking tape': ['Isopropyl alcohol (IPA)', 'Masking tape'], 'IPA, trim tape, adhesion promoter': ['Isopropyl alcohol (IPA)', 'Trim tape', 'Adhesion promoter'],
  IPA: ['Isopropyl alcohol (IPA)'], 'IPA wipes': ['Isopropyl alcohol (IPA)'], 'Plastic trim tool': ['Plastic trim tools'], 'Ramps or axle stands': ['Ramps, or a trolley jack and axle stands'],
  'Trolley jack, axle stands, wheel brace': ['Trolley jack and axle stands', 'Wheel brace'], 'Brake cleaner, wire brush, small brush': ['Brake cleaner', 'Wire brush and a small paint brush'],
  'Caliper paint kit, masking tape, plastic bags': ['Caliper paint kit', 'Masking tape', 'Plastic bags'], 'Hard card squeegee, scraper blade, heat gun, lint-free cloths': ['Hard card squeegee', 'Scraper blade', 'Heat gun', 'Microfibre cloths'],
  'Gloss black cast wrap vinyl, big enough for the roof in one piece plus 10 cm each side': ['Cast wrap vinyl for the roof, in one piece plus 10 cm each side'], 'A second person to hold the sheet': ['A second person'], 'An infrared thermometer helps': ['Infrared thermometer (it helps)'],
  'IPA, microfibre cloths': ['Isopropyl alcohol (IPA)', 'Microfibre cloths'], 'Tar and glue remover, microfibre cloths': ['Tar and glue remover', 'Microfibre cloths'], 'Heat gun, felt squeegee, sharp knife': ['Heat gun', 'Felt squeegee', 'Sharp knife'], 'Heat gun on low, or a hairdryer': ['Heat gun'],
  'Plastic trim tool (never a metal scraper)': ['Plastic trim tools'], 'A plastic trim tool to tuck edges': ['Plastic trim tools'], 'Plastic trim tool, cable ties': ['Plastic trim tools', 'Cable ties'], 'Plastic trim tools, socket set, screwdrivers': ['Plastic trim tools', 'Screwdrivers and a socket set'],
  'New cable ties': ['Cable ties'], 'Screwdriver or socket set': ['Screwdrivers and a socket set'], 'Usually a screwdriver, or nothing (clips)': ['Sometimes a screwdriver'], 'Sometimes ramps or axle stands': ['Ramps, or a trolley jack and axle stands'], 'Your hands and some patience': [],
};
export const toolNames = (line) => SPLIT[line] || [line];

const tidy = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

// "Tell your insurer about lowered" does not read, so the ride height says what it is
const planName = (cat, o) => (cat.id === 'stance' ? o.label + ' suspension' : modName(cat, o));

// Reads /plan?car=&mods=&xp=. Only real options get through, one per category, so a hand-edited link cannot put words on the
// page. A car name with a plate, a phone number or an email in it is left out: these links get shared
export function readPlan(params) {
  const typed = tidy(params.get('car'), 60), why = personalText(typed), picks = new Map(), unknown = [];
  for (const raw of String(params.get('mods') || '').split(',').slice(0, MOST * 2)) {
    const key = raw.trim(); if (!key) continue;
    const known = BY_KEY.get(key), mixed = known ? null : colourOption(key), cat = known ? known.cat : mixed && CATS.get(mixed.category);
    if (!cat) { unknown.push(key); continue; }
    if (!picks.has(cat.id) && picks.size < MOST) picks.set(cat.id, { cat: cat.id, key, name: planName(cat, known ? known.option : mixed), phrase: (known ? known.option : mixed).finderPhrase, mixed: Boolean(mixed) });
  }
  return { car: why ? '' : typed, carLeftOut: why, xp: Object.hasOwn(EXPERIENCE, params.get('xp') || '') ? params.get('xp') : 'none', picks: [...picks.values()], unknown };
}
export function planQuery({ car, picks, xp }) {
  const q = new URLSearchParams(); if (car) q.set('car', car); if (picks.length) q.set('mods', picks.map((p) => p.key).join(',')); if (xp && xp !== 'none') q.set('xp', xp); return q.toString();
}

const LABEL = { calipers: 'Paint', 'tint-diy': 'Film', wheels: 'Refurbished', carplay: 'The unit' };
function pricesFor(pick) {
  return PRICED.filter((m) => m.price && m.cat === pick.cat).map((m) => ({
    id: m.id, who: m.who, label: LABEL[m.id] || 'Fitted', text: priceText(m), from: m.price.from, source: PRICE_SOURCES[m.price.source],
    note: m.price.note + (m.id === 'calipers' && pick.key !== m.key ? ' We looked up the price of red.' : ''),
  }));
}

// The whole plan. picks: from readPlan. Returns { mods, tools, shops, declare, dvla, total, counts }
export function buildPlan({ picks, xp = 'none' }) {
  const has = new Set(picks.map((p) => p.cat));
  const mods = [...picks].sort((a, b) => PLACE.get(a.cat) - PLACE.get(b.cat)).map((p, i) => {
    const found = guideForMod(p.phrase), guide = found && guideByKey(found.key), none = NO_GUIDE[p.key] || NO_GUIDE[p.cat] || FOLLOW;
    const { call, why } = guide ? advise(guide, xp) : { call: none.call, why: none.say }, rule = ruleFor(p.cat, p.mixed ? null : p.key), prices = pricesFor(p);
    // price: the one for doing it the way we suggest. It is the only one that goes in the total
    return { ...p, n: i + 1, stage: STAGE.get(p.cat), call, why, order: whyHere(p.cat, has), time: guide ? guide.time : '', guide: guide && { key: guide.key, name: guide.name, path: guidePath(guide), level: guide.level }, toolLines: guide ? guide.tools : [],
      rule, legalId: LEGAL_ID[p.cat] || null, prices, price: prices.find((x) => x.who === (call === 'fitter' ? 'pro' : 'diy')) || null, leadKey: p.mixed ? p.cat + '_custom' : p.key, trade: tradeFor(p.key) || tradeFor(p.cat + '_custom') };
  });
  // the tools, for the jobs that are not left to a shop. Where one does the work of another, only the first is listed
  const tools = new Map(), DOES = [['Trolley jack and axle stands', 'Ramps, or a trolley jack and axle stands'], ['Screwdrivers and a socket set', 'Sometimes a screwdriver'], ['Heat gun', 'Hairdryer if it is cold']];
  for (const m of mods) if (m.call !== 'fitter') for (const t of m.toolLines.flatMap(toolNames)) { if (!tools.has(t)) tools.set(t, new Set()); tools.get(t).add(m.name); }
  for (const [a, b] of DOES) if (tools.has(a) && tools.has(b)) { for (const n of tools.get(b)) tools.get(a).add(n); tools.delete(b); }
  // shop jobs, by the kind of shop
  const shops = new Map(); for (const m of mods) if (m.call === 'fitter') { const t = m.trade ? TRADES[m.trade].label : 'Other jobs'; if (!shops.has(t)) shops.set(t, []); shops.get(t).push(m); }
  const sum = mods.filter((m) => m.price);
  return {
    mods, tools: [...tools].map(([name, on]) => ({ name, for: [...on] })).sort((a, b) => b.for.length - a.for.length || a.name.localeCompare(b.name)), shops: [...shops].map(([trade, list]) => ({ trade, mods: list })),
    declare: mods.filter((m) => m.rule?.insurer === 'yes'), ask: mods.filter((m) => m.rule && m.rule.insurer !== 'yes'), dvla: mods.filter((m) => m.rule?.dvla),
    total: sum.length ? { from: sum.reduce((n, m) => n + m.price.from, 0), text: pounds(sum.reduce((n, m) => n + m.price.from, 0)), mods: sum } : null,
    counts: { all: mods.length, diy: mods.filter((m) => m.call === 'diy').length, maybe: mods.filter((m) => m.call === 'maybe').length, fitter: mods.filter((m) => m.call === 'fitter').length },
  };
}
