// Reads a garage quote or an MOT result typed or pasted into /quote-check and works out which repair each line is about.
// Pure text matching: no network, no AI, nothing leaves the page. scripts/build-mot-stats.mjs uses the same matchItem()
// to group the DVSA's MOT failure reasons, so the site has one list of what counts as "brake pads".
//
// parseQuote(text) -> [{ raw, key, mark, price, vat, qty, axle, assumedAxle, shared }]
//   key: a repair in public/quote-check.js, or null when we do not know the line
//   mark: 'dangerous' | 'major' | 'minor' | 'advisory' | null, from the headings on an MOT result
//   shared: the one price that was written for several jobs on this line; price is then null for each of them

export const MARKS = ['dangerous', 'major', 'minor', 'advisory'];

const tidy = (s) => String(s || '').toLowerCase()
  .replace(/[‘’]/g, "'")
  .replace(/\(\s*\d+(?:\.\d+)+[^)]*\)?(?:\s*\([a-z]+\))*\)?/g, ' ')     // MOT manual references: (5.2.3 (e))
  .replace(/\bn\s?\/?\s?s\s?\/?\s?([fr])\b/g, (_, e) => 'nearside ' + (e === 'f' ? 'front' : 'rear'))
  .replace(/\bo\s?\/?\s?s\s?\/?\s?([fr])\b/g, (_, e) => 'offside ' + (e === 'f' ? 'front' : 'rear'))
  .replace(/\s+/g, ' ').trim();

// "front", "rear" or null when the line does not say
export function axleOf(text) {
  const t = tidy(text);
  const rear = /\b(rear|back)\b/.test(t.replace(/\bback ?box\b/g, '')), front = /\bfront\b/.test(t);
  return rear && !front ? 'rear' : front && !rear ? 'front' : null;
}

