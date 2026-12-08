// POST /api/scan/analyse: four guided photos -> a build record (docs/BUILD_SCHEMA.md).
// One vision call (lib/providers.mjs, structured output) identifies the car and its visible options and marks where
// things are in the photos. Paint colour and ride height are then measured from the pixels (paint.mjs, ride.mjs).
import jpeg from 'jpeg-js';
import { WorkshopError } from '../providers.mjs';
import { BODY_SHAPES, bumperChoices, BUMPERS, bumpersFor, DESIGN_IDS, LOWERED_MM, nearestCar, readCars, VISIBLE_MODS, wheelDesigns } from './catalogue.mjs';
import { fromHex } from './colour.mjs';
import { estimatePaint } from './paint.mjs';
import { resizeRGBA } from './image.mjs';
import { rideOffset } from './ride.mjs';

export const SHOTS = ['front34', 'side', 'rear34', 'wheel'];
const CAR_SHOTS = ['front34', 'side', 'rear34'];
const MAX_PHOTO_CHARS = 5_600_000; // about 4 MB of JPEG as base64
const conf = { type: 'number', description: '0 to 1: how sure you are' };
const box = {
  type: 'object',
  description: 'Rectangle as fractions of the photo width and height, 0 to 1, origin top left.',
  properties: { x0: { type: 'number' }, y0: { type: 'number' }, x1: { type: 'number' }, y1: { type: 'number' } },
  required: ['x0', 'y0', 'x1', 'y1'],
  additionalProperties: false,
};
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

// bumpers: the front bumper variants the model may report. With only "standard" there is nothing to tell apart, so
// the question is left out of the schema (and of the instructions).
export function analysisSchema(carIds, bumpers = bumperChoices(carIds), wheelIds = []) {
  const photo = { type: 'string', enum: CAR_SHOTS };
  return obj({
    car: obj({
      make: { type: 'string' },
      model: { type: 'string' },
      generation: { type: 'string', description: 'e.g. Mk6, F20' },
      bodyStyle: { type: 'string', description: 'e.g. 5-door hatchback' },
      bodyShape: { type: 'string', enum: BODY_SHAPES },
      carId: { type: 'string', enum: [...carIds, 'none'], description: 'Exact supported car, or none' },
      confidence: conf,
    }),
    paintFinish: obj({ value: { type: 'string', enum: ['gloss', 'metallic', 'satin', 'matte'] }, confidence: conf }),
    wheels: obj({
      style: { type: 'string', enum: ['factory', 'aftermarket', 'unknown'] },
      factoryWheel: { type: 'string', enum: [...new Set(wheelIds)].concat('none'), description: 'If factory: which listed wheel for this car (wheelOptions), else none' },
      design: { type: 'string', enum: [...DESIGN_IDS, 'none'], description: 'If aftermarket: the closest spoke pattern (' + wheelDesigns().map((d) => d.id + ': ' + d.name + ', ' + d.description.toLowerCase()).join('; ') + '), or none if none is close' },
      description: { type: 'string', description: 'Factory wheel name if known, else a short description' },
      confidence: conf,
    }),
    ...(bumpers.length > 1 ? { frontBumper: obj({ value: { type: 'string', enum: bumpers }, confidence: conf }) } : {}),
    rearTint: obj({ value: { type: 'boolean' }, confidence: conf }),
    mods: obj({ value: { type: 'array', items: { type: 'string', enum: VISIBLE_MODS } }, confidence: conf }),
    regions: obj({
      bodyPanels: {
        type: 'array',
        description: 'Two to four boxes per car photo, each wholly inside a plain painted upright body panel (door, front wing, rear quarter, bumper side): never the bonnet, roof or boot lid, which reflect the sky; no glass, trim, badges, plates, wheels, deep shadow or bright reflections.',
        items: obj({ photo, box }),
      },
      neutral: {
        type: 'array',
        description: 'Neutral colour references: white = plain white part of a number plate (not the characters); grey = plain tarmac or concrete in the same light as the car.',
        items: obj({ photo, kind: { type: 'string', enum: ['white', 'grey'] }, box }),
      },
      wheelColour: { type: 'array', description: 'In the wheel photo: one box over the face of the wheel (the spokes), inside the rim and clear of the tyre.', items: box },
      sideWheels: {
        type: 'array',
        description: 'In the side photo: a tight box round each whole tyre (outer rubber edge), and the y of the lowest edge of the wheel-arch lip directly above the wheel centre.',
        items: obj({ position: { type: 'string', enum: ['front', 'rear'] }, tyreBox: box, archTopY: { type: 'number' } }),
      },
      plates: {
        type: 'array',
        description: 'A box round every number plate visible in any of the four photos, including other cars. Used only to hide them.',
        items: obj({ photo: { type: 'string', enum: SHOTS }, box }),
      },
    }),
    notes: { type: 'string', description: 'One short sentence on anything that made this hard' },
  });
}

