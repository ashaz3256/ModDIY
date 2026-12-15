// Mod ideas pages (/ideas, lib/ideas.mjs, docs/IDEAS.md): every £ figure is sourced, plans never go over budget,
// every mod exists in the catalogue, and the pages on disk match the data. No network.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { BUDGETS, CARS, MODS, SOURCES, planFor, pagePath, finderUrl } from '../lib/ideas.mjs';
import { renderAll, renderPage, sitemapBlock, withSitemap } from '../lib/ideas-render.mjs';
import { readModsCatalogue } from '../lib/mods.mjs';
import { ruleFor } from '../public/road-legal.js';
import { CAR_NOTES, CAR_SOURCES } from '../lib/ideas-car-notes.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('every mod is in the mods catalogue and has road-legal lines', async () => {
  const cat = await readModsCatalogue();
  const keys = new Map(cat.categories.flatMap((c) => c.options.map((o) => [o.key, c.id])));
  const ids = new Set();
  for (const m of MODS) {
    assert.ok(!ids.has(m.id), 'duplicate ' + m.id); ids.add(m.id);
    assert.equal(keys.get(m.key), m.cat, m.id + ': ' + m.key + ' is not in category ' + m.cat);
    assert.ok(ruleFor(m.cat, m.key), m.id + ' has no road-legal rule');
    assert.ok(['diy', 'pro'].includes(m.who), m.id);
    assert.ok(m.title && m.why, m.id);
  }
});

