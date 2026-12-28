// MOT and road-legal check for every mod in data/mods-catalogue.json (docs/ROAD_LEGAL.md).
// Plain data plus two small functions, with no DOM, so the studio imports it in the browser and the tests import it
// in Node. Every line is written from the sources below and says which one. It is guidance, not legal advice.
//
// level:   'ok'   cosmetic: nothing in the MOT or the law turns on it, as long as it is fitted neatly
//          'care' fine when fitted properly, but the MOT checks something it touches
//          'law'  a legal limit applies; get it wrong and it fails the MOT or is an offence on the road
// insurer: 'yes'  tell your insurer (the Financial Ombudsman lists it as a mod people get caught out by)
//          'ask'  minor; policies differ, so check your policy wording or ask
// dvla:    true when the change may need updating on the V5C log book
// Section numbers are from the DVSA MOT inspection manual for cars (classes 3, 4, 5 and 7).

export const CHECKED = '9 December 2026';

export const SOURCES = {
  motBrakes: { name: 'MOT inspection manual, 1. Brakes', url: 'https://www.gov.uk/guidance/mot-inspection-manual-for-private-passenger-and-light-commercial-vehicles/1-brakes' },
  motVisibility: { name: 'MOT inspection manual, 3. Visibility', url: 'https://www.gov.uk/guidance/mot-inspection-manual-for-private-passenger-and-light-commercial-vehicles/3-visibility' },
  motLamps: { name: 'MOT inspection manual, 4. Lamps, reflectors and electrical equipment', url: 'https://www.gov.uk/guidance/mot-inspection-manual-for-private-passenger-and-light-commercial-vehicles/4-lamps-reflectors-and-electrical-equipment' },
  motLedr: { name: 'DVSA MOT Special Notice 05/26: approved LED replacement bulbs in halogen headlamps', url: 'https://www.gov.uk/government/publications/mot-special-notice-05-26-approved-led-replacement-bulbs-in-halogen-headlamps' },
  motWheels: { name: 'MOT inspection manual, 5. Axles, wheels, tyres and suspension', url: 'https://www.gov.uk/guidance/mot-inspection-manual-for-private-passenger-and-light-commercial-vehicles/5-axles-wheels-tyres-and-suspension' },
  motBody: { name: 'MOT inspection manual, 6. Body, structure and attachments', url: 'https://www.gov.uk/guidance/mot-inspection-manual-for-private-passenger-and-light-commercial-vehicles/6-body-structure-and-attachments' },
  motOther: { name: 'MOT inspection manual, 7. Other equipment (seat belts, airbags)', url: 'https://www.gov.uk/guidance/mot-inspection-manual-for-private-passenger-and-light-commercial-vehicles/7-other-equipment' },
  motNuisance: { name: 'MOT inspection manual, 8. Nuisance (exhaust noise and emissions)', url: 'https://www.gov.uk/guidance/mot-inspection-manual-for-private-passenger-and-light-commercial-vehicles/8-nuisance' },
  motPlates: { name: 'MOT inspection manual, 0. Identification of the vehicle', url: 'https://www.gov.uk/guidance/mot-inspection-manual-for-private-passenger-and-light-commercial-vehicles/0-identification-of-the-vehicle' },
  tint: { name: 'GOV.UK: Tinted vehicle windows, the law', url: 'https://www.gov.uk/government/publications/tinted-windows-information' },
  v5c: { name: 'GOV.UK: Change vehicle details on a V5C log book', url: 'https://www.gov.uk/change-vehicle-details-registration-certificate/changes-you-need-to-update' },
  plates: { name: 'GOV.UK: Displaying number plates', url: 'https://www.gov.uk/displaying-number-plates' },
  rvlr11: { name: 'Road Vehicles Lighting Regulations 1989, regulation 11 (colour of light)', url: 'https://www.legislation.gov.uk/uksi/1989/1796/regulation/11' },
  rvlr16: { name: 'Road Vehicles Lighting Regulations 1989, regulation 16 (blue warning lamps)', url: 'https://www.legislation.gov.uk/uksi/1989/1796/regulation/16' },
  cu54: { name: 'Road Vehicles (Construction and Use) Regulations 1986, regulation 54 (silencers)', url: 'https://www.legislation.gov.uk/uksi/1986/1078/regulation/54' },
  hwy98: { name: 'The Highway Code, rule 98: vehicle towing and loading', url: 'https://www.gov.uk/guidance/the-highway-code/rules-for-drivers-and-motorcyclists-89-to-102' },
  fos: { name: 'Financial Ombudsman Service: car modifications can wreck insurance', url: 'https://www.financial-ombudsman.org.uk/news/car-modifications-can-wreck-insurance' },
};