export const instructions = (askBumper) => `You are the car-recognition step of a car customisation app. You receive four photos of one car, in order: front three-quarter (front34), side, rear three-quarter (rear34), and a close-up of one wheel. The owner may also give the car's name.
Identify the car (make, model, generation, body style) and pick carId only when it is exactly that car; otherwise "none".
Report the paint finish, whether the wheels are factory or aftermarket, ${askBumper ? 'the front bumper variant, ' : ''}whether the rear glass is visibly tinted darker than the front side windows, and which listed aftermarket parts are clearly fitted. Only list a part you can see.
Do not report a paint colour: the app measures it from the pixels. Instead mark regions exactly as described in the schema; boxes must be tight and fully inside what they describe.
Give an honest confidence for each answer. Use low confidence when a photo is unclear or the answer is a guess.
Privacy: never write out number plate characters, and never describe people, faces, houses or places, in any field.`;
// What is sent today (the cost report and the eval's cache key read this).
export const INSTRUCTIONS = instructions(bumperChoices(Object.keys(BUMPERS)).length > 1);

// Belt and braces for the privacy rule: anything in free text that looks like a number plate is removed.
// a 2-4 character group with both letters and digits, then an optional space and 3 more (AB12 CDE, KX61ZPT)
const PLATE_LIKE = /\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{2,4} ?[A-Z0-9]{3}\b/g;
export const scrubText = (t) => String(t || '').replace(PLATE_LIKE, '[plate]').slice(0, 300);

export function decodePhoto(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl || '');
  if (!m) throw new WorkshopError(400, 'Photos must be JPEG data URLs.');
  try {
    const { width, height, data } = jpeg.decode(Buffer.from(m[1], 'base64'), { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 40, maxMemoryUsageInMB: 600 });
    return { width, height, data };
  } catch {
    throw new WorkshopError(400, 'One of the photos could not be read. Take it again.');
  }
}

export function validateInput(input) {
  const photos = input?.photos;
  if (!photos || typeof photos !== 'object') throw new WorkshopError(400, 'Send the four photos: front34, side, rear34 and wheel.');
  for (const s of SHOTS) {
    if (typeof photos[s] !== 'string' || !photos[s].startsWith('data:image/jpeg;base64,'))
      throw new WorkshopError(400, 'Missing or unreadable photo: ' + s + '. Send JPEG data URLs.');
    if (photos[s].length > MAX_PHOTO_CHARS) throw new WorkshopError(413, 'The ' + s + ' photo is too large. Send it at 1600 px or less.');
  }
  const hint = typeof input.carName === 'string' ? input.carName.trim().slice(0, 80) : '';
  return { photos, hint };
}

const clamp01 = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
const round2 = (v) => +clamp01(v).toFixed(2);

