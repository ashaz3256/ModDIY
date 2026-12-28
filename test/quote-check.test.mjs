// "Is my garage quote fair?" (/quote-check, docs/QUOTE_CHECK.md): the matcher reads real wording, every price is sourced,
// the verdicts are fair to garages, the MOT figures are sane, and the plate lookup gives nothing away. No network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readCatalogue } from '../lib/builds.mjs';
import { createApp } from '../server.mjs';
import { mockLookup, dvlaLookup } from '../lib/scan/reg.mjs';
import { matchItem, parseQuote, quotedTotal, splitOut } from '../public/quote-match.js';
import { SOURCES as REPAIR_SOURCES, jobByKey } from '../public/repairs.js';
import { COMMON, ITEMS, MARK_INFO, MOT_MAX_FEE, SOURCES, daysLeft, garageMessage, itemByKey, priceIndex, rangeFor, rangeText, reminderIcs, renewFrom, totals, verdict } from '../public/quote-check.js';
import { CHECKS, MANUAL, reasonInfo } from '../public/mot-checks.js';
import { AGE_BANDS, MILE_BANDS, STAT_LABELS, bandFor, makeKey, milesBand, modelsIn, parseMiles, statsFor } from '../public/mot-stats.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const keys = (text) => parseQuote(text).map((l) => l.key);

test('a typed garage quote becomes one line per job, with its price', () => {
  const q = parseQuote('Front brake discs and pads £380\nN/S/F coil spring broken £1,210.50\n2 tyres £180');
  assert.deepEqual(q.map((l) => [l.key, l.price, l.qty]), [['front_pads_discs', 380, null], ['coil_spring', 1210.5, null], ['tyre', 180, 2]]);
  assert.deepEqual(keys('Hi, your car needs rear pads 140 + vat, tracking 50, and a new battery £130\nTotal £348'), ['rear_pads', 'wheel_alignment', 'battery']);
  assert.equal(parseQuote('rear pads 140 + vat')[0].price, 168, 'VAT is added');
  assert.deepEqual(keys('MOT £54.85'), ['mot_test']);
  assert.deepEqual(parseQuote(''), []);
});

test('a price each, two jobs on one line, and a garage name are read the way a person would', () => {
  const read1 = (t) => parseQuote(t).map((l) => [l.key, l.price, l.shared ?? null]);
  assert.deepEqual(read1('2 tyres £85 each'), [['tyre', 170, null]], 'each means for one');
  assert.deepEqual(read1('2 tyres £85 each £170'), [['tyre', 170, null]], 'a total already on the line is not doubled');
  assert.deepEqual(read1('Front pads and 2 tyres £300'), [['front_pads', null, 300], ['tyre', null, 300]], 'one price for two jobs is not given to either');
  assert.deepEqual(read1('front pads and discs, 2 tyres £520'), [['front_pads_discs', null, 520], ['tyre', null, 520]], 'the same with a comma and the price at the end');
  assert.deepEqual(read1('front pads £150, 2 tyres £180'), [['front_pads', 150, null], ['tyre', 180, null]], 'a price each stays with its job');
  assert.deepEqual(read1('Front brake discs and pads £380'), [['front_pads_discs', 380, null]], 'discs and pads stay one job');
  assert.deepEqual(keys('Hi Sam, quote from Best Tyres Ltd\nBattery £130'), ['battery'], 'a garage name is not a job');
});

test('labour, parts and VAT on their own lines are noticed, and so is the total', () => {
  const quote = 'Front pads £60\nLabour £120\nTotal £216';
  assert.equal(splitOut(quote), true); assert.equal(quotedTotal(quote), 216);
  assert.equal(splitOut('Front pads £60'), false); assert.equal(quotedTotal('Front pads £60'), null);
});

test('an MOT result keeps one line per fault and how it was marked', () => {
  const q = parseQuote(`Repair immediately (major defects):
Nearside Front Tyre tread depth below requirements of 1.6mm (5.2.3 (e))
Offside Rear Registration plate lamp inoperative in the case of a single lamp or all lamps (4.7.1 (b) (ii))
Monitor and repair if necessary (advisories):
Front Brake disc worn, pitted or scored, but not seriously weakened (1.1.14 (a) (ii))
Oil leak, but not excessive (8.4.1 (a) (i))`);
  assert.deepEqual(q.map((l) => [l.key, l.mark]), [['tyre', 'major'], ['number_plate_lamp', 'major'], ['front_pads_discs', 'advisory'], ['oil_leak', 'advisory']]);
});