export const LEVELS = {
  ok: { label: 'Cosmetic', css: 'z-diy', short: 'No MOT issue' },
  care: { label: 'MOT checks this', css: 'z-amb', short: 'Fit it right' },
  law: { label: 'Legal limit', css: 'z-red', short: 'Legal limit' },
};

const BODY_KIT = {
  level: 'care',
  mot: 'The MOT checks body parts, spoilers and bumpers are secure and have no sharp edges likely to injure someone (6.1.4, 6.2.1). A part likely to come off is a dangerous fail.',
  law: 'Keep the number plate, lights and reflectors uncovered and working.',
  insurer: 'yes', insurerNote: 'Body kits are on the Financial Ombudsman\'s list of mods that void policies when not declared.',
  sources: ['motBody', 'fos'],
};

// By category id. An entry under `mods` (by option key) replaces its category's lines for that option.
export const RULES = {
  cats: {
    front: { ...BODY_KIT, law: 'Keep the number plate, fog lamps, parking sensors and any front camera fitted and working.' },
    wheels: {
      level: 'ok',
      mot: 'Colour is not tested. Every wheel nut must be present and tight (5.2.1: one missing is a major fail), and tyres on the same axle must be the same size (5.2.3).',
      law: 'Refurbished in the same size, nothing else changes.',
      insurer: 'yes', insurerNote: 'Alloy wheels top the Financial Ombudsman\'s list of undeclared mods. A colour change is minor, but tell your insurer.',
      sources: ['motWheels', 'fos'],
    },
    wrap: {
      level: 'ok', dvla: true,
      mot: 'A wrap is not tested, as long as it does not cover lights, reflectors or the number plate.',
      law: 'A change of colour must be updated on your V5C log book. GOV.UK lists colour as a change you must tell DVLA about.',
      insurer: 'yes', insurerNote: 'Custom paintwork is on the Financial Ombudsman\'s list. A new colour also matters if the car is stolen.',
      sources: ['v5c', 'fos'],
    },
    roof: {
      level: 'ok',
      mot: 'Not tested.',
      law: 'DVLA records one main colour. GOV.UK does not say whether a contrast roof counts, so if the car now looks a different colour overall, tell DVLA.',
      insurer: 'ask', insurerNote: 'Usually minor. Check your policy, as some insurers ask about any change to the paint.',
      sources: ['v5c', 'fos'],
    },
    calipers: {
      level: 'care',
      mot: 'Brakes are tested for performance and condition (section 1). Keep paint off the discs, pads, seals and slider pins, and off the brake hoses.',
      law: 'Painting the calipers you have is cosmetic. Replacing brake parts is not: follow the kit\'s instructions exactly.',
      insurer: 'ask', insurerNote: 'Painted calipers are minor; upgraded brakes are a modification insurers ask about.',
      sources: ['motBrakes', 'fos'],
    },
    rear: {
      ...BODY_KIT,
      mot: 'The diffuser must be secure with no sharp edges (6.2.1). Tips must not leak: an exhaust leak is a major fail (8.2.1.1), and so is exhaust noise clearly above a standard silencer (8.1.1).',
      law: 'Cosmetic tips are fine. Altering the exhaust to make it louder is illegal (Construction and Use regulation 54).',
      insurerNote: 'Body kits and upgraded exhausts are both on the Financial Ombudsman\'s list.',
      sources: ['motBody', 'motNuisance', 'cu54', 'fos'],
    },
    spoiler: {
      ...BODY_KIT,
      law: 'It must not cover the high-level brake light (the MOT checks stop lamps, 4.3), and nothing should stick out with a sharp edge.',
      sources: ['motBody', 'motLamps', 'fos'],
    },
    splitter: { ...BODY_KIT, law: 'Keep the edges rounded and the fixings solid: a low splitter takes knocks from kerbs and speed bumps.' },
    skirts: BODY_KIT,
    seats: {
      level: 'care',
      mot: 'Seats must be secure and the driver\'s seat must adjust and lock (6.2.5, 6.2.6). Seat belts must work (7.1.2).',
      law: 'Many seats have a side airbag inside. Covers must leave the airbag seam free. An airbag that is obviously inoperative, or a lit airbag warning light, fails the MOT (7.1.5, 7.1.6).',
      insurer: 'yes', insurerNote: 'Interior retrims are a change insurers ask about, and they add value worth covering.',
      sources: ['motBody', 'motOther', 'fos'],
    },
    stitch: {
      level: 'ok',
      mot: 'Not tested.',
      law: 'If you re-stitch a steering wheel, never sew over the airbag cover (7.1.5).',
      insurer: 'ask', insurerNote: 'Minor. Check your policy wording.',
      sources: ['motOther'],
    },
    ambient: {
      level: 'care',
      mot: 'Interior lights are not tested.',
      law: 'Interior lighting is allowed. Keep it dim enough not to distract you or dazzle others, and do not let it show outside as a coloured light: red must not show to the front (Lighting Regulations, reg. 11), and anything that looks like a blue warning lamp is for emergency vehicles only (reg. 16).',
      insurer: 'ask', insurerNote: 'Minor, but if it is wired in rather than plugged in, mention it.',
      sources: ['rvlr11', 'rvlr16'],
    },
    dash: {
      level: 'ok',
      mot: 'Not tested.',
      law: 'Do not wrap over the passenger airbag panel or its seam (7.1.5), and avoid glossy finishes that reflect in the windscreen.',
      insurer: 'ask', insurerNote: 'Minor. Check your policy wording.',
      sources: ['motOther'],
    },
    lights: {
      level: 'law',
      mot: 'Headlamps must shine white or yellow (4.1.4). Smoked lenses or films that obviously cut the light or change its colour are a major fail (4.1.4b). Beam aim is checked (4.1.2).',
      law: 'LED bulbs in halogen headlamps pass only if they are approved LEDr bulbs with the approval sticker on the car (accepted from 14 October 2026, Special Notice 05/26). HID conversions in halogen units still fail (4.1.4c). Complete replacement headlamp units built for LED are not failed under that item.',
      insurer: 'yes', insurerNote: 'Lighting changes are a modification. Declare them.',
      sources: ['motLamps', 'motLedr', 'fos'],
    },
    stance: {
      level: 'care',
      mot: 'Tyres must not touch the body (5.2.3), springs must not be unsafely modified, such as cut or heated (5.3.1), and lowering moves the headlamp aim, which is checked (4.1.2).',
      law: 'Use a proper lowering kit, then get the alignment and headlamp aim set.',
      insurer: 'yes', insurerNote: 'Suspension changes affect handling and are a modification insurers ask about.',
      sources: ['motWheels', 'motLamps', 'fos'],
    },
    trim: {
      level: 'ok',
      mot: 'Not tested, as long as nothing covers lights, reflectors or the number plate.',
      law: 'Cosmetic.',
      insurer: 'ask', insurerNote: 'Minor. Check your policy wording.',
      sources: ['fos'],
    },
    tint: {
      level: 'law',
      mot: 'The MOT fails tint that seriously affects the driver\'s view through the windscreen or of the mirrors (3.2).',
      law: 'Rear windows: no legal limit. The windscreen must let through at least 75% of light and the front side windows at least 70% (cars first used from 1 April 1985). Too dark at the front can mean a prohibition notice and a penalty.',
      insurer: 'yes', insurerNote: 'Tinted windows are on the Financial Ombudsman\'s list of undeclared mods.',
      sources: ['tint', 'motVisibility', 'fos'],
    },
    screen: {
      level: 'care',
      mot: 'Nothing may block the driver\'s view of the road (3.1).',
      law: 'Mount it away from airbag panels, and set routes before you drive.',
      insurer: 'ask', insurerNote: 'Infotainment upgrades are minor but add value; mention them.',
      sources: ['motVisibility', 'motOther'],
    },
    // photo previews only (/garage): not in the 3D studio
    boot: { ...BODY_KIT, law: 'It must not cover the high-level brake light, and nothing should stick out with a sharp edge.', sources: ['motBody', 'motLamps', 'fos'] },
    exhaust: {
      level: 'law',
      mot: 'The exhaust must be secure (6.1.2) with no major leak (8.2.1.1), and must not be clearly louder than a similar car with a standard silencer (8.1.1).',
      law: 'Cosmetic tips are fine. Altering the exhaust to make it louder is illegal (Construction and Use regulation 54).',
      insurer: 'yes', insurerNote: 'Upgraded exhausts are on the Financial Ombudsman\'s list of undeclared mods.',
      sources: ['motBody', 'motNuisance', 'cu54', 'fos'],
    },
    stripes: {
      level: 'ok',
      mot: 'Not tested, as long as nothing covers lights, reflectors or the number plate.',
      law: 'DVLA records one main colour. If the car now looks a different colour overall, update your V5C log book.',
      insurer: 'ask', insurerNote: 'Usually minor. Check your policy, as some insurers ask about any change to the paint.',
      sources: ['v5c', 'fos'],
    },
    arches: {
      ...BODY_KIT,
      mot: 'Arches must be secure with no sharp edges likely to injure someone (6.2.1), and a tyre must not foul the body (5.2.3).',
      law: 'Keep the tyres covered by the arches, and the lights, reflectors and number plate clear.',
      sources: ['motBody', 'motWheels', 'fos'],
    },
    grille: { ...BODY_KIT, mot: 'The grille must be secure with no sharp edges likely to injure someone (6.2.1).', law: 'Keep the number plate, parking sensors, radar and any front camera clear, or driver aids may stop working.' },
    mirrors: {
      level: 'care',
      mot: 'Mirrors the car must have need to be secure, undamaged and give a proper view behind (3.3). A new cap colour is not tested.',
      law: 'Change the caps, not the glass, and keep any indicator or blind-spot light uncovered.',
      insurer: 'ask', insurerNote: 'Minor. Check your policy wording.',
      sources: ['motVisibility', 'fos'],
    },
    rack: {
      level: 'care',
      mot: 'Roof bars are not tested by name, but anything fixed to the body must be secure (6.2.1).',
      law: 'Loads must be secure and must not stick out dangerously (Highway Code rule 98). Stay under the roof load limit in your handbook, and remember the extra height.',
      insurer: 'ask', insurerNote: 'Usually minor. Check whether the box and what is in it are covered.',
      sources: ['motBody', 'hwy98'],
    },
  },
  mods: {
    // the studio's "Rear tint" is rear glass only, which has no legal limit: say so first
    tint_rear: {
      level: 'care',
      mot: 'Rear glass only: the MOT checks the driver\'s view to the front and sides and of the mirrors (3.2), so rear tint is fine.',
      law: 'Rear windows have no legal limit. Never extend it to the front: the windscreen must let through at least 75% of light and the front side windows at least 70% (cars first used from 1 April 1985).',
      insurer: 'yes', insurerNote: 'Tinted windows are on the Financial Ombudsman\'s list of undeclared mods.',
      sources: ['tint', 'motVisibility', 'fos'],
    },
    ambient_blue: {
      level: 'care',
      mot: 'Interior lights are not tested.',
      law: 'Blue is fine inside the car. Keep it low in the footwells and doors so it does not read as a blue light from outside: anything that looks like a blue warning lamp is for emergency vehicles only (Lighting Regulations, reg. 16).',
      insurer: 'ask', insurerNote: 'Minor, but if it is wired in rather than plugged in, mention it.',
      sources: ['rvlr16', 'rvlr11'],
    },
  },
};

