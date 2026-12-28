// The public "Is my mod legal?" checker (/mod-check, docs/MOD_CHECK.md): the studio's MOT and legal lines
// (public/road-legal.js) plus the mods people ask about that the studio does not build, such as exhausts, remaps,
// spacers and show plates. Plain data and small functions with no DOM, so the page imports it in the browser and
// test/mod-check.test.mjs imports it in Node. Every line comes from the official sources it cites. Guidance, not legal
// advice. Section numbers are from the DVSA MOT inspection manual for cars (classes 3, 4, 5 and 7).

import { RULES, SOURCES as STUDIO_SOURCES, LEVELS as STUDIO_LEVELS, DISCLAIMER as STUDIO_DISCLAIMER, ruleFor } from './road-legal.js';

export const CHECKED = '15 December 2026';

const MOT = 'https://www.gov.uk/guidance/mot-inspection-manual-for-private-passenger-and-light-commercial-vehicles/';
export const SOURCES = {
  ...STUDIO_SOURCES,
  fosInsight: { name: 'Financial Ombudsman Service: car modifications and insurance (cases, 2024)', url: 'https://www.financial-ombudsman.org.uk/data-insight/insight/car-modifications-insurance' },
  cidra: { name: 'Consumer Insurance (Disclosure and Representations) Act 2012, section 2 (duty to take reasonable care)', url: 'https://www.legislation.gov.uk/ukpga/2012/6/section/2' },
  dpf: { name: 'GOV.UK: Diesel particulate filters guidance note (DVSA)', url: 'https://www.gov.uk/government/publications/diesel-particulate-filters-guidance-note/diesel-particulate-filters' },
  cu61a: { name: 'Road Vehicles (Construction and Use) Regulations 1986, regulation 61A (emissions)', url: 'https://www.legislation.gov.uk/uksi/1986/1078/regulation/61A' },
  cu97: { name: 'Road Vehicles (Construction and Use) Regulations 1986, regulation 97 (avoidable noise)', url: 'https://www.legislation.gov.uk/uksi/1986/1078/regulation/97' },
  cu37: { name: 'Road Vehicles (Construction and Use) Regulations 1986, regulation 37 (horns)', url: 'https://www.legislation.gov.uk/uksi/1986/1078/regulation/37' },
  motManual: { name: 'DVSA MOT inspection manual for cars (all sections)', url: MOT.replace(/\/$/, '') },
};

// 'no' is the checker's own level: the MOT fails it outright or using it on the road is an offence.
export const LEVELS = {
  ...STUDIO_LEVELS,
  no: { label: 'Fails MOT or illegal', css: 'z-red', short: 'Not road legal' },
};
const ORDER = { no: 0, law: 1, care: 2, ok: 3 };

export const DISCLAIMER = STUDIO_DISCLAIMER.replace(/checked [^.]+\./, 'checked ' + CHECKED + '.');

export const GROUPS = [
  { id: 'exhaust', label: 'Exhaust and engine' },
  { id: 'windows', label: 'Windows and tint' },
  { id: 'lights', label: 'Lights' },
  { id: 'wheels', label: 'Wheels and suspension' },
  { id: 'body', label: 'Paint, wrap and body' },
  { id: 'interior', label: 'Interior' },
  { id: 'plates', label: 'Plates and horns' },
];

const INSURE_YES = 'Declare it. Insurers can refuse a claim or void the policy over mods you did not tell them about, including mods made before you bought the car.';

