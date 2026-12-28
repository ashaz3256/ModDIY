// The two things we ask Sketchfab: is this model still free to use, and where is its file.
// Sketchfab's API terms: https://sketchfab.com/developers/terms (see docs/CAR_LIBRARY.md for what they mean for us).
import { createWriteStream } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const API = 'https://api.sketchfab.com/v3/models/', MB = 1048576;
export const MAX_BYTES = 700 * MB;
export class Skip extends Error {}                    // this car cannot be used: log why and go on to the next
export class Stop extends Error {}                    // nothing further will work either: end the run
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// One request, waiting and trying again when Sketchfab says "too many" (429) or has a fault of its own.
// The wait is what Retry-After asks for, or 30 s, 1, 2, 4 and 8 minutes. Errors never repeat the headers or the address.
export async function ask(url, { headers = {}, tries = 6, wait = sleep, fetchImpl = fetch, what = 'Sketchfab', timeout = 60000 } = {}) {
  for (let n = 0; ; n++) {
    let res = null;
    try { res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeout) }); } catch { /* no connection: treated like a fault */ }
    if (res && res.status !== 429 && res.status < 500) return res;
    if (n + 1 >= tries) throw new Stop(what + (res ? ' answered ' + res.status : ' could not be reached') + ' ' + tries + ' times. Stopped, so we do not hammer it. Run the same command later to carry on.');
    const asked = Number(res && res.headers.get('retry-after'));
    await wait(asked > 0 ? Math.min(asked, 3600) * 1000 : 30000 * 2 ** n);
  }
}

// Why this model may not be used, as a list. Empty: it is fine
export function whyNot(m) {
  const why = [], tags = (m.tags || []).map((t) => String(t.slug || t.name || t).toLowerCase().replace(/[^a-z]/g, ''));
  if (m.isDownloadable !== true) why.push('it can no longer be downloaded');
  const slug = m.license && m.license.slug, label = (m.license && (m.license.label || m.license.fullName)) || 'none given';
  if (!(slug ? slug === 'by' : /^(CC Attribution|Creative Commons Attribution)$/i.test(label))) why.push('its licence is now "' + label + '", not CC BY');
  if (tags.includes('noai') || m.noAi === true || m.isNoAi === true) why.push('it is tagged NoAI');
  return why;
}
// Step 1. Needs no key. Returns what the model page says now
export async function recheck(uid, options = {}) {
  const res = await ask(API + uid, options);
  if (res.status === 404 || res.status === 410) throw new Skip('the model is gone from Sketchfab');
  if (!res.ok) throw new Skip('Sketchfab answered ' + res.status + ' for the model page');
  const m = await res.json(), why = whyNot(m);
  if (why.length) throw new Skip(why.join(', and '));
  return { title: m.name, creator: (m.user && (m.user.displayName || m.user.username)) || '', creatorUrl: (m.user && m.user.profileUrl) || '', faces: m.faceCount || 0, licence: 'CC BY 4.0', description: String(m.description || '').slice(0, 2000), checked: new Date().toISOString() };
}

// Step 2. One file, straight to disk. The key goes in a header and nowhere else
export async function download(uid, path, { token, maxBytes = MAX_BYTES, fetchImpl = fetch, ...options } = {}) {
  if (!token) throw new Stop('SKETCHFAB_API_TOKEN is empty in .env, so nothing can be downloaded.');
  const res = await ask(API + uid + '/download', { ...options, fetchImpl, headers: { Authorization: 'Token ' + token } });
  if (res.status === 401 || res.status === 403) throw new Stop('Sketchfab refused the key (' + res.status + '). Check SKETCHFAB_API_TOKEN in .env.');
  if (!res.ok) throw new Skip('Sketchfab would not give a download (' + res.status + ')');
  const glb = (await res.json()).glb;                 // never the zip archives it also offers: there is nothing to unpack
  if (!glb || !/^https:\/\//.test(glb.url || '')) throw new Skip('Sketchfab offers no .glb for it');
  if (glb.size > maxBytes) throw new Skip('the file is ' + Math.round(glb.size / MB) + ' MB, over our ' + Math.round(maxBytes / MB) + ' MB limit');
  // the file is on another server, which must not be sent the key
  const file = await ask(glb.url, { ...options, fetchImpl, what: 'The download server', timeout: 30 * 60000 });
  if (!file.ok || !file.body) throw new Skip('the download server answered ' + file.status);
  const part = path + '.part'; let bytes = 0;
  const count = async function* (source) { for await (const chunk of source) { bytes += chunk.length; if (bytes > maxBytes) throw new Skip('the file is bigger than it said'); yield chunk; } };
  try { await pipeline(Readable.fromWeb(file.body), count, createWriteStream(part)); await rename(part, path); } catch (e) { await rm(part, { force: true }); throw e; }
  return { bytes };
}
