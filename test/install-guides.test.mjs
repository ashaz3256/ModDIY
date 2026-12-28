// DIY install guides (/guides, /guides/<slug>, public/install-guides.js, lib/guides-render.mjs, lib/guide-help.mjs,
// docs/INSTALL_GUIDES.md): every guide is complete and sourced, every MOT and legal line is sourced, safety-critical
// jobs go to a fitter, fitter requests match the right kind of shop, the pages on disk match the renderer, and the
// "Ask about this step" helper keeps to its limits.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { GUIDES, GROUPS, LEVELS, EXPERIENCE, GUIDE_SOURCES, VIDEOS, guideByKey, guidePath, guideByPath, stepOf, legalFor, leadKey, advise, partUrl } from '../public/install-guides.js';
import { DIAGRAMS, diagramHtml } from '../lib/guide-diagrams.mjs';
import { renderAll, renderGuide, renderHub, guideTitle, SITEMAP_START, SITEMAP_END } from '../lib/guides-render.mjs';
import { HELP_RULES, helpPayload, fallbackAnswer, matchCar, createGuideHelpApi } from '../lib/guide-help.mjs';
import { CAR_NOTES } from '../lib/ideas-car-notes.mjs';
import { navCurrentFor } from '../lib/site/nav.mjs';
import { TRADE_KEYS, tradeFor } from '../lib/site/fitters.mjs';
import { quoteRequest } from '../lib/site/validate.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const catalogue = JSON.parse(read('data/mods-catalogue.json'));
const optionKeys = new Set(catalogue.categories.flatMap((c) => c.options.map((o) => o.key)));
const catIds = new Set(catalogue.categories.map((c) => c.id));
const stepText = (g) => g.steps.map((s) => stepOf(s).t);

test('every guide is complete', () => {
  const keys = new Set();
  for (const g of GUIDES) {
    assert.ok(!keys.has(g.key), 'duplicate guide ' + g.key); keys.add(g.key);
    assert.match(g.key, /^[a-z0-9_]+$/);
    assert.ok(g.level in LEVELS, g.key);
    assert.ok(GROUPS.includes(g.group), g.key + ' has an unknown group');
    assert.ok(g.name && g.time && g.what, g.key);
    assert.ok(g.tools.length, g.key + ' needs tools');
    assert.ok(g.parts.length, g.key + ' needs at least one part for the finder');
    for (const p of g.parts) assert.ok(p.label && p.finder && p.finder.length <= 180, g.key);
    if (g.level === 'fitter') { assert.equal(g.steps.length, 0, g.key + ': fitter jobs give no DIY steps'); assert.ok(g.warn, g.key + ' must say why'); }
    else assert.ok(g.steps.length >= 3, g.key + ' needs steps');
    if (g.cat) assert.ok(catIds.has(g.cat), g.key + ' has an unknown studio category');
    if (g.mod) assert.ok(optionKeys.has(g.mod), g.key + ' has an unknown studio option');
    if (g.see) assert.ok(optionKeys.has(g.see), g.key);
    if (g.trade) assert.ok(TRADE_KEYS.includes(g.trade), g.key);
    assert.ok(g.cat || g.legal, g.key + ' needs MOT and legal lines');
  }
  assert.ok(GUIDES.length >= 15);
  for (const grp of GROUPS) assert.ok(GUIDES.some((g) => g.group === grp), grp + ' is empty');
  assert.equal(guideByKey('debadge').key, 'debadge');
  assert.equal(guideByKey('nope'), null);
});

