// The MOT report (/mot, public/mot-report.js), the car pages (/mot/<car>, lib/mot-pages.mjs), the model guess behind a number
// plate (lib/model-guess.mjs), and the look every page shares.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { SURE, engineKey, fuelGroup, guessModels } from '../lib/model-guess.mjs';
import { motIndex, motPage, renderCar, renderMake, renderRanking, withSitemap } from '../lib/mot-pages.mjs';
import { MOCK_VEHICLES, mockLookup, taxOf } from '../lib/scan/reg.mjs';
import { EASY, reasonInfo } from '../public/mot-checks.js';
import { carName, carSlug, dotsHtml, inHundred, nextTest, placeOf, ranking, reportFor, standsOut } from '../public/mot-report.js';
import { AGE_BANDS } from '../public/mot-stats.js';
import { fixture } from './finder-fixture.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const data = JSON.parse(read('public/mot-stats.json')), DAY = new Date('2026-12-27T12:00:00');
const cars = Object.entries(data.makes).flatMap(([make, models]) => Object.keys(models).map((model) => [make, model]));

test('every report adds up, and only claims what the tests show', () => {
  const home = new Set(EASY.flatMap((e) => e.covers)); let seen = 0;
  for (const [make, model] of cars) for (const since of [2022, 2018, 2014, 2005]) {
    const r = reportFor(data, { make, model, since }, DAY); if (!r) continue; seen++;
    const at = `${make} ${model} ${since}`, { easy, garage, pass } = r.dots;
    assert.equal(easy + garage + pass, 100, at); assert.ok(easy >= 0 && garage >= 0 && pass >= 0, at);
    assert.equal(easy + garage, Math.round(r.fail), at); assert.ok(r.n >= 1000, at + ': too few tests');
    assert.equal(r.easy.length, EASY.length, at);
    for (let i = 1; i < r.easy.length; i++) assert.ok(r.easy[i - 1].share >= r.easy[i].share, at + ': likeliest first');
    assert.ok(r.garage.length <= 5, at);
    for (const g of r.garage) { assert.ok(!home.has(g.key), at + ': ' + g.key + ' is in the home checks'); assert.ok(g.label && g.share <= r.fail, at); }
  }
  assert.ok(seen > 700, seen + ' reports');
  assert.equal((dotsHtml({ easy: 3, garage: 2, pass: 95 }, 'x').match(/<i/g) || []).length, 100);
  assert.equal(inHundred(0.4), 'Fewer than 1 in 100'); assert.equal(inHundred(27.6), '28 in 100');
});

test('mileage gives closer figures, and a car too new for an MOT gets its first test instead', () => {
  const any = reportFor(data, { make: 'FORD', model: 'Fiesta', since: 2014 }, DAY), low = reportFor(data, { make: 'FORD', model: 'Fiesta', since: 2014, miles: 20000 }, DAY), high = reportFor(data, { make: 'FORD', model: 'Fiesta', since: 2014, miles: 130000 }, DAY);
  assert.ok(low.fail < any.fail && any.fail < high.fail); assert.ok(low.miles && high.miles); assert.equal(any.miles, null); assert.equal(high.ageFail, any.fail);
  const iso = (d) => d.toISOString().slice(0, 10);
  assert.equal(iso(nextTest({ expiry: '2027-01-09', registered: '2014-09' }, DAY)), '2027-01-09');
  assert.equal(nextTest({ expiry: '2026-11-02', registered: '2018-06' }, DAY), DAY, 'an MOT that ran out is due now');
  assert.equal(iso(nextTest({ registered: '2025-04' }, DAY)).slice(0, 7), '2028-04'); assert.equal(nextTest({ registered: '2010-04' }, DAY), DAY); assert.equal(nextTest({}, DAY), DAY);
  assert.equal(reportFor(data, { make: 'KIA', since: '2025-04' }, DAY), null, 'no figures for a car with no MOT yet');
  assert.equal(reportFor(data, { make: 'KIA', since: '2025-04' }, nextTest({ registered: '2025-04' }, DAY)).band, AGE_BANDS[0].id);
});

test('the ranking compares cars of the same age, best first', () => {
  for (const { id } of AGE_BANDS) {
    const rows = ranking(data, id); assert.ok(rows.length > 100, id);
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].fail <= rows[i].fail);
    const best = placeOf(data, rows[0].make, rows[0].model, id), worst = placeOf(data, rows.at(-1).make, rows.at(-1).model, id);
    assert.deepEqual([best.place, best.better, worst.place, worst.better], [1, 100, rows.length, 0]);
  }
  assert.equal(placeOf(data, 'FORD', 'Nope', AGE_BANDS[0].id), null);
  for (const [make, model] of cars) for (const { id } of AGE_BANDS) for (const s of standsOut(data, make, model, id)) assert.ok(s.share >= 1 && s.share >= 1.4 * s.usual && s.times >= 1.4, `${make} ${model} ${s.key}`);
  assert.equal(carName('MAZDA', 'Mazda3'), 'Mazda3'); assert.equal(carName('FORD', 'Fiesta'), 'Ford Fiesta');
});

