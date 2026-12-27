// Copies the main menu and the footer (lib/site/nav.mjs) into every page in public/ that has the menu. Run after changing
// either. A page with the menu but no footer gets one at the end of its body.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FOOTER_RE, NAV_RE, footerHtml, navCurrentFor, navHtml } from '../lib/site/nav.mjs';

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.html') ? [join(d, e.name)] : []);
let changed = 0;
for (const file of walk(PUBLIC)) {
  const html = readFileSync(file, 'utf8');
  if (!NAV_RE.test(html)) continue;
  let next = html.replace(NAV_RE, navHtml(navCurrentFor(relative(PUBLIC, file))));
  next = FOOTER_RE.test(next) ? next.replace(FOOTER_RE, footerHtml) : next.replace(/<\/main>\n?/, (end) => end.trimEnd() + '\n' + footerHtml() + '\n');
  if (next !== html) { writeFileSync(file, next); changed++; }
}
console.log('menu and footer updated on ' + changed + ' page(s)');
