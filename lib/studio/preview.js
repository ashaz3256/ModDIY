import { generateText } from 'ai';
import { google } from '@ai-sdk/google';
import { previewPrompts, readModsCatalogue } from '../mods.mjs';
import { colourOption } from '../../public/mod-ask.js';
import { unchanged } from './changed.mjs';

// Image-editing model. Default: Vercel AI Gateway (auth via Vercel OIDC on deployments).
// Set PREVIEW_PROVIDER=google (plus GOOGLE_GENERATIVE_AI_API_KEY, billing enabled) to call Google directly.
const MODEL = process.env.PREVIEW_PROVIDER === 'google' && process.env.GOOGLE_GENERATIVE_AI_API_KEY
  ? google(process.env.GOOGLE_IMAGE_MODEL || 'gemini-2.5-flash-image')
  : (process.env.AI_GATEWAY_MODEL || 'google/gemini-2.5-flash-image');
// Studio renders draw a whole new photo from a 3D mock-up, which the newer model does far better (about 7 cents a render).
const STUDIO_MODEL = process.env.AI_GATEWAY_STUDIO_MODEL || 'google/gemini-3.1-flash-image';

// Only these mods can be rendered: the endpoint is not a free-form image generator.
// The prompts are in data/mods-catalogue.json (each option's `preview`: which side of the car, and the text), the same
// file the studio's menu and the parts finder read. They describe the type of mod, never a brand (lib/mods.mjs checks).
const MODS = previewPrompts(await readModsCatalogue());
// A colour that is not on the menu ("wheels:gold") is still one of ours: the names and the sentence come from the fixed list in
// public/mod-ask.js, so nothing the browser sends reaches the prompt as text.
const drawable = (k) => MODS[k] || colourOption(k)?.preview;
const ANGLES = { front: 'ext', side: 'ext', rear: 'ext', interior: 'int', studio: 'ext', scan: 'ext' };

// Soft per-instance rate limit to protect spend.
const hits = new Map();
const LIMIT = 16, WINDOW_MS = 10 * 60 * 1000;
function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > LIMIT;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function generate({ model, prompt, photo }) {
  const result = await generateText({ model, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'file', ...photo }] }] });
  return result.files.find((f) => f.mediaType.startsWith('image/'));
}