test('the model is only picked for people when the engine and year make it near certain', async () => {
  assert.deepEqual(['PETROL', 'PE', 'HEAVY OIL', 'DI', 'HYBRID ELECTRIC', 'ELECTRICITY', 'GAS'].map(fuelGroup), ['P', 'P', 'D', 'D', 'H', 'E', 'O']);
  assert.equal(engineKey('PETROL', 1390), 'P1390'); assert.equal(engineKey('ELECTRICITY', 0), 'E0'); assert.equal(engineKey('PETROL', null), 'P0');
  const table = { FORD: { P1596: { 2014: { n: 200, models: [['Focus', 120], ['Fiesta', 60]] }, any: { n: 1000, models: [['Focus', 700]] } } } };
  assert.deepEqual(guessModels(table, { make: 'FORD', engine: 'P1596', year: 2014 }), [{ model: 'Focus', share: 60 }, { model: 'Fiesta', share: 30 }]);
  assert.deepEqual(guessModels(table, { make: 'FORD', engine: 'P1596', year: 1999 }), [{ model: 'Focus', share: 70 }], 'any year when that year is missing');
  assert.equal(guessModels(table, { make: 'FORD', engine: 'P1598', year: 2014 })[0].model, 'Focus', '1598 and 1596 are the same engine size');
  for (const q of [{ make: 'FORD', engine: 'P2000', year: 2014 }, { make: 'FORD', engine: 'D1596', year: 2014 }, { make: 'TVR', engine: 'P1596', year: 2014 }, { make: 'FORD', engine: 'P0', year: 2014 }]) assert.deepEqual(guessModels(table, q), []);
  const look = mockLookup(), vw = await look.lookupMot('AB12 CDE'), fiat = await look.lookupMot('CA64ACT');
  assert.ok(vw.models.length >= 2 && vw.models[0].share < SURE, 'a 1.4 VW could be a Golf or a Polo: ask');
  assert.ok(fiat.models.some((m) => m.model === '500')); assert.equal(fiat.vehicle.engine, '1.2'); assert.equal(fiat.vehicle.registered, '2014-09');
  assert.ok(!JSON.stringify([vw, fiat]).match(/AB12|CA64/), 'the plate is never sent back');
  assert.match(read('public/mot.html'), new RegExp('SURE = ' + SURE + '\\b'), 'the page and the server agree on what sure means');
});

test('road tax is read from the DVLA, and unknown words stay unknown', () => {
  assert.deepEqual(taxOf(MOCK_VEHICLES.AB12CDE), { status: 'taxed', due: '2027-06-01' }); assert.deepEqual(taxOf(MOCK_VEHICLES.MD18BMW), { status: 'sorn', due: null });
  assert.equal(taxOf(MOCK_VEHICLES.CA64ACT).status, 'untaxed'); assert.equal(taxOf({ taxStatus: 'Not Taxed for on Road Use' }).status, 'untaxed');
  assert.deepEqual(taxOf({ taxStatus: 'Something new', taxDueDate: 'soon' }), { status: null, due: null }); assert.deepEqual(taxOf(null), { status: null, due: null });
});

test('every car, make and ranking page is complete, and any other name is a 404', async (t) => {
  const names = [...motIndex(data).keys()], titles = new Set(); assert.ok(names.length > 300); assert.equal(new Set(names).size, names.length);
  for (const [make, model] of cars) assert.ok(names.includes(carSlug(make, model)), `${make} ${model} has no page`);
  for (const name of names) {
    const html = await motPage(name), title = /<title>([^<]+)</.exec(html)[1]; assert.ok(!titles.has(title), 'two pages called ' + title); titles.add(title);
    assert.ok(html.includes(`<link rel="canonical" href="https://moddiy.co.uk/mot/${name}">`), name); assert.doesNotMatch(html, /undefined|NaN|\[object/, name);
    assert.match(html, /Open Government Licence v3\.0/, name + ' credits the data'); assert.match(html, /<form class="plate"/, name); assert.match(html, /<body class="light">/);
    for (const [, to] of html.matchAll(/href="\/mot\/([a-z0-9-]+)"/g)) assert.ok(names.includes(to), name + ' links to a missing page: ' + to);
  }
  for (const bad of ['nope', 'ford-', '../server', 'constructor']) assert.equal(await motPage(bad), null, bad);
  const server = createApp(await readCatalogue(), fixture()).listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => { server.close(); server.closeAllConnections(); });
  const get = (p) => fetch(`http://127.0.0.1:${server.address().port}${p}`, { headers: { accept: 'text/html' } });
  for (const p of ['/mot', '/mot/ford-fiesta', '/mot/ford', '/mot/ranking', '/how-it-works']) assert.equal((await get(p)).status, 200, p);
  for (const p of ['/mot/nope', '/mot/ford-fiesta/x', '/mot/FORD']) assert.equal((await get(p)).status, 404, p);
});

