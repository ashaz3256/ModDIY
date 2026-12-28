// The pipeline's working folder, .cars/ (gitignored, never deployed):
//   originals/<uid>.glb       what was downloaded, untouched
//   work/<uid>/               the prepared versions, before anything the reviewer took off
//   out/<uid>/                what the app loads: mobile.glb, high.glb, manifest.json and the pictures
//   state/<uid>.json          how far each car got, so a run can be stopped and started again
//   reviews.json  flags.json  log.jsonl
// car-downloads/ (gitignored too) is where the owner drops files downloaded by hand (inbox.mjs)
import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const sha = (data) => createHash('sha256').update(data).digest('hex');
export const readJson = async (path, otherwise) => { try { return JSON.parse(await readFile(path, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return otherwise; throw new Error(path + ' is damaged: ' + e.message); } };
// written beside the file and moved over it, so stopping halfway never leaves half a file
export async function writeSafe(path, data) { const part = path + '.part'; await writeFile(part, data); await rename(part, path); }
export const writeJson = (path, data) => writeSafe(path, JSON.stringify(data, null, 1) + '\n');

export function openStore(dir = process.env.CARS_DIR || '') {
  const root = resolve(dir || join(ROOT, '.cars')), at = (...p) => join(root, ...p);
  const uidOk = (uid) => { if (!/^[0-9a-f]{32}$/.test(uid)) throw new Error('not a car id: ' + uid); return uid; };
  const store = {
    root, at, inbox: dir ? at('car-downloads') : join(ROOT, 'car-downloads'),
    original: (uid) => at('originals', uidOk(uid) + '.glb'),
    work: (uid, ...f) => at('work', uidOk(uid), ...f),
    out: (uid, ...f) => at('out', uidOk(uid), ...f),
    has: existsSync,
    async ready() { for (const d of ['originals', 'work', 'out', 'state']) await mkdir(at(d), { recursive: true }); await mkdir(store.inbox, { recursive: true }); return store; },
    state: (uid) => readJson(at('state', uidOk(uid) + '.json'), { uid, steps: {} }),
    saveState: (uid, s) => writeJson(at('state', uidOk(uid) + '.json'), s),
    reviews: () => readJson(at('reviews.json'), {}),
    saveReviews: (r) => writeJson(at('reviews.json'), r),
    // one line per thing that happened. Never given a key, a header or a signed address
    log: (entry) => appendFile(at('log.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n'),
    clear: async (uid) => { await rm(at('work', uidOk(uid)), { recursive: true, force: true }); await rm(at('out', uid), { recursive: true, force: true }); await rm(at('state', uid + '.json'), { force: true }); },
  };
  return store;
}
