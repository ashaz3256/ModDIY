// Copies the main menu (lib/site/nav.mjs) into every page in public/ that has one. Run after changing the menu.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAV_RE, navCurrentFor, navHtml } from '../lib/site/nav.mjs';

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.html') ? [join(d, e.name)] : []);
let changed = 0;
for (const file of walk(PUBLIC)) {
  const html = readFileSync(file, 'utf8');
  if (!NAV_RE.test(html)) continue;
  const next = html.replace(NAV_RE, navHtml(navCurrentFor(relative(PUBLIC, file))));
  if (next !== html) { writeFileSync(file, next); changed++; }
}
console.log('menu updated on ' + changed + ' page(s)');
