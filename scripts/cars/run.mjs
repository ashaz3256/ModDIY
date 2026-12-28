// The car pipeline: one command that takes the cars in data/moddiy-cars.csv from Sketchfab to ready-for-review.
//   npm run cars                          every car that still needs something done, in the owner's order
//   npm run cars -- --uid bb523221        one car (the start of its id is enough); add --redo to prepare it again
//   npm run cars -- --limit 10            stop after ten cars
//   npm run cars -- --dry-run             say what would happen, and touch nothing
//   npm run cars -- --allow-download      let it fetch files from Sketchfab. Without this it only uses files already in
//                                         car-downloads/ and .cars/originals/ (docs/CAR_LIBRARY.md says why)
// Stop it whenever you like: the next run carries on where this one stopped. Nothing here puts a car live.
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inOrder, loadCars } from './csv.mjs';
import { checkGlb } from './glb-safe.mjs';
import { takeIn } from './inbox.mjs';
import { approval, writeRelease } from './release.mjs';
import { download, recheck, Skip, Stop } from './sketchfab.mjs';
import { openStore, readJson, ROOT, sha, writeJson, writeSafe } from './store.mjs';

// raise this when a change to the steps means every car should be prepared again
export const VERSION = 2;
const DAY = 86400000, MB = 1048576, run = promisify(execFile);
// words in a model's description that say it may not be the uploader's own work
const BORROWED = /\b(based on|original(?:ly)? (?:model )?(?:by|from|made)|credits? (?:to|goes)|ripped|rip from|forza|gran turismo|need for speed|assetto|gta|beamng|edit(?:ed)? (?:of|version)|re-?textured|re-?model(?:l?ed)?|converted from|not (?:my|mine))\b/i;

export function readFlags(argv) {
  const o = { uid: '', limit: Infinity, dryRun: false, allowDownload: false, redo: false };
  for (let i = 0; i < argv.length; i++) {
    const [name, given] = argv[i].split('='), value = () => given ?? argv[++i];
    if (name === '--uid') { o.uid = String(value() || '').toLowerCase(); if (!/^[0-9a-f]{4,32}$/.test(o.uid)) throw new Error('--uid needs at least the first 4 characters of a car\'s id'); }
    else if (name === '--limit') { o.limit = Number(value()); if (!Number.isInteger(o.limit) || o.limit < 1) throw new Error('--limit needs a whole number, 1 or more'); }
    else if (name === '--dry-run') o.dryRun = true; else if (name === '--allow-download') o.allowDownload = true; else if (name === '--redo') o.redo = true;
    else throw new Error('I do not know "' + argv[i] + '". Use --uid, --limit, --dry-run, --allow-download or --redo.');
  }
  return o;
}
const done = (state) => state.report && state.report.version === VERSION && state.steps.get && state.report.original === state.steps.get.sha;

