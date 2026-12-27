// MOT failure stats by car and age (/quote-check). The numbers are in public/mot-stats.json, written by
// scripts/build-mot-stats.mjs from the DVSA's anonymised MOT data (Open Government Licence v3.0).
// This file holds what the script and the page both need: age and mileage bands, model names and how reasons are grouped.

export const STATS_SOURCE = { name: 'DVSA anonymised MOT data', url: 'https://www.data.gov.uk/dataset/c63fca52-ae4c-4b75-bab5-8b4735e1a4c9/anonymised-mot-tests-and-results' };

export const AGE_BANDS = [
  { id: '3-5', from: 3, to: 6, label: '3 to 5 years old' },
  { id: '6-9', from: 6, to: 10, label: '6 to 9 years old' },
  { id: '10-14', from: 10, to: 15, label: '10 to 14 years old' },
  { id: '15+', from: 15, to: 40, label: '15 years or older' },
];
// 2.9 counts as 3: most first MOTs are done in the month before the car's third birthday
export const bandFor = (age) => AGE_BANDS.find((b) => age >= b.from - 0.1 && age < b.to - 0.1)?.id || null;

// Miles on the clock at the test. The DVSA has already turned kilometres into miles.
export const MILE_BANDS = [
  { id: '0-30', from: 0, to: 30000, label: 'under 30,000 miles' },
  { id: '30-60', from: 30000, to: 60000, label: '30,000 to 60,000 miles' },
  { id: '60-90', from: 60000, to: 90000, label: '60,000 to 90,000 miles' },
  { id: '90-120', from: 90000, to: 120000, label: '90,000 to 120,000 miles' },
  { id: '120+', from: 120000, to: Infinity, label: 'over 120,000 miles' },
];
export const milesBand = (miles) => MILE_BANDS.find((b) => miles >= b.from && miles < b.to)?.id || null;

// Repairs that are one line in the stats, whatever the axle or lamp
const MERGE = { front_pads: 'brake_pads', rear_pads: 'brake_pads', front_pads_discs: 'brake_discs', rear_pads_discs: 'brake_discs', headlight_bulb: 'bulbs', bulb: 'bulbs', number_plate_lamp: 'bulbs' };
export const statKey = (key) => MERGE[key] || key;

export const STAT_LABELS = {
  bulbs: 'A light not working', tyre: 'Worn or damaged tyres', headlight_aim: 'Headlight aim', brake_pads: 'Worn brake pads', brake_discs: 'Worn brake discs',
  coil_spring: 'Broken spring', wipers: 'Wiper blades', washers: 'Washers empty or not working', suspension_arm: 'Worn suspension arm or bushes',
  ball_joint: 'Worn suspension ball joint', drop_link: 'Worn drop link', track_rod_end: 'Worn track rod end', cv_boot: 'Split driveshaft boot',
  handbrake: 'Weak handbrake', brake_caliper: 'Sticking brakes', brake_performance: 'Uneven or weak braking', brake_pipe: 'Corroded brake pipes', brake_hose: 'Worn brake hoses',
  corrosion: 'Rust near a structural part', emissions: 'Emissions', engine_light: 'Engine warning light on', exhaust: 'Leaking or loose exhaust', shock_absorber: 'Leaking or worn shock absorber',
  abs_sensor: 'ABS or stability warning light', airbag_light: 'Airbag warning light', headlight_unit: 'Damaged or cloudy headlight', number_plate: 'Number plate', wheel_bearing: 'Worn wheel bearing',
  windscreen: 'Windscreen damage or blocked view', seat_belt: 'Seat belt', tpms: 'Tyre pressure warning', wheel_nut: 'Missing or loose wheel nut', bodywork: 'Damaged bodywork', horn: 'Horn', mirror: 'Mirror',
  steering_gaiter: 'Split steering gaiter', oil_leak: 'Oil or fluid leak', fuel_leak: 'Fuel system', strut_mount: 'Worn top mount', anti_roll_bar: 'Anti-roll bar', battery: 'Loose battery',
  dpf: 'Diesel particulate filter', brake_fluid: 'Brake fluid', catalytic_converter: 'Catalytic converter', lambda_sensor: 'Oxygen sensor', clutch: 'Clutch', tyre_repair: 'Tyre damage', wheel_alignment: 'Wheel alignment',
};