// Each mod: id (used in links, so never rename one), name, group, words people search with, and either `studio`
// (a category or option in road-legal.js, so the two never disagree) or its own lines.
export const MODS = [
  // ---------- exhaust and engine ----------
  { id: 'louder-exhaust', name: 'Louder aftermarket exhaust', group: 'exhaust', also: ['cat back', 'back box', 'sports exhaust', 'resonator delete', 'decibels', 'db'],
    level: 'law',
    mot: 'The MOT fails exhaust noise clearly above what a standard silencer gives (8.1.1, major), and an insecure or leaking system (8.1.1, 8.2.1.1).',
    law: 'An aftermarket exhaust is legal if it is no louder than the original type. Altering a silencer to make the car louder is an offence (Construction and Use regulation 54).',
    insurer: 'yes', insurerNote: 'Upgraded exhausts are on the Financial Ombudsman\'s list of mods drivers get caught out by.',
    sources: ['motNuisance', 'cu54', 'fosInsight'] },
  { id: 'decat', name: 'Decat or straight pipe', group: 'exhaust', also: ['cat delete', 'de-cat', 'catalytic converter', 'straight through', 'test pipe'],
    level: 'no',
    mot: 'Emission control equipment the maker fitted, such as the catalytic converter, being missing or obviously modified is a major fail (8.2.1.1a for petrol, 8.2.2.1a for diesel).',
    law: 'Using a car altered so it no longer meets the emissions standard it was built to is an offence (Construction and Use regulation 61A). A straight pipe will usually be far too loud as well (regulation 54).',
    insurer: 'yes', insurerNote: INSURE_YES,
    sources: ['motNuisance', 'cu61a', 'cu54', 'fos'] },
  { id: 'dpf-delete', name: 'DPF removal (diesel)', group: 'exhaust', also: ['dpf', 'particulate filter', 'dpf off', 'dpf delete'],
    level: 'no',
    mot: 'Evidence the diesel particulate filter has been tampered with is a major fail (8.2.2.1c). A DPF car showing visible smoke of any colour also fails (8.2.2.2d).',
    law: 'DVSA says removing a DPF will almost always break the emissions rules (Construction and Use regulation 61A), with fines of up to £1,000 for a car.',
    insurer: 'yes', insurerNote: INSURE_YES,
    sources: ['motNuisance', 'dpf', 'cu61a', 'fos'] },
  { id: 'egr-delete', name: 'EGR delete or blanking', group: 'exhaust', also: ['egr', 'egr blank', 'adblue delete'],
    level: 'no',
    mot: 'The MOT names exhaust gas recirculation valves as emission control equipment: missing or obviously modified is a major fail (8.2.1.1a, 8.2.2.1a). An engine warning light showing a fault is a major fail too (8.2.1.2h, 8.2.2.2g).',
    law: 'Removing emission control equipment so the car no longer meets its standard is an offence (Construction and Use regulation 61A).',
    insurer: 'yes', insurerNote: INSURE_YES,
    sources: ['motNuisance', 'cu61a', 'fos'] },
  { id: 'remap', name: 'ECU remap or tuning box', group: 'exhaust', also: ['stage 1', 'stage 2', 'tune', 'chip', 'ecu', 'map', 'piggyback'],
    level: 'care',
    mot: 'The MOT does not look for a remap. It does test emissions and smoke, and an engine warning light showing a fault is a major fail (8.2.1.2h, 8.2.2.2g).',
    law: 'A remap is legal if the car still meets its emissions standard and all its emission equipment stays working (Construction and Use regulation 61A). Maps that switch off the DPF or EGR are not.',
    insurer: 'yes', insurerNote: 'In a 2024 Financial Ombudsman case an insurer voided a policy and refused every claim over an undeclared remap, and the Ombudsman agreed.',
    sources: ['motNuisance', 'cu61a', 'fosInsight'] },
  { id: 'pops-bangs', name: 'Pops and bangs map', group: 'exhaust', also: ['crackle map', 'burble', 'popcorn', 'overrun'],
    level: 'law',
    mot: 'The MOT tests noise (8.1.1) and emissions, and fails an engine warning light showing a fault (8.2.1.2h).',
    law: 'Using a car in a way that makes excessive noise you could have avoided is an offence (Construction and Use regulation 97). It is also a remap, so the remap rules apply.',
    insurer: 'yes', insurerNote: 'It is a remap: in a 2024 Financial Ombudsman case an undeclared remap meant a voided policy.',
    sources: ['motNuisance', 'cu97', 'fosInsight'] },
  { id: 'induction-kit', name: 'Induction kit or panel air filter', group: 'exhaust', also: ['cone filter', 'intake', 'cold air intake', 'air filter'],
    level: 'care',
    mot: 'An induction leak that could affect emissions is a major fail (8.2.1.1b), so fit it sealed and secure.',
    law: 'Legal. Nothing in the law turns on the filter itself.',
    insurer: 'ask', insurerNote: 'In one Financial Ombudsman case a replacement air filter was not treated as a modification. An induction kit that changes the sound or power is more likely to count, so ask.',
    sources: ['motNuisance', 'fosInsight'] },
  { id: 'engine-swap', name: 'Engine swap', group: 'exhaust', also: ['engine conversion', 'bigger engine', 'ev conversion', 'electric conversion'],
    level: 'care', dvla: 'engine',
    mot: 'The car is tested as it is presented, including emissions for the engine now fitted.',
    law: 'GOV.UK says you must update the V5C log book for a change of engine, cylinder capacity or fuel type (for example converting to electric).',
    insurer: 'yes', insurerNote: INSURE_YES,
    sources: ['v5c', 'motNuisance', 'fos'] },

  // ---------- windows and tint ----------
  { id: 'front-tint', name: 'Front side window tint', group: 'windows', also: ['limo tint', 'window tint', '5%', '20%', '35%', '50%', 'vlt', 'driver window'],
    level: 'law', tint: true,
    mot: 'Tint that seriously affects the driver\'s view or the view of a mirror is a major fail (3.2).',
    law: 'The front side windows must let through at least 70% of light, and the windscreen at least 75% (cars first used from 1 April 1985). Too dark can mean a prohibition notice and a penalty. Most film sold as 5%, 20% or 35% is far darker than the limit.',
    insurer: 'yes', insurerNote: 'Tinted windows are on the Financial Ombudsman\'s list of undeclared mods.',
    sources: ['tint', 'motVisibility', 'fos'] },
  { id: 'windscreen-tint', name: 'Windscreen tint or sun strip', group: 'windows', also: ['sunstrip', 'visor strip', 'banner', 'windscreen sticker'],
    level: 'law', tint: true,
    mot: 'Anything that obstructs the view through the area the wipers sweep is a major fail (3.1), and so is tint that seriously affects that view (3.2).',
    law: 'The windscreen must let through at least 75% of light. Keep a sun strip at the very top, above the area the wipers sweep.',
    insurer: 'ask', insurerNote: 'A sun strip is minor; tint film is a modification. Check your policy.',
    sources: ['tint', 'motVisibility'] },
  { id: 'rear-tint', name: 'Rear window tint', group: 'windows', also: ['back windows', 'rear windscreen', 'privacy glass'],
    studio: ['tint', 'tint_rear'] },

  // ---------- lights ----------
  { id: 'led-bulbs', name: 'LED headlight bulbs', group: 'lights', also: ['led', 'ledr', 'halogen to led', 'headlights'],
    studio: ['lights', 'led_headlights'] },
  { id: 'hid-kit', name: 'HID or xenon kit in halogen headlights', group: 'lights', also: ['hid', 'xenon', 'conversion kit'],
    level: 'no',
    mot: 'Halogen headlamps on cars first used from 1 April 1986 must not be converted to HID: "light source and lamp not compatible" is a major fail (4.1.4c).',
    law: 'Only approved LEDr bulbs with the approval sticker are accepted in halogen headlamps (from 14 October 2026). HID kits are not.',
    insurer: 'yes', insurerNote: 'Lighting changes are a modification. Declare them.',
    sources: ['motLamps', 'motLedr', 'fos'] },
  { id: 'coloured-headlights', name: 'Blue or coloured headlight bulbs', group: 'lights', also: ['blue bulbs', 'purple', 'ice blue', '8000k', 'colour'],
    level: 'no',
    mot: 'Headlamps must shine white or yellow (white with a slight blue tinge is fine). Any other colour is a major fail (4.1.4a).',
    law: 'Blue lights are for emergency vehicles only (Lighting Regulations, reg. 16).',
    insurer: 'yes', insurerNote: 'Lighting changes are a modification. Declare them.',
    sources: ['motLamps', 'rvlr16'] },
  { id: 'smoked-headlights', name: 'Smoked or tinted headlight film', group: 'lights', also: ['headlight tint', 'smoked lenses', 'film'],
    studio: ['lights'], level: 'law',
    mot: 'Smoked lenses or film that obviously cut the light or change its colour are a major fail (4.1.4b).',
    law: 'Headlamps must still shine white or yellow at full strength. Light smoke may pass; dark film will not.',
    sources: ['motLamps', 'fos'] },
  { id: 'smoked-tail-lights', name: 'Smoked or tinted rear lights', group: 'lights', also: ['tail lights', 'rear lights', 'smoked tails', 'brake lights'],
    level: 'law',
    mot: 'A product on the lens that obviously cuts the light is a minor defect; heavily cut light, or the wrong colour showing, is a major fail (4.2.3b). A stop lamp with much less light is a major fail (4.3.3a).',
    law: 'Rear lamps must show red (indicators amber, reversing lamps white): Lighting Regulations, reg. 11.',
    insurer: 'yes', insurerNote: 'Lighting changes are a modification. Declare them.',
    sources: ['motLamps', 'rvlr11', 'fos'] },
  { id: 'underglow', name: 'Underglow or neon lights', group: 'lights', also: ['neon', 'underbody', 'led strip', 'puddle lights'],
    level: 'law',
    mot: 'Not tested as such, but a lamp that spoils how another lamp works is a major fail (4.2.3c).',
    law: 'The law does not name underglow, but no light may show red to the front or anything but red to the rear (with listed exceptions), and blue is for emergency vehicles (Lighting Regulations, regs. 11 and 16). Underglow lighting up the road behind or in front will usually break those rules, so keep it off on public roads.',
    insurer: 'yes', insurerNote: 'Wired-in lighting is a modification. Declare it.',
    sources: ['rvlr11', 'rvlr16', 'motLamps'] },
  { id: 'ambient', name: 'Interior ambient lighting', group: 'lights', also: ['footwell', 'interior lights', 'starlight headliner', 'mood lights'],
    studio: ['ambient'] },

  // ---------- wheels and suspension ----------
  { id: 'alloys', name: 'New or bigger alloy wheels', group: 'wheels', also: ['alloys', 'rims', '18s', '19s', 'wheel size', 'upsize'],
    level: 'care',
    mot: 'Every wheel nut must be present and tight (5.2.1), the wheel and its nuts or bolts must suit each other (5.2.2d), tyres on the same axle must be the same size (5.2.3b), and a tyre rubbing on the car is a major fail (5.2.3f).',
    law: 'No law sets a wheel size, but the car must still be safe: no rubbing, and tyres that suit the car.',
    insurer: 'yes', insurerNote: 'Alloy wheels top the Financial Ombudsman\'s list of undeclared mods.',
    sources: ['motWheels', 'fosInsight'] },
  { id: 'wheel-colour', name: 'Painted or refurbished wheels', group: 'wheels', also: ['powder coat', 'wheel paint', 'gloss black wheels'],
    studio: ['wheels'] },
  { id: 'spacers', name: 'Wheel spacers', group: 'wheels', also: ['hub spacers', 'wider track', 'flush fitment', 'poke'],
    level: 'care',
    mot: 'The MOT manual does not mention spacers. It does fail a loose or missing wheel nut (5.2.1), a wheel and fixings that do not suit each other (5.2.2d), and a tyre rubbing on the car (5.2.3f).',
    law: 'Use hub-centric spacers with the right longer bolts or studs, torqued to spec.',
    insurer: 'yes', insurerNote: 'Wheel and suspension changes are modifications insurers ask about.',
    sources: ['motWheels', 'fos'] },
  { id: 'lowering', name: 'Lowering springs or coilovers', group: 'wheels', also: ['coilovers', 'lowered', 'drop', 'stance', 'slammed', 'springs'],
    studio: ['stance'] },
  { id: 'cut-springs', name: 'Cut or heated springs', group: 'wheels', also: ['cutting springs', 'heat springs'],
    level: 'no',
    mot: 'A spring with an unsafe modification, such as cutting or heating, is a major fail; dangerous if the suspension no longer works (5.3.1d).',
    law: 'A car in a dangerous condition is not roadworthy. Use a proper lowering kit instead.',
    insurer: 'yes', insurerNote: INSURE_YES,
    sources: ['motWheels', 'fos'] },
  { id: 'air-ride', name: 'Air suspension (air ride)', group: 'wheels', also: ['air bags', 'bagged', 'air lift', 'air ride'],
    level: 'care',
    mot: 'An air suspension system that does not work is a dangerous fail (5.3.5a); an obvious leak is a major fail (5.3.5c). Tyres must not rub on the car (5.2.3f).',
    law: 'Legal when fitted properly. Drive at a height where the tyres and lights still clear and the headlamp aim is right (4.1.2).',
    insurer: 'yes', insurerNote: 'Suspension changes affect handling and are a modification insurers ask about.',
    sources: ['motWheels', 'motLamps', 'fos'] },

  // ---------- paint, wrap and body ----------
  { id: 'wrap', name: 'Full wrap or respray (new colour)', group: 'body', also: ['wrap', 'respray', 'colour change', 'vinyl', 'paint'],
    studio: ['wrap'] },
  { id: 'roof-wrap', name: 'Contrast roof or bonnet wrap', group: 'body', also: ['black roof', 'roof wrap', 'bonnet wrap'],
    studio: ['roof'] },
  { id: 'body-kit', name: 'Body kit or new bumpers', group: 'body', also: ['bumper', 'wide arch', 'widebody', 'side skirts', 'skirts'],
    studio: ['front'] },
  { id: 'spoiler', name: 'Spoiler or wing', group: 'body', also: ['wing', 'ducktail', 'boot lip'],
    studio: ['spoiler'] },
  { id: 'splitter', name: 'Front lip or splitter', group: 'body', also: ['lip', 'canards'],
    studio: ['splitter'] },
  { id: 'diffuser', name: 'Rear diffuser or exhaust tips', group: 'body', also: ['tips', 'diffuser'],
    studio: ['rear'] },
  { id: 'calipers', name: 'Painted brake calipers', group: 'body', also: ['caliper paint', 'brakes'],
    studio: ['calipers'] },
  { id: 'chrome-delete', name: 'Chrome delete', group: 'body', also: ['dechrome', 'black trim'],
    studio: ['trim'] },
  { id: 'decals', name: 'Stickers and decals', group: 'body', also: ['stickers', 'livery', 'jdm stickers'],
    level: 'ok',
    mot: 'Not tested, unless a sticker on the glass blocks the driver\'s view (3.1) or something covers lights, reflectors or the number plate.',
    law: 'Cosmetic. A full livery that changes the main colour is a colour change for the V5C.',
    insurer: 'ask', insurerNote: 'Small stickers are minor. Check your policy.',
    sources: ['motVisibility', 'v5c'] },

  // ---------- interior ----------
  { id: 'steering-wheel', name: 'Aftermarket steering wheel (no airbag)', group: 'interior', also: ['quick release', 'deep dish', 'snap off', 'momo'],
    level: 'no',
    mot: 'An airbag fitted as original equipment that is obviously missing is a major fail (7.1.5a), and so is an airbag warning light showing a fault (7.1.6a).',
    law: 'Keep the original airbag wheel on the road. Re-trimming the original wheel is fine if the airbag cover is untouched.',
    insurer: 'yes', insurerNote: INSURE_YES,
    sources: ['motOther', 'fos'] },
  { id: 'bucket-seats', name: 'Bucket seats or harnesses', group: 'interior', also: ['recaro', 'harness', 'race seats', 'harness bar', 'half cage'],
    level: 'care',
    mot: 'Seats must be secure and the driver\'s seat must adjust and lock (6.2.5, 6.2.6). A required seat belt missing, or of the wrong type, is a major fail (7.1.2), so a harness cannot replace the belts.',
    law: 'Keep the normal seat belts working for every seat. Seats with side airbags lose them when swapped, and an airbag warning light fails the MOT (7.1.6).',
    insurer: 'yes', insurerNote: INSURE_YES,
    sources: ['motBody', 'motOther', 'fos'] },
  { id: 'seat-covers', name: 'Seat retrim or covers', group: 'interior', also: ['leather', 'retrim', 'seat covers'],
    studio: ['seats'] },
  { id: 'carplay', name: 'Bigger screen or CarPlay unit', group: 'interior', also: ['head unit', 'android auto', 'stereo', 'screen'],
    studio: ['screen'] },

  // ---------- plates and horns ----------
  { id: 'show-plates', name: 'Show plates or 3D/4D plates', group: 'plates', also: ['number plate', 'reg plate', 'gel plates', '4d', '3d', 'font', 'spacing'],
    level: 'no',
    mot: 'Incorrect number plates fail the MOT (0.1).',
    law: 'You cannot rearrange letters or numbers, or alter them so they are hard to read. You can be fined up to £1,000. Show plates are for shows only, never the road.',
    insurer: 'ask', insurerNote: 'Not usually an insurance question, but an illegal plate makes any stop or claim harder.',
    sources: ['plates', 'motPlates'] },
  { id: 'novelty-horn', name: 'Musical, two-tone or loud horn', group: 'plates', also: ['horn', 'la cucaracha', 'air horn', 'siren', 'train horn'],
    level: 'no',
    mot: 'The law below applies on the road, whatever the MOT says.', motShort: 'See the law below',
    law: 'A horn must give a continuous, uniform sound that is not strident, and no car may be fitted with a bell, gong, siren or two-tone horn (Construction and Use regulation 37). An alarm siren is the only exception.',
    insurer: 'ask', insurerNote: 'Not usually an insurance question.',
    sources: ['cu37'] },
];