// Colour of the wheel spokes, in sRGB hex, or null. The box covers the wheel face, so it mixes spokes with the dark gaps
// and brake behind them: the spokes are the lighter part, so take the 65th to 85th percentile of brightness (above
// the gaps, below specular highlights) and average it. Not white balanced: a first pass (backlog 10 improves it).
function wheelHex(image, boxes) {
  if (!image || !boxes?.length) return null;
  const { data, width, height } = image;
  const px = [];
  for (const b of boxes) {
    const x0 = Math.floor(Math.max(0, Math.min(b.x0, b.x1)) * width), x1 = Math.ceil(Math.min(1, Math.max(b.x0, b.x1)) * width);
    const y0 = Math.floor(Math.max(0, Math.min(b.y0, b.y1)) * height), y1 = Math.ceil(Math.min(1, Math.max(b.y0, b.y1)) * height);
    const step = Math.max(1, Math.ceil(Math.sqrt(((x1 - x0) * (y1 - y0)) / 4000)));
    for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) px.push((y * width + x) * 4);
  }
  if (px.length < 20) return null;
  const luma = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  px.sort((a, b) => luma(a) - luma(b));
  const band = px.slice(Math.floor(px.length * 0.65), Math.max(Math.floor(px.length * 0.65) + 1, Math.floor(px.length * 0.85)));
  const avg = (c) => Math.round(band.reduce((n, i) => n + data[i + c], 0) / band.length);
  return '#' + [0, 1, 2].map((c) => avg(c).toString(16).padStart(2, '0')).join('');
}

// Whether the car has its own base model; if not, a plain message and the nearest base shape to show it on.
function support(carId, car, cars) {
  if (carId) return { supported: true };
  const shape = BODY_SHAPES.includes(car?.bodyShape) ? car.bodyShape : 'other';
  const nearest = nearestCar(shape, cars.map((c) => c.id));
  const name = [car?.make, car?.model, car?.generation].filter((v) => v && v.trim()).join(' ').slice(0, 80);
  const nearestName = cars.find((c) => c.id === nearest)?.name || nearest;
  return {
    supported: false,
    bodyShape: shape,
    nearest,
    message: `${name || 'This car'} is not supported yet. You can build on the nearest shape we have, the ${nearestName}, and we have noted the request.`,
  };
}

// wheels.style: a factory wheel id only when the model names one from this car's own list; for aftermarket wheels the
// closest shared design when the model names one, else aftermarket; otherwise unknown (a factory wheel we have no model
// of, or a guess).
export function matchWheel(wheels, car) {
  if (wheels?.style === 'aftermarket') return DESIGN_IDS.includes(wheels.design) ? wheels.design : 'aftermarket';
  const ids = (car?.wheelOptions || []).map((w) => w.id);
  return wheels?.style === 'factory' && ids.includes(wheels.factoryWheel) ? wheels.factoryWheel : 'unknown';
}

// Photos for the model, optionally smaller than the ones measured (SCAN_MODEL_PX, long side in pixels). Image tokens
// grow with pixel area and the model only identifies the car and marks boxes, so it may not need full size; the
// pixel measurements always use the full photos. Unset or 0: send the photos as they are. See docs/SCAN_COST.md.
export function modelPhotos(photos, images, maxSide = Number(process.env.SCAN_MODEL_PX) || 0) {
  if (!maxSide) return SHOTS.map((s) => photos[s]);
  return SHOTS.map((s) => {
    const img = images[s];
    if (Math.max(img.width, img.height) <= maxSide) return photos[s];
    return 'data:image/jpeg;base64,' + Buffer.from(jpeg.encode(resizeRGBA(img, maxSide), 85).data).toString('base64');
  });
}

