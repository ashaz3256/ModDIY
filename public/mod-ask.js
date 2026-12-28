// "What would bronze wheels look like on my car?" -> the mods we can draw (/garage, docs/PHOTO_PREVIEW.md).
// Plain rules, no AI call: it costs nothing, answers at once, and never invents a mod. The page shows what was understood as
// chips the visitor can remove, and says plainly when a mod cannot be drawn.
// lib/studio/preview.js uses the colour list too, so a picture can only ever be asked for in words written here.

// ---------- colours that are not on the menu ----------
// id: [label, hex, the words people type]
export const COLOURS = {
  black: ['Black', '#111214', ['black']],
  white: ['White', '#f2f2f0', ['white']],
  silver: ['Silver', '#c4c8cc', ['silver']],
  grey: ['Grey', '#7d8287', ['grey', 'gray']],
  gunmetal: ['Gunmetal', '#4a4f55', ['gunmetal', 'gun metal', 'anthracite', 'graphite']],
  red: ['Red', '#c4161c', ['red']],
  burgundy: ['Burgundy', '#5e1224', ['burgundy', 'maroon', 'dark red']],
  orange: ['Orange', '#e8631a', ['orange']],
  yellow: ['Yellow', '#f2c500', ['yellow']],
  gold: ['Gold', '#b98d3e', ['gold', 'champagne']],
  rose_gold: ['Rose gold', '#b9786a', ['rose gold']],
  bronze: ['Bronze', '#8a6a3f', ['bronze']],
  copper: ['Copper', '#a5562e', ['copper']],
  brown: ['Brown', '#5a3d2b', ['brown']],
  sand: ['Sand', '#cbb892', ['sand', 'beige', 'cream', 'tan']],
  green: ['Green', '#2f7d3b', ['green']],
  dark_green: ['Racing green', '#12392a', ['british racing green', 'racing green', 'dark green', 'forest green']],
  lime: ['Lime green', '#8fd01f', ['lime green', 'lime', 'neon green']],
  teal: ['Teal', '#0f7c80', ['teal', 'turquoise']],
  light_blue: ['Light blue', '#6fb4dc', ['light blue', 'baby blue', 'sky blue', 'pale blue']],
  blue: ['Blue', '#1c4fb0', ['blue']],
  navy: ['Navy', '#16254a', ['navy blue', 'navy', 'dark blue']],
  purple: ['Purple', '#5b2a86', ['purple', 'violet']],
  pink: ['Pink', '#e36a9e', ['pink']],
};
const FINISHES = { gloss: 'gloss', glossy: 'gloss', shiny: 'gloss', satin: 'satin', matte: 'matte', matt: 'matte', mat: 'matte', flat: 'matte' };
// The parts any colour can go on, and the one sentence each picture prompt uses.
const PAINTED = {
  wheels: { part: 'wheels', phrase: (c) => `${c} alloy wheels`, text: (c) => `Paint every wheel you can see, or the wheel covers on it, ${c}. Keep the wheel design, the wheel size and the tyres as they are.` },
  wrap: { part: 'wrap', phrase: (c) => `${c} vinyl wrap`, text: (c) => `Wrap the body paint in ${c} vinyl. Keep trim, glass, lights and wheels as they are.` },
  calipers: { part: 'calipers', phrase: (c) => `${c} brake caliper paint kit`, text: (c) => `Paint the brake calipers visible behind the wheel spokes ${c}. Change nothing else on the wheels.` },
  roof: { part: 'roof', phrase: (c) => `${c} roof vinyl wrap`, text: (c) => `Wrap only the roof panel in ${c} vinyl. Keep the rest of the body its current colour.` },
};
// "wheels:gold" or "wrap:matte-purple" -> an option shaped like those in data/mods-catalogue.json, or null
export function colourOption(key) {
  const m = /^(wheels|wrap|calipers|roof):(?:(gloss|satin|matte)-)?([a-z_]+)$/.exec(String(key));
  if (!m || !Object.hasOwn(COLOURS, m[3])) return null;
  const [name, hex] = COLOURS[m[3]], finish = m[2] || '', words = (finish + ' ' + name).trim();
  const label = words[0].toUpperCase() + words.slice(1).toLowerCase(), p = PAINTED[m[1]], said = label.toLowerCase();
  return { key: m[0], category: m[1], label, note: 'Your colour', swatch: hex, finish: finish || null, finderPhrase: p.phrase(said), preview: { side: 'ext', text: p.text(said) } };
}
// What a pick is called: "Bronze wheels", "Racing green wrap". cat: a category from data/mods-catalogue.json, o: one of its options
export function modName(c, o) {
  if (c.id === 'wheels' || c.id === 'calipers' || (c.id === 'stripes' && !/stripe/i.test(o.label))) return o.label + ' ' + c.label.toLowerCase();
  if (c.id === 'wrap' || c.id === 'mirrors' || (c.id === 'roof' && !/roof/i.test(o.label))) return o.label + ' ' + { wrap: 'wrap', roof: 'roof', mirrors: 'mirrors' }[c.id];
  return c.id === 'ambient' ? o.label + ' cabin lights' : o.label;
}
// The colour here that is nearest to a hex the visitor mixed in the 3D studio
export function nearestColour(hex) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return null;
  const a = rgb(hex), far = (h) => { const b = rgb(h); return 0.3 * (a[0] - b[0]) ** 2 + 0.59 * (a[1] - b[1]) ** 2 + 0.11 * (a[2] - b[2]) ** 2; };
  return Object.entries(COLOURS).sort((x, y) => far(x[1][1]) - far(y[1][1]))[0][0];
}
// the colours the menu already has: its own option (and prompt) is used for these
const ON_MENU = {
  'wheels:black': 'wheels_gloss_black', 'wheels:gloss-black': 'wheels_gloss_black', 'wheels:bronze': 'wheels_bronze', 'wheels:satin-bronze': 'wheels_bronze', 'wheels:silver': 'wheels_silver',
  'wrap:satin-black': 'wrap_satin_black', 'wrap:grey': 'wrap_nardo_grey', 'wrap:blue': 'wrap_deep_blue', 'wrap:gloss-blue': 'wrap_deep_blue', 'wrap:dark_green': 'wrap_british_green',
  'wrap:gloss-dark_green': 'wrap_british_green', 'wrap:red': 'wrap_red', 'wrap:gloss-red': 'wrap_red', 'wrap:white': 'wrap_white', 'wrap:gloss-white': 'wrap_white',
  'calipers:red': 'calipers_red', 'calipers:yellow': 'calipers_yellow', 'calipers:blue': 'calipers_blue', 'roof:black': 'roof_black', 'roof:gloss-black': 'roof_black',
};
const inColour = (cat, { colour, finish }) => { const k = cat + ':' + (finish ? finish + '-' : '') + colour; return ON_MENU[k] || (cat === 'wrap' && !finish ? 'wrap:gloss-' + colour : k); };