// First match wins, so the order matters: the specific repair goes above the general one.
const RULES = [
  // not a repair: the test itself and garage extras
  ['mot_test', /^(?:(?:class [47] |car )?mot(?: test)?(?: fee)?|mot retest|partial retest|retest)$/],
  // warning lights and emissions
  ['airbag_light', /\bairbags?\b|\bsrs\b|supplementary restraint/],
  ['dpf', /\bdpf\b|particulate filter/],
  ['catalytic_converter', /\bcatalytic\b|\bcat converter\b|\b(?:new|replace(?:ment)?) cat\b/],
  ['lambda_sensor', /\blambda (?:sensor|probe)\b|\b(?:o2|oxygen) sensors?\b/],
  ['abs_sensor', /\babs\b|anti-?lock|electronic stability|\besc\b|\besp\b|wheel speed sensor/],
  ['tpms', /\btpms\b|tyre pressure (?:monitor|sensor|warning)/],
  ['engine_light', /engine (?:management |warning |malfunction )?(?:light|lamp|mil)\b|malfunction indicator|\bmil\b|diagnos|fault code|check engine/],
  ['exhaust', /\bexhaust\b(?!.*(?:emission|smoke|opacity|lambda|carbon monoxide|hydrocarbon))|back ?box|silencer|\bflexi\b/],
  ['emissions', /emission|lambda|carbon monoxide|hydrocarbon|\bsmoke\b|opacity|\begr\b/],

  // rust near a mounting point is a welding job, whichever part it is next to
  ['corrosion', /prescribed area|structural strength/],

  // tyres and wheels
  ['wheel_alignment', /alignment|\btracking\b|geometry/],
  ['wheel_bearing', /wheel bearing|hub bearing/],
  ['wheel_nut', /wheel (?:nut|bolt|stud)s?|road wheels? .*(?:fixing|nut|bolt|stud)|attachment fixing/],
  ['tyre_repair', /puncture|(?:repair|plug|patch).*\btyres?\b|\btyres? (?:repair|plug|patch)/],
  ['tyre', /\bt[yi]res?\b|tread depth|tread pattern|ply or cords|separation or partial failure|different sizes are fitted on the same axle/],

  // brakes
  ['brake_pipe', /brake (?:pipe|line)s?|rigid brake/],
  ['brake_hose', /brake (?:hose|flexi)s?|flexible brake|flexi hose/],
  ['handbrake', /hand ?brake|parking brake|\bepb\b/],
  ['brake_caliper', /cal+iper|excessively binding|\bbinding\b|sticking brake|seized brake/],
  ['pads_discs', /\bdis[ck]s?\b(?!.*clutch).*\bpads?\b|\bpads?\b.*\bdis[ck]s?\b|brake dis[ck]s?|\bdis[ck]s?\b(?!.*clutch)/],
  ['pads', /\bpads?\b(?!.*pedal)|brake linings?|brake shoes?/],
  ['brake_fluid', /brake fluid|brake bleed|bleed (?:the )?brakes/],
  ['brake_performance', /service brake|brake (?:imbalance|efficiency|performance|effort)|brakes? .*(?:imbalance|fluctuat|efficiency|lagging)|brake drum/],

  // steering and suspension
  ['track_rod_end', /track ?rod/],
  ['steering_gaiter', /steering rack|rack gaiter|steering gaiter/],
  ['cv_boot', /constant velocity|\bcv\b|drive ?shaft|(?:cv|outer|inner) (?:boot|gaiter)/],
  ['coil_spring', /coil spring|road spring|(?:front|rear|suspension|broken|snapped) springs?\b|\bsprings?\b(?!.*(?:seat|clip|handbrake))/],
  ['strut_mount', /top ?mount|strut (?:mount|bearing)|macpherson|top bush/],
  ['shock_absorber', /shock|damper|\bstruts?\b/],
  ['drop_link', /drop ?links?|(?:anti-?roll|stabili[sz]er|\barb\b).*(?:link|dust cover|ball joint)|linkage ball joint/],
  ['anti_roll_bar', /anti-?roll|stabili[sz]er bar|\barb\b/],
  ['ball_joint', /ball ?joint/],
  ['suspension_arm', /suspension arm|wishbone|control arm|trailing arm|\blower arm|swivel pin|\bbush(?:es)?\b|suspension joint/],

  // body
  ['corrosion', /corro|\brust|\bweld|\bsills?\b|structural strength|prescribed area|sub-?frame|chassis condition|integral vehicle/],

  // lights, glass and the rest
  ['number_plate_lamp', /(?:number|registration|reg|licen[cs]e) ?plate (?:lamp|light|bulb)/],
  ['number_plate', /(?:number|registration|reg) ?plate/],
  ['headlight_aim', /(?:head ?(?:lamp|light)s?|beam).*(?:\baim|too (?:low|high)|align|adjust|obviously incorrect)|headlamp level/],
  ['headlight_unit', /head ?(?:lamp|light)s?.*(?:lens|unit|assembly|insecure|cloud|polish|restor|product on|intensity|defective|reflector)/],
  ['headlight_bulb', /head ?(?:lamp|light)s?|dipped beam|main beam/],
  ['bulb', /\bbulbs?\b|(?:position|side|brake|stop|fog|revers\w*|tail|indicator|marker) ?(?:lamp|light)s?|direction indicator|side repeater|\bindicators?\b|\blamps?\b/],
  ['washers', /washer(?! fluid leak)|screen ?wash/],
  ['wipers', /wiper/],
  ['windscreen', /windscreen|screen (?:chip|crack)|(?:chip|crack).*(?:screen|glass)|driver'?s? view/],
  ['mirror', /mirror/],
  ['horn', /\bhorn\b|audible warning/],
  ['seat_belt', /seat ?belt|\bbelt (?:buckle|webbing)|webbing/],
  ['oil_leak', /oil leak|leaking.*\boil\b|\boil\b.*leak|fluid leak|leaking excessively/],
  ['fuel_leak', /fuel (?:cap|system|leak|pipe|tank)/],
  ['bodywork', /bumper|body panel|\bdoor\b|bonnet|undertray|other body component/],

  // servicing and bigger jobs garages often add
  ['cambelt', /cam ?belt|timing (?:belt|chain)|\bwater pump/],
  ['clutch', /\bclutch\b/],
  ['battery', /\bbattery\b/],
  ['spark_plugs', /spark ?plugs?/],
  ['cabin_filter', /(?:pollen|cabin|aircon|ac) filter/],
  ['air_filter', /air filter/],
  ['service', /\bservice\b|oil (?:and|&|\+) filter|oil change|oil filter/],
];

// The repair a line is about, as a key, or null.
export function matchItem(text) {
  const t = tidy(text);
  if (!t) return null;
  const hit = RULES.find(([, re]) => re.test(t));
  if (!hit) return null;
  const [key] = hit;
  if (key === 'pads') return axleOf(t) === 'rear' ? 'rear_pads' : 'front_pads';
  if (key === 'pads_discs') return axleOf(t) === 'rear' ? 'rear_pads_discs' : 'front_pads_discs';
  return key;
}

const WORDS = { one: 1, single: 1, two: 2, both: 2, pair: 2, three: 3, four: 4, all: 4 };
function quantity(text) {
  const t = tidy(text);
  const m = /(?:^|\s)(?:x ?([1-4])|([1-4]) ?x)(?=\s|$)/.exec(t) || /^([1-4]) (?!mm\b|series\b)(?=[a-z])/.exec(t);
  if (m) return Number(m[1] || m[2]);
  const w = /\b(one|single|two|both|pair|three|four|all) (?:of |new |x )?(?:the )?(?:front |rear |coil |budget |mid-?range |premium )*(?:tyre|spring|shock|bulb|drop|wheel|ball|track|link|damper)/.exec(t);
  return w ? WORDS[w[1]] : /\bboth (?:sides|fronts|rears)\b|\bpair\b/.test(t) ? 2 : null;
}

// A price in pounds: "£1,234.50", "180 pounds", or a plain number at the end of the line ("front pads 180").
export function priceIn(line) {
  const s = String(line || '');
  const vat = /(?:\+|\bplus\b|\bex(?:c|cl|cluding)?\.?)\s*vat\b/i.test(s);
  const num = (m) => Number(m.replace(/,/g, ''));
  const pounds = [...s.matchAll(/£\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/g)].map((m) => num(m[1]));
  let value = pounds.length ? pounds[pounds.length - 1] : null;                        // "2 x £80 = £160": the last one is the total
  if (value == null) {
    const m = /(\d+(?:\.\d{1,2})?)\s*(?:quid|pounds|gbp)\b/i.exec(s)
      || /(?:^|[\s:=-])(\d{2,4}(?:\.\d{2})?)\s*(?:(?:\+|plus|inc\.?|incl\.?|ex\.?)\s*vat)?\s*$/i.exec(s.replace(/\([^)]*\)/g, ' '));
    if (m) value = num(m[1]);
  }
  if (value == null || !(value > 0) || value > 20000) return null;
  return { price: Math.round((vat ? value * 1.2 : value) * 100) / 100, vat };
}

