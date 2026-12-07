// Screenshot safety net for the 3D studio. No paid calls: the page only loads local files.
//
//   node test/studio-baseline.mjs            compare every shot with the baseline (exit 1 on any difference)
//   node test/studio-baseline.mjs --update   save the current shots as the baseline
//   --car=golf,m5      only these cars (golf, m5, bmw, fallback)
//   --only=wrap        only states whose name contains this text (stock is always taken)
//   --jobs=4           how many cars to photograph at once
//
// For each car in public/models/cars.json it loads /studio and photographs the 3D canvas:
//   stock and every exterior mod            from front34, side, rear34
//   every interior mod                      from the driver's seat and the back seat
//   lights on, one custom colour, and the "prepared" path used by /scan   from front34, side, rear34
// "fallback" is the hand-built car from public/car.js that the studio shows when no model loads.
//
// The baseline is test/studio-baseline/baseline.json: a SHA-256 of every image. The images themselves are saved next to
// it in images/ but are not committed (about 100 MB). With the images on disk a failure gets a pixel count and a diff
// picture in _out/; without them a shot can only pass or fail on its hash. To get the images back on a fresh clone,
// check out the commit that last changed baseline.json and run --update there.
//
// Chromium: `npx playwright install chromium` (set PLAYWRIGHT_BROWSERS_PATH=.playwright-browsers to keep it in this
// folder), or set BROWSER_EXECUTABLE to an existing Chromium, as the Python browser tests do.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';
import { readCatalogue } from '../lib/builds.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'test/studio-baseline'), IMG = join(DIR, 'images'), OUT = join(DIR, '_out'), JSON_FILE = join(DIR, 'baseline.json');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(join(ROOT, '.playwright-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(ROOT, '.playwright-browsers');
const { chromium } = await import('playwright');     // after the line above: Playwright reads that setting as it loads

const arg = name => { const a = process.argv.find(a => a.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : ''; };
const UPDATE = process.argv.includes('--update'), ONLY = arg('only'), CARS = arg('car') ? arg('car').split(',') : null, JOBS = +arg('jobs') || 4;
const FULL = !CARS && !ONLY;

const SIZE = { width: 800, height: 500 };
// [theta, phi, radius] round the car, as the studio's own camera views are written. rear34 is from the far side, so both flanks are covered
const VIEWS = { front34: [50, 78, 7.6], side: [0, 84, 7.8], rear34: [-130, 78, 7.6] };
// a pixel counts as different when any channel moves by more than DELTA; a shot fails when more than LIMIT pixels do
const DELTA = 12, LIMIT = 30;
const PREPARED = { paint: '#28486c', wheels: '#c9ccd1', name: 'Baseline test car' }, CUSTOM = '#7a1fa2';

const png = url => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
const dataUrl = buf => 'data:image/png;base64,' + buf.toString('base64');
const sha = buf => createHash('sha256').update(buf).digest('hex');

// compares two PNGs inside a blank browser page, so no image library is needed
function compare(tool, a, b) {
  return tool.evaluate(async ([a, b, DELTA]) => {
    const load = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('bad image')); i.src = src; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { pixels: -1, diff: '' };
    const px = img => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); return [c, g, g.getImageData(0, 0, c.width, c.height)]; };
    const [, , da] = px(ia), [c, g, db] = px(ib), out = g.createImageData(c.width, c.height);
    let pixels = 0;
    for (let i = 0; i < da.data.length; i += 4) {
      const d = Math.max(Math.abs(da.data[i] - db.data[i]), Math.abs(da.data[i + 1] - db.data[i + 1]), Math.abs(da.data[i + 2] - db.data[i + 2]));
      if (d > DELTA) { pixels++; out.data[i] = 255; out.data[i + 1] = 0; out.data[i + 2] = 60; } else out.data[i] = out.data[i + 1] = out.data[i + 2] = (db.data[i] + db.data[i + 1] + db.data[i + 2]) / 6;
      out.data[i + 3] = 255;
    }
    g.putImageData(out, 0, 0);
    return { pixels, diff: pixels ? c.toDataURL('image/png') : '' };
  }, [a, b, DELTA]);
}

