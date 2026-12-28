// What the scan may return: car ids from public/models/cars.json, per-car bumper variants, and the mod keys the scan
// can see on a car. Mod keys must be ones the AI render has a prompt for in data/mods-catalogue.json (checked by test/scan-analyse.test.mjs).
import { existsSync, readFileSync } from 'node:fs';
import { WHEEL_DESIGNS } from '../../public/engine/wheel-designs.js';

// The engine's shared wheel catalogue (docs/BUILD_SCHEMA.md, "Changes", backlog 10): designs every car can wear, so a
// build may name one as wheels.style on any car. The scan names the closest one for aftermarket wheels.
export const DESIGN_IDS = WHEEL_DESIGNS.map((d) => d.id);
export const wheelDesigns = () => WHEEL_DESIGNS.map((d) => ({ id: d.id, name: d.label, description: d.note }));

// The engine session adds an `id` to each cars.json entry. Until then, map by name (ids from docs/BUILD_SCHEMA.md).
const NAME_IDS = { 'VW Golf Mk6': 'vw-golf-mk6', 'BMW 1 Series (F20)': 'bmw-1-series-f20' };

// The car's factory wheel list (docs/BUILD_SCHEMA.md: wheels.style is an id from the car's manifest wheel list). The
// engine session keeps it in the car's manifest as `wheels.options: [{ id, label, file? }]` (docs/ENGINE_MANIFEST.md);
// a `wheelOptions: [{ id, name, description }]` list in cars.json is still read first. With neither, the list is empty
// and a factory wheel is reported as "unknown". Ids are checked so a bad entry can't reach a saved build.
export function wheelOptions(car, manifest = null) {
  const fromManifest = (Array.isArray(manifest?.wheels?.options) ? manifest.wheels.options : []).map((w) => w && { id: w.id, name: w.label ?? w.name, description: w.description });
  return (Array.isArray(car?.wheelOptions) ? car.wheelOptions : fromManifest)
    .filter((w) => w && /^[a-z0-9-]{1,40}$/.test(w.id) && w.id !== 'aftermarket' && w.id !== 'unknown' && typeof w.name === 'string')
    .map((w) => ({ id: w.id, name: w.name.slice(0, 60), description: typeof w.description === 'string' ? w.description.slice(0, 200) : '' }));
}

// A cars.json entry's manifest path is relative to cars.json. A missing or unreadable manifest counts as none.
export function readManifest(path, base) {
  if (typeof path !== 'string' || !path) return null;
  try {
    const file = new URL(path, base);
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
}

export function readCars(url = new URL('../../public/models/cars.json', import.meta.url)) {
  const list = JSON.parse(readFileSync(url, 'utf8'));
  return list
    .map((c) => ({ id: c.id || NAME_IDS[c.name] || null, name: c.name, variants: c.variants, wheels: c.wheels, wheelOptions: wheelOptions(c, readManifest(c.manifest, url)) }))
    .filter((c) => c.id);
}

// Body shapes the model reports, and the supported car to show an unsupported car on until it has its own model:
// the closest silhouette among the base models. Both are hatchbacks, so a saloon is only roughly right and the message says so.
export const BODY_SHAPES = ['hatchback', 'saloon', 'estate', 'coupe', 'convertible', 'suv', 'mpv', 'pickup', 'van', 'other'];
export const NEAREST_CAR = {
  hatchback: 'vw-golf-mk6', saloon: 'bmw-1-series-f20', estate: 'bmw-1-series-f20', coupe: 'bmw-1-series-f20', convertible: 'bmw-1-series-f20',
  suv: 'vw-golf-mk6', mpv: 'vw-golf-mk6', pickup: 'bmw-1-series-f20', van: 'vw-golf-mk6', other: 'vw-golf-mk6',
};
export const nearestCar = (shape, carIds) => (carIds.includes(NEAREST_CAR[shape]) ? NEAREST_CAR[shape] : carIds[0] || null);

// Front bumper variants per car. The engine's manifest will own these; Golf values from docs/BUILD_SCHEMA.md.
export const BUMPERS = { 'vw-golf-mk6': ['standard', 'gti', 'r'] };
export const bumpersFor = (carId) => BUMPERS[carId] || ['standard'];

// Fitted parts the scan can see from four photos. Wraps are left out (a wrap looks like paint), and so are wheel
// colour mods (the wheel colour is reported in wheels.hex). `lowered` comes from the measured ride height.
export const VISIBLE_MODS = [
  'roof_black',
  'calipers_red',
  'calipers_yellow',
  'calipers_blue',
  'front_lip',
  'front_splitter',
  'side_blades',
  'chrome_delete',
  'diffuser',
  'spoiler',
  'led_headlights',
];
export const LOWERED_MM = -30; // at or below this, with enough confidence, the build lists `lowered`

// Every mod key the AI render knows: the options in data/mods-catalogue.json that have a render prompt (the list
// lib/studio/preview.js builds its MODS from). Read here directly so this module does not load the AI SDK.
let modKeys = null;
export function allModKeys() {
  if (!modKeys) {
    const data = JSON.parse(readFileSync(new URL('../../data/mods-catalogue.json', import.meta.url), 'utf8'));
    modKeys = data.categories.flatMap((c) => c.options.filter((o) => o.preview).map((o) => o.key));
  }
  return modKeys;
}
