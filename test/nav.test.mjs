import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAIN_NAV, NAV_RE, navCurrentFor, navHtml } from '../lib/site/nav.mjs';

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
  assert.match(navHtml('/guides'), /<a href="\/guides" aria-current="page">DIY guides<\/a>/);
  assert.equal((navHtml('/guides').match(/aria-current/g) || []).length, 1);
  assert.equal(navCurrentFor('ideas/vw-golf-mk6-under-100.html'), '/ideas');
  assert.equal(navCurrentFor('finder.html'), '/demo');
  assert.equal(navCurrentFor('privacy.html'), '');
  assert.equal(new Set(MAIN_NAV.map(([h]) => h)).size, MAIN_NAV.length);
});
