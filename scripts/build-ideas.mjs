// Writes the mod ideas pages (lib/ideas.mjs, lib/ideas-render.mjs) to public/ideas/ and their entries into
// public/sitemap.xml. Run after changing lib/ideas.mjs:  node scripts/build-ideas.mjs
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { readModsCatalogue } from '../lib/mods.mjs';
import { renderAll, withSitemap } from '../lib/ideas-render.mjs';

const dir = new URL('../public/ideas/', import.meta.url);
const files = renderAll(await readModsCatalogue());
await mkdir(dir, { recursive: true });
// drop pages for cars or budgets that were removed from the list
for (const name of await readdir(dir)) if (name.endsWith('.html') && !(name in files)) await rm(new URL(name, dir));
for (const [name, html] of Object.entries(files)) await writeFile(new URL(name, dir), html);
const sitemap = new URL('../public/sitemap.xml', import.meta.url);
await writeFile(sitemap, withSitemap(await readFile(sitemap, 'utf8'), new Date().toISOString().slice(0, 10)));
console.log('Wrote ' + Object.keys(files).length + ' pages to public/ideas/ and updated public/sitemap.xml');
