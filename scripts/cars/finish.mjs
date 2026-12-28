// What approval does: makes the files the app will load, with the badges and plates the reviewer ticked really gone from the
// model (not only hidden), and pictures of the car as it now is.
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { prune } from '@gltf-transform/functions';
import { modelIO } from './io.mjs';
import { pack } from './optimise.mjs';
import { sha, writeJson, writeSafe } from './store.mjs';

// remove: node names. allowed: { paint, wheels, ride }, what the reviewer said may be changed. draw: takes the pictures
export async function finish(store, uid, { remove = [], allowed = {}, draw = null }) {
  const io = await modelIO(); await mkdir(store.out(uid), { recursive: true });
  const files = {};
  for (const level of ['mobile', 'high']) {
    const doc = await io.readBinary(new Uint8Array(await readFile(store.work(uid, level + '.glb')))); let gone = 0;
    for (const n of doc.getRoot().listNodes()) if (remove.includes(n.getName())) { n.dispose(); gone++; }
    if (gone < remove.length) throw new Error('could not find every shape to take off in the ' + level + ' version (' + gone + ' of ' + remove.length + ')');
    doc.setLogger({ debug() {}, info() {}, warn() {}, error() {} }); if (gone) await doc.transform(prune({ keepExtras: true }));
    const bytes = await pack(io, doc); await writeSafe(store.out(uid, level + '.glb'), bytes); files[level] = { bytes: bytes.length, sha: sha(bytes) };
  }
  const m = JSON.parse(await readFile(store.work(uid, 'manifest.json'), 'utf8')), ok = { wrap: allowed.paint, wheels: allowed.wheels, stance: allowed.ride };
  m.mods.outside = m.mods.outside.filter((id) => ok[id]); if (!m.mods.outside.length) m.viewOnly = true;
  await writeJson(store.out(uid, 'manifest.json'), m);
  if (draw) await draw(store.out(uid)); else for (const p of ['thumb.webp', 'front.webp', 'side.webp', 'rear.webp']) await copyFile(store.work(uid, p), store.out(uid, p));
  return files;
}
