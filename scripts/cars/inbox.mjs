// Files the owner downloaded by hand from a car's own Sketchfab page. They go in car-downloads/ under any name: Sketchfab writes the
// page's address inside every .glb, so each one can be matched to the owner's list. What was put there is copied, never changed or deleted.
import { copyFile, readFile, readdir, rename, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { checkGlb } from './glb-safe.mjs';
import { MAX_BYTES } from './sketchfab.mjs';

// Returns the cars taken in. Anything it cannot use is said in plain words and left where it is
export async function takeIn(cars, store, { log = () => {}, dryRun = false } = {}) {
  const found = await readdir(store.inbox, { withFileTypes: true }).catch((e) => { if (e.code === 'ENOENT') return []; throw e; }), taken = [];
  for (const f of found.filter((x) => x.isFile() && !x.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(store.inbox, f.name), no = (why) => log('  ' + basename(f.name) + ': ' + why);
    if (/\.(crdownload|part|download)$/i.test(f.name)) { no('is still downloading'); continue; }
    if (!/\.glb$/i.test(f.name)) { no('is not a .glb. Download the car again and choose GLB'); continue; }
    if ((await stat(path)).size > MAX_BYTES) { no('is too big to use'); continue; }
    let from; try { from = checkGlb(await readFile(path)).source.url; } catch (e) { no(e.message); continue; }
    const uid = (/^https:\/\/(?:www\.)?sketchfab\.com\/3d-models\/(?:[^/?#]*-)?([0-9a-f]{32})\/?$/.exec(from) || [])[1], car = cars.find((c) => c.uid === uid);
    if (!uid) { no('does not say which Sketchfab page it is from'); continue; }
    if (!car) { no('is not a car on your list'); continue; }
    if (existsSync(store.original(uid))) continue;
    if (!dryRun) { const part = store.original(uid) + '.part'; await copyFile(path, part); await rename(part, store.original(uid)); }
    log('  ' + basename(f.name) + (dryRun ? ' would be used for ' : ' is ') + car.name); taken.push(car);
  }
  return taken;
}
