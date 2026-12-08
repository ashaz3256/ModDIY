// Turns a customer's walk-round photos into a 3D model of their car (Rodin, through fal.ai).
// POST { images: [jpeg data URL, ...] }  ->  { id }
// GET  ?id=<id>                          ->  { status: 'working' | 'done' | 'failed', url? }
// GET  ?id=<id>&file=1                   ->  the finished .glb, passed through (for browsers the file host blocks)
// Only active when SCAN_MODE=reconstruct. The default, SCAN_MODE=configure, turns photos into a build record instead
// (POST /api/scan/analyse, see docs/BUILD_SCHEMA.md), so this route answers 404 then.
// Settings are read per request so tests and a redeploy with new variables both see the current values.
export const scanMode = () => (process.env.SCAN_MODE === 'reconstruct' ? 'reconstruct' : 'configure');
let KEY, MOCK;
function settings() { KEY = process.env.FAL_KEY; MOCK = process.env.SCAN_MOCK === '1'; }
const off = () => json({ error: 'Photo-to-3D reconstruction is switched off. Use POST /api/scan/analyse.', mode: 'configure' }, 404);
const QUEUE = 'https://queue.fal.run', MODEL = 'fal-ai/hyper3d/rodin';
const MOCK_URL = 'https://threejs.org/examples/models/gltf/ferrari.glb';

// Each scan costs money, so keep a tight per-visitor limit.
const hits = new Map();
const LIMIT = 4, WINDOW_MS = 30 * 60 * 1000;
function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  arr.push(now); hits.set(ip, arr);
  return arr.length > LIMIT;
}
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const auth = () => ({ Authorization: `Key ${KEY}` });
// fal answers a submit with the addresses to poll and to collect the result. We have no database, so the browser carries
// them back to us as its ticket. They are only ever used if they are fal queue paths of exactly this shape.
const PATH = /^\/fal-ai\/[a-z0-9-]+(\/[a-z0-9-]+)*\/requests\/[A-Za-z0-9-]{8,64}(\/status)?$/;
const falPath = (u) => { try { const x = new URL(u); return x.origin === QUEUE && PATH.test(x.pathname) && !x.search ? x.pathname : null; } catch { return null; } };
const pack = (statusPath, resultPath) => Buffer.from(JSON.stringify([statusPath, resultPath])).toString('base64url');
const unpack = (id) => {
  try {
    if (!/^[A-Za-z0-9_-]{20,600}$/.test(id || '')) return null;
    const [st, res] = JSON.parse(Buffer.from(id, 'base64url').toString());
    return typeof st === 'string' && typeof res === 'string' && PATH.test(st) && st.endsWith('/status') && PATH.test(res) && !res.endsWith('/status') ? { st, res } : null;
  } catch { return null; }
};
const okFile = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)fal\.(media|run|ai)$/.test(x.hostname); } catch { return false; } };

export async function POST(request) {
  if (scanMode() !== 'reconstruct') return off();
  settings();
  const ip = (request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const images = Array.isArray(body?.images) ? body.images : [];
  if (images.length < 3 || images.length > 5) return json({ error: 'Send 3 to 5 photos of the car.' }, 400);
  if (!images.every((s) => typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 1_200_000))
    return json({ error: 'Photos must be JPEG and under about 800 KB each.' }, 400);
  if (MOCK) return json({ id: 'mock-' + Date.now() });
  if (!KEY) return json({ error: 'The 3D scan service is not connected yet.' }, 503);
  if (limited(ip)) return json({ error: 'Too many scans in a short time. Try again later.' }, 429);
  try {
    const r = await fetch(`${QUEUE}/${MODEL}`, {
      method: 'POST', headers: { ...auth(), 'content-type': 'application/json' },
      body: JSON.stringify({
        input_image_urls: images, condition_mode: 'concat', geometry_file_format: 'glb', material: 'PBR', quality: 'medium', tier: 'Regular',
        prompt: 'A real road car photographed from several sides. Keep its true body shape, proportions, paint colour and wheels.',
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 403) { console.error('scan submit 403', JSON.stringify(j).slice(0, 300)); return json({ error: 'The 3D scan service is not available right now.' }, 503); }
    const st = falPath(j.status_url), res = falPath(j.response_url);
    // never resubmit here: a second submit is a second paid job
    if (!r.ok || !j.request_id || !st || !res) { console.error('scan submit', r.status, JSON.stringify(j).slice(0, 300)); return json({ error: 'Could not start the scan. Try again.' }, 502); }
    console.log('scan started', j.request_id);
    return json({ id: pack(st, res) });
  } catch (e) { console.error('scan submit', e.message); return json({ error: 'Could not reach the scan service.' }, 502); }
}

async function result(id) {
  if (MOCK) return Date.now() - Number(id.slice(5)) > 12000 ? { status: 'done', url: MOCK_URL } : { status: 'working' };
  const t = unpack(id);
  const s = await fetch(QUEUE + t.st, { headers: auth() });
  if (s.status === 404) return { status: 'failed' };
  const st = await s.json().catch(() => ({}));
  if (st.status !== 'COMPLETED') return { status: 'working' };
  const r = await fetch(QUEUE + t.res, { headers: auth() });
  const out = await r.json().catch(() => ({}));
  const url = out?.model_mesh?.url;
  if (!r.ok || !okFile(url)) { console.error('scan result', r.status, JSON.stringify(out).slice(0, 300)); return { status: 'failed' }; }
  return { status: 'done', url };
}

export async function GET(request) {
  if (scanMode() !== 'reconstruct') return off();
  settings();
  const q = new URL(request.url).searchParams, id = q.get('id');
  if (!(MOCK ? /^mock-\d{10,16}$/.test(id || '') : unpack(id))) return json({ error: 'Unknown scan.' }, 400);
  if (!MOCK && !KEY) return json({ error: 'The 3D scan service is not connected yet.' }, 503);
  try {
    const res = await result(id);
    if (q.get('file') !== '1') return json(res);
    if (res.status !== 'done') return json({ error: 'Scan not ready.' }, 409);
    const f = await fetch(res.url);
    if (!f.ok) return json({ error: 'Could not fetch the scan.' }, 502);
    return new Response(f.body, { headers: { 'content-type': 'model/gltf-binary', 'cache-control': 'private, max-age=3600' } });
  } catch (e) { console.error('scan status', e.message); return json({ error: 'Could not reach the scan service.' }, 502); }
}
