// Opens model files and picks the code that knows each car. (Step 4 replaces the three car functions with one manifest-driven loader.)
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { session } from './state.js';
import { fitWheels } from './wheels.js';
import { modelCar } from './cars/golf.js';
import { simpleCar } from './cars/m5.js';
import { f20Car } from './cars/f20.js';

export const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/')).setMeshoptDecoder(MeshoptDecoder);

// the model file, with another wheel design fitted if one is given and the customer's colours if they came from /scan
export async function loadModel(url, wheels = '') {
  const prepared = session.prepared;
  const gltf = await loader.loadAsync(url);
  if (wheels) try { fitWheels(gltf.scene, (await loader.loadAsync(wheels)).scene); } catch {}
  if (prepared) gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (/^iBody1$|_Carpaint_0$/.test(m.name)) { m.color.set(prepared.paint); m.map = null; }
      if (/^iRim|M_Rim_Main_Max_0$|rimsiulver|_137_Rim_Blurred_0$/.test(m.name)) { m.color.set(prepared.wheels); m.map = null; }
    }
  });
  return gltf.scene;
}
// turn a loaded model into a car the mods can work on
export function makeCar(root) {
  let f20 = false; root.traverse(o => { if (o.isMesh && o.material.name === 'iBody1') f20 = true; });
  return root.getObjectByName('WHEEL_LF') ? modelCar(root) : f20 ? f20Car(root) : simpleCar(root);
}