const byId = new Map(MODS.map((m) => [m.id, m]));

// The full lines for one mod, with its sources looked up. Studio mods take road-legal.js's lines, so a fix there shows
// here too; a checker entry may still override single fields (smoked headlights reuses the lights category).
export function modRule(id) {
  const m = byId.get(id);
  if (!m) return null;
  const base = m.studio ? ruleFor(m.studio[0], m.studio[1] || null) : null;
  const own = Object.fromEntries(['level', 'mot', 'motShort', 'law', 'insurer', 'insurerNote', 'dvla', 'sources'].filter((k) => k in m).map((k) => [k, m[k]]));
  const r = { ...(base || {}), ...own };
  const ids = (r.sources || []).map((s) => (typeof s === 'string' ? s : s.id));
  return {
    id: m.id, name: m.name, group: m.group, tint: !!m.tint,
    studio: m.studio ? { cat: m.studio[0], key: m.studio[1] || null } : null,
    level: r.level, mot: r.mot, motShort: r.motShort || null, law: r.law, insurer: r.insurer || 'ask', insurerNote: r.insurerNote || '',
    dvla: r.dvla === 'engine' ? 'engine' : r.dvla ? 'colour' : false,
    sources: ids.map((sid) => ({ id: sid, ...SOURCES[sid] })),
  };
}