const heading = (line) => {
  const t = tidy(line);
  if (t.length > 90 || priceIn(line)) return null;
  if (/dangerous (?:defect|fault|problem|item)|^dangerous:?$|do not drive/.test(t)) return 'dangerous';
  if (/major (?:defect|fault|problem|item)|^majors?:?$|repair immediately|^(?:reasons? for )?fail(?:ure|ures|ed)?:?$/.test(t)) return 'major';
  if (/minor (?:defect|fault|problem|item)|^minors?:?$|repair as soon as possible/.test(t)) return 'minor';
  if (/^advisor(?:y|ies)\b|monitor and repair|\(advisor(?:y|ies)\)|advisory (?:notice|item)/.test(t)) return 'advisory';
  return null;
};
const inlineMark = (line) => /\b(dangerous|major|minor|advisory)\b/i.exec(line)?.[1].toLowerCase() || null;

// The words of a line without its prices, for matching: "MOT £54.85" -> "MOT"
const words = (line) => String(line).replace(/£\s?[\d,.]+/g, ' ').replace(/(?:\+|\bplus\b|\binc\w*\.?|\bex\w*\.?)\s*vat\b/gi, ' ').replace(/[\s:=–-]+$/, '').trim();

// One line per repair. Splits on new lines, semicolons and "comma space", but not on "discs and pads" or "£1,200". Part of
// a sentence that is no repair of its own ("Brake disc worn, pitted or scored") stays with the part before it.
function pieces(text) {
  const out = [];
  for (const line of String(text || '').slice(0, 6000).split(/\r?\n|;|•/)) {
    const parts = [];
    for (const part of line.replace(/^\s*(?:[-*–·]|\d{1,2}[.)])\s+/, '').split(/,\s+(?=[a-z0-9£])/i).map((s) => s.trim()).filter(Boolean)) {
      if (parts.length && !matchItem(words(part)) && (!priceIn(part) || !words(part).match(/[a-z]{3}/i))) parts[parts.length - 1] += ', ' + part;
      else parts.push(part);
    }
    // "front pads and discs, 2 tyres £520": one price at the end is for all of them
    const shared = parts.length > 1 && priceIn(parts.at(-1)) && parts.filter((p) => priceIn(p)).length === 1 && parts.every((p) => matchItem(words(p)));
    out.push(...(shared ? [parts.join(' and ')] : parts));
  }
  return out;
}

