// Guess a car's body shape and rough size from what the customer typed, for the stand-in 3D car (public/car.js).
// Works for any text: a car we know gets its real shape and close-to-real size, anything else gets a hatchback of
// average size, and the customer can change the shape. Sizes are rounded published figures in metres.
// No network call, no paid lookup: a plain table of common UK cars.

export const SHAPES = ['hatchback', 'saloon', 'estate', 'coupe', 'suv'];
export const SHAPE_LABELS = { hatchback: 'Hatchback', saloon: 'Saloon', estate: 'Estate', coupe: 'Coupe', suv: 'SUV' };

// [pattern, shape, length, width, height]; first match wins, so specific names come before general ones
const TABLE = [
  // estates and touring versions first: "Golf estate" is an estate, not a hatch
  [/\b(estate|touring|avant|sports\s*tourer|sportbrake|sw|variant|kombi|tourer|shooting\s*brake)\b/i, 'estate', 4.65, 1.82, 1.48],
  [/\b(convertible|cabrio(let)?|roadster|spider|spyder)\b/i, 'coupe', 4.3, 1.8, 1.32],
  [/\bcoupe\b/i, 'coupe', 4.55, 1.82, 1.38],
  // VW group
  [/\b(vw|volkswagen)\s+up\b|\b(citigo|mii)\b/i, 'hatchback', 3.6, 1.64, 1.5],
  [/\bpolo\b/i, 'hatchback', 4.05, 1.75, 1.46],
  [/\bgolf\b/i, 'hatchback', 4.26, 1.79, 1.46],
  [/\bscirocco\b/i, 'coupe', 4.26, 1.81, 1.4],
  [/\b(passat|arteon|jetta)\b/i, 'saloon', 4.77, 1.83, 1.46],
  [/\b(tiguan|touareg|t-?roc|t-?cross|taigo|kodiaq|karoq|kamiq|ateca|arona|tarraco|q[2-8])\b/i, 'suv', 4.45, 1.84, 1.62],
  [/\b(transporter|caddy|crafter|t[4-7]|sprinter|transit|vivaro|trafic|berlingo|partner|vito)\b/i, 'suv', 4.9, 1.9, 1.95],
  [/\b(fabia|ibiza|a1)\b/i, 'hatchback', 4.05, 1.75, 1.45],
  [/\b(leon|scala|a3)\b/i, 'hatchback', 4.3, 1.8, 1.44],
  [/\boctavia\b/i, 'hatchback', 4.69, 1.83, 1.47],
  [/\bsuperb\b/i, 'saloon', 4.87, 1.86, 1.47],
  [/\b(a4|a5)\b/i, 'saloon', 4.76, 1.85, 1.43],
  [/\b(a6|a7|a8)\b/i, 'saloon', 4.94, 1.89, 1.46],
  [/\btt\b/i, 'coupe', 4.18, 1.83, 1.37],
  // BMW and Mini
  [/\b(m2|m4|m8|z4|[248]\s*series|[248]\d\di)\b/i, 'coupe', 4.6, 1.85, 1.38],
  [/\b(1\s*series|1\d\d[id]|m135i?|m140i?|f20|f40|e87)\b/i, 'hatchback', 4.32, 1.77, 1.42],
  [/\b(3\s*series|3\d\d[ide]|m3|e46|e90|f30|g20)\b/i, 'saloon', 4.71, 1.83, 1.44],
  [/\b(5\s*series|5\d\d[ide]|m5|e39|e60|f10|g30|7\s*series)\b/i, 'saloon', 4.94, 1.87, 1.47],
  [/\b(x[1-7]|ix\d?)\b/i, 'suv', 4.6, 1.88, 1.65],
  [/\bmini\b.*\bcountryman\b|\bcountryman\b/i, 'suv', 4.3, 1.82, 1.56],
  [/\bmini\b|\bcooper\b/i, 'hatchback', 3.86, 1.73, 1.41],
  // Mercedes
  [/\b(a[-\s]?class|a\s?\d{3}|a45)\b/i, 'hatchback', 4.42, 1.8, 1.44],
  [/\b(cla|cls)\b/i, 'saloon', 4.69, 1.83, 1.44],
  [/\b(c[-\s]?class|c\s?\d{3}|c63)\b/i, 'saloon', 4.75, 1.82, 1.44],
  [/\b(e[-\s]?class|e\s?\d{3}|e63|s[-\s]?class)\b/i, 'saloon', 4.95, 1.85, 1.47],
  [/\b(gla|glb|glc|gle|gls|g[-\s]?class|ml)\b/i, 'suv', 4.65, 1.9, 1.66],
  // Ford, Vauxhall
  [/\b(fiesta|ka)\b/i, 'hatchback', 4.04, 1.73, 1.48],
  [/\bfocus\b/i, 'hatchback', 4.38, 1.82, 1.47],
  [/\b(mondeo|insignia|vectra)\b/i, 'saloon', 4.87, 1.85, 1.48],
  [/\bmustang\b/i, 'coupe', 4.79, 1.92, 1.38],
  [/\b(kuga|puma|ecosport|edge|mokka|grandland|crossland)\b/i, 'suv', 4.4, 1.83, 1.6],
  [/\b(ranger|hilux|navara|l200|amarok|d-?max)\b/i, 'suv', 5.3, 1.86, 1.82],
  [/\b(corsa|adam|viva)\b/i, 'hatchback', 4.06, 1.77, 1.44],
  [/\b(astra)\b/i, 'hatchback', 4.37, 1.86, 1.47],
  // French and Italian
  [/\b(clio|208|c3|ds3|500|panda|punto|yaris|micra|swift|i10|i20|picanto|rio|aygo|108|c1|twingo|sandero)\b/i, 'hatchback', 3.95, 1.73, 1.47],
  [/\b(megane|308|c4|tipo|giulietta|i30|ceed|civic|corolla|auris|mazda\s?3|impreza|leaf)\b/i, 'hatchback', 4.37, 1.8, 1.45],
  [/\b(giulia|508|talisman|mazda\s?6|accord|camry|stinger|model\s?3|model\s?s|xe|xf|lexus\s+(is|es|gs)\d*)\b/i, 'saloon', 4.75, 1.85, 1.45],
  [/\b(captur|kadjar|austral|arkana|2008|3008|5008|c5\s?aircross|duster|juke|qashqai|x-?trail|yaris\s?cross|c-?hr|rav-?4|hr-?v|cr-?v|cx-?\d+|tucson|kona|sportage|niro|sorento|santa\s?fe|vitara|outlander|forester|xc\d0|ev6|ioniq\s?5|model\s?[xy]|e-?pace|f-?pace|stelvio|macan|cayenne)\b/i, 'suv', 4.45, 1.84, 1.62],
  // sports and other coupes
  [/\b(mx-?5|gt86|gr86|brz|370z|350z|supra|rcz|911|cayman|boxster|f-?type|nsx|rx-?[78]|evora|elise|exige|gt-?r|skyline|celica|prelude|integra|s2000|corvette|camaro|challenger)\b/i, 'coupe', 4.3, 1.8, 1.3],
  // Land Rover, Jeep, Volvo, Kia, Hyundai fallbacks
  [/\b(range\s?rover|evoque|velar|discovery|defender|freelander|jeep|wrangler|cherokee|compass|renegade|bronco)\b/i, 'suv', 4.8, 1.95, 1.75],
  [/\b(v40|v60|v90)\b/i, 'estate', 4.76, 1.85, 1.43],
  [/\b(s60|s90)\b/i, 'saloon', 4.76, 1.85, 1.43],
  [/\b(focus\s?st|type\s?r|gti|golf\s?r)\b/i, 'hatchback', 4.3, 1.8, 1.44],
  [/\b(suv|4x4|crossover|jeep)\b/i, 'suv', 4.5, 1.85, 1.65],
  [/\b(van|pick-?up|pickup)\b/i, 'suv', 4.9, 1.9, 1.9],
  [/\b(saloon|sedan)\b/i, 'saloon', 4.75, 1.83, 1.45],
  [/\b(hatch|hatchback)\b/i, 'hatchback', 4.2, 1.78, 1.46],
];

// name: what the customer typed. Returns { shape, length, width, height, known }. known: false means we guessed
// a hatchback because we did not recognise the car; say so and let them change the shape.
export function guessShape(name) {
  const text = String(name || '').slice(0, 120);
  for (const [re, shape, length, width, height] of TABLE) if (re.test(text)) return { shape, length, width, height, known: true };
  return { shape: 'hatchback', length: 4.2, width: 1.78, height: 1.46, known: false };
}

// the stand-in spec for public/car.js, with a shape the customer chose replacing the guess (sizes then follow the shape)
const DEFAULTS = { hatchback: [4.2, 1.78, 1.46], saloon: [4.75, 1.83, 1.45], estate: [4.65, 1.82, 1.48], coupe: [4.45, 1.82, 1.36], suv: [4.5, 1.85, 1.65] };
export function standIn(name, chosen) {
  const g = guessShape(name);
  if (chosen && SHAPES.includes(chosen) && chosen !== g.shape) { const [length, width, height] = DEFAULTS[chosen]; return { type: chosen, length, width, height, known: g.known }; }
  return { type: g.shape, length: g.length, width: g.width, height: g.height, known: g.known };
}
