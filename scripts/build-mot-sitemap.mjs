// Lists the car pages (lib/mot-pages.mjs) in public/sitemap.xml. Run after public/mot-stats.json changes:
//   node scripts/build-mot-sitemap.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { motIndex, withSitemap } from '../lib/mot-pages.mjs';

const sitemap = new URL('../public/sitemap.xml', import.meta.url), data = JSON.parse(await readFile(new URL('../public/mot-stats.json', import.meta.url), 'utf8'));
await writeFile(sitemap, withSitemap(await readFile(sitemap, 'utf8'), data, new Date().toISOString().slice(0, 10)));
console.log(motIndex(data).size + ' car pages listed in public/sitemap.xml');
