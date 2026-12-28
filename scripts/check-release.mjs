// Stops a build that would put a prototype car on the public site. Vercel runs this as the build command (vercel.json), so a
// failure here means nothing is deployed and the live site stays as it was. Run it by hand with:  npm run check-release
// It looks at everything that is sent to Vercel: the pages, the data, the server code, and inside every 3D file.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lockIsWhole, mark } from '../lib/cars-lock.mjs';

const SHIPPED = ['public', 'data', 'lib', 'server.mjs', 'vercel.json', 'package.json'], TEXT = /\.(html|js|mjs|cjs|json|css|xml|txt|svg|md|csv|map|webmanifest)$/i;
// pages under /cars that are not a car
const PAGES = new Set(['shape']);
// ours, read here and never served
const LIST = 'data/moddiy-cars.csv', LOCK = 'data/cars-lock.json', PUBLIC = 'data/cars-public.json', OURS = 'data/our-models.json';
// 3D files and archives, by name; a .glb is also known by its first four letters, whatever it is called
const MODEL = /\.(glb|gltf|fbx|obj|usdz?|usdc|blend|stl|ply|dae|3ds|max|zip|7z|rar|gz)$/i;

async function walk(root, path, out = []) {
  const full = join(root, path); let entries;
  try { entries = await readdir(full, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOTDIR') return [...out, path]; if (e.code === 'ENOENT') return out; throw e; }
  for (const e of entries) { const p = path + '/' + e.name; if (e.isDirectory()) await walk(root, p, out).then((l) => { out = l; }); else out.push(p); }
  return out;
}
// Returns the problems found, each { file, why }. deployed: this is a real build, where the owner's list must not be present
export async function checkRelease(root, { deployed = false } = {}) {
  const problems = [], add = (file, why) => { if (!problems.some((p) => p.file === file && p.why === why)) problems.push({ file, why }); };
  let lock; try { lock = JSON.parse(await readFile(join(root, LOCK), 'utf8')); } catch { return [{ file: LOCK, why: 'is missing or damaged, so nobody can tell which cars may be shown' }]; }
  if (!lockIsWhole(lock)) return [{ file: LOCK, why: 'is not complete' }];
  const uids = new Set(lock.uids), slugs = new Set(lock.slugs), files = new Set(lock.files);

  let list = []; const shown = new Set();
  try { list = JSON.parse(await readFile(join(root, PUBLIC), 'utf8')).cars; } catch { add(PUBLIC, 'is missing or damaged'); }
  for (const c of list) {
    if (!uids.has(mark('uid', c.uid || '')) || !slugs.has(mark('slug', c.slug || ''))) add(PUBLIC, 'lists a car that is not public: ' + c.slug);
    if (!c.approved) add(PUBLIC, 'lists a car nobody approved: ' + c.slug);
    shown.add(c.slug);
  }
  if (deployed && existsSync(join(root, LIST))) add(LIST, 'names every car on the private list and must not be deployed');
  if (deployed) for (const dir of ['.cars', 'car-downloads']) if (existsSync(join(root, dir))) add(dir, 'is a private car folder and must not be deployed');

  let ours = new Set(), known = new Set();
  try { const o = JSON.parse(await readFile(join(root, OURS), 'utf8')); ours = new Set(Object.values(o.files)); known = new Set(o.sources || []); } catch { add(OURS, 'is missing or damaged, so our own 3D files cannot be told from others'); }
  // a Sketchfab id is 32 letters and digits. Only the public cars' and those of our own models may be written anywhere. One character 32 times over is a placeholder, not an id
  const text = (file, s) => {
    for (const [id] of s.matchAll(/(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/g)) if (!/^(.)\1+$/.test(id) && !known.has(id) && !uids.has(mark('uid', id))) add(file, 'names a car that is not public: ' + id.slice(0, 8) + ' (if it is not a car, add it to "sources" in ' + OURS + ')');
    for (const [, slug] of s.matchAll(/\/cars\/([a-z0-9-]+)(?![a-z0-9-]|\.m?js)/g)) if (!PAGES.has(slug) && !slugs.has(mark('slug', slug))) add(file, 'links to a car that is not public: ' + slug);
  };
  const all = []; for (const p of SHIPPED) all.push(...await walk(root, p));
  for (const file of all) {
    if (file === LIST || file === LOCK) continue;
    text(file, file);
    const data = await readFile(join(root, file));
    const print = createHash('sha256').update(data).digest('hex'), glb = data.length > 20 && data.readUInt32LE(0) === 0x46546c67;
    if (files.has(mark('file', print))) add(file, 'was made from a car that is not public');
    // the lock knows the files we made. Any other 3D file, whatever it says about where it came from, is caught here
    if ((glb || MODEL.test(file)) && !ours.has(print)) add(file, 'is a 3D file that is not on our own list, ' + OURS);
    if (TEXT.test(file)) text(file, data.toString('utf8'));
    // a .glb says inside where it came from
    else if (glb) text(file, data.toString('utf8', 20, Math.min(data.length, 20 + data.readUInt32LE(12))));
  }
  if (all.includes('public/sitemap.xml')) for (const [, slug] of (await readFile(join(root, 'public/sitemap.xml'), 'utf8')).matchAll(/\/cars\/([a-z0-9-]+)</g)) if (!shown.has(slug)) add('public/sitemap.xml', 'lists a car that is not public: ' + slug);
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = fileURLToPath(new URL('..', import.meta.url)), problems = await checkRelease(root, { deployed: Boolean(process.env.VERCEL) });
  if (problems.length) {
    console.error('STOPPED: this build has something in it that may not go on the public site.\n' + problems.map((p) => '  ' + relative('.', p.file) + ' ' + p.why).join('\n') + '\nTake it out. If it is a prototype car you want to show, change its row to "public" in data/moddiy-cars.csv and run "npm run cars". See docs/CAR_LIBRARY.md.');
    process.exit(1);
  }
  console.log('Checked: no prototype cars in this build.');
}