// Everything after the file is in: checks, turns, sizes, slims, finds the parts and takes the pictures
export async function prepare(car, state, store, { real, base, browser, sharp }) {
  const [{ modelIO }, { normalise }, { pieces, drawAll, boxOf, triCount }, { detect, makeInk, splitFlags, manifestFor, SURE }, { LEVELS, makeLevel, pack, pictures }, { takePictures }, { gatherWheels }] = await Promise.all([import('./io.mjs'), import('./normalise.mjs'), import('./pieces.mjs'), import('./detect.mjs'), import('./optimise.mjs'), import('./pictures.mjs'), import('./wheels.mjs')]);
  const raw = await readFile(store.original(car.uid)), safe = checkGlb(raw), io = await modelIO(), work = store.work(car.uid); await mkdir(work, { recursive: true });
  if (safe.source.url && !safe.source.url.includes(car.uid) && /sketchfab\.com/.test(safe.source.url)) throw new Skip('the file says it is a different Sketchfab model');
  const doc = await io.readBinary(new Uint8Array(raw)), size = normalise(doc, real), flags = [...size.flags], wheels = gatherWheels(doc), turned = Object.values(wheels.turned);
  if (turned.length) flags.push({ kind: 'wheels', text: 'The model had wheels turned by up to ' + Math.round(Math.max(...turned.map(Math.abs))) + '°. They were set straight, so the car can be lowered.' });
  let list = pieces(doc); const found = detect(list, drawAll(list), real, await makeInk(doc, sharp)), badges = splitFlags(doc, list, found.badges); list = pieces(doc);
  if (safe.animated || safe.skinned) flags.push({ kind: 'moving', text: 'The model had animations. They were taken out: check no part is out of place.' });

  // the credit travels inside the file as well as on the page
  const asset = doc.getRoot().getAsset(); asset.extras = { title: safe.source.title, author: car.creator, license: 'CC BY 4.0', source: car.sketchfab_url, changes: 'Modified by ModDIY' }; asset.generator = 'ModDIY car pipeline ' + VERSION;
  const levels = {}, all = await pictures(doc);
  for (const name of ['high', 'mobile']) {
    const L = LEVELS[name], v = await makeLevel(doc, name, sharp, list), bytes = await pack(io, v.doc); await writeSafe(join(work, name + '.glb'), bytes);
    levels[name] = { triangles: v.triangles, bytes: bytes.length, moved: v.off, pictures: await pictures(v.doc) };
    if (v.bent) flags.push({ kind: 'detail', text: 'The ' + name + ' version could not be slimmed without its shape moving: up to ' + v.off.worst + ' mm. Look at it closely.' });
    else if (v.over) flags.push({ kind: 'detail', text: 'The ' + name + ' version keeps ' + v.triangles.toLocaleString('en-GB') + ' triangles, over the ' + L.triangles.toLocaleString('en-GB') + ' aim: fewer would have bent the car out of shape.' });
    if (bytes.length > L.aimMB * MB) flags.push({ kind: 'weight', text: 'The ' + name + ' version is ' + (bytes.length / MB).toFixed(1) + ' MB, over the ' + L.aimMB + ' MB aim.' });
  }
  const parts = Object.fromEntries(Object.entries(found.parts).map(([k, p]) => [k, { sure: p.sure, why: p.why, ok: p.sure >= SURE }])), manifest = manifestFor(car, found.parts, boxOf(list));
  // the ride height only means something if we know which pieces are the wheels
  let ride = null;
  await writeJson(join(work, 'manifest.json'), manifest);
  const names = { paint: list.filter((p) => p.material === found.parts.paint.material).map((p) => p.name), glass: (found.parts.glass.pieces || []).map((p) => p.name), wheels: (found.parts.wheels.pieces || []).map((p) => p.name), bumpers: (found.parts.bumpers.pieces || []).map((p) => p.name), spoiler: (found.parts.spoiler.pieces || []).map((p) => p.name), flag: badges.flatMap((b) => b.nodes) };
  // the pictures and the ride height do not need each other, so they are done side by side
  const drawing = takePictures({ base, uid: car.uid, dir: work, sharp, browser, parts: names, check: true }); drawing.catch(() => {});
  if (parts.wheels.ok && manifest.ride) {
    const { stdout } = await run(process.execPath, [fileURLToPath(new URL('./ride.mjs', import.meta.url)), join(work, 'manifest.json'), join(work, 'high.glb')], { maxBuffer: 4 * MB, timeout: 180000 }), m = JSON.parse(stdout.trim().split('\n').at(-1));
    ride = { lowest: m.lowest, highest: 40, clearMm: m.clearMm }; const low = Math.min(...Object.values(m.lowest));
    manifest.ride = { ...manifest.ride, minMm: low, loweredMm: Math.max(low, -30) || -1 };
    if (m.lowest.stock > -20) flags.push({ kind: 'ride', text: 'The wheels fill the arches, so it can only be lowered ' + -m.lowest.stock + ' mm on its own wheels (' + -Math.max(...Object.entries(m.lowest).filter(([k]) => k !== 'stock').map(([, v]) => v)) + ' mm on ours) before a tyre touches.' });
    m.warnings.forEach((w) => flags.push({ kind: 'engine', text: w }));
  }
  const can = { paint: parts.paint.ok, wheels: parts.wheels.ok && !!manifest.roles.rims, ride: !!ride }; if (!manifest.mods.outside.length) manifest.viewOnly = true;
  await writeJson(join(work, 'manifest.json'), manifest);
  const shots = await drawing;
  shots.errors.forEach((e) => flags.push({ kind: 'engine', text: e }));
  if (shots.looks > 6) flags.push({ kind: 'detail', text: 'The mobile version looks ' + shots.looks + '% different from the high one. Compare them.' });

  const about = (state.steps.check && state.steps.check.description) || '', hit = BORROWED.exec(about);
  if (hit) flags.unshift({ kind: 'source', text: 'The model page suggests it may use someone else’s work: “' + about.slice(Math.max(0, hit.index - 60), hit.index + 140).replace(/\s+/g, ' ').trim() + '”. Check before approving.' });
  if (state.steps.get.note) flags.unshift({ kind: 'file', text: state.steps.get.note });
  const report = { version: VERSION, original: state.steps.get.sha, at: new Date().toISOString(), size: { ...size, flags: undefined }, was: { triangles: triCount(list), bytes: raw.length, pictures: all }, levels, parts, can, viewOnly: !Object.values(can).some(Boolean), ride, badges, looks: shots.looks, flags, source: safe.source };
  // what an approval is tied to: these exact files
  report.key = sha(await readFile(join(work, 'high.glb'))) + sha(await readFile(join(work, 'mobile.glb')));
  return report;
}

