// What we know about one car for the warm-up timer (docs/WARM_UP.md): what its maker's handbook says about a cold start, and
// whether its engine has a turbo. No page and no network, so it runs in Node tests too.
import { MODELS } from './car-models.js';

// says: the handbook in our own words. sit / freezing: seconds before setting off. `sit` follows the handbook ("straight away"
// is 10 seconds: belt on and go). `freezing` is the handbook's where it gives one, otherwise our own estimate.
const ORNL = 'https://info.ornl.gov/sites/publications/files/pub61263.pdf';          // a US government lab's survey of owner's manuals
const NOW = { sit: 10, freezing: 30 };
export const HANDBOOKS = {
  'AUDI': { ...NOW, says: 'Don’t warm it up standing still. Avoid high revs and full throttle until it is warm.', from: 'Audi Q7 handbook', url: 'http://instruccionesaudi.com/Q7/en_GB/ba/page_00194.htm' },
  'BMW': { ...NOW, says: 'Don’t wait for it to warm up standing still. Set off straight away at moderate revs, because that warms it fastest.', from: 'BMW handbooks, 2006 to 2013', url: ORNL },
  'DACIA': { ...NOW, says: 'Drive carefully until it reaches its normal temperature, rather than letting it warm up standing still.', from: 'Dacia Sandero handbook', url: 'https://user-manual.dacia.com/en/driving/driving-advice-eco-driving' },
  'FIAT': { ...NOW, says: 'Don’t warm it up standing still. Move off straight away, slowly, because that warms it faster.', from: 'Fiat 500C handbook, 2021 on', url: 'https://mycarusermanual.com/fiat/500-c/2-door/2021-2025/starting-and-driving--suggestions-for-driving' },
  'FORD': { sit: 30, freezing: 30, says: 'Don’t idle for more than 30 seconds. Start it and drive away gently.', from: 'Ford’s driving advice', url: ORNL },
  'HYUNDAI': { sit: 20, freezing: 40, says: 'Let it run for 10 to 20 seconds before you set off, and slightly longer when it is very cold.', from: 'Hyundai Elantra handbook, 2010', url: ORNL },
  'MAZDA': { sit: 10, freezing: 30, says: 'Let it idle for about 10 seconds after you start it.', from: 'Mazda6 handbook, 2010', url: ORNL },
  'MERCEDES-BENZ': { ...NOW, says: 'Don’t warm it up standing still.', from: 'Mercedes-Benz maintenance book, 2011', url: ORNL },
  'MINI': { ...NOW, says: 'Don’t let it warm up standing still. Move off straight away at moderate revs.', from: 'MINI handbook, 2011', url: 'https://dealers.miniusa.com/content/dam/mini/PDF/archiveownermanuals/MY11/01402607326_r55_basis_0311_ue_0311__2011.pdf' },
  'NISSAN': { sit: 30, freezing: 60, says: 'Let it idle for at least 30 seconds, then drive at moderate speed for a short distance, especially when it is cold.', from: 'Nissan handbooks, 2008 to 2012', url: ORNL },
  'PEUGEOT': { ...NOW, says: 'In mild weather, don’t leave it to warm up standing still. Move off straight away at moderate speed.', from: 'Peugeot 3008 handbook, 2024', url: 'https://mycarusermanual.com/peugeot/3008/suv/2024-2025/driving' },
  'RENAULT': { ...NOW, says: 'Drive carefully until it reaches its normal temperature, rather than letting it warm up standing still.', from: 'Renault Clio handbook', url: 'https://user-manual.renault.com/en/content/nouvelle-renault-clio/driving/driving-advice-eco-driving/eco-driving' },
  'SEAT': { ...NOW, says: 'Avoid high revs, full throttle and working the engine hard while it is cold, because that can damage it.', from: 'SEAT Ateca handbook, 2025', url: 'https://manuals.co.uk/seat/ateca-2025/manual?p=137' },
  'SKODA': { ...NOW, says: 'Don’t warm it up standing still. Set off as soon as it has started, and avoid high revs and full throttle until it is warm.', from: 'Skoda Fabia handbook', url: 'https://b-auto.net/skoda_fabia-1/starting_and_stopping_the_engine-781.html' },
  'TOYOTA': { sit: 10, freezing: 60, says: 'Avoid long warm-ups. Once it runs smoothly, set off gently. On cold winter days that can take a little longer.', from: 'Toyota handbooks, 1998 to 2008', url: ORNL },
  'VOLKSWAGEN': { ...NOW, says: 'Don’t let it warm up standing still. Set off straight away, once you can see clearly through every window.', from: 'Volkswagen handbooks', url: ORNL },
};
export const handbookFor = (make) => HANDBOOKS[String(make || '').toUpperCase().trim()] || null;