// ---------- which photo shows which mod ----------
export const PHOTO_VIEWS = { front: 'front', side: 'side', rear: 'back', interior: 'inside' };
export const SEEN_FROM = {
  front: ['front'], splitter: ['front', 'side'], lights: ['front'], grille: ['front'],
  rear: ['rear'], exhaust: ['rear'], spoiler: ['rear', 'side'], boot: ['rear', 'side'], tint: ['side', 'rear'],
  wheels: ['side', 'front', 'rear'], calipers: ['side', 'front'], wrap: ['front', 'side', 'rear'], roof: ['front', 'side', 'rear'], skirts: ['side', 'front', 'rear'],
  stance: ['side', 'front', 'rear'], trim: ['front', 'side', 'rear'], stripes: ['front', 'rear'], arches: ['front', 'side', 'rear'], mirrors: ['front', 'side'], rack: ['side', 'front', 'rear'],
  ambient: ['interior'], screen: ['interior'],
};
export const shows = (cat, view) => (SEEN_FROM[cat] || []).includes(view);
// The photo that shows most of these mods. Ties go to the photo there already is, then front, side, back, inside.
export function bestView(cats, now = 'front') {
  const order = [now, ...Object.keys(PHOTO_VIEWS).filter((v) => v !== now)], score = (v) => cats.filter((c) => shows(c, v)).length;
  return order.reduce((a, b) => (score(b) > score(a) ? b : a));
}
// the entry on /mod-check that answers "is it legal?" for each kind of mod
export const LEGAL_ID = {
  front: 'body-kit', wheels: 'alloys', wrap: 'wrap', roof: 'roof-wrap', calipers: 'calipers', rear: 'diffuser', spoiler: 'spoiler', splitter: 'splitter', skirts: 'body-kit',
  ambient: 'ambient', stance: 'lowering', trim: 'chrome-delete', tint: 'rear-tint', boot: 'spoiler', exhaust: 'diffuser', stripes: 'decals', arches: 'body-kit', grille: 'body-kit', screen: 'carplay',
};