test('something we do not know stays unknown instead of becoming a guess', () => {
  const [l] = parseQuote('flux capacitor £900');
  assert.equal(l.key, null); assert.equal(l.price, 900);
  assert.equal(matchItem('hello there'), null);
});

test('every repair is explained, and every price names a linked source', () => {
  const seen = new Set(), cited = new Set();
  for (const i of ITEMS) {
    assert.ok(!seen.has(i.key), 'twice: ' + i.key); seen.add(i.key);
    assert.ok(i.name && i.what.length > 30 && i.ask.length, i.key);
    if (i.job) assert.ok(jobByKey(i.job), i.key + ' links to a missing repair');
    for (const p of i.prices) {
      assert.ok(p.unit && p.sources.length, i.key);
      for (const s of p.sources) { assert.ok(SOURCES[s], `${i.key} cites unknown source ${s}`); cited.add(s); }
      if (p.low != null) assert.ok(p.low < p.high, i.key);
      if (p.avg != null && p.low != null) assert.ok(p.avg > p.low && p.avg < p.high, i.key);
      assert.ok(rangeText(rangeFor(i, i.prices.indexOf(p))), i.key);
    }
  }
  for (const [id, s] of Object.entries(SOURCES)) { assert.match(s.url, /^https:\/\//, id); if (!REPAIR_SOURCES[id]) assert.ok(cited.has(id), 'never cited: ' + id); }
  for (const i of COMMON) assert.ok(i.short, i.key);
  // every key the matcher can give back has an entry here
  const src = read('public/quote-match.js');
  for (const [, k] of src.matchAll(/^ {2}\['([a-z_]+)'/gm)) if (!['pads', 'pads_discs'].includes(k)) assert.ok(itemByKey(k), 'no entry for ' + k);
});

test('the verdict compares with the range and never accuses the garage', () => {
  const item = itemByKey('front_pads_discs'), r = rangeFor(item), code = (p) => verdict(item, r, p).code;
  assert.deepEqual([code(r.low - 1), code(r.low), code(r.high), code(r.high + 1), code(null)], ['below', 'within', 'within', 'above', 'noprice']);
  assert.equal(verdict(itemByKey('oil_leak'), null, 500).code, 'unknown');
  const weld = itemByKey('corrosion'); assert.equal(verdict(weld, rangeFor(weld), 2000).code, 'compare', 'an average alone gets no verdict');
  const mot = itemByKey('mot_test'); assert.equal(verdict(mot, rangeFor(mot), MOT_MAX_FEE).code, 'within'); assert.equal(verdict(mot, rangeFor(mot), 60).code, 'above');
  const words = read('public/quote-check.js') + read('public/quote-check.html');
  assert.doesNotMatch(words.replace(/^\s*\/\/.*$/gm, ''), /rip[- ]?off|scam|dishonest|cheat|overcharg/i);
});

test('counts, pairs and totals compare like with like', () => {
  const tyre = itemByKey('tyre'); assert.equal(rangeFor(tyre, 0, 2).high, 2 * rangeFor(tyre, 0, 1).high);
  const spring = itemByKey('coil_spring'), pick = (raw) => { const [l] = parseQuote(raw); return spring.prices[priceIndex(spring, l)].unit; };
  assert.equal(pick('broken front spring £200'), 'one spring'); assert.equal(pick('pair of rear springs £300'), 'rear pair');
  assert.equal(rangeFor(spring, 2, 2).high, 325, 'a pair price is not doubled');
  const lines = [{ price: 380, range: { low: 200, high: 500 } }, { price: 90, range: null }, { price: null, range: { low: 1, high: 2 } }];
  assert.deepEqual(totals(lines), { count: 1, quoted: 380, low: 200, high: 500 });
  const text = garageMessage([{ key: 'tyre' }, { key: 'tyre' }, { key: null }], '2015 Ford Fiesta');
  assert.match(text, /2015 Ford Fiesta/); assert.equal(text.match(/New tyre/g).length, 1);
});

test('a dangerous fault says not to drive', () => {
  assert.match(MARK_INFO.dangerous.advice, /Do not drive/);
  assert.deepEqual(Object.keys(MARK_INFO), ['dangerous', 'major', 'minor', 'advisory']);
});

test('MOT dates: days left, the earliest renewal and the calendar file', () => {
  assert.equal(daysLeft('2027-03-14', new Date(2026, 11, 27, 23, 59)), 77);
  assert.equal(daysLeft('2026-12-26', new Date(2026, 11, 27)), -1);
  assert.equal(renewFrom('2027-05-15'), '2027-04-16', 'the example on GOV.UK');
  assert.equal(renewFrom('2027-01-01'), '2026-12-02');
  const ics = reminderIcs('2027-05-15', 'a, b; c', new Date(0));
  assert.match(ics, /DTSTART;VALUE=DATE:20270416\r\nDTEND;VALUE=DATE:20270417\r\n/); assert.match(ics, /for a\\, b\\; c\r\n/);
});

test('the MOT figures are complete and believable', () => {
  const d = JSON.parse(read('public/mot-stats.json'));
  assert.ok(d.tests > 1e6 && d.all.fail > 15 && d.all.fail < 45);
  for (const [make, models] of Object.entries(d.makes)) for (const [model, bands] of Object.entries(models)) for (const [band, s] of Object.entries(bands)) {
    const at = [make, model, band].join(' ');
    assert.ok(AGE_BANDS.some((b) => b.id === band), at); assert.ok(s.n >= 1000, at + ' has too few tests to publish');
    assert.ok(s.fail > 0 && s.fail < 100 && s.top.length, at);
    s.top.forEach(([k, pct], i) => { assert.ok(STAT_LABELS[k], at + ' ' + k); assert.ok(pct <= s.fail && (!i || pct <= s.top[i - 1][1]), at); });
  }
  assert.ok(modelsIn(d, 'FORD').includes('Fiesta')); assert.deepEqual(modelsIn(d, 'NOPE'), []);
  const s = statsFor(d, 'VOLKSWAGEN', 'Golf', 2012, new Date(2026, 11, 27)); assert.equal(s.band, '10-14');
  assert.equal(statsFor(d, 'VOLKSWAGEN', 'Golf', 2026, new Date(2026, 11, 27)), null, 'too new for an MOT');
  assert.ok(!bandFor(1));
});

test('mileage narrows the MOT figures, and falls back to any mileage when there are too few tests', () => {
  assert.deepEqual(['85,000', '85k', ' 85000 miles ', '7.5k', ''].map(parseMiles), [85000, 85000, 85000, 7500, null]);
  for (const bad of ['85', 'lots', '-5000', '12345678', '8 5 k k']) assert.ok(Number.isNaN(parseMiles(bad)), bad);
  assert.deepEqual([1000, 29999, 30000, 120000, 400000].map(milesBand), ['0-30', '0-30', '30-60', '120+', '120+']);
  const d = JSON.parse(read('public/mot-stats.json')), today = new Date(2026, 11, 27);
  let groups = 0;
  for (const [make, models] of Object.entries(d.makes)) for (const [model, bands] of Object.entries(models)) for (const [band, s] of Object.entries(bands)) {
    let n = 0;
    for (const [id, g] of Object.entries(s.miles || {})) {
      const at = [make, model, band, id].join(' '); groups++; n += g.n;
      assert.ok(MILE_BANDS.some((b) => b.id === id), at); assert.ok(g.n >= 1000, at + ' has too few tests to publish');
      assert.ok(g.fail > 0 && g.fail < 100 && g.top.length, at);
      g.top.forEach(([k, pct], i) => { assert.ok(STAT_LABELS[k], at + ' ' + k); assert.ok(pct <= g.fail && (!i || pct <= g.top[i - 1][1]), at); });
    }
    assert.ok(n <= s.n, [make, model, band].join(' ') + ' has more tests by mileage than in all');
  }
  assert.ok(groups > 1000);
  const any = statsFor(d, 'FORD', 'Fiesta', 2014, today), low = statsFor(d, 'FORD', 'Fiesta', 2014, today, 20000), high = statsFor(d, 'FORD', 'Fiesta', 2014, today, 130000);
  assert.deepEqual([any.miles, low.miles, high.miles], [undefined, '0-30', '120+']);
  assert.ok(low.fail < any.fail && any.fail < high.fail); assert.equal(high.ageFail, any.fail);
  const fake = { makes: { X: { Y: { '10-14': { n: 1500, fail: 30, top: [['tyre', 9]] } } } } };
  assert.deepEqual(statsFor(fake, 'X', 'Y', 2014, today, 50000), { of: 'model', band: '10-14', n: 1500, fail: 30, top: [['tyre', 9]] });
});

test('a make and year alone, all a number plate gives, still get MOT figures', () => {
  const d = JSON.parse(read('public/mot-stats.json')), today = new Date(2026, 11, 27);
  assert.deepEqual([makeKey('Volkswagen'), makeKey('Mercedes'), makeKey('Mercedes-Benz'), makeKey('Smart (MCC)')], ['VOLKSWAGEN', 'MERCEDES-BENZ', 'MERCEDES-BENZ', 'SMART']);
  assert.deepEqual(Object.keys(d.ages), AGE_BANDS.map((b) => b.id)); assert.equal(Object.values(d.ages).reduce((n, a) => n + a.n, 0), d.tests, 'every test is in one age group');
  for (const make of Object.keys(d.makes)) assert.ok(d.brands[make], make); assert.ok(!d.brands.MERCEDES);
  for (const rows of [d.ages, ...Object.values(d.brands)]) for (const s of Object.values(rows)) for (const g of [s, ...Object.values(s.miles || {})]) {
    assert.ok(g.n >= 1000 && g.fail > 0 && g.fail < 100); for (const [k] of g.top) assert.ok(STAT_LABELS[k], k);
  }
  const of = (...a) => statsFor(d, ...a)?.of;
  assert.equal(of('Volkswagen', '', 2012, today), 'make'); assert.equal(of('Volkswagen', 'Golf', 2012, today), 'model');
  assert.equal(of('Volkswagen', 'No such model', 2012, today), 'make'); assert.equal(of('Trabant', '', 2012, today), 'all');
  assert.equal(statsFor(d, 'Volkswagen', '', 2012, today, 95000).miles, '90-120'); assert.equal(statsFor(d, 'Volkswagen', '', 2025, today), null, 'too new for an MOT');
  assert.ok(modelsIn(d, 'Volkswagen', '10-14').slice(0, 6).includes('Golf'));
});

test('every reason the page can show has more info: what it is, how to check it, a price or why not, and the rule', () => {
  const d = JSON.parse(read('public/mot-stats.json')), shown = new Set();
  const see = (rows) => { for (const s of Object.values(rows)) for (const g of [s, ...Object.values(s.miles || {})]) g.top.slice(0, 5).forEach(([k]) => shown.add(k)); };
  see(d.ages); Object.values(d.brands).forEach(see); Object.values(d.makes).forEach((m) => Object.values(m).forEach(see));
  assert.ok(shown.size > 25);
  for (const key of new Set([...shown, ...Object.keys(CHECKS)])) {
    assert.ok(STAT_LABELS[key], key + ' is not a reason'); assert.ok(CHECKS[key], key + ' has no check: add one to public/mot-checks.js');
    for (const k of CHECKS[key].items || [key]) assert.ok(itemByKey(k), k);
    const r = reasonInfo(key);
    assert.ok(r.what.length > 20 && r.check.length > 20, key); assert.ok(!/£/.test(r.check), key + ': prices belong in ITEMS'); assert.ok(r.rule.startsWith(MANUAL), key);
    assert.ok(r.prices.length ? r.prices.every((p) => /£\d/.test(p.text) && p.sources.length && p.sources.every((s) => SOURCES[s])) : r.noPrice, key);
    assert.ok(itemByKey(r.quote), key);
  }
  assert.deepEqual(reasonInfo('brake_pads').prices.map((p) => p.text.split(',')[0]), ['Front brake pads', 'Rear brake pads']);
  assert.match(reasonInfo('bulbs').prices[0].text, /fitting: from £11, plus the bulb$/);
  assert.equal(reasonInfo('brake_pads').job, 'front_pads'); assert.equal(reasonInfo('nope'), null);
});

test('the plate lookup gives the car and MOT date, never the plate', async (t) => {
  const start = async (regLookup) => {
    const server = createApp(await readCatalogue(), { providers: { chat: async () => ({}) }, regLookup }).listen(0, '127.0.0.1');
    await new Promise((ok) => server.once('listening', ok));
    t.after(() => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }));
    return (method, body) => fetch('http://127.0.0.1:' + server.address().port + '/api/quote-check/car', { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  };
  assert.equal((await (await start(null))('POST', { reg: 'AB12CDE' })).status, 404);
  const on = await start(mockLookup()), r = await on('POST', { reg: 'ab12 cde' }), j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.vehicle.make, 'Volkswagen'); assert.deepEqual(j.mot, { valid: true, expiry: '2027-03-14' });
  assert.ok(!JSON.stringify(j).includes('AB12'), 'the plate is not echoed back');
  assert.equal((await on('POST', { reg: 'ZZ99ZZZ' })).status, 404); assert.equal((await on('POST', { reg: 'hello' })).status, 400); assert.equal((await on('GET')).status, 405);
  const codes = []; for (let i = 0; i < 62; i++) codes.push((await on('POST', { reg: 'ab12cde' })).status);
  assert.ok(codes.includes(429), 'lookups are limited per connection');
  assert.ok(codes.indexOf(429) >= 50, 'but a room full of people on one Wi-Fi can all use it: ' + codes.indexOf(429));
});

test('a car with no MOT on record is not called failed', async () => {
  const reply = (o) => dvlaLookup({ key: 'k', fetchImpl: async () => new Response(JSON.stringify(o), { status: 200 }) }).lookupMot('AB12CDE');
  assert.deepEqual((await reply({ make: 'KIA', yearOfManufacture: 2025, motStatus: 'No details held by DVLA' })).mot, { valid: null, expiry: null });
  assert.deepEqual((await reply({ make: 'KIA', yearOfManufacture: 2015, motStatus: 'Not valid', motExpiryDate: '2026-01-02' })).mot, { valid: false, expiry: '2026-01-02' });
});

test('the page is wired up, linked and credited', () => {
  const html = read('public/quote-check.html');
  assert.match(html, /modTrack\?\.\('repair_viewed'\)/, 'reuses an existing event, so no database change');
  assert.match(html, /rel="canonical" href="https:\/\/moddiy\.co\.uk\/quote-check"/);
  assert.match(html, /Open Government Licence/); assert.match(html, /esc\(l\.raw\)/, 'what people paste is escaped');
  assert.match(read('server.mjs'), /'\/quote-check': '\/quote-check\.html'/);
  for (const f of ['public/index.html', 'public/repairs.html', 'public/credits.html']) assert.match(read(f), /(?:href|action)="\/quote-check"/, f);
  assert.match(read('public/sitemap.xml'), /\/quote-check</); assert.match(read('public/privacy.html'), /Number plate lookup/);
  assert.match(read('THIRD_PARTY.md'), /Open Government Licence v3/);
});

test('the home page is short, leads with the number plate, then the quote check', () => {
  const html = read('public/index.html'), main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  const words = main.replace(/<p class="notice"[\s\S]*?<\/p>/, '').replace(/<[^>]+>/g, ' ').trim().split(/\s+/).length;
  assert.ok(words <= 130, words + ' words: keep the home page short');
  assert.match(main, /<form class="ask" id="ask" action="\/quote-check">/);
  assert.match(main, /<form class="plate" id="plate" action="\/mot">/);
  assert.ok(main.indexOf('id="plate"') < main.indexOf('id="ask"'), 'the number plate comes first');
  assert.doesNotMatch(main, /<(textarea|input)[^>]*\bname=/, 'neither the quote nor the plate may end up in the address');
  assert.match(html, /sessionStorage\.setItem\('moddiy_reg'/); assert.match(read('public/mot.html'), /sessionStorage\.removeItem\('moddiy_reg'/, 'the plate is dropped once it is used');
  assert.match(html, /sessionStorage\.setItem\('moddiy_quote'/); assert.match(read('public/quote-check.html'), /sessionStorage\.getItem\('moddiy_quote'/);
});
