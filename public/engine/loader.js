// Opens a car: its manifest, its model file, and the wheel design the manifest asks for.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fitWheels } from './wheels.js';
import { checkManifest } from './manifest.js';
import { createProgress, watchStall, explainLoad } from './loading.js';

export const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/')).setMeshoptDecoder(MeshoptDecoder);
const MODELS = '/models/';

// how long a download may go without a single byte arriving before it is given up on
const STALL = 30000;

// path: the manifest's place under /models/, as cars.json gives it. Returns the model, ready for createCar, and its
// manifest. onChange({ share, bytes }): how far along it is (loading.js). Call built() once the car is on the pad.
// from: the folder the manifest and the model are in, if not /models/ (the car library: /api/cars/<car>/files/).
// file: which model file to open instead of the manifest's own (the library has a mobile and a high version).
// Fails with a LoadError: a reason, and words for the customer
export async function loadModel(path, onChange = () => {}, { from = MODELS, file = '' } = {}) {
  const progress = createProgress({ manifest: 2, model: 88, wheels: 4, build: 6 }, onChange), watch = watchStall(STALL);
  const arriving = part => event => { watch.kick(); progress.report(part, event); };
  try {
    const res = await watch.wait(fetch(from + path));
    if (!res.ok) throw Object.assign(new Error('No manifest at ' + path), { status: res.status });
    const manifest = checkManifest(await res.json());
    progress.done('manifest'); watch.kick();
    const root = (await watch.wait(loader.loadAsync(from + (file || manifest.file), arriving('model')))).scene;
    progress.done('model'); watch.kick();
    // another wheel design, fitted to each hub. If its file will not load the car keeps the wheels it came with
    const w = manifest.wheels, design = w && w.layout === 'hubs' && (w.options || []).find(o => o.id === w.default);
    if (design && design.file) try { fitWheels(root, (await watch.wait(loader.loadAsync(MODELS + design.file, arriving('wheels')))).scene, Object.values(w.hubs)); } catch {}
    progress.done('wheels');
    return { root, manifest, built: () => progress.done('build') };
  } catch (error) {
    throw explainLoad(error, { online: typeof navigator === 'undefined' || navigator.onLine !== false });
  } finally { watch.stop(); }
}
// a single model file with no manifest (a customer's scan). Same progress and failures as loadModel
export async function loadFile(url, onChange = () => {}) {
  const progress = createProgress({ model: 94, build: 6 }, onChange), watch = watchStall(STALL);
  try {
    const gltf = await watch.wait(loader.loadAsync(url, event => { watch.kick(); progress.report('model', event); }));
    progress.done('model');
    return { root: gltf.scene, built: () => progress.done('build') };
  } catch (error) {
    throw explainLoad(error, { online: typeof navigator === 'undefined' || navigator.onLine !== false });
  } finally { watch.stop(); }
}