// The three short answers a card leads with. Kept here so the page and the share text say the same thing.
export function answers(r) {
  return {
    insurer: r.insurer === 'yes' ? 'Tell your insurer' : 'Check your policy',
    mot: r.motShort || { no: 'Fails the MOT', law: 'Can fail the MOT', care: 'Can pass, see below', ok: 'No MOT issue' }[r.level],
    road: { no: 'Not road legal', law: 'Legal limit applies', care: 'Legal, with care', ok: 'Legal' }[r.level],
  };
}

// Search by name and the words people use ("limo tint", "decat", "4d plates"). Empty query: every mod.
export function searchMods(q) {
  const words = String(q || '').toLowerCase().replace(/[^a-z0-9%/ ]+/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return MODS.map((m) => m.id);
  return MODS.filter((m) => {
    const hay = [m.name, ...(m.also || [])].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w) || (w.length > 3 && hay.includes(w.replace(/(?:ed|s)$/, ''))));       // "tints", "tinted", "exhausts"
  }).map((m) => m.id);
}

// Several mods at once, worst first. Unknown ids are dropped.
export function checkMods(ids) {
  const items = [...new Set(ids)].map(modRule).filter(Boolean);
  items.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
  return {
    items,
    counts: {
      no: items.filter((i) => i.level === 'no').length,
      law: items.filter((i) => i.level === 'law').length,
      declare: items.filter((i) => i.insurer === 'yes').length,
      dvla: items.filter((i) => i.dvla).length,
    },
  };
}

// The ?m= list in a share link: known ids only, at most 12, in order.
export function parseShare(s) {
  return [...new Set(String(s || '').split(',').map((x) => x.trim().toLowerCase()))].filter((x) => byId.has(x)).slice(0, 12);
}

// Light through tinted glass: the glass's own transmission times the film's, as whole percentages.
export function tintThrough(glassPct, filmPct) {
  const g = Number(glassPct), f = Number(filmPct);
  if (!(g > 0 && g <= 100 && f > 0 && f <= 100)) return null;
  return Math.round((g * f) / 100);
}
export const TINT_LIMITS = { front: 70, windscreen: 75 };

// Words for one share message: "Decat or straight pipe: Not road legal. Tell your insurer."
export function shareText(ids) {
  const { items } = checkMods(ids);
  return items.map((r) => { const a = answers(r); return `${r.name}: ${a.road}. ${a.insurer}.`; }).join('\n');
}

// Studio rules are re-exported so a test can check the two lists never drift.
export { RULES };