test('every price has a linked source, and a mod without one never counts towards a budget', () => {
  for (const m of MODS) {
    if (!m.price) { assert.equal(m.pick, undefined, m.id + ' has no price, so it cannot be in a plan'); continue; }
    const s = SOURCES[m.price.source];
    assert.ok(s, m.id + ' names an unknown source');
    assert.match(s.url, /^https:\/\//);
    assert.ok(Number.isInteger(m.price.from) && m.price.from > 0, m.id);
    if (m.price.to !== null) assert.ok(m.price.to > m.price.from, m.id);
    assert.ok(Number.isInteger(m.pick), m.id);
    assert.ok(m.price.note, m.id);
  }
  // every source is used, so the hub's source list holds nothing stale
  for (const id of Object.keys(SOURCES)) assert.ok(MODS.some((m) => m.price?.source === id), id + ' is unused');
});

test('a plan never goes over its budget and holds one mod per group', () => {
  for (const b of BUDGETS) {
    const { plan, total, alsoFits, later, live } = planFor(b);
    assert.ok(plan.length >= 2, 'under £' + b + ' needs at least two mods');
    assert.equal(total, plan.reduce((s, m) => s + m.price.from, 0));
    assert.ok(total <= b, 'under £' + b + ' adds up to £' + total);
    const groups = plan.filter((m) => m.group).map((m) => m.group);
    assert.equal(new Set(groups).size, groups.length);
    for (const m of alsoFits) assert.ok(m.price.from <= b && !plan.includes(m));
    for (const m of later) assert.ok(m.price.from > b);
    for (const m of live) assert.ok(!m.price);
  }
});

test('every £ on a page comes from the budget, the plan total or a sourced price', async () => {
  const cat = await readModsCatalogue();
  for (const b of BUDGETS) {
    const html = renderPage(CARS[0], b, cat);
    const allowed = new Set(['£' + b.toLocaleString('en-GB'), ...BUDGETS.map((x) => '£' + x.toLocaleString('en-GB'))]);
    allowed.add('£' + planFor(b).total.toLocaleString('en-GB'));
    for (const m of MODS.filter((x) => x.price)) {
      allowed.add('£' + m.price.from.toLocaleString('en-GB'));
      if (m.price.to) allowed.add('£' + m.price.to.toLocaleString('en-GB'));
      for (const n of (m.price.note + SOURCES[m.price.source].name).match(/£[\d,.]+/g) || []) allowed.add(n.replace(/[.,]$/, ''));
    }
    for (const n of html.match(/£[\d,.]+/g)) assert.ok(allowed.has(n.replace(/[.,]$/, '')), 'unsourced figure ' + n + ' under £' + b);
  }
});

test('pages link to the parts finder for the right car, and car slugs are unique', () => {
  assert.equal(new Set(CARS.map((c) => c.slug)).size, CARS.length);
  for (const c of CARS) assert.match(c.slug, /^[a-z0-9-]+$/);
  const u = new URL(finderUrl(CARS[0], 'roof spoiler'), 'http://x');
  assert.equal(u.pathname, '/build');
  assert.equal(u.searchParams.get('car'), CARS[0].finder);
  assert.equal(u.searchParams.get('mod'), 'roof spoiler');
  assert.equal(u.searchParams.get('ref'), 'ideas');
});

test('the pages in public/ideas/ match the data (run node scripts/build-ideas.mjs after changing it)', async () => {
  const files = renderAll(await readModsCatalogue());
  const onDisk = readdirSync(new URL('../public/ideas/', import.meta.url)).filter((n) => n.endsWith('.html')).sort();
  assert.deepEqual(onDisk, Object.keys(files).sort());
  for (const [name, html] of Object.entries(files)) assert.equal(read('public/ideas/' + name), html, name + ' is out of date');
  assert.equal(Object.keys(files).length, CARS.length * BUDGETS.length + 1);
});

test('every page is in the sitemap, each has its own title and canonical, and the home page links to /ideas', async () => {
  const xml = read('public/sitemap.xml');
  for (const c of CARS) for (const b of BUDGETS) assert.ok(xml.includes('https://moddiy.vercel.app' + pagePath(c, b) + '<'), pagePath(c, b));
  assert.ok(xml.includes('https://moddiy.vercel.app/ideas<'));
  // replacing the block keeps the rest of the sitemap and does not repeat it
  const again = withSitemap(xml, '2026-01-01');
  assert.equal(again.split('<!-- ideas pages').length, 2);
  assert.ok(again.includes('/repairs<'));
  assert.ok(sitemapBlock('2026-01-01').includes('/ideas/vw-golf-mk6-under-300<'));
  const files = renderAll(await readModsCatalogue());
  const titles = new Set();
  for (const [name, html] of Object.entries(files)) {
    const t = html.match(/<title>([^<]+)<\/title>/)[1];
    assert.ok(!titles.has(t), 'duplicate title ' + t); titles.add(t);
    const slug = name === 'index.html' ? '' : '/' + name.replace(/\.html$/, '');
    assert.ok(html.includes(`<link rel="canonical" href="https://moddiy.vercel.app/ideas${slug}">`), name);
    assert.ok(html.includes('<script src="/site.js" defer></script>'), name);
    JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  }
  assert.match(read('public/index.html'), /href="\/ideas"/);
});

test('every car has sourced wheel fitment and known-fault notes, with no £ figures', async () => {
  const cat = await readModsCatalogue();
  const used = new Set();
  assert.deepEqual(Object.keys(CAR_NOTES).sort(), CARS.map((c) => c.slug).sort());
  for (const car of CARS) {
    const c = CAR_NOTES[car.slug];
    assert.match(c.wheels.pcd, /^[45]x1\d\d$/, car.slug);
    assert.match(c.wheels.bore, /^\d\d\.\d mm$/, car.slug);
    assert.match(c.wheels.thread, /^M1[24] x 1\.(5|25) (bolts|nuts)$/, car.slug);
    assert.ok(c.notes.length >= 1, car.slug + ' needs at least one known-fault note');
    for (const n of [c.wheels, ...c.notes]) {
      assert.ok(n.sources.length >= 1, car.slug + ' has a note with no source');
      for (const k of n.sources) { assert.ok(CAR_SOURCES[k], car.slug + ' names unknown source ' + k); used.add(k); }
      assert.ok(!/£/.test((n.text || '') + (n.extra || '') + (n.title || '')), car.slug + ' has a £ figure in a note');
    }
    const html = renderPage(car, BUDGETS[0], cat);
    assert.ok(html.includes('Know your ' + car.short), car.slug + ' page has no car notes');
    assert.ok(html.includes(c.wheels.pcd + ' · ' + c.wheels.bore), car.slug + ' page has no wheel fitment');
  }
  for (const [k, s] of Object.entries(CAR_SOURCES)) {
    assert.ok(used.has(k), k + ' is unused');
    assert.match(s.url, /^https:\/\//, k);
  }
});