const NOISE = /^(?:total|sub-?total|vat|labour|parts|deposit|discount|date|mileage|registration|tel|invoice|quote|estimate|hi|hello|thanks|test (?:date|result)|expiry|location|vehicle|car|reg|customer|address|phone|email|thank you|(?:kind |best )?regards)\b/i;

// The jobs named on one line: "front pads and 2 tyres" is two, "front pads and discs" is one. [] when it is a single job.
function jobsIn(line) {
  const axle = axleOf(line), parts = words(line).split(/\s+(?:and|also|plus)\s+|&|\+|\//i).map((s) => s.trim()).filter(Boolean);
  const found = new Map();
  for (const p of parts) { const text = axle && !axleOf(p) ? axle + ' ' + p : p, key = matchItem(p) && matchItem(text); if (key && !found.has(key)) found.set(key, [text, p]); }
  for (const key of [...found.keys()]) if (/_pads$/.test(key) && found.has(key + '_discs')) found.delete(key);
  return found.size > 1 ? [...found].map(([key, [text, part]]) => [key, text, part]) : [];
}

export function parseQuote(text) {
  const out = []; let mark = null;
  for (const raw of pieces(text)) {
    const h = heading(raw), key = matchItem(words(raw));
    if (h && !(key && !/defects?|faults?|advisor|immediately|do not drive/i.test(raw))) { mark = h; continue; }
    if (!key && (NOISE.test(raw) || !/[a-z]{3}/i.test(raw))) continue;
    if (/^(?:quote|quotation|estimate|invoice)\s+(?:from|by)\b/i.test(raw) && !priceIn(raw)) continue;           // "Quote from Best Tyres Ltd"
    const money = priceIn(raw), marked = inlineMark(raw) || mark, several = marked || /\(\d+\.\d/.test(raw) ? [] : jobsIn(raw);
    for (const [k, text, part] of several.length ? several : [[key, raw, raw]]) {
      const axle = axleOf(text), n = quantity(part);
      // "2 tyres £85 each" is £170. With two prices on the line, the last one is already the total
      const each = n > 1 && /\b(?:each|ea|apiece|per (?:tyre|wheel|side|corner))\b/i.test(raw) && (raw.match(/£/g) || []).length < 2;
      out.push({
        raw: raw.slice(0, 160), key: k, mark: marked, price: several.length || !money ? null : each ? Math.round(money.price * n * 100) / 100 : money.price, vat: !several.length && (money?.vat || false), qty: n,
        axle, assumedAxle: !axle && /^(?:front|rear)_pads/.test(k || ''), ...(several.length && money ? { shared: money.price } : {}),
      });
    }
    if (out.length >= 20) break;
  }
  // next to a job we know, a line with no price and no MOT mark is the garage's name, the car or a greeting
  return out.some((l) => l.key) ? out.filter((l) => l.key || l.price || l.mark) : out;
}

// Labour, parts or VAT written on a line of its own, with a price. They belong to the jobs, so the job prices alone look too low.
export const splitOut = (text) => pieces(text).some((l) => /^(?:labour|parts|vat)\b/i.test(l) && priceIn(l));
// The "total" a garage wrote on the quote, if there is one line for it.
export function quotedTotal(text) {
  const line = pieces(text).find((l) => /^total\b/i.test(l));
  return line ? priceIn(line)?.price ?? null : null;
}
