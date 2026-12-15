// Writes the DIY install guide pages (public/install-guides.js, lib/guides-render.mjs): public/guides.html, one page per
// guide in public/guides/, and their entries in public/sitemap.xml. Run after changing the guides:
//   node scripts/build-guides.mjs
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { renderAll, withSitemap } from '../lib/guides-render.mjs';

const pub = new URL('../public/', import.meta.url);
const files = renderAll();
await mkdir(new URL('guides/', pub), { recursive: true });
// drop pages for guides that were removed
for (const name of await readdir(new URL('guides/', pub))) if (name.endsWith('.html') && !(('guides/' + name) in files)) await rm(new URL('guides/' + name, pub));
for (const [name, html] of Object.entries(files)) await writeFile(new URL(name, pub), html);
const sitemap = new URL('sitemap.xml', pub);
await writeFile(sitemap, withSitemap(await readFile(sitemap, 'utf8'), new Date().toISOString().slice(0, 10)));
console.log('Wrote ' + Object.keys(files).length + ' guide pages and updated public/sitemap.xml');