// Things that catch people out with mods the studio does not offer (yet). Shown under the build check.
export const TRAPS = [
  { title: 'Show plates', text: 'Stylised fonts, odd spacing or patterned backgrounds fail the MOT (0.1) and can mean a fine of up to £1,000.', sources: ['plates', 'motPlates'] },
  { title: 'Louder exhaust', text: 'Altering an exhaust to make it louder is illegal (Construction and Use regulation 54) and fails the MOT noise check (8.1.1).', sources: ['cu54', 'motNuisance'] },
  { title: 'Front window tint', text: 'Front side windows must let through 70% of light and the windscreen 75%. Most "limo" film is far darker.', sources: ['tint'] },
  { title: 'Not telling your insurer', text: 'Undeclared mods are a common reason for refused claims and voided policies. Declare everything, including mods made before you bought the car.', sources: ['fos'] },
];

export const DISCLAIMER = 'Guidance written from the UK rules linked here, checked ' + CHECKED + '. It is not legal advice. Your MOT tester, insurer and DVLA have the final say, and rules change.';

// The lines for one option: its own entry, else its category's. A colour the customer mixed ('custom') uses the
// category's. Returns null for a category with no entry.
export function ruleFor(catId, key) {
  const base = RULES.cats[catId];
  if (!base) return null;
  const own = key && RULES.mods[key];
  const r = { ...base, ...(own || {}) };
  return { ...r, cat: catId, key: key || null, insurer: r.insurer || 'ask', dvla: !!r.dvla, sources: r.sources.map((id) => ({ id, ...SOURCES[id] })) };
}