// charge: called once a request is known to be good and just before the paid call (server.mjs counts it per person and
// for the whole site). It throws { status, message, code } to refuse. again: the same for a second try, which only counts
// against the whole site. make: draws the picture (swapped out in tests).
export async function POST(request, { charge, again, make = generate } = {}) {
  const ip = (request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
  if (limited(ip)) return json({ error: 'Too many previews in a short time. Try again in a few minutes.' }, 429);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const { image, angle, mods } = body || {};
  const car = String(body?.car || '').replace(/[^A-Za-z0-9 .\-]/g, '').slice(0, 60);

  if (!ANGLES[angle]) return json({ error: 'Unknown angle.' }, 400);
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image || '');
  if (!m) return json({ error: 'Send a JPEG, PNG or WebP photo.' }, 400);
  if (m[2].length > 3_000_000) return json({ error: 'Photo too large.' }, 413);

  const chosen = [...new Set(Array.isArray(mods) ? mods : [])].filter((k) => typeof k === 'string' && drawable(k)?.side === ANGLES[angle]);
  if (!chosen.length) return json({ error: 'Pick at least one mod that shows from this angle.' }, 400);
  if (chosen.length > 8) return json({ error: 'Too many mods at once.' }, 400);

  try { await charge?.(); }
  catch (e) { return json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, e.status || 503); }

  const studio = angle === 'studio', scan = angle === 'scan';
  const list = chosen.map((k, i) => `${i + 1}. ${drawable(k).text}`);
  const name = car || 'five-door hatchback';
  // camera position in words, built here from numbers so the browser can't inject prompt text
  const va = Math.max(-180, Math.min(180, Number(body?.view?.a) || 0)), ab = Math.abs(va);
  const nose = body?.view?.nose === 'left' ? 'left' : 'right', flank = va >= 0 ? 'right-hand' : 'left-hand';
  const where = ab < 20 ? 'straight on from the front. The grille and both headlights face the camera'
    : ab < 70 ? `a front three-quarter view showing the car's ${flank} side. The grille and headlights face the camera, and the nose points towards the ${nose} of the frame`
    : ab < 110 ? `side-on, showing the car's ${flank} side. The nose points to the ${nose} of the frame and the tail to the ${nose === 'left' ? 'right' : 'left'}`
    : ab < 160 ? `a rear three-quarter view showing the car's ${flank} side. The tailgate and tail lights face the camera, the headlights are not visible, and the nose points away from the camera towards the ${nose} of the frame`
    : 'straight on from behind. The tailgate and both tail lights face the camera and the headlights are not visible';
  const prompt = (scan ? [
    "The attached image shows a 3D scan of the owner's real car, displayed in a dark studio garage. It is their actual car, but scanning has left the surface slightly lumpy, soft and uneven.",
    'Create a photorealistic photograph of this exact car from this exact camera angle, as a professional car photographer would shoot it in the same dark studio garage.',
    'Keep the car itself: the same make, model and body shape, the same paint colour and wheels unless a change below says otherwise, and the same position and size in the frame. Never mirror, flip or turn the car round.',
    'Repair only the scanning defects: smooth straight panels, crisp panel gaps, clear glass, sharp lights, round wheels and tyres.',
    ...(car ? [`The owner says the car is a ${name}. Use that only to get its real details right.`] : []),
    'Apply exactly these modifications and no others:',
    ...list,
    'Number plates are blank. No text, watermarks or added logos. The result must look like a real photograph of this car, not a 3D render.',
  ] : studio ? [
    `The attached image is a rough 3D mock-up from a car configurator. It is NOT a photo. It shows a low-detail placeholder model standing in for a ${name}, with the owner's chosen modifications drawn on it roughly.`,
    `Create a new photorealistic photograph of a real ${name}, as a professional car photographer would shoot it with a full-frame camera in a dark studio garage.`,
    `Camera position: ${where}. Keep exactly this view. Never mirror, flip or turn the car round.`,
    'Take from the mock-up: the camera angle and height, where the car sits in the frame and how big it is, the paint colour and finish, the wheel colour, and the modifications.',
    `Do not keep the placeholder's shape. Use the real ${name}'s true body and its standard body style (for a hatchback model draw the hatchback, never an estate, saloon or SUV, whatever the placeholder looks like), proportions, headlights, grille, bumpers, mirrors, door handles, window shapes and tail lights. Use real materials: paint with crisp studio reflections, glass you can see through to the seats, rubber tyres with sidewalls, brake discs behind the spokes, panel gaps.`,
    'The finished car has exactly these modifications and no others:',
    ...list,
    'Keep the dark garage, the polished concrete floor with a soft reflection of the car, and the thin yellow ring on the floor. Number plates are blank. No text or watermarks. The result must look like a real photograph, not a 3D render: tack sharp from nose to tail, fine detail in the wheels, lights and grille, no blur.',
  ] : [
    'Edit this photo of a real car so the owner can see how these modifications would look on it.',
    'Make every one of these changes, so that each is obvious at a glance next to the original photo:',
    ...list,
    'A picture that looks the same as the original photo is a failure. Check each change above is really there before you finish.',
    'Keep the same car, model, body shape, camera angle, framing, background and lighting. Keep the number plate exactly where and as it is. Any blank plate stays blank: never write letters or numbers on one.',
    'Photorealistic, like a real photo of the same car after the work. Do not add text, watermarks, logos or brand names. Do not change anything else.',
  ]).join('\n');

  try {
    const strong = typeof MODEL === 'string' ? STUDIO_MODEL : MODEL, first = studio || scan ? strong : MODEL, photo = { mediaType: m[1], data: m[2] };
    let file;
    for (let attempt = 0; attempt < 2 && !file; attempt++) file = await make({ model: first, prompt, photo });
    if (!file) return json({ error: 'The AI did not return an image. Try again or try fewer mods.' }, 502);
    // now and then it hands the photo back as it was. Try once more with the better model, and say so if that did not help either
    const before = Buffer.from(m[2], 'base64'), same = (f) => !studio && !scan && unchanged(before, Buffer.from(f.base64.replace(/^data:[^,]*,/, ''), 'base64'), chosen);
    let faint = same(file);
    if (faint && await Promise.resolve(again?.()).then(() => true, () => false)) {
      const second = await make({ model: strong, prompt: prompt + '\nYour last attempt came back the same as the original photo. This time make the changes.', photo }).catch(() => null);
      if (second) { file = second; faint = same(second); }
    }
    const b64 = file.base64.startsWith('data:') ? file.base64 : `data:${file.mediaType};base64,${file.base64}`;
    return json({ image: b64, mods: chosen, ...(faint ? { faint: true } : {}) });
  } catch (err) {
    console.error('preview failed', err?.statusCode || '', err?.message || err);
    if (err?.statusCode === 429) return json({ error: 'Lots of people are building right now. Try again in a minute.' }, 429);
    if (err?.statusCode === 403 || err?.statusCode === 402) return json({ error: 'Previews are being switched on. Try again in a few minutes.' }, 503);
    return json({ error: 'The preview service is busy. Try again in a moment.' }, 502);
  }
}
