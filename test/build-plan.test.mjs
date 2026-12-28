// "Your build plan" (/plan, docs/BUILD_PLAN.md): every mod on the photo page gets a place, honest advice, sourced rules and only
// sourced prices; the link carries the car and mods and nothing else; and nothing typed in a link can put words on the page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildPlan, planQuery, readPlan, toolNames } from '../lib/build-plan.mjs';
import { renderPlan } from '../lib/build-plan-page.mjs';
import { MODS as PRICED, SOURCES } from '../lib/ideas.mjs';
import { GUIDES } from '../public/install-guides.js';
import { quoteRequest } from '../lib/site/validate.mjs';
import { readCatalogue } from '../lib/builds.mjs';
import { createApp } from '../server.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const catalogue = JSON.parse(read('data/mods-catalogue.json')), q = (s) => new URLSearchParams(s), plan = (mods, xp = 'none') => buildPlan(readPlan(q({ mods, xp }))), names = (l) => l.map((m) => m.name);

test('every mod we offer can go in a plan, with who fits it, its rules and a kind of shop', () => {
  for (const c of catalogue.categories) for (const o of c.options) {
    const { mods: [m], ...p } = plan(o.key); assert.equal(m.key, o.key); assert.ok(m.stage && m.why && m.trade, o.key); assert.ok(['diy', 'maybe', 'fitter'].includes(m.call), o.key);
    assert.ok(m.rule.mot && m.rule.law && m.rule.sources.every((s) => /^https:/.test(s.url)), o.key + ' needs sourced rules'); assert.equal(p.counts.all, 1);
    assert.equal(quoteRequest({ mods: [{ key: m.leadKey, label: m.name }] }).errors.mods, undefined, o.key);
  }
  for (const key of ['wheels:gold', 'wrap:satin-purple']) assert.equal(plan(key).mods.length, 1, key + ': a colour that is not on the menu');
});

test('the order makes sense: ride height, wheels, body, colour, then glass and the cabin', () => {
  const p = plan('tint_rear,wrap_satin_black,carplay_screen,front_lip,wheels_bronze,calipers_red,lowered');
  assert.deepEqual(names(p.mods), ['Lowered suspension', 'Red calipers', 'Bronze wheels', 'Front lip', 'Satin black wrap', 'Rear tint', 'Touchscreen']); assert.deepEqual(p.mods.map((m) => m.n), [1, 2, 3, 4, 5, 6, 7]);
  assert.match(p.mods[0].order, /First.*wheel alignment/); assert.match(p.mods[4].order, /After the body parts/); assert.equal(plan('wrap_satin_black').mods[0].order, '', 'no "after" when there is nothing to come after');
});

test('safety jobs go to a fitter whoever is asking, and experience only ever loosens the rest', () => {
  const rank = { fitter: 0, maybe: 1, diy: 2 }, every = catalogue.categories.map((c) => c.options[0].key).join(','), by = (xp) => new Map(plan(every, xp).mods.map((m) => [m.key, rank[m.call]])), none = by('none'), lots = by('lots');
  for (const xp of ['none', 'some', 'lots', 'made up']) assert.equal(plan('lowered', xp).mods[0].call, 'fitter', xp);
  for (const [k, n] of none) assert.ok(lots.get(k) >= n, k); assert.equal(plan('front_lip', 'made up').mods[0].call, plan('front_lip', 'none').mods[0].call);
});

test('only prices with a named source are shown, and the total only adds up the way we suggest doing each job', () => {
  const p = plan(catalogue.categories.map((c) => c.options[0].key).join(','));
  for (const m of p.mods) for (const x of m.prices) { assert.ok(x.source?.name && /^https:/.test(x.source.url), m.key); assert.ok(PRICED.some((r) => r.id === x.id && SOURCES[r.price.source] === x.source), m.key); }
  assert.equal(p.total.from, p.total.mods.reduce((n, m) => n + m.price.from, 0));
  const paint = plan('calipers_red').mods[0]; assert.equal(paint.call, 'fitter'); assert.equal(paint.price, null, 'a tin of paint is not the price of having it done'); assert.equal(plan('calipers_red').total, null);
  const html = renderPlan(q({ mods: 'grille_black' })); assert.doesNotMatch(html, /£/); assert.match(html, /don’t have a price we trust/);
});