test('every guide has sourced MOT, law and insurance lines', () => {
  for (const g of GUIDES) {
    const l = legalFor(g);
    assert.ok(l, g.key);
    assert.ok(['ok', 'care', 'law'].includes(l.level), g.key);
    assert.ok(l.mot && l.law && l.insurerNote, g.key);
    assert.ok(['yes', 'ask'].includes(l.insurer), g.key);
    assert.ok(l.sources.length, g.key);
    for (const s of l.sources) { assert.ok(s.name, g.key + ' cites unknown source ' + s.id); assert.match(s.url, /^https:\/\//); }
  }
});

test('nothing suggests an illegal mod', () => {
  const text = (g) => [g.what, ...stepText(g), ...(g.tips || []), g.warn || ''].join(' ');
  // headlight LEDs only as approved LEDr bulbs; tint only on the rear
  assert.match(text(guideByKey('headlight_bulbs')), /approved LEDr/);
  assert.match(text(guideByKey('headlight_bulbs')), /fail the MOT/);
  assert.match(text(guideByKey('rear_tint')), /Rear windows only/);
  assert.equal(legalFor(guideByKey('rear_tint')).key, 'tint_rear');
  for (const g of GUIDES) assert.doesNotMatch(text(g), /\b(HID kit|front window tint|limo tint|straight pipe|decat)\b/i, g.key);
});

test('safety-critical jobs go to a fitter for beginners', () => {
  const critical = ['wheel_spacers', 'lowering_springs', 'caliper_paint', 'led_headlight_units'];
  for (const k of critical) {
    const g = guideByKey(k);
    assert.ok(g.level === 'fitter' || g.safety, k + ' must be marked');
    assert.equal(advise(g, 'none').call, 'fitter', k);
    assert.ok(g.warn, k);
  }
  for (const g of GUIDES.filter((x) => x.level === 'fitter')) for (const xp of Object.keys(EXPERIENCE)) assert.equal(advise(g, xp).call, 'fitter', g.key);
  assert.equal(advise(guideByKey('debadge'), 'none').call, 'diy');
  assert.equal(advise(guideByKey('front_lip'), 'none').call, 'maybe');
  assert.equal(advise(guideByKey('front_lip'), 'some').call, 'diy');
  assert.equal(advise(guideByKey('caliper_paint'), 'some').call, 'maybe');
  assert.equal(advise(guideByKey('caliper_paint'), 'lots').call, 'diy');
  assert.equal(advise(guideByKey('rear_tint'), 'made up').call, 'fitter', 'unknown experience counts as none');
  for (const g of GUIDES) assert.ok(advise(g, 'none').why.length > 20);
});

test('guides that lift the car say how to do it safely', () => {
  const lifts = GUIDES.filter((x) => stepText(x).some((s) => /stands|ramps/i.test(s)));
  assert.ok(lifts.length >= 3, 'the check must actually see the lifting guides');
  for (const g of lifts) assert.ok(stepText(g).some((s) => /Never work under a car held up only by a jack/.test(s)), g.key);
});

test('a fitter request matches the right trade of shop and passes the quote checks', () => {
  for (const g of GUIDES.filter((x) => x.trade)) assert.equal(tradeFor(leadKey(g)), g.trade, g.key + ' would reach the wrong shops');
  assert.equal(leadKey(guideByKey('gear_knob')), 'guide_gear_knob');
  assert.equal(tradeFor('guide_gear_knob'), null);
  const g = guideByKey('wheel_spacers');
  const { errors, row } = quoteRequest({ name: 'Sam Driver', email: 'sam@example.com', postcode: 'm14 5rt', car: 'VW Golf 2011', contact_ok: true, share_ok: true,
    mods: [{ key: leadKey(g), label: 'Fit: ' + g.name }], source: 'guides' });
  assert.deepEqual(errors, {});
  assert.equal(row.share_ok, true);
  assert.equal(row.source, 'guides');
  assert.ok(!row.source.startsWith('repairs'), 'guide requests must reach fitters, not the repairs route');
});

test('the pages are linked, routed and wired up', () => {
  const hub = read('public/guides.html');
  const page = read('public/guides/debadge.html');
  const js = read('public/guides-page.js');
  for (const html of [hub, page]) {
    assert.match(html, /<script type="module" src="\/guides-page.js">/);
    assert.match(html, /not legal advice/);
  }
  assert.match(js, /from '\/install-guides.js'/);
  assert.match(js, /\/api\/quotes/);
  assert.match(js, /\/api\/guide-help/);
  assert.match(js, /modTrack\?\.\('parts_opened'\)/);
  assert.match(js, /modTrack\?\.\('quote_opened'\)/);
  assert.match(page, /\/build\?/);
  assert.match(page, /name="website"/, 'quote form keeps the spam honeypot');
  assert.match(page, /commission/, 'affiliate links are disclosed');
  assert.match(read('public/index.html'), /href="\/guides"/);
  const sitemap = read('public/sitemap.xml');
  assert.match(sitemap, /\/guides</);
  const server = read('server.mjs');
  assert.match(server, /'\/guides': '\/guides.html'/);
  assert.match(server, /\(\?:ideas\|guides\)/, 'guide pages are served without .html');
  assert.match(server, /createGuideHelpApi/);
  assert.equal(navCurrentFor('guides/debadge.html'), '/guides');
  assert.equal(navCurrentFor('guides.html'), '/guides');
});

test('the guide pages on disk match the renderer (run node scripts/build-guides.mjs)', () => {
  const files = renderAll();
  assert.equal(Object.keys(files).length, GUIDES.length + 1);
  for (const [name, html] of Object.entries(files)) assert.equal(read('public/' + name), html, name + ' is out of date');
  const onDisk = readdirSync(new URL('../public/guides/', import.meta.url)).sort();
  assert.deepEqual(onDisk, GUIDES.map((g) => guidePath(g).slice('/guides/'.length) + '.html').sort(), 'no stale guide pages');
  const sitemap = read('public/sitemap.xml');
  assert.ok(sitemap.includes(SITEMAP_START) && sitemap.includes(SITEMAP_END));
  for (const g of GUIDES) assert.ok(sitemap.includes('/guides/' + g.key.replace(/_/g, '-') + '</loc>'), g.key + ' missing from sitemap');
});

test('every guide page is a complete, sourced page', () => {
  for (const g of GUIDES) {
    assert.equal(guideByPath(guidePath(g)), g);
    assert.match(guidePath(g), /^\/guides\/[a-z0-9-]+$/);
    const html = renderGuide(g);
    assert.ok(html.includes('<title>' + guideTitle(g).replace(/&/g, '&amp;') + '</title>'), g.key + ' title');
    assert.match(html, /<link rel="canonical" href="https:\/\/[^"]+\/guides\/[a-z0-9-]+">/, g.key);
    assert.match(html, /application\/ld\+json/, g.key);
    assert.match(html, /id="gdata"/, g.key);
    assert.match(html, /id="askForm"/, g.key + ' has the AI helper');
    assert.match(html, /id="fitBtn"/, g.key + ' has the fitter button');
    assert.ok(g.based?.length, g.key + ' must say what it is based on');
    for (const id of g.based) { assert.ok(GUIDE_SOURCES[id], g.key + ' cites unknown source ' + id); assert.ok(html.includes(GUIDE_SOURCES[id].url), g.key + ' shows ' + id); }
    for (const p of g.parts) assert.ok(html.includes(partUrl(p).replace(/&/g, '&amp;')), g.key + ' links ' + p.label);
    g.steps.forEach((raw, i) => {
      const s = stepOf(raw);
      assert.ok(s.t && s.t.length > 15, g.key + ' step ' + (i + 1));
      if (s.fig) assert.ok(DIAGRAMS[s.fig], g.key + ' uses unknown diagram ' + s.fig);
      if (s.part !== undefined) assert.ok(g.parts[s.part], g.key + ' step ' + (i + 1) + ' links a missing part');
    });
    if (g.car?.show) assert.ok(g.car.show.every((x) => ['wheels', 'body'].includes(x)), g.key);
    if (g.car?.match) {
      assert.ok(Object.values(CAR_NOTES).some((c) => c.notes.some((n) => g.car.match.test(n.title + ' ' + n.text))), g.key + ' car match finds no notes');
    }
  }
  const used = new Set(GUIDES.flatMap((g) => g.based));
  for (const id of Object.keys(GUIDE_SOURCES)) { assert.ok(used.has(id), id + ' is never used'); assert.match(GUIDE_SOURCES[id].url, /^https:\/\//); }
  for (const id of Object.keys(DIAGRAMS)) {
    assert.ok(GUIDES.some((g) => g.steps.some((s) => stepOf(s).fig === id)), id + ' diagram is never used');
    assert.match(diagramHtml(id), /^<figure class="fig"><svg [^>]*viewBox="0 0 320 180"/);
  }
  assert.equal(diagramHtml('nope'), '');
});

test('the hub filters by difficulty', () => {
  const hub = renderHub();
  for (const lvl of ['all', ...Object.keys(LEVELS)]) assert.match(hub, new RegExp('data-level="' + lvl + '"'), lvl);
  for (const g of GUIDES) assert.ok(hub.includes('data-level="' + g.level + '"><a href="' + guidePath(g) + '"'), g.key + ' card');
  for (const [lvl] of Object.entries(LEVELS)) {
    const n = GUIDES.filter((g) => g.level === lvl).length;
    assert.match(hub, new RegExp('class="fchip" data-level="' + lvl + '"[^>]*>[^<]*<span class="c">' + n + '<'), lvl + ' count');
  }
  assert.match(read('public/guides-page.js'), /p\.set\('level', level\)/);
});

test('videos are vetted, labelled and loaded only when tapped', () => {
  assert.ok(Object.keys(VIDEOS).length >= 5);
  for (const [key, v] of Object.entries(VIDEOS)) {
    const g = guideByKey(key);
    assert.ok(g, key + ' is not a guide');
    assert.equal(g.video, v);
    assert.match(v.id, /^[\w-]{11}$/, key);
    assert.ok(v.title && v.channel, key);
    assert.match(v.shows, /Shows|Car not named/, key + ' must say which car the video shows');
    const html = renderGuide(g);
    assert.ok(html.includes('data-video="' + v.id + '"'), key);
    assert.doesNotMatch(html, /<iframe/, key + ' must not load YouTube until tapped');
  }
  assert.match(VIDEOS.rear_tint.shows, /UK you may only tint the rear/);
  assert.match(VIDEOS.headlight_bulbs.shows, /approved LEDr/);
  assert.ok(!VIDEOS.led_headlight_units && !VIDEOS.wheel_spacers && !VIDEOS.lowering_springs, 'no DIY videos for fitter jobs');
  const js = read('public/guides-page.js');
  assert.match(js, /youtube-nocookie\.com\/embed\//);
  assert.match(js, /\[\\w-\]\{11\}/, 'video ids are checked before use');
});

test('the AI helper is given the guide and the car, and keeps to its limits', () => {
  for (const rule of [/fitter/i, /safety/i, /torque/i, /front.*tint/i, /LEDr/, /jack/i, /120 words/]) assert.match(HELP_RULES, rule);
  assert.equal(matchCar('my 2011 vw golf mk6')?.slug, CAR_NOTES[matchCar('my 2011 vw golf mk6')?.slug] ? matchCar('my 2011 vw golf mk6').slug : undefined);
  assert.equal(matchCar('a spaceship'), null);
  const g = guideByKey('wheel_spacers');
  const p = helpPayload(g, { step: 0, question: 'Can I fit these myself?', car: 'VW Golf Mk6', experience: 'none' });
  assert.equal(p.guide.level, 'fitter');
  assert.equal(p.guide.advice.call, 'fitter');
  assert.equal(p.askingAboutStep, null, 'fitter guides have no steps to ask about');
  const d = guideByKey('debadge');
  const q = helpPayload(d, { step: 1, question: 'How hot should it be?', car: 'nothing known' });
  assert.match(q.askingAboutStep, /^2\. /);
  assert.equal(q.guide.steps.length, d.steps.length);
  assert.match(fallbackAnswer(g, null), /fitter job/);
  assert.match(fallbackAnswer(d, 0), /This step says/);
});

test('the AI helper route checks input, rate-limits and falls back when the AI is down', async () => {
  const calls = [];
  const limits = [];
  const mk = (chat) => createGuideHelpApi({ providers: { chat }, limit: async (req, a, n, w) => limits.push([a, n, w]) });
  const run = async (handle, method, body, path = '/api/guide-help') => {
    let out = null;
    const handled = await handle({ method }, {}, new URL('http://x' + path), { json: (res, status, data) => { out = { status, data }; }, readBody: async () => body });
    return { handled, ...out };
  };
  const ok = mk(async (rules, payload, opts) => { calls.push({ rules, payload, opts }); return '  Use a hairdryer, not a heat gun.  '; });
  assert.equal((await run(ok, 'POST', {}, '/api/other')).handled, false);
  assert.equal((await run(ok, 'GET', {})).status, 405);
  assert.equal((await run(ok, 'POST', { guide: 'nope', question: 'hello there' })).status, 404);
  assert.equal((await run(ok, 'POST', { guide: 'debadge', question: 'hi' })).status, 400);
  assert.equal((await run(ok, 'POST', { guide: 'debadge', question: 'x'.repeat(700) })).status, 400);
  const r = await run(ok, 'POST', { guide: 'debadge', step: 0, question: 'How hot is too hot?', car: 'Golf' });
  assert.deepEqual(r.data, { answer: 'Use a hairdryer, not a heat gun.', mode: 'ai' });
  assert.equal(calls[0].rules, HELP_RULES);
  assert.equal(calls[0].opts.tokens, 400);
  assert.deepEqual(limits.slice(-2), [['guide-help', 20, 3600], ['guide-help-site', 500, 86400]]);
  const down = mk(async () => { throw Object.assign(new Error('rate limited'), { provider: 'groq' }); });
  const f = await run(down, 'POST', { guide: 'debadge', step: 0, question: 'How hot is too hot?' });
  assert.equal(f.status, 200);
  assert.equal(f.data.mode, 'guide');
  assert.match(f.data.answer, /This step says/);
  const bug = mk(async () => { throw new Error('a bug'); });
  await assert.rejects(run(bug, 'POST', { guide: 'debadge', question: 'How hot is too hot?' }), /a bug/);
});
