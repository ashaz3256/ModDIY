// The real engine in Node, with no browser: three.js from public/vendor, the real model files, the real createCar.
// Nothing is drawn; this is for tests of what the engine does to the parts (where the body sits, what is shown).
//   const { openCar } = await import('./engine-harness.mjs');  const { car, root, THREE, warnings } = await openCar('vw-golf-mk6');
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = new URL('..', import.meta.url), VENDOR = new URL('public/vendor/three/', ROOT).href;
// what the page's import map does: 'three' and 'three/addons/' are the copies in public/vendor
register('data:text/javascript,' + encodeURIComponent(`
export function resolve(spec, ctx, next) {
  if (spec === 'three') return { url: ${JSON.stringify(VENDOR + 'build/three.module.js')}, shortCircuit: true };
  if (spec.startsWith('three/addons/')) return { url: ${JSON.stringify(VENDOR + 'examples/jsm/')} + spec.slice(13), shortCircuit: true };
  return next(spec, ctx);
}`), pathToFileURL('./'));

// the little of a browser the loader and the lamp glow ask for. Pictures are not decoded: every texture is one blank pixel
globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });
globalThis.Image ??= class { width = 1; height = 1; set src(v) { queueMicrotask(() => this.onload && this.onload()); } };
const ctx2d = new Proxy({}, { get: (t, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx2d }), createElementNS: () => ({ style: {}, addEventListener() {}, removeEventListener() {} }) };

const THREE = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
const { createCar } = await import('../public/engine/car.js');
const { placeOnPad } = await import('../public/engine/pad.js');
const { checkManifest } = await import('../public/engine/manifest.js');
const { fitWheels } = await import('../public/engine/wheels.js');
const state = await import('../public/engine/state.js');
state.session.calm = true;                            // no eased moves: every change lands at once

const models = new URL('public/models/', ROOT), loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const parse = async file => { const b = await readFile(new URL(file, models)); return (await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene; };
export const cars = JSON.parse(await readFile(new URL('cars.json', models), 'utf8'));
export const manifestOf = async id => JSON.parse(await readFile(new URL(cars.find(c => c.id === id).manifest, models), 'utf8'));

export { THREE };
// a car from the car library (scripts/cars/): its manifest and model file, wherever they are on this computer
export async function openModel(manifest, file) {
  const b = await readFile(file), root = (await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene;
  const warnings = [], warn = console.warn; console.warn = (...a) => warnings.push(a.join(' '));
  for (const k in state.pick) state.pick[k] = null;
  let car; try { car = createCar(root, checkManifest(manifest)); car.apply(); } finally { console.warn = warn; }
  return { car, root, manifest, warnings, THREE, pick: state.pick };
}
// id: a car from cars.json. change: edits the manifest before the car is built. Does what loader.js does, from disk
export async function openCar(id, change = m => m, { onPad = false } = {}) {
  const m = await manifestOf(id); change(m);
  const manifest = checkManifest(m), root = await parse(manifest.file);
  const w = manifest.wheels, design = w && w.layout === 'hubs' && (w.options || []).find(o => o.id === w.default);
  if (design && design.file) fitWheels(root, await parse(design.file), Object.values(w.hubs));
  const warnings = [], warn = console.warn; console.warn = (...a) => warnings.push(a.join(' '));
  for (const k in state.pick) state.pick[k] = null;
  for (const k in state.custom) delete state.custom[k];
  for (const k in state.finish) delete state.finish[k];
  let car; try { car = createCar(root, manifest); car.apply(); } finally { console.warn = warn; }
  // onPad: put it on the turntable as the studio does (4.2 m long, on the floor, at the middle of the room)
  if (onPad) placeOnPad(root, 0);
  return { car, root, manifest, warnings, THREE, pick: state.pick };
}