// The whole build: picks is a list of { cat, key, label }. Returns each mod's lines and the counts the summary shows.
export function checkBuild(picks) {
  const items = picks.map((p) => ({ ...p, rule: ruleFor(p.cat, p.key) })).filter((p) => p.rule);
  const order = { law: 0, care: 1, ok: 2 };
  items.sort((a, b) => order[a.rule.level] - order[b.rule.level]);
  return {
    items,
    counts: {
      law: items.filter((i) => i.rule.level === 'law').length,
      care: items.filter((i) => i.rule.level === 'care').length,
      ok: items.filter((i) => i.rule.level === 'ok').length,
      declare: items.filter((i) => i.rule.insurer === 'yes').length,
      dvla: items.filter((i) => i.rule.dvla).length,
    },
  };
}

// One line for the build sheet: "2 legal limits · 3 to tell your insurer".
export function summaryLine({ counts }) {
  const parts = [];
  if (counts.law) parts.push(counts.law + (counts.law === 1 ? ' legal limit' : ' legal limits'));
  if (counts.care) parts.push(counts.care + ' checked at MOT');
  if (counts.declare) parts.push(counts.declare + ' to tell your insurer');
  if (counts.dvla) parts.push('tell DVLA');
  return parts.length ? parts.join(' · ') : 'Nothing the MOT or insurers usually care about';
}