export async function main(argv, { store = openStore(), log = console.log, env = process.env, cars = null, release = {} } = {}) {
  const o = readFlags(argv); cars = inOrder(cars || await loadCars());
  const chosen = o.uid ? cars.filter((c) => c.uid.startsWith(o.uid)) : cars;
  if (!chosen.length) throw new Error('No car in the list has an id starting ' + o.uid);
  const real = { ...(await readJson(join(ROOT, 'data/car-sizes.json'), {})).cars, ...(await readJson(store.at('car-sizes.json'), {})).cars }, results = [], note = (car, outcome, why = '') => { results.push({ car, outcome, why }); };
  if (!o.dryRun) await store.ready();
  const brought = new Set((await takeIn(cars, store, { log, dryRun: o.dryRun })).map((c) => c.uid));
  let worked = 0, tools = null, ended = '';
  const open = async () => {
    if (tools) return tools;
    const [{ createReviewServer }, { openBrowser }, { default: sharp }] = await Promise.all([import('./review.mjs'), import('./pictures.mjs'), import('sharp')]);
    const server = createReviewServer(store); await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    return (tools = { server, base: 'http://127.0.0.1:' + server.address().port, browser: await openBrowser(), sharp });
  };
  try {
    for (const car of chosen) {
      if (worked >= o.limit) break;
      const state = o.redo && !o.dryRun ? { ...(await store.state(car.uid)), report: null, status: '' } : await store.state(car.uid), cached = existsSync(store.original(car.uid)) || brought.has(car.uid), label = car.name + ' (' + car.uid.slice(0, 8) + ', ' + car.release + ')';
      if (!o.redo && done(state)) { note(car, state.report.viewOnly ? 'view only' : 'ready'); continue; }
      if (!o.redo && state.status === 'skipped' && Date.now() - Date.parse(state.at) < 30 * DAY) { note(car, 'skipped', state.why); continue; }
      if (!cached && !o.allowDownload) { note(car, 'waiting', 'not downloaded'); if (o.dryRun && (o.uid || results.length <= 15)) log('  would wait: ' + label + ' is not downloaded (' + car.glb_mb + ' MB), and downloads are off'); continue; }
      worked++;
      if (o.dryRun) { log('  would ' + (cached ? '' : 'check its licence, download ' + car.glb_mb + ' MB and ') + 'prepare ' + label); note(car, 'would prepare'); continue; }
      log(label); const say = (t) => log('  ' + t), began = Date.now();
      try {
        // 1. is it still free to use? Asked before a download, and again if the answer is a month old
        const seen = state.steps.check;
        if (!cached || !seen || Date.now() - Date.parse(seen.checked) > 30 * DAY) { say('checking its licence'); state.steps.check = await recheck(car.uid); await store.saveState(car.uid, state); }
        if (!cached) { say('downloading ' + car.glb_mb + ' MB'); await download(car.uid, store.original(car.uid), { token: env.SKETCHFAB_API_TOKEN }); await new Promise((ok) => setTimeout(ok, 3000)); }
        const side = await readJson(store.original(car.uid).replace(/\.glb$/, '.json'), {});
        state.steps.get = { sha: sha(await readFile(store.original(car.uid))), at: new Date().toISOString(), ...(side.note ? { note: side.note } : {}) }; if (side.alsoCredit) state.alsoCredit = side.alsoCredit;
        say('preparing'); state.report = await prepare(car, state, store, { real: real[car.uid] || null, ...(await open()) }); if (state.alsoCredit) state.report.alsoCredit = state.alsoCredit;
        Object.assign(state, { status: 'review', why: '', at: new Date().toISOString() }); await store.saveState(car.uid, state);
        const r = state.report; note(car, r.viewOnly ? 'view only' : 'ready');
        say((r.viewOnly ? 'view only' : 'ready for review') + ' in ' + Math.round((Date.now() - began) / 1000) + ' s: high ' + (r.levels.high.bytes / MB).toFixed(1) + ' MB, mobile ' + (r.levels.mobile.bytes / MB).toFixed(1) + ' MB, ' + r.flags.length + ' things to look at');
        await store.log({ uid: car.uid, name: car.name, outcome: r.viewOnly ? 'view only' : 'ready' });
      } catch (e) {
        if (e instanceof Stop) { ended = e.message; note(car, 'waiting', e.message); break; }
        const outcome = e instanceof Skip ? 'skipped' : 'failed';                        // one bad car never stops the rest
        Object.assign(state, { status: outcome, why: e.message, at: new Date().toISOString() }); await store.saveState(car.uid, state); await store.log({ uid: car.uid, name: car.name, outcome, why: e.message });
        note(car, outcome, e.message); say(outcome + ': ' + e.message);
      }
    }
    if (!o.dryRun) {
      const reviews = await store.reviews(), r = await writeRelease(cars, store, release); let ok = 0; for (const c of cars) if (approval(reviews[c.uid], await store.state(c.uid))) ok++;
      log('\nApproved by you: ' + ok + '. On the public list: ' + r.shown + '. Locked as private: ' + r.hidden + '.');
    }
  } finally { if (tools) { await tools.browser.close(); tools.server.close(); tools.server.closeAllConnections(); } }
  const count = {}; results.forEach((r) => { count[r.outcome] = (count[r.outcome] || 0) + 1; });
  log(Object.entries(count).map(([k, n]) => n + ' ' + k).join(', ') || 'Nothing to do');
  results.filter((r) => ['skipped', 'failed'].includes(r.outcome)).forEach((r) => log('  ' + r.outcome + ': ' + r.car.name + ': ' + r.why));
  if (count.waiting && !o.allowDownload) log('  waiting: these need downloading. Download them by hand into the car-downloads folder (choose GLB), or add --allow-download once Sketchfab has agreed.');
  if (ended) log('\n' + ended);
  return { results, count, ended };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((r) => { process.exitCode = r.ended ? 1 : 0; }, (e) => { console.error(e.message); process.exitCode = 1; });
}
