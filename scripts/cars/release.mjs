// What the public site is allowed to know, worked out afresh from the owner's list on every run:
//   data/cars-public.json      the cars marked "public" that the owner has approved. The live site reads nothing else
//   data/cars-lock.json        fingerprints of the cars that may be shown. Anything else is refused, so no other car is named
// Neither is ever edited by hand. scripts/check-release.mjs checks a build against them.
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { mark } from '../../lib/cars-lock.mjs';
import { ROOT, readJson, sha, writeJson } from './store.mjs';

// with CARS_DIR set (a trial run on a copy) they go there instead, so a trial can never change what the site shows
const DATA = process.env.CARS_DIR ? join(process.env.CARS_DIR, 'data') : join(ROOT, 'data');
export const PUBLIC_FILE = join(DATA, 'cars-public.json'), LOCK_FILE = join(DATA, 'cars-lock.json');

// approved, and still the same files that were approved: preparing a car again with a different result needs a new look
export function approval(review, state) {
  if (!review || review.decision !== 'approved') return null;
  return state && state.report && state.report.key === review.key ? review : null;
}
// the name people see: the CSV adds the maker of the model in brackets where two cars share a name
export const shownName = (car) => (car.make + ' ' + car.model).replace(/\s*\([^)]*\)\s*$/, '');

export function publicEntry(car, state, review) {
  const r = state.report, allowed = review.parts || {};
  return {
    uid: car.uid, slug: car.slug, name: shownName(car), make: car.make, model: car.model.replace(/\s*\([^)]*\)\s*$/, ''), type: car.type, creator: car.creator, credit: car.credit_line, url: car.sketchfab_url,
    changes: changesText(r, review), sources: r.alsoCredit || [],
    can: { paint: !!allowed.paint, wheels: !!allowed.wheels, ride: allowed.ride ? r.ride : null },
    files: Object.fromEntries(['mobile', 'high'].map((k) => [k, { bytes: review.files[k].bytes, triangles: r.levels[k].triangles, sha: review.files[k].sha }])),
    approved: review.at,
  };
}
export function changesText(r, review) {
  const done = ['resized and turned to match our other cars', 'made smaller for phones'];
  if ((review.remove || []).length) done.push('badges and number plates taken off');
  if (Object.values(review.parts || {}).some(Boolean)) done.push('made recolourable, with other wheels and ride heights');
  return 'Modified by ModDIY: ' + done.join(', ') + '.';
}

export async function writeRelease(cars, store, { publicFile = PUBLIC_FILE, lockFile = LOCK_FILE } = {}) {
  const reviews = await store.reviews(), shown = [], hidden = cars.filter((c) => c.release !== 'public'), files = new Set();
  for (const car of cars) {
    if (car.release !== 'public') continue;                                              // the only way in
    const state = await store.state(car.uid), ok = approval(reviews[car.uid], state);
    if (ok) shown.push(publicEntry(car, state, ok));
  }
  // the pictures and 3D files we made from a car that is not public, so a copy is recognised whatever it has been renamed to
  for (const car of hidden) for (const dir of [store.work(car.uid), store.out(car.uid)]) for (const f of await readdir(dir).catch(() => [])) if (f !== 'manifest.json') files.add(mark('file', sha(await readFile(join(dir, f)))));
  const open = cars.filter((c) => c.release === 'public');
  const lock = { about: 'Which cars may be shown on the site, as one-way fingerprints. Every other car stays on our own computers. Made by "npm run cars"; checked by scripts/check-release.mjs and the server.', allowed: open.length, heldBack: hidden.length, uids: open.map((c) => mark('uid', c.uid)).sort(), slugs: open.map((c) => mark('slug', c.slug)).sort(), files: [...files].sort() };
  const same = async (path, next) => JSON.stringify(await readJson(path, null)) === JSON.stringify(next);
  const list = { about: 'The car library as the public site sees it. Made by "npm run cars" from the owner\'s list and approvals: do not edit.', cars: shown.sort((a, b) => a.name.localeCompare(b.name)) };
  for (const f of [publicFile, lockFile]) await mkdir(dirname(f), { recursive: true });
  if (!(await same(publicFile, list))) await writeJson(publicFile, list);
  if (!(await same(lockFile, lock))) await writeJson(lockFile, lock);
  return { shown: shown.length, hidden: hidden.length };
}