// Petrol engines by maker and size in cc: [turbo 'yes' or 'no', first year, last year]. General knowledge, not from the DVLA, so
// the page says "we think" and people can change it. Sizes sold both ways in the same years (Ford 998, Peugeot 1200, VW 999...)
// are left out on purpose: we ask instead of guessing. Diesels are not here because their turbo makes no difference to the answer.
const E = (list, turbo, from = 0, to = 9999) => list.split(' ').map((cc) => [Number(cc), turbo, from, to]);
const VAG = [...E('1197 1395 1498', 'yes'), ...E('1198', 'no'), ...E('1390', 'no', 0, 2005), ...E('1984', 'yes', 2013)];
const PETROL = {
  'ABARTH': E('1368', 'yes'),
  'AUDI': [...VAG, ...E('999', 'yes'), ...E('1390', 'yes', 2010), ...E('1798', 'yes', 2009)],
  'BMW': [...E('1499 1998 2998', 'yes', 2012), ...E('1995', 'no'), ...E('2979', 'no', 0, 2005), ...E('2979', 'yes', 2010), ...E('1997', 'yes', 2012)],
  'CITROEN': E('998 1360', 'no'),
  'DACIA': [...E('898 1332', 'yes'), ...E('1149', 'no')],
  'FIAT': [...E('1242', 'no'), ...E('875', 'yes')],
  'FORD': [...E('999 1498', 'yes', 2012), ...E('1242 1388 1084 1798', 'no'), ...E('1596', 'no', 0, 2009)],
  'HONDA': [...E('1339 1318 1799 1798', 'no'), ...E('1997 1998', 'no', 0, 2014), ...E('988', 'yes')],
  'HYUNDAI': [...E('1248 1396', 'no'), ...E('1353', 'yes')],
  'KIA': [...E('1248 1396', 'no'), ...E('1353', 'yes')],
  'MAZDA': E('1349 1496 1598 1998 1999', 'no'),
  'MERCEDES-BENZ': [...E('1332 1595', 'yes', 2012), ...E('1991', 'yes', 2012)],
  'MG': [...E('1498', 'no'), ...E('1490', 'yes')],
  'MINI': E('1499 1998', 'yes', 2014),
  'NISSAN': [...E('1240 1386 1598', 'no'), ...E('1197 1332 1618', 'yes'), ...E('999', 'yes', 2017)],
  'PEUGEOT': E('998 1360', 'no'),
  'RENAULT': [...E('898 1197 1332', 'yes', 2012), ...E('1149', 'no')],
  'SEAT': VAG, 'SKODA': VAG, 'VOLKSWAGEN': VAG,
  'SUZUKI': [...E('996 1242 1328 1586', 'no'), ...E('1373', 'yes')],
  'TOYOTA': [...E('998 1296 1299 1329 1496 1598 1794', 'no'), ...E('1618', 'yes')],
  'VAUXHALL': [...E('1229 1389 1398 1796', 'no'), ...E('998 1199', 'no', 0, 2014), ...E('1364', 'no', 0, 2009), ...E('1364', 'yes', 2012), ...E('1399', 'yes')],
  'VOLVO': E('1969 1477', 'yes', 2014),
};
// 'yes', 'no' or null when we cannot tell
export function turboFor({ make, cc, year, engine }) {
  if (engine !== 'petrol' || !cc) return null;
  return (PETROL[String(make || '').toUpperCase().trim()] || []).find(([size, , from, to]) => size === cc && year >= from && year <= to)?.[1] || null;
}

// The maker of a typed car: "vw polo", "Golf GTI" and "2014 Mercedes A Class" all give one. null when the name does not say.
const plain = (s) => ' ' + String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
const ALIAS = { vw: 'VOLKSWAGEN', mercedes: 'MERCEDES-BENZ', merc: 'MERCEDES-BENZ', beemer: 'BMW' };
const MAKES = [...Object.keys(MODELS).map((m) => [plain(m), m]), ...Object.entries(ALIAS).map(([a, m]) => [plain(a), m])];
// a model on its own only counts when it is a proper word and one maker uses it ("Golf", "Fiesta", not "500" or "One")
const owners = {};
for (const [make, models] of Object.entries(MODELS)) for (const m of models) { const k = plain(m); if (/^ [a-z]{4,}/.test(k)) (owners[k] ??= new Set()).add(make); }
const NAMES = Object.entries(owners).filter(([, s]) => s.size === 1).map(([k, s]) => [k, [...s][0]]);
export function makeOf(name) {
  const s = plain(name), found = MAKES.find(([k]) => s.includes(k)) || NAMES.sort((a, b) => b[0].length - a[0].length).find(([k]) => s.includes(k));
  return found ? found[1] : null;
}
