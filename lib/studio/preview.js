import { generateText } from 'ai';
import { google } from '@ai-sdk/google';

// Image-editing model. Default: Vercel AI Gateway (auth via Vercel OIDC on deployments).
// Set PREVIEW_PROVIDER=google (plus GOOGLE_GENERATIVE_AI_API_KEY, billing enabled) to call Google directly.
const MODEL = process.env.PREVIEW_PROVIDER === 'google' && process.env.GOOGLE_GENERATIVE_AI_API_KEY
  ? google(process.env.GOOGLE_IMAGE_MODEL || 'gemini-2.5-flash-image')
  : (process.env.AI_GATEWAY_MODEL || 'google/gemini-2.5-flash-image');
// Studio renders draw a whole new photo from a 3D mock-up, which the newer model does far better (about 7 cents a render).
const STUDIO_MODEL = process.env.AI_GATEWAY_STUDIO_MODEL || 'google/gemini-3.1-flash-image';

// Only these mods can be rendered: the endpoint is not a free-form image generator.
// Prompts describe the type of mod, never a brand.
const MODS = {
  wrap_satin_black: { side: 'ext', text: 'Wrap the body paint in satin black vinyl. Keep trim, glass, lights and wheels as they are.' },
  wrap_nardo_grey: { side: 'ext', text: 'Wrap the body paint in flat solid mid-grey vinyl. Keep trim, glass, lights and wheels as they are.' },
  wrap_deep_blue: { side: 'ext', text: 'Wrap the body paint in gloss deep metallic blue vinyl. Keep trim, glass, lights and wheels as they are.' },
  wrap_british_green: { side: 'ext', text: 'Wrap the body paint in gloss dark racing green vinyl. Keep trim, glass, lights and wheels as they are.' },
  wrap_red: { side: 'ext', text: 'Wrap the body paint in gloss bright red vinyl. Keep trim, glass, lights and wheels as they are.' },
  wrap_white: { side: 'ext', text: 'Wrap the body paint in gloss white vinyl. Keep trim, glass, lights and wheels as they are.' },
  roof_black: { side: 'ext', text: 'Wrap only the roof panel in gloss black vinyl. Keep the rest of the body its current colour.' },
  calipers_red: { side: 'ext', text: 'Paint the brake calipers visible behind the wheel spokes bright red. Change nothing else on the wheels.' },
  calipers_yellow: { side: 'ext', text: 'Paint the brake calipers visible behind the wheel spokes bright yellow. Change nothing else on the wheels.' },
  calipers_blue: { side: 'ext', text: 'Paint the brake calipers visible behind the wheel spokes bright blue. Change nothing else on the wheels.' },
  front_lip: { side: 'ext', text: 'Fit a slim gloss-black lip along the bottom edge of the front bumper. Keep the bumper itself unchanged.' },
  front_splitter: { side: 'ext', text: 'Fit a flat gloss-black front splitter under the front bumper, sticking out a few centimetres, with a small vertical end plate at each corner.' },
  side_blades: { side: 'ext', text: 'Fit flat gloss-black side skirt blades under the sills between the front and rear wheels.' },
  wheels_gloss_black: { side: 'ext', text: 'Change the wheels to gloss black multi-spoke alloy wheels of the same size. Keep the tyres.' },
  wheels_bronze: { side: 'ext', text: 'Change the wheels to satin bronze multi-spoke alloy wheels of the same size. Keep the tyres.' },
  wheels_silver: { side: 'ext', text: 'Change the wheels to bright silver five-spoke alloy wheels of the same size. Keep the tyres.' },
  tint_rear: { side: 'ext', text: 'Add dark tint to the rear side windows and rear windscreen only. Leave the front side windows and the windscreen clear.' },
  chrome_delete: { side: 'ext', text: 'Replace any chrome trim (window surrounds, grille surround, badges) with gloss black.' },
  lowered: { side: 'ext', text: 'Lower the car slightly on its suspension so there is a smaller, even gap between the tyres and the wheel arches.' },
  ambient_white: { side: 'int', text: 'Add soft warm-white ambient LED lighting along the lower dashboard, door cards and footwells. Make the cabin slightly darker so the lighting shows.' },
  ambient_blue: { side: 'int', text: 'Add soft ice-blue ambient LED lighting along the lower dashboard, door cards and footwells. Make the cabin slightly darker so the lighting shows.' },
  ambient_purple: { side: 'int', text: 'Add soft purple ambient LED lighting along the lower dashboard, door cards and footwells. Make the cabin slightly darker so the lighting shows.' },
  bumper_gti_style: { side: 'ext', text: 'Fit a sporty hot-hatch style front bumper with a honeycomb mesh grille and lower intakes, with a thin red accent line across the grille. Keep the headlights and bonnet.' },
  bumper_r_style: { side: 'ext', text: 'Fit an aggressive performance-style front bumper with large gloss-black side air intakes and a gloss-black splitter. Keep the headlights and bonnet.' },
  diffuser: { side: 'ext', text: 'Fit a gloss-black rear diffuser to the lower rear bumper with exactly two round exhaust tips. Keep the rest of the bumper as it is.' },
  spoiler: { side: 'ext', text: 'Fit a larger roof spoiler extension at the top of the tailgate, painted in exactly the same colour as the body paint (not black).' },
  led_headlights: { side: 'ext', text: 'Replace the headlights with modern smoked-housing LED headlights with a bright white daytime running light strip.' },
  carplay_screen: { side: 'int', text: 'Show a modern touchscreen in the centre of the dashboard displaying a generic phone-style map and music interface with no logos. If there is already a screen, make it show that interface.' },
};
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

export async function POST(request) {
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

  const chosen = (Array.isArray(mods) ? mods : []).filter((k) => MODS[k] && MODS[k].side === ANGLES[angle]);
  if (!chosen.length) return json({ error: 'Pick at least one mod that shows from this angle.' }, 400);
  if (chosen.length > 8) return json({ error: 'Too many mods at once.' }, 400);

  const studio = angle === 'studio', scan = angle === 'scan';
  const list = chosen.map((k, i) => `${i + 1}. ${MODS[k].text}`);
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
    'Edit this photo of a real car to preview modifications the owner is considering.',
    'Apply ONLY these changes:',
    ...list,
    'Keep the same car, model, body shape, camera angle, framing, background and lighting. Keep the number plate exactly where and as it is.',
    'Photorealistic, like a real photo of the same car after the work. Do not add text, watermarks, logos or brand names. Do not change anything else.',
  ]).join('\n');

  try {
    let file;
    for (let attempt = 0; attempt < 2 && !file; attempt++) {
      const result = await generateText({
        model: (studio || scan) && typeof MODEL === 'string' ? STUDIO_MODEL : MODEL,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'file', mediaType: m[1], data: m[2] },
          ],
        }],
      });
      file = result.files.find((f) => f.mediaType.startsWith('image/'));
    }
    if (!file) return json({ error: 'The AI did not return an image. Try again or try fewer mods.' }, 502);
    const b64 = file.base64.startsWith('data:') ? file.base64 : `data:${file.mediaType};base64,${file.base64}`;
    return json({ image: b64, mods: chosen });
  } catch (err) {
    console.error('preview failed', err?.statusCode || '', err?.message || err);
    if (err?.statusCode === 429) return json({ error: 'Lots of people are building right now. Try again in a minute.' }, 429);
    if (err?.statusCode === 403 || err?.statusCode === 402) return json({ error: 'Previews are being switched on. Try again in a few minutes.' }, 503);
    return json({ error: 'The preview service is busy. Try again in a moment.' }, 502);
  }
}