// providers: from createProviders(). Returns { build, details }.
export async function analyseScan(input, { providers, cars = readCars(), decode = decodePhoto } = {}) {
  const { photos, hint } = validateInput(input);
  const carIds = cars.map((c) => c.id);
  const started = Date.now();
  const usage = [];
  // decoded first: a photo that can't be read fails before any paid call
  const images = Object.fromEntries(SHOTS.map((s) => [s, decode(photos[s])]));
  const answer = await providers.chat(
    instructions(bumperChoices(carIds).length > 1),
    {
      task: 'Analyse these four photos of one car.',
      photoOrder: SHOTS,
      ownerSaysTheCarIs: hint || null,
      wheelOptions: Object.fromEntries(cars.filter((c) => c.wheelOptions?.length).map((c) => [c.id, c.wheelOptions])),
    },
    { photos: modelPhotos(photos, images), schema: analysisSchema(carIds, undefined, cars.flatMap((c) => (c.wheelOptions || []).map((w) => w.id))), tokens: 4000, onUsage: (u) => usage.push(u) },
  );
  const regions = answer?.regions || {};
  const inPhoto = (list, s) => (list || []).filter((r) => r.photo === s);

  const carId = carIds.includes(answer?.car?.carId) ? answer.car.carId : null;
  const paint = estimatePaint(
    CAR_SHOTS.map((s) => ({ image: images[s], body: inPhoto(regions.bodyPanels, s).map((r) => r.box), neutral: inPhoto(regions.neutral, s).map((r) => ({ kind: r.kind, box: r.box })) })),
  );
  const ride = rideOffset({ image: images.side, wheels: regions.sideWheels, carId });

  const bumpers = bumpersFor(carId);
  const bumper = bumpers.includes(answer?.frontBumper?.value) ? answer.frontBumper.value : 'standard';
  const wheelStyle = matchWheel(answer?.wheels, cars.find((c) => c.id === carId));
  const mods = [...new Set((answer?.mods?.value || []).filter((m) => VISIBLE_MODS.includes(m)))];
  if (ride.mm !== null && ride.mm <= LOWERED_MM && ride.confidence >= 0.5) mods.push('lowered');
  const finish = ['gloss', 'metallic', 'satin', 'matte'].includes(answer?.paintFinish?.value) ? answer.paintFinish.value : 'gloss';
  const wheelsHex = wheelHex(images.wheel, regions.wheelColour);

  const build = {
    schema: 1,
    car: carId,
    source: 'scan',
    paint: { hex: paint.hex, finish },
    wheels: { style: wheelStyle, hex: wheelsHex && fromHex(wheelsHex) ? wheelsHex : null },
    rideOffsetMm: ride.mm ?? 0,
    variants: { frontBumper: bumper },
    tint: { rear: answer?.rearTint?.value === true },
    mods,
    confidence: {
      car: carId ? round2(answer.car.confidence) : 0,
      // the colour is measured, the finish is the model's: the field is only as sure as the weaker of the two
      paint: paint.hex ? round2(Math.min(paint.confidence, 0.4 + 0.6 * clamp01(answer?.paintFinish?.confidence))) : 0,
      wheels: round2(Math.min(clamp01(answer?.wheels?.confidence), wheelsHex ? 1 : 0.5)),
      rideOffsetMm: round2(ride.confidence),
      // a car with only the standard bumper has nothing to be unsure of
      variants: bumpers.length > 1 ? round2(answer?.frontBumper?.confidence) : 1,
      tint: round2(answer?.rearTint?.confidence),
      mods: round2(answer?.mods?.confidence),
    },
    confirmedByUser: [],
  };
  return {
    build,
    details: {
      car: answer?.car ? { make: answer.car.make, model: answer.car.model, generation: answer.car.generation, bodyStyle: answer.car.bodyStyle } : null,
      support: support(carId, answer?.car, cars),
      // factory wheel choices per car, for the confirm screen
      wheelOptions: Object.fromEntries(cars.map((c) => [c.id, (c.wheelOptions || []).map(({ id, name }) => ({ id, name }))])),
      wheels: scrubText(answer?.wheels?.description),
      paint: { lab: paint.lab, photosUsed: paint.photos.filter(Boolean).length },
      ride: ride.measurements,
      notes: scrubText(answer?.notes),
      // boxes to hide in anything the browser keeps (the studio thumbnail); the server keeps no photos
      privacy: { plates: (regions.plates || []).filter((r) => SHOTS.includes(r.photo) && r.box).map((r) => ({ photo: r.photo, box: r.box })) },
      ms: Date.now() - started,
      usage,
    },
  };
}
