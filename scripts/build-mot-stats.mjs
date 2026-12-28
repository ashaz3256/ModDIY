// Builds public/mot-stats.json: what each popular car most often fails its MOT on, by age and mileage (docs/QUOTE_CHECK.md).
//   node scripts/mot-data-download.mjs   (once: 2.9 GB of open data into scratch/mot, git-ignored)
//   node scripts/build-mot-stats.mjs
// Source: DVSA anonymised MOT data, Open Government Licence v3.0. No number plates and no people in it.
// Counted: normal first tests (type NT) of class 4 vehicles with a pass, a fail, or a pass after a fix on the spot (PRS).
// A PRS counts as a fail, because the car did not pass as it arrived. Failure reasons are grouped by matchItem(), the same
// matcher the page uses on people's quotes.
// Mileage: a zero or blank means no reading was taken (DVSA user guide v5.1), and a car of three or more with under 1,000
// miles is nearly always a slip of the keys. Those tests still count for the car's age, but not in any mileage group.
//
// Also writes data/mot-models.json, for the server only: which models a make, engine size, fuel and year usually means. The
// DVLA gives those four for a number plate but never the model (lib/model-guess.mjs).
//   node scripts/build-mot-stats.mjs --test-guess   tries the guesses on a month they were not made from, and writes nothing
import { createReadStream, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { matchItem } from '../public/quote-match.js';
import { AGE_BANDS, MILE_BANDS, bandFor, baseModel, makeKey, milesBand, modelName, statKey } from '../public/mot-stats.js';
import { EASY } from '../public/mot-checks.js';
import { fuelGroup, guessModels } from '../lib/model-guess.mjs';

const DIR = new URL('../scratch/mot/', import.meta.url);
const MIN_TESTS = 1000;   // a car and age with fewer tests than this is left out: the shares would be too shaky
const MIN_MODEL = 5000;   // a model with fewer tests than this in all is left out, to keep the list to cars people drive
const MIN_MILES = 1000;   // a lower reading is not used
const TOP = 10;           // how many reasons to keep per car and age (the page shows the ones a garage has to fix after the ten-minute check)
const MIN_GUESS = 20;     // an engine, fuel and year with fewer cars than this uses the same engine in any year instead
const easyOf = Object.fromEntries(EASY.flatMap((e, i) => e.covers.map((k) => [k, i])));

// every line of a big CSV as a Buffer slice's text; the MOT files have no quoted commas in the columns used here
async function eachLine(file, fn) {
  let rest = '', first = true;
  for await (const chunk of createReadStream(file, { encoding: 'latin1', highWaterMark: 1 << 20 })) {
    const text = rest + chunk; let from = 0, to;
    while ((to = text.indexOf('\n', from)) >= 0) { if (first) first = false; else fn(text.slice(from, to)); from = to + 1; }
    rest = text.slice(from);
  }
  if (rest && !first) fn(rest);
}

function csvRows(file) {
  return readFileSync(new URL(file, DIR), 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((line) =>
    [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"')));
}

// failure reason id -> our stat key ('tyre', 'brake_pads', ...) or 'other'
export function reasonKeys() {
  const items = new Map(csvRows('dft_item_group_extract.csv').filter((r) => r[1] === '4').map((r) => [r[0], { name: r[4], parent: r[2] }]));
  const names = (id) => { const p = []; while (items.has(id) && id !== '0' && p.length < 8) { p.unshift(items.get(id).name); const up = items.get(id).parent; if (up === id) break; id = up; } return p; };
  const out = new Map();
  for (const r of csvRows('dft_item_detail_extract.csv')) {
    if (r[1] !== '4') continue;
    const path = names(r[2]), last = path.slice(-1)[0] || '';
    const key = matchItem(path.slice(-2).join(' ') + ' ' + r[5]) || matchItem(last + ' ' + r[5]) || matchItem(path.join(' '));
    out.set(Number(r[0]), key ? statKey(key) : 'other');
  }
  return out;
}

async function month(name) {
  const cars = new Map(), tests = new Map(), specs = new Map(); // cars: "MAKE|Model|age|miles" -> { n, fail, why: {key: tests}, easy: [tests with any, then per EASY check] }
  await eachLine(new URL(`dft_test_result_extract_${name}.csv`, DIR), (line) => {
    const a = line.split(',');
    if (a[3] !== '4' || a[4] !== 'NT') return;
    const failed = a[5] === 'F' || a[5] === 'PRS';
    if (!failed && a[5] !== 'P') return;
    const age = (Date.parse(a[2]) - Date.parse(a[13])) / (365.25 * 86400000);
    const band = bandFor(age), model = modelName(a[8], a[9]);
    if (!band || !model) return;
    const miles = Number(a[6]) >= MIN_MILES ? milesBand(Number(a[6])) : '';
    const id = `${a[8]}|${model}|${band}|${miles}`;
    let car = cars.get(id); if (!car) cars.set(id, car = { n: 0, fail: 0, why: {}, easy: Array(EASY.length + 1).fill(0) });
    car.n++; if (failed) { car.fail++; tests.set(Number(a[0]), { car, seen: '', easy: 0 }); }
    const spec = `${a[8]}|${model}|${fuelGroup(a[11])}${Number(a[12]) || 0}|${a[13].slice(0, 4)}`;
    specs.set(spec, (specs.get(spec) || 0) + 1);
  });
  const keys = reasonKeys(); let reasons = 0, known = 0;
  await eachLine(new URL(`dft_test_item_extract_${name}.csv`, DIR), (line) => {
    const a = line.split(',', 3);
    if (a[2] !== 'F' && a[2] !== 'P') return;
    const t = tests.get(Number(a[0])); if (!t) return;
    const key = keys.get(Number(a[1])) || 'other';
    reasons++; if (key !== 'other') known++;
    if (t.seen.includes('|' + key + '|')) return;      // count each reason once per test, however many tyres
    t.seen += '|' + key + '|';
    t.car.why[key] = (t.car.why[key] || 0) + 1;
    const e = easyOf[key]; if (e === undefined) t.garage = true;                    // something else was wrong as well
    if (e === undefined || t.easy & (1 << e)) return;                              // each check once per test too
    if (!t.easy) t.car.easy[0]++;
    t.easy |= 1 << e; t.car.easy[e + 1]++;
  });
  let only = 0; for (const t of tests.values()) if (t.easy && !t.garage) only++;  // failed on nothing but things you can check at home
  return { name, cars: [...cars], specs: [...specs], reasons, known, only };
}

if (!isMainThread) parentPort.postMessage(await month(workerData));
else {
  const months = readdirSync(DIR).map((f) => /^dft_test_result_extract_(\d{6})\.csv$/.exec(f)?.[1]).filter(Boolean).sort();
  if (!months.length) throw new Error('No data in scratch/mot. Run node scripts/mot-data-download.mjs first.');
  const parts = await Promise.all(months.map((m) => new Promise((ok, no) => {
    new Worker(fileURLToPath(import.meta.url), { workerData: m }).once('message', ok).once('error', no);
  })));
  // model names common enough to be a family of their own, per make
  const count = {};
  for (const p of parts) for (const [id, c] of p.cars) { const [make, model] = id.split('|'); (count[make] ??= {})[model] = (count[make][model] || 0) + c.n; }
  const families = Object.fromEntries(Object.entries(count).map(([make, m]) => [make, new Set(Object.keys(m).filter((k) => m[k] >= MIN_TESTS))]));
  const blank = () => ({ n: 0, fail: 0, why: {}, easy: Array(EASY.length + 1).fill(0) });
  const add = (map, id, c) => {
    const all = map.get(id) || blank();
    all.n += c.n; all.fail += c.fail; c.easy.forEach((v, i) => { all.easy[i] += v; });
    for (const [k, v] of Object.entries(c.why)) all.why[k] = (all.why[k] || 0) + v;
    map.set(id, all);
  };
  const cars = new Map(), brandAges = new Map(), ages = new Map(), byMiles = new Map(); let reasons = 0, known = 0;
  for (const p of parts) {
    reasons += p.reasons; known += p.known;
    for (const [rawId, c] of p.cars) {
      const [rawMake, rawModel, band, miles] = rawId.split('|');
      const id = [makeKey(rawMake), baseModel(rawModel, families[rawMake]), band].join('|');
      const make = id.split('|')[0];
      for (const [map, key] of [[cars, id], [brandAges, make + '|' + band], [ages, band]]) { add(map, key, c); if (miles) add(byMiles, key + '|' + miles, c); }
    }
  }
  const pct = (a, b) => Math.round((1000 * a) / b) / 10;
  const most = (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1);   // equal reasons in A to Z order, so a rebuild gives the same file
  // which models an engine, fuel and year usually means: { MAKE: { 'P1390': { 2012: [[model, cars], ...], any: [...] } } }
  const guessTable = (use) => {
    const raw = {}, out = {};
    for (const p of use) for (const [id, c] of p.specs) {
      const [rawMake, rawModel, engine, year] = id.split('|'), make = makeKey(rawMake), model = baseModel(rawModel, families[rawMake]);
      for (const y of [year, 'any']) { const o = (((raw[make] ??= {})[engine] ??= {})[y] ??= {}); o[model] = (o[model] || 0) + c; }
    }
    for (const make of Object.keys(raw).sort()) for (const engine of Object.keys(raw[make]).sort()) for (const [y, o] of Object.entries(raw[make][engine])) {
      const n = Object.values(o).reduce((a, b) => a + b, 0); if (n < MIN_GUESS) continue;
      const list = Object.entries(o).sort(most).slice(0, 6).filter(([, c]) => c / n >= 0.01);
      ((out[make] ??= {})[engine] ??= {})[y] = { n, models: list };
    }
    return out;
  };
  if (process.argv.includes('--test-guess')) {
    const held = parts[parts.length - 1], table = guessTable(parts.slice(0, -1)), hit = { n: 0, first: 0, three: 0, six: 0, sure: 0, sureRight: 0 };
    for (const [id, c] of held.specs) {
      const [rawMake, rawModel, engine, year] = id.split('|'), model = baseModel(rawModel, families[rawMake]);
      const list = guessModels(table, { make: rawMake, engine, year }), i = list.findIndex((g) => g.model === model);
      hit.n += c; if (i === 0) hit.first += c; if (i >= 0 && i < 3) hit.three += c; if (i >= 0) hit.six += c;
      if (list[0]?.share >= 90) { hit.sure += c; if (i === 0) hit.sureRight += c; }
    }
    console.log(`${hit.n.toLocaleString('en-GB')} cars tested in ${held.name}: first guess right ${pct(hit.first, hit.n)}%, in the first three ${pct(hit.three, hit.n)}%, in the list ${pct(hit.six, hit.n)}%. When at least 90% sure (${pct(hit.sure, hit.n)}% of cars) it was right ${pct(hit.sureRight, hit.sure)}% of the time.`);
    process.exit(0);
  }
  const total = blank(), makes = {}, popular = {};
  const summary = (c, top = TOP) => ({ n: c.n, fail: pct(c.fail, c.n), top: Object.entries(c.why).filter(([k]) => k !== 'other').sort(most).slice(0, top).map(([k, v]) => [k, pct(v, c.n)]) });
  // easy: the share of tests that failed on something you can check at home, then the share for each check in EASY (only the
  // four big ones for a mileage group, to keep the file small)
  const withMiles = (id, c, top) => {
    const row = { ...summary(c, top), easy: c.easy.map((v) => pct(v, c.n)) };
    for (const m of MILE_BANDS) { const g = byMiles.get(id + '|' + m.id); if (g && g.n >= MIN_TESTS) (row.miles ??= {})[m.id] = { ...summary(g, 8), easy: g.easy.slice(0, 5).map((v) => pct(v, g.n)) }; }
    return row;
  };
  for (const [id, c] of cars) {
    const [make, model, band] = id.split('|');
    total.n += c.n; total.fail += c.fail; c.easy.forEach((v, i) => { total.easy[i] += v; });
    for (const [k, v] of Object.entries(c.why)) total.why[k] = (total.why[k] || 0) + v;
    if (c.n < MIN_TESTS) continue;
    ((makes[make] ??= {})[model] ??= {})[band] = withMiles(id, c);
    popular[make + '|' + model] = (popular[make + '|' + model] || 0) + c.n;
  }
  for (const [make, models] of Object.entries(makes)) {
    for (const model of Object.keys(models)) if (popular[make + '|' + model] < MIN_MODEL) delete models[model];
    if (!Object.keys(models).length) delete makes[make];
  }
  // makes in A to Z order, each make's models with the most tested first
  const sorted = Object.fromEntries(Object.keys(makes).sort().map((make) => [make, Object.fromEntries(
    Object.entries(makes[make]).sort((a, b) => popular[make + '|' + b[0]] - popular[make + '|' + a[0]])
      .map(([model, bands]) => [model, Object.fromEntries(AGE_BANDS.filter((b) => bands[b.id]).map((b) => [b.id, bands[b.id]]))]))]));
  // any model of a make, and any make: for a number plate, because the DVLA does not say which model it is
  const byAge = (map, prefix, top) => Object.fromEntries(AGE_BANDS.filter((b) => map.get(prefix + b.id)?.n >= MIN_TESTS).map((b) => [b.id, withMiles(prefix + b.id, map.get(prefix + b.id), top)]));
  const brands = Object.fromEntries([...new Set([...brandAges.keys()].map((k) => k.split('|')[0]))].sort().map((make) => [make, byAge(brandAges, make + '|')]).filter(([, rows]) => Object.keys(rows).length));
  const out = { months, tests: total.n, all: { ...summary(total), top: Object.entries(total.why).filter(([k]) => k !== 'other').sort(most).slice(0, 12).map(([k, v]) => [k, pct(v, total.n)]), easy: total.easy.map((v) => pct(v, total.n)),
    only: pct(parts.reduce((n, p) => n + p.only, 0), total.n) },
    ages: byAge(ages, '', 40), brands, makes: sorted };   // every reason for each age, so one model can be compared with all cars that old
  writeFileSync(new URL('../public/mot-stats.json', import.meta.url), JSON.stringify(out) + '\n');
  writeFileSync(new URL('../data/mot-models.json', import.meta.url), JSON.stringify(guessTable(parts)) + '\n');
  console.log(`${total.n.toLocaleString('en-GB')} tests, ${pct(total.fail, total.n)}% failed first time; ${pct(known, reasons)}% of ${reasons.toLocaleString('en-GB')} failure reasons recognised`);
  console.log(`${Object.values(sorted).reduce((n, m) => n + Object.keys(m).length, 0)} models, ${Object.values(sorted).flatMap((m) => Object.values(m)).reduce((n, b) => n + Object.keys(b).length, 0)} car-and-age groups with ${MIN_TESTS}+ tests, ${Object.values(sorted).flatMap((m) => Object.values(m)).flatMap((b) => Object.values(b)).reduce((n, r) => n + Object.keys(r.miles || {}).length, 0)} mileage groups inside them`);
}