// one car, in its own browser, so several cars can be photographed at once
async function photograph(job, base, shown, baseline) {
  const t0 = Date.now(), seen = {}, hashes = {}, fromStock = {}, failures = [], near = [];
  // software rendering, so the pictures do not depend on this machine's graphics card
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await context.route('**/api/config', r => r.fulfill({ json: {} }));
  for (const paid of ['**/api/preview', '**/api/scan**', '**/api/search']) await context.route(paid, r => r.abort());
  await context.route('https://**', r => r.abort());
  const tool = await context.newPage();

  const open = async (url, init) => {
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.route('**/models/cars.json', r => job.fallback ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ json: shown }));
    if (init) await page.addInitScript(v => sessionStorage.setItem('moddiy:prepared', JSON.stringify(v)), init);
    await page.goto(base + url);
    await page.waitForFunction(() => window.__test, null, { timeout: 120000 });
    await page.evaluate(() => window.__test.ready);
    const info = await page.evaluate(() => window.__test.info());
    if (!info.loaded || (!job.fallback && !info.model)) throw new Error(job.id + ': the car did not load from ' + url + ' ' + errors.join(' | '));
    await page.evaluate(() => window.__test.still());
    return { page, info, errors };
  };
  // the canvas once it has stopped changing (late shaders, the bloom pass and the ride-height ease settle within a few frames)
  const frame = async page => {
    let last = await page.evaluate(() => window.__test.frame());
    for (let i = 0; i < 120; i++) { const next = await page.evaluate(() => window.__test.frame()); if (next === last) return next; last = next; }
    throw new Error(job.id + ': the picture never settled');
  };
  const shoot = async (page, state, view, stock) => {
    const name = state + '__' + view, key = job.id + '/' + name;
    if (ONLY && !state.includes(ONLY) && !/^(stock|inside_stock)$/.test(state)) return;
    const now = await frame(page), bytes = png(now), file = join(IMG, job.id, name + '.png');
    seen[name] = now; hashes[key] = sha(bytes);
    // every mod must change the picture somewhere, or the baseline proves nothing about it
    if (stock && seen[stock + '__' + view]) fromStock[state] = Math.max(fromStock[state] || 0, (await compare(tool, seen[stock + '__' + view], now)).pixels);
    if (UPDATE) { await mkdir(dirname(file), { recursive: true }); await writeFile(file, bytes); return; }
    const want = baseline.shots[key];
    if (!want) { failures.push(key + ': not in the baseline'); return; }
    if (want === hashes[key]) return;
    let pixels = null, diff = '';
    if (existsSync(file)) { const was = await readFile(file); if (sha(was) === want) ({ pixels, diff } = await compare(tool, dataUrl(was), now)); }
    if (pixels !== null && pixels >= 0 && pixels <= LIMIT) { near.push([key, pixels]); return; }
    await mkdir(join(OUT, job.id), { recursive: true });
    await writeFile(join(OUT, job.id, name + '.new.png'), bytes);
    if (diff) await writeFile(join(OUT, job.id, name + '.diff.png'), png(diff));
    failures.push(key + ': ' + (pixels === null ? 'changed (no baseline image on disk to measure against)' : pixels < 0 ? 'size changed' : pixels + ' pixels differ'));
  };

  try {
    const { page, info, errors } = await open(job.url);
    const opts = Object.fromEntries(info.mods.map(([id, keys]) => [id, keys.filter(k => !info.hide.includes(k))]));
    const outside = info.cats, inside = info.all.filter(id => !outside.includes(id)), all3 = Object.keys(VIEWS);
    const pick = (p, colours, finishes) => page.evaluate(([p, c, f]) => window.__test.setPick(p, c, f), [p, colours || {}, finishes || {}]);
    const round = async (state, stock) => { for (const v of all3) { await page.evaluate(a => window.__test.setView(...a), VIEWS[v]); await shoot(page, state, v, stock); } };

    await pick({}); await round('stock');
    for (const id of outside) for (const key of opts[id]) { await pick({ [id]: key }); await round(key, 'stock'); }
    if (info.model) { await pick({ wrap: 'custom' }, { wrap: CUSTOM }); await round('wrap_custom', 'stock'); }
    // paint finishes on one wrap colour (gloss is what the wrap shots already show on most cars)
    for (const f of info.finishes.filter(f => f !== 'gloss')) { await pick({ wrap: 'wrap_deep_blue' }, {}, { wrap: f }); await round('finish_' + f, 'stock'); }
    await pick({});
    // the shared wheel catalogue (the first id is the wheel the car came with, which is the stock shot)
    for (const id of info.wheels.slice(1)) { await page.evaluate(id => window.__test.setWheel(id), id); await round('wheel_' + id, 'stock'); }
    if (info.wheels.length) await page.evaluate(id => window.__test.setWheel(id), info.wheels[0]);
    await pick({});

    if (info.canSit && inside.length) {
      // the real buttons: "Sit inside" puts you in the driver's seat, the seat button swaps to the back seat and back again
      const click = id => page.evaluate(id => document.getElementById(id).click(), id);
      const seats = async (state, stock) => { await shoot(page, state, 'driver', stock); await click('seatPos'); await shoot(page, state, 'back', stock); await click('seatPos'); };
      await click('inside'); await seats('inside_stock');
      for (const id of inside) for (const key of opts[id]) { await pick({ [id]: key }); await seats('inside_' + key, 'inside_stock'); }
      await pick({}); await click('inside');
    }
    if (info.canLight) {
      // the bloom pass loads on first use: wait until its four files have arrived (then for the pass itself) or failed
      const files = ['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass'].map(n => page.waitForResponse(r => r.url().includes('/postprocessing/' + n + '.js'), { timeout: 30000 }).then(r => r.ok(), () => false));
      await page.evaluate(() => document.getElementById('lamps').click());
      if ((await Promise.all(files)).every(Boolean)) await page.waitForFunction(() => window.__test.info().bloom, null, { timeout: 30000 });
      else await page.waitForTimeout(300);
      await round('lights_on', 'stock');
    }
    if (errors.length) failures.push(job.id + ': page errors: ' + errors.join(' | '));
    await page.close();

    if (job.file) {     // the path /scan uses: the same model opened with the customer's paint and wheel colours
      const p = await open('/studio?prepared=1', { ...PREPARED, file: job.file });
      for (const v of all3) { await p.page.evaluate(a => window.__test.setView(...a), VIEWS[v]); await shoot(p.page, 'prepared', v); }
      if (p.errors.length) failures.push(job.id + ': page errors (prepared): ' + p.errors.join(' | '));
    }
  } catch (e) { failures.push(job.id + ': ' + (e.message || e)); }
  const version = browser.version();
  await browser.close();
  console.log(`${job.id}: ${Object.keys(hashes).length} shots in ${Math.round((Date.now() - t0) / 1000)} s`);
  return { id: job.id, hashes, fromStock, failures, near, version };
}

