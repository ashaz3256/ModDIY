// Pictures of the studio for a before-and-after comparison: each car from fixed angles, the four paint finishes, a red
// wrap (for colour accuracy), and a low view of a lowered car with a splitter (for the shadow under it).
//   node scripts/realism-shots.mjs <folder> [--gpu] [--only=text]      writes <folder>/<name>.jpg, 960 x 600
// Run it on two versions of the code (the current folder is the one served) and compare the folders. No paid calls.
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(process.env.SHOTS_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..'));
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
const { chromium } = await import('playwright');
const sharp = (await import('sharp')).default;
const { createApp } = await import(join(ROOT, 'server.mjs'));
const { readCatalogue } = await import(join(ROOT, 'lib/builds.mjs'));

const out = resolve(process.argv[2] || 'realism-shots'), GPU = process.argv.includes('--gpu');
// --only=<text>: just the pictures whose name contains it
const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
await mkdir(out, { recursive: true });
const cars = JSON.parse(await readFile(join(ROOT, 'public/models/cars.json'), 'utf8')).map(c => ({ ...c, hidden: false }));
const server = createApp(await readCatalogue(), { providers: {} });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ args: GPU ? ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await context.route('**/api/config', r => r.fulfill({ json: {} }));
for (const paid of ['**/api/preview', '**/api/scan**', '**/api/search']) await context.route(paid, r => r.abort());
await context.route('https://**', r => r.abort());
await context.route('**/models/cars.json', r => r.fulfill({ json: cars }));

// [name, picks, finishes, view]: view is [degrees round, degrees down from above, metres] or a named view
const FRONT = [58, 80, 7.2], REAR = [-52, 78, 7.4], LOW = [74, 87, 5.6], SIDE = [0, 84, 7.6];
const shots = (car, has) => [
  ['stock-front', {}, {}, FRONT], ['stock-rear', {}, {}, REAR], ['stock-side', {}, {}, SIDE], ['stock-wheel', {}, {}, 'wheel'],
  ['red-front', { wrap: 'wrap_red' }, {}, FRONT],
  ...['gloss', 'metallic', 'satin', 'matte'].map(f => ['blue-' + f, { wrap: 'wrap_deep_blue' }, { wrap: f }, FRONT]),
  ['blue-metallic-wheel', { wrap: 'wrap_deep_blue' }, { wrap: 'metallic' }, 'wheel'],
  ['lowered-low', { stance: 'lowered', ...(has('splitter') ? { splitter: 'front_splitter' } : {}) }, {}, LOW],
];
for (let i = 0; i < cars.length; i++) {
  const page = await context.newPage(), short = cars[i].file.replace('.glb', '');
  page.on('pageerror', e => console.log('page error: ' + e));
  await page.goto(base + '/studio?demo=' + i, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__test, null, { timeout: 120000 });
  await page.evaluate(() => window.__test.ready);
  await page.evaluate(() => { for (const id of ['title', 'hint']) { const e = document.getElementById(id); if (e) e.hidden = true; } window.__test.still(); });
  const info = await page.evaluate(() => window.__test.info());
  for (const [name, picks, finishes, view] of shots(cars[i], id => info.cats.includes(id))) {
    if (only && !(short + '-' + name).includes(only)) continue;
    await page.evaluate(([p, f]) => window.__test.setPick(p, {}, f), [picks, finishes]);
    if (typeof view === 'string') { if (!(await page.evaluate(v => window.__test.view && window.__test.view(v), view))) continue; }
    else await page.evaluate(v => window.__test.setView(...v), view);
    await page.evaluate(() => { window.__test.frame(); window.__test.frame(); });
    const png = Buffer.from((await page.evaluate(() => window.__test.frame())).split(',')[1], 'base64');
    await sharp(png).resize(960, 600).jpeg({ quality: 82 }).toFile(join(out, short + '-' + name + '.jpg'));
  }
  await page.close(); console.log('ok ' + short);
}
await browser.close(); server.close(); process.exit(0);