test('the car pages say the same thing as the data', () => {
  const html = renderCar(data, 'FORD', 'Fiesta'), row = data.makes.FORD.Fiesta;
  for (const { id } of AGE_BANDS) assert.ok(html.includes(`${Math.round(row[id].fail)} in 100`), id);
  const make = renderMake(data, 'FORD'); for (const model of Object.keys(data.makes.FORD)) assert.ok(make.includes('/mot/' + carSlug('FORD', model) + '"'), model);
  const all = renderRanking(data); for (const [mk, model] of cars) assert.ok(all.includes('/mot/' + carSlug(mk, model) + '"'), mk + ' ' + model);
  const xml = read('public/sitemap.xml'); for (const name of motIndex(data).keys()) assert.ok(xml.includes(`https://moddiy.co.uk/mot/${name}<`), name + ' is missing: run node scripts/build-mot-sitemap.mjs');
  assert.equal(withSitemap(withSitemap(xml, data, '2026-01-01'), data, '2026-01-01').split('<!-- car pages').length, 2, 'one block however often it runs');
  for (const e of EASY) for (const k of e.covers) assert.ok(k, e.key);
  for (const { id } of AGE_BANDS) for (const [k] of data.ages[id].top.slice(0, 10)) assert.ok(reasonInfo(k), k + ' has no advice');
});

test('the figures on the home page and /how-it-works match the data', () => {
  const total = Object.values(data.ages).reduce((s, a) => ({ n: s.n + a.n, fail: s.fail + a.n * a.fail, easy: s.easy + a.n * a.easy[0] }), { n: 0, fail: 0, easy: 0 });
  const fail = Math.round(total.fail / total.n), easy = Math.round(total.easy / total.n), home = read('public/index.html'), how = read('public/how-it-works.html');
  assert.ok(home.includes(`<b>${fail} in 100 cars fail first time.</b> ${easy} of those`), `should be ${fail} and ${easy}`);
  assert.ok(home.includes(`For ${Math.round(data.all.only)} of them, nothing else was wrong.`), 'failed on nothing but home checks: ' + data.all.only);
  assert.ok(data.all.only < data.all.easy[0] && Math.abs(data.all.only / data.all.fail - 1 / 3) < 0.02 && how.includes('One failed MOT in three'), 'about a third of all fails');
  const dots = /<div class="dots"[\s\S]*?<\/div>/.exec(home)[0]; assert.equal((dots.match(/<i class="e">/g) || []).length, easy); assert.equal((dots.match(/<i class="g">/g) || []).length, fail - easy); assert.equal((dots.match(/<i/g) || []).length, 100);
  assert.ok(home.includes(`${cars.length} models ranked`)); assert.ok(how.includes(`${Math.floor(total.n / 1e5) / 10} million`), String(total.n)); assert.ok(how.includes(`>${cars.length}<`));
});

test('every page has the one look, a share picture that exists, and no notes to ourselves', () => {
  const dir = (d) => readdirSync(new URL('../public/' + d, import.meta.url)).filter((f) => f.endsWith('.html')).map((f) => d + f), dark = ['studio.html', 'scan.html', 'garage.html'];
  for (const f of [...dir(''), ...dir('guides/'), ...dir('ideas/')]) {
    const html = read('public/' + f), text = html.replace(/<!--[\s\S]*?-->/g, '');
    if (!dark.includes(f)) { assert.match(html, /<body[^>]*class="light/, f + ' has the old look'); assert.match(html, /\/light\.css/, f); }
    assert.doesNotMatch(text, /hackathon|A:ME|owner to (add|confirm)|check before launch|lawyer to confirm|lorem ipsum/i, f);
    const img = /property="og:image" content="https:\/\/moddiy\.co\.uk\/([^"]+)"/.exec(html); if (img) assert.ok(existsSync(new URL('../public/' + img[1], import.meta.url)), f + ': ' + img[1] + ' does not exist');
  }
});