async function main() {
  const cars = JSON.parse(await readFile(join(ROOT, 'public/models/cars.json'), 'utf8'));
  const shown = cars.map(c => ({ ...c, hidden: false }));     // the test looks at every car, including ones hidden from the selector
  const baseline = existsSync(JSON_FILE) ? JSON.parse(await readFile(JSON_FILE, 'utf8')) : { shots: {}, pixelsChangedFromStock: {} };
  if (!UPDATE && !Object.keys(baseline.shots).length) throw new Error('No baseline yet. Run with --update first.');
  const server = createApp(await readCatalogue(), { providers: {} });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const base = 'http://127.0.0.1:' + server.address().port;
  if (UPDATE && FULL) await rm(IMG, { recursive: true, force: true });
  await rm(OUT, { recursive: true, force: true });

  const jobs = [...cars.map((c, i) => ({ id: c.file.replace(/\.glb$/, ''), url: '/studio?demo=' + i, file: c.file })), { id: 'fallback', url: '/studio', fallback: true }].filter(j => !CARS || CARS.includes(j.id));
  const results = [], queue = [...jobs];
  await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => { for (let j; (j = queue.shift());) results.push(await photograph(j, base, shown, baseline)); }));
  server.close();

  const failures = results.flatMap(r => r.failures), version = results[0]?.version, shots = results.reduce((n, r) => n + Object.keys(r.hashes).length, 0);
  // a mod that leaves every one of its views looking like stock is a mod that shows nothing
  const blank = results.flatMap(r => Object.entries(r.fromStock).filter(([, d]) => d <= LIMIT).map(([state]) => r.id + '/' + state));
  // shots that passed on tolerance and not on an exact match: worth knowing, because a growing list means the picture is drifting
  const near = results.flatMap(r => r.near);
  if (near.length) console.log(`${near.length} shots differ from the baseline by a few pixels (limit ${LIMIT}): ` + near.map(([k, n]) => k + ' ' + n).join(', '));
  if (blank.length) console.log('These states look the same as stock in every view:\n  ' + blank.join('\n  '));
  if (UPDATE && !failures.length) {
    const next = FULL ? { shots: {}, pixelsChangedFromStock: {} } : baseline;
    for (const r of results) { Object.assign(next.shots, r.hashes); next.pixelsChangedFromStock[r.id] = { ...(FULL ? {} : next.pixelsChangedFromStock[r.id]), ...r.fromStock }; }
    const sorted = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
    await mkdir(DIR, { recursive: true });
    await writeFile(JSON_FILE, JSON.stringify({ made: new Date().toISOString().slice(0, 10), chromium: version, size: SIZE, views: VIEWS, delta: DELTA, limit: LIMIT, pixelsChangedFromStock: next.pixelsChangedFromStock, shots: sorted(next.shots) }, null, 1) + '\n');
  } else if (baseline.chromium && baseline.chromium !== version) console.log(`note: the baseline was made with Chromium ${baseline.chromium}, this is ${version}`);
  if (!UPDATE && FULL) { const missing = Object.keys(baseline.shots).filter(k => !results.some(r => k in r.hashes)); if (missing.length) failures.push('in the baseline but not photographed: ' + missing.join(', ')); }
  if (failures.length) { console.log('FAIL\n  ' + failures.join('\n  ') + (UPDATE ? '' : '\nNew images and diffs are in test/studio-baseline/_out/')); process.exit(1); }
  console.log(`${UPDATE ? 'SAVED' : 'PASS'} ${shots} shots`);
  process.exit(0);
}
main().catch(e => { console.error(e.message || e); process.exit(1); });