test('tools: one list, each tool once, only for the jobs you might do yourself', () => {
  const p = plan('front_lip,boot_lip,ambient_blue,lowered,wrap_satin_black', 'some'), list = p.tools.map((t) => t.name.toLowerCase());
  assert.equal(new Set(list).size, list.length); assert.ok(p.tools[0].for.length > 1, 'the most useful tool comes first'); assert.ok(!p.tools.some((t) => t.for.includes('Lowered suspension') || t.for.includes('Satin black wrap')));
  assert.deepEqual(plan('lowered').tools, []);
  // a guide's line that lists several tools has to be split up here, or the same tool is listed twice
  const common = { 'Isopropyl alcohol (IPA)': /\bIPA\b/, 'Microfibre cloths': /microfibre/i, 'Plastic trim tools': /trim tool/i, 'Cable ties': /^(new )?cable ties/i, 'Masking tape': /masking tape/i, 'Drill and bits': /^drill/i };
  for (const g of GUIDES) for (const t of g.tools.flatMap(toolNames)) for (const [name, re] of Object.entries(common)) assert.ok(!re.test(t) || t === name, `${g.key}: "${t}" is ${name} again`);
});

test('the link: car and mods survive the round trip, anything else is dropped', () => {
  const a = readPlan(q('car=Ford+Fiesta&mods=wheels:gold,lowered,nonsense,wheels_bronze,,lowered&xp=lots&photo=data:x&image=1'));
  assert.deepEqual(a.picks.map((p) => p.key), ['wheels:gold', 'lowered'], 'one per kind, the first wins'); assert.deepEqual(a.unknown, ['nonsense']); assert.equal(planQuery(a), 'car=Ford+Fiesta&mods=wheels%3Agold%2Clowered&xp=lots'); assert.deepEqual(readPlan(q(planQuery(a))).picks, a.picks);
  for (const car of ['AB12 CDE', 'Fiesta me@example.com', 'Golf 07700 900123']) { const r = readPlan(q({ car, mods: 'lowered' })); assert.equal(r.car, '', car); assert.ok(r.carLeftOut); assert.ok(!renderPlan(q({ car, mods: 'lowered' })).includes(car), car); }
  const bad = '"><script>alert(1)</script>', html = renderPlan(q({ car: bad, mods: 'lowered,' + bad, xp: bad })); assert.ok(!html.includes('<script>alert') && !html.includes('"><scr')); assert.match(renderPlan(q({ mods: bad })), /don’t recognise/);
  assert.equal(readPlan(q({ mods: Array.from({ length: 500 }, (_, i) => 'x' + i).join(',') })).unknown.length, 48, 'a huge link is cut short');
});

test('the page: printable, says the photo is not in it, kept out of search, and reached from the photo page', async (t) => {
  const html = renderPlan(q('car=VW+Golf&mods=lowered,front_lip,wheels_bronze')), garage = read('public/garage.html'), js = read('public/plan-page.js');
  assert.match(html, /@media print/); assert.match(html, /photo isn’t part of this plan or its link/); assert.doesNotMatch(html, /<img|data:image/); assert.match(html, /name="robots" content="noindex"/); assert.match(html, /isn’t legal advice/); assert.match(html, /name="website"/, 'the fitter form keeps its trap for scripts');
  assert.match(html, /\/guides\/front-lip\?car=VW\+Golf/); assert.match(html, /\/build\?car=VW\+Golf&amp;mods=/); assert.match(html, /id="qOk"/); assert.doesNotMatch(renderPlan(q('')), /noindex/);
  assert.match(garage, /id="plan" href="\/plan"/); assert.match(garage, /goes in its address|go in its address/); assert.doesNotMatch(js, /photo'|image/, 'the plan page never touches the picture');
  const app = createApp(await readCatalogue(), {}); await new Promise((r) => app.listen(0, '127.0.0.1', r)); t.after(() => { app.close(); app.closeAllConnections(); });
  const r = await fetch(`http://127.0.0.1:${app.address().port}/plan?mods=lowered`); assert.equal(r.status, 200); assert.match(r.headers.get('cache-control'), /private/); assert.match(await r.text(), /Lowered suspension/);
});