// ---------- reading what was typed ----------
// Tried in this order, and each match uses up its words, so "roof spoiler" is never also a roof. A rule with `paint` needs a
// colour; `key` is the option; `no` is a mod people ask for that we cannot draw, with what to say about it.
const PARTS = [
  // chrome first: "no chrome" is a mod, not a removal
  { cat: 'trim', key: 'chrome_delete', re: /\b(?:chrome delete|de ?chrom(?:e|ed|ing)|(?:no|remove|delete|black(?:ed)?(?: out)?) (?:the |all the |all )?chrome(?: trim)?|shadow ?line|black(?:ed)?(?: out)?(?: window)? trim)\b/ },
  // asked for often, and not something we can draw
  { no: 'Front window tint', say: 'We only tint the back windows. The front side windows must let 70% of light through.', re: /\b(?:front (?:side )?(?:window )?tints?|tint(?:ed)? (?:the )?front(?: side)?(?: windows?)?|(?:tint(?:ed)? )?windscreen tint|tint(?:ed)? windscreen)\b/ },
  { no: 'Rear light tint', re: /\b(?:(?:smoked?|tint(?:ed)?|black(?:ed out)?|dark) )?(?:tail|rear|back) ?(?:lights?|lamps?)(?: tint)?\b/ },
  { no: 'Underglow', re: /\bunder ?glow\b|\bneons?\b(?! (?:green|yellow|pink|orange))/ },
  { no: 'A different bonnet', re: /\b(?:carbon |vented |black )?(?:bonnet|hood)(?: (?:vents?|scoops?|wrap))?\b/ },
  { no: 'Wheel spacers', re: /\b(?:wheel )?spacers?\b/ },
  { no: 'A steering wheel', re: /\bsteering wheels?\b/ },
  { no: 'Seats', re: /\b(?:bucket |leather |racing )?seats?(?: covers?)?\b/ },
  { no: 'Number plates', re: /\b(?:[34]d |show |number |private )+(?:plates?|reg)\b/ },
  { no: 'Wind deflectors', re: /\b(?:wind|window|rain) (?:deflectors?|visors?)\b/ },
  { no: 'Mud flaps', re: /\bmud ?(?:flaps?|guards?)\b/ },
  { no: 'Badges', re: /\bde ?badg(?:e|ed|ing)\b|\bbadges?\b/ },
  { no: 'Stickers', re: /\b(?:stickers?|decals?|livery|graphics)\b/ },
  { no: 'Raising the car', re: /\b(?:lift kit|lifted|raised?|higher)\b/ },
  // roof things before the roof itself
  { cat: 'spoiler', key: 'spoiler', re: /\broof spoilers?\b/ },
  { cat: 'rack', key: 'roof_box', re: /\broof ?box(?:es)?\b/ },
  { cat: 'rack', key: 'roof_bars', re: /\broof ?(?:bars?|racks?|rails?)\b/ },
  { cat: 'boot', key: 'ducktail', re: /\bduck ?(?:tail|bill)s?(?: spoilers?)?\b/ },
  { cat: 'boot', key: 'boot_lip', re: /\b(?:boot|trunk)(?: lid)?(?: lip)?(?: spoilers?| lip)\b|\blip spoilers?\b/ },
  // "wing mirrors" are mirrors, not a wing
  { cat: 'mirrors', key: 'mirrors_black', re: /\b(?:wing |door |side )?mirrors?(?: (?:caps?|covers?))?\b/, carbon: 'mirrors_carbon' },
  { cat: 'spoiler', key: 'wing', re: /\b(?:gt |rear |big |large |carbon(?: fibre)? |race |racing )*wing\b/ },
  { cat: 'spoiler', key: 'spoiler', re: /\b(?:rear )?spoilers?\b/ },
  { cat: 'rear', key: 'diffuser', re: /\b(?:rear )?dif+users?\b/ },
  { cat: 'exhaust', key: 'exhaust_quad', re: /\b(?:quad|four|4)(?: (?:exits?|tips?|exhausts?|pipes?|tail ?pipes?))+\b/ },
  { cat: 'exhaust', key: 'exhaust_twin', re: /\b(?:(?:twin|dual|double|sports?|loud(?:er)?|new) )*(?:exhausts?(?: tips?| pipes?)?|tail ?pipes?)\b/ },
  { cat: 'splitter', key: 'front_lip', re: /\b(?:front |chin |bumper )lips?\b|\bchin spoilers?\b|\blip kits?\b/ },
  { cat: 'splitter', key: 'front_splitter', re: /\b(?:front )?splitt?ers?\b/ },
  { cat: 'skirts', key: 'side_blades', re: /\bside ?(?:skirts?|blades?)\b|\bskirts\b/ },
  { cat: 'arches', key: 'arches_wide', re: /\b(?:wide|flared|wider) ?(?:body(?: ?kit)?|(?:wheel )?arch(?:es)?)\b|\b(?:arch|fender) (?:flares?|extensions?)\b/ },
  { cat: 'front', key: 'bumper_gti_style', re: /\bgti(?: style)?(?: look)?(?: front)?(?: bumpers?| kit)?\b/ },
  { cat: 'front', key: 'bumper_r_style', also: ['skirts', 'side_blades'], re: /\bbody ?kits?\b/ },
  { cat: 'front', key: 'bumper_r_style', re: /\b(?:front |new |sporty? |r(?: style| line)? )*bumpers?\b/ },
  { cat: 'grille', key: 'grille_black', re: /\b(?:front )?grill?es?\b|\bgrills?\b/ },
  { cat: 'stripes', key: 'stripes_black', white: 'stripes_white', re: /\b(?:racing |gt |viper |bonnet )?stripes?\b/ },
  { cat: 'tint', key: 'tint_rear', re: /\b(?:(?:rear|back|side|dark|privacy|limo|black(?:ed)?(?: out)?) )*(?:window )?(?:tints?|tinted|tinting)(?: (?:the|my|rear|back|side|privacy))*(?: (?:windows?|glass))?\b|\bprivacy glass\b|\b(?:blacked out|dark) windows?\b/ },
  { cat: 'lights', key: 'led_headlights', re: /\b(?:(?:led|smoked|dark|new|black) )*(?:head ?lights?|head ?lamps?)(?: with (?:drls?|led))?\b|\bdrls?\b|\b(?:angel|devil|demon) eyes?\b/ },
  { cat: 'ambient', key: 'ambient_white', blue: 'ambient_blue', light_blue: 'ambient_blue', purple: 'ambient_purple', white: 'ambient_white', re: /\b(?:ambient|mood|footwell)(?: (?:led|interior))*(?: (?:lights?|lighting|leds?))?\b|\binterior (?:leds?|lights?|lighting)\b/ },
  { cat: 'screen', key: 'carplay_screen', re: /\b(?:apple )?car ?play(?: screen)?\b|\bandroid auto\b|\b(?:touch|bigger|big) ?screen\b|\bhead ?unit\b|\binfotainment\b/ },
  { cat: 'stance', key: 'lowered', re: /\b(?:(?:sit|sits|sitting) low(?:er)?|lower(?:ed|ing)?(?: (?:it|springs?|kit|suspension|the car|my car))*|coil ?overs?|slam(?:med)?|stanced?|drop(?:ped)?(?: it)?|bagged|air ?(?:ride|suspension))\b/ },
  // painted parts
  { cat: 'calipers', paint: true, re: /\b(?:brake )?cal+ip+[ae]?rs?\b|\bcal+ip+ers?\b|\bbrakes?\b/ },
  { cat: 'roof', paint: true, re: /\b(?:wrap (?:the |my )?)?roof(?: wrap)?\b/ },
  { cat: 'wheels', paint: true, re: /\b(?:multi ?spoke |five spoke |new |bigger |big |\d\d ?(?:inch|in|")? )*(?:alloy wheels?|alloys?|wheels?|rims?)\b/ },
  { cat: 'wrap', paint: true, re: /\b(?:full |vinyl )*(?:wrap(?:ped|s)?|respray(?:ed)?|paint ?(?:job|work)?|painted|body ?colou?r|colou?r change)\b/ },
];
const COLOUR_RE = new RegExp('\\b(?:' + Object.values(COLOURS).flatMap((c) => c[2]).sort((a, b) => b.length - a.length).join('|').replace(/ /g, ' ?') + ')\\b', 'g');
const colourId = Object.fromEntries(Object.entries(COLOURS).flatMap(([id, c]) => c[2].map((w) => [w.replace(/ /g, ''), id])));
const OFF = /\b(?:no|not|without|remove|removing|lose|undo|delete|drop the|take off|get rid of|minus)\b/;

function clean(text) {
  return ' ' + String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’'`]/g, '').replace(/colour/g, 'color').replace(/nardo(?: gr[ae]y)?/g, 'grey')
    .replace(/[^a-z0-9,.;&+!?\n ]+/g, ' ').replace(/color/g, 'colour').replace(/ +/g, ' ') + ' ';
}

// text: what the visitor typed. now: { category: key } already chosen, so "make them gold" can change the wheels.
// Returns { picks: { category: key }, drop: [category], ask: [category] (a colour is needed), cannot: [{ name, say }] }
export function readAsk(text, now = {}) {
  const out = { picks: {}, drop: [], ask: [], cannot: [] };
  let last = null;                                   // the painted part named most recently: what "them" and "it" mean
  // "black and gold wheels" would be two clauses; "and" only splits when another part follows on its own
  const clauses = clean(text).split(/[,.;&+!?\n]|\band\b|\bwith\b(?! (?:drls?|led))|\bplus\b|\bthen\b|\bbut\b|\balso\b/).map((c) => c.trim()).filter(Boolean);
  let waiting = [];                                  // painted parts with no colour yet: "wheels and calipers in red"
  for (const clause of clauses) {
    let rest = ' ' + clause + ' ';
    const parts = [];
    for (const rule of PARTS) {
      let m;
      while ((m = rule.re.exec(rest))) { parts.push({ rule, at: m.index, end: m.index + m[0].length }); rest = rest.slice(0, m.index) + '_'.repeat(m[0].length) + rest.slice(m.index + m[0].length); if (parts.length > 40) break; }
    }
    // a wrap word beside another painted part is how to do it, not a second mod: "paint the calipers red"
    const others = parts.filter((p) => p.rule.paint && p.rule.cat !== 'wrap');
    const list = parts.filter((p) => !(p.rule.cat === 'wrap' && others.length && !/\bcar\b/.test(clause))).sort((a, b) => a.at - b.at);
    const line = ' ' + clause + ' ', colours = [];
    for (const m of line.matchAll(COLOUR_RE)) {
      // the colour can sit inside a part's own words ("black trim", "dark windows"): those are spoken for
      if (parts.some((p) => m.index >= p.at && m.index < p.end && !p.rule.white && !p.rule.blue)) continue;
      const before = line.slice(0, m.index).trim().split(' ').pop();
      colours.push({ colour: colourId[m[0].replace(/ /g, '')], finish: FINISHES[before] || null, at: m.index });
    }
    // "bronze wheels black roof" puts colours first; "wheels bronze roof black" puts them after
    // (only parts that take a colour count, so "slammed on white wheels" is white wheels)
    const takes = list.filter((p) => p.rule.paint || p.rule.white || p.rule.blue), colourFirst = takes.length && colours.length && colours[0].at < takes[0].at;
    const colourOf = (part) => {
      const i = takes.indexOf(part); if (i < 0) return null;
      return colourFirst ? colours.filter((c) => c.at < part.end && (i === 0 || c.at >= takes[i - 1].end)).pop()
        : colours.find((c) => c.at >= part.at && (i === takes.length - 1 || c.at < takes[i + 1].at));
    };
    const spare = colours.length ? colours[colours.length - 1] : null;
    list.forEach((part, i) => {
      const { rule, at } = part;
      if (rule.no) { if (!out.cannot.some((c) => c.name === rule.no)) out.cannot.push({ name: rule.no, say: rule.say || '' }); return; }
      const from = i ? list[i - 1].end : 0;
      if (rule.key !== 'chrome_delete' && OFF.test(line.slice(from, at))) { out.drop.push(rule.cat); return; }
      const c = colourOf(part) || (list.length === 1 ? spare : null);
      if (rule.paint) {
        last = rule.cat;
        if (c) { out.picks[rule.cat] = inColour(rule.cat, c); for (const w of waiting) out.picks[w] = inColour(w, c); waiting = []; }
        else waiting.push(rule.cat);
        return;
      }
      const carbon = /\bcarbon\b/.test(line.slice(from, list[i + 1]?.at)) && rule.carbon;
      out.picks[rule.cat] = carbon || (c && rule[c.colour]) || rule.key;
      if (rule.also) out.picks[rule.also[0]] ||= rule.also[1];
    });
    // a colour with no part: "make them gold" means the part just named, or the one already chosen; "matte purple" is the car
    if (!list.length && spare) {
      const them = /\b(?:them|those|these)\b/.test(clause), chosen = ['wheels', 'calipers', 'roof'].find((c) => now[c]);
      const cat = waiting.length ? null : them ? last || chosen || 'wheels' : /\bit\b/.test(clause) && last && last !== 'wrap' && !/\bcar\b/.test(clause) ? last : 'wrap';
      if (cat) out.picks[cat] = inColour(cat, spare);
      for (const w of waiting) out.picks[w] = inColour(w, spare);
      waiting = [];
    }
  }
  out.ask = [...new Set(waiting)].filter((c) => !out.picks[c]);
  out.drop = [...new Set(out.drop)].filter((c) => !out.picks[c]);
  return out;
}
// the option key for a part in a colour, for the "which colour?" buttons
export const colourKey = (cat, colour) => inColour(cat, { colour, finish: null });
export const understood = (r) => Boolean(Object.keys(r.picks).length || r.drop.length || r.ask.length || r.cannot.length);
