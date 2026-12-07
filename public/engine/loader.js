// Opens a car: its manifest, its model file, and the wheel design the manifest asks for.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fitWheels } from './wheels.js';
import { checkManifest } from './manifest.js';

export const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/')).setMeshoptDecoder(MeshoptDecoder);
const MODELS = '/models/';

// path: the manifest's place under /models/, as cars.json gives it. Returns the model, ready for createCar, and its manifest
export async function loadModel(path) {
  const res = await fetch(MODELS + path);
  if (!res.ok) throw new Error('No manifest at ' + path);
  const manifest = checkManifest(await res.json());
  const root = (await loader.loadAsync(MODELS + manifest.file)).scene;
  // another wheel design, fitted to each hub. If its file will not load the car keeps the wheels it came with
  const w = manifest.wheels, design = w && w.layout === 'hubs' && (w.options || []).find(o => o.id === w.default);
  if (design && design.file) try { fitWheels(root, (await loader.loadAsync(MODELS + design.file)).scene, Object.values(w.hubs)); } catch {}
  return { root, manifest };
}
