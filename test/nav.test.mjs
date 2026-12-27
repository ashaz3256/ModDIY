import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FOOTER_RE, MAIN_NAV, NAV_RE, footerHtml, navCurrentFor, navHtml } from '../lib/site/nav.mjs';

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.html') ? [join(d, e.name)] : []);

test('every page has the same main menu (run node scripts/sync-nav.mjs after changing lib/site/nav.mjs)', () => {
  const off = [];
  for (const file of walk(PUBLIC)) {
    const m = readFileSync(file, 'utf8').match(NAV_RE);
    if (m && m[0] !== navHtml(navCurrentFor(relative(PUBLIC, file)))) off.push(relative(PUBLIC, file));
  }
  assert.deepEqual(off, []);
});

test('the menu marks the page you are on', () => {
  assert.match(navHtml('/repairs'), /<a href="\/repairs" aria-current="page">Repairs<\/a>/);
  assert.equal((navHtml('/repairs').match(/aria-current/g) || []).length, 1);
  assert.doesNotMatch(navHtml('/guides'), /aria-current/, 'a page outside the menu marks nothing');
  assert.equal(navCurrentFor('quote-check.html'), '/quote-check');
  assert.equal(navCurrentFor('ideas/vw-golf-mk6-under-100.html'), '/ideas');
  assert.equal(navCurrentFor('mot.html'), '/mot');
  assert.equal(navCurrentFor('finder.html'), '', 'Find parts is in the footer, not the menu');
  assert.equal(navCurrentFor('privacy.html'), '');
  assert.equal(new Set(MAIN_NAV.map(([h]) => h)).size, MAIN_NAV.length);
});

test('the menu stays short, and pages left out of it are linked from the home page footer', () => {
  assert.ok(MAIN_NAV.length <= 6);
  const home = readFileSync(join(PUBLIC, 'index.html'), 'utf8'), footer = home.slice(home.indexOf('<footer'));
  for (const p of ['/guides', '/ideas', '/community', '/diary', '/shops', '/scan', '/demo', '/studio', '/request-car', '/mot/ranking', '/how-it-works', '/privacy', '/terms', '/credits']) assert.ok(footer.includes(`href="${p}"`), p);
});

test('every page with a footer has the same one (run node scripts/sync-nav.mjs)', () => {
  const off = [], seen = walk(PUBLIC).filter((f) => { const m = readFileSync(f, 'utf8').match(FOOTER_RE); if (m && m[0] !== footerHtml()) off.push(relative(PUBLIC, f)); return m; });
  assert.deepEqual(off, []); assert.ok(seen.length >= 95, seen.length + ' pages have the footer');
});