// Names the general rules below would write wrongly
const NICE = { 'CR-V': 'CR-V', 'HR-V': 'HR-V', 'C-HR': 'C-HR', 'RAV-4': 'RAV4', 'RAV 4': 'RAV4', RAV4: 'RAV4', FOX: 'Fox', VITO: 'Vito', IX35: 'ix35', IX20: 'ix20', 'IONIQ 5': 'Ioniq 5', YETI: 'Yeti', ALTO: 'Alto', JAZZ: 'Jazz', LEAF: 'Leaf', NOTE: 'Note', JUKE: 'Juke' };
const title = (s) => s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (m) => m.toUpperCase());
// The DVSA's model ("118", "C-CLASS", "FIESTA") as the name people use, so one model is one row. Null: not a usable model.
export function modelName(make, model) {
  const m = String(model || '').trim().toUpperCase();
  if (!m || /UNCLASSIFIED|UNKNOWN|^\W+$/.test(m)) return null;
  if (NICE[m]) return NICE[m];
  if (make === 'BMW') {
    const s = /^M?([1-8])(?:\d{2}| SERIES)/.exec(m); if (s) return s[1] + ' Series';
    return m;
  }
  if (make === 'MERCEDES-BENZ') {
    const c = /^(A|B|C|E|S)(?:[\s-]?CLASS)?$|^(A|B|C|E|S)\s?\d{2,3}/.exec(m); if (c) return (c[1] || c[2]) + ' Class';
    return m.length <= 4 ? m : title(m);
  }
  if (make === 'MAZDA' && /^[2356]$/.test(m)) return 'Mazda' + m;
  if (make === 'MINI') return /COUNTRYMAN|CLUBMAN|PACEMAN|CONVERTIBLE/.exec(m) ? title(/COUNTRYMAN|CLUBMAN|PACEMAN|CONVERTIBLE/.exec(m)[0]) : /^(MINI|COOPER|ONE|FIRST|JOHN)/.test(m) ? 'Hatch' : null;
  if (make === 'HYUNDAI' && /^I\d/.test(m)) return m.toLowerCase();
  if (/^[A-Z]{1,3}[\s-]?\d{0,3}$/.test(m) && !/^(KA|UP|MII|RIO|ADAM)$/.test(m)) return m;
  if (/\d/.test(m) && m.length <= 5) return m;
  return title(m);
}

// Newer cars are recorded with their trim ("PUMA ST-LINE X MHEV"). baseModel() gives the model family, using the family
// names already seen for that make; a real model with a longer name (Transit Custom, Range Rover Evoque) keeps its own.
const FAMILIES = ['Puma', 'Model 3', 'Model Y', 'Model S', 'Kona', 'Ioniq', 'Niro', 'Xceed', 'ID3', 'ID4', 'E-Tron', 'Q4 E-Tron', 'ZS', 'HS', 'EQA', 'EQC', 'GLC', 'I4', 'IX3', '350Z'];
const LONG_NAMES = /^(?:Transit (?:Connect|Custom|Courier)|Focus C-Max|Grand (?:C-Max|Scenic|Punto|Vitara|Cherokee)|Grande Punto|C[345] (?:Cactus|Picasso|Aircross|Grand Picasso)|Range Rover (?:Evoque|Sport|Velar)|Discovery Sport|Ioniq 5|Land Cruiser|Santa Fe)$/i;
export function baseModel(model, known) {
  const families = new Map([...FAMILIES, ...known].map((k) => [k.toUpperCase(), k]));
  const words = model.toUpperCase().split(' ');
  for (let n = 1; n <= words.length; n++) {                          // the longest real name the words start with
    const long = words.slice(0, words.length - n + 1).join(' ');
    if (LONG_NAMES.test(long)) return families.get(long) || title(long);
  }
  for (let n = 1; n < words.length; n++) { const base = families.get(words.slice(0, n).join(' ')); if (base) return base; }
  return families.get(words.join(' ')) || model;
}

// What someone typed as their mileage ("85,000", "85k", "85000 miles") as a number. Null: empty. NaN: not a usable mileage.
export function parseMiles(text) {
  const t = String(text ?? '').trim().toLowerCase().replace(/[,\s]/g, '').replace(/(?:miles?|mi)$/, '');
  if (!t) return null;
  const m = /^(\d+(?:\.\d+)?)(k?)$/.exec(t); if (!m) return NaN;
  const n = Math.round(Number(m[1]) * (m[2] ? 1000 : 1));
  return n >= 1000 && n < 1000000 ? n : NaN;                          // "85" could be 85 or 85,000, so the page asks
}

// The DVLA's make as the MOT data spells it
export const makeKey = (make) => { const m = String(make || '').trim().toUpperCase().replace(' (MCC)', ''); return m === 'MERCEDES' ? 'MERCEDES-BENZ' : m; };

// The closest figures there are for a car, or null if it is too new or too old: { of, band, n, fail, top, easy }.
// of: 'model', or 'make' when the model is not known or has too few tests at that age, or 'all' for any make.
// year: the year it was made, or 'YYYY-MM' for the month it was first registered. With a mileage and enough tests on cars like it, the figures are for that mileage group, with
// { miles: its id, ageFail: the share for any mileage }.
const ageOn = (since, day) => { const [y, m] = String(since).split('-').map(Number); return day.getFullYear() - y + (m ? (day.getMonth() + 1 - m) / 12 : day.getMonth() / 12 - 0.5); };
export function statsFor(data, make, model, year, today = new Date(), mileage = null) {
  const band = bandFor(ageOn(year, today)), key = makeKey(make); if (!band) return null;
  const id = mileage ? milesBand(mileage) : null;
  for (const [of, rows] of [['model', data?.makes?.[key]?.[model]], ['make', data?.brands?.[key]], ['all', data?.ages]]) {
    if (!rows?.[band]) continue;
    const { miles, ...age } = rows[band];
    if (!id || !miles?.[id]) return { of, band, ...age };
    const row = miles[id], easy = age.easy && { easy: age.easy.map((v, i) => row.easy?.[i] ?? v) };   // the small checks are not split by mileage
    return { of, band, miles: id, ageFail: age.fail, ...row, ...easy };
  }
  return null;
}
// The models of a make with figures, most tested first. band: only those with figures at that age.
export const modelsIn = (data, make, band = null) => Object.entries(data?.makes?.[makeKey(make)] || {}).filter(([, ages]) => !band || ages[band]).map(([model]) => model);
