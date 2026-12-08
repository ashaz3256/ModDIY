// The 3D engine behind the Build Studio: one room, one car on show, the mods applied to it, and the camera.
// studio.html owns the buttons and text; everything drawn in 3D is here and in the modules beside this file.
import * as THREE from 'three';
import { buildCar } from '../car.js';
import { pick, custom, finish, session } from './state.js';
import { tickAnims } from './anim.js';
import { createStage } from './stage.js';
import { createLamps } from './lamps.js';
import { createMoves } from './camera.js';
import { loader, loadModel } from './loader.js';
import { createCar } from './car.js';
import { capture, viewOf } from './capture.js';
import { planBuild } from './build.js';
import { snap } from './snapshot.js';
import { placeOnPad } from './pad.js';

// view: the element the canvas goes in. calm: reduced motion. show: the showcase reel. prepared: colours from a /scan photo session.
// onMove: called when the camera stops its slow orbit because a person or a move took over
export function createEngine(view, { calm = false, show = false, prepared = null, onMove = () => {} } = {}) {
  session.calm = calm; session.prepared = prepared;
  const stage = createStage(view), { renderer, scene, camera, controls, contact, shadow } = stage;
  controls.addEventListener('start', () => { controls.autoRotate = false; onMove(); });
  let car = null;                                   // the car the mods work on; null while a plain scan is on show
  const lamps = createLamps(stage, () => car);
  const moves = createMoves(stage, { calm, show, onMove });

  // ---------- car ----------
  const carGroup = new THREE.Group(); scene.add(carGroup);
  let turns = 0, shown = null;                      // quarter turns asked for, and the model on the pad
  function place(obj) {
    const fin = placeOnPad(obj, turns);
    obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    carGroup.clear(); carGroup.add(obj); shadow.touch();
    contact.scale.set(fin.x * 1.35, fin.z * 1.5, 1);
  }
  // a customer's scan: one fused shape, shown as it is. Mods are previewed in the render
  async function showScan(url, turn = 0) {
    const gltf = await loader.loadAsync(url);
    shown = gltf.scene; turns = turn; car = null;
    place(shown);
  }
  // a parts-based model the mods work on. beforeSwap runs once the file is in, just before the old car is replaced
  // entry: the car's line in /models/cars.json ({ manifest, turn })
  async function showModel(entry, beforeSwap = () => {}) {
    const { root, manifest } = await loadModel(entry.manifest);
    beforeSwap();
    shown = root; turns = entry.turn || 0;
    car = createCar(root, manifest); car.onShape = shadow.touch;
    // colours the customer gave on /scan become this car's standard paint and wheels
    if (session.prepared) car.base({ paint: { hex: session.prepared.paint }, wheels: { hex: session.prepared.wheels } });
    place(shown);
    return car;
  }

  // ---------- the three calls the scan and tests rely on (docs/BUILD_SCHEMA.md) ----------
  let catalogue = null;
  // carId: an id from /models/cars.json. Loads the base model and its manifest and puts the car on the pad
  async function loadCar(carId) {
    catalogue = catalogue || await (await fetch('/models/cars.json')).json();
    const entry = catalogue.find(c => c.id === carId);
    if (!entry || !entry.manifest) throw new Error('loadCar: there is no car "' + carId + '"');
    for (const id in pick) pick[id] = null;
    const next = await showModel(entry); next.apply(pick);
    return next;
  }
  // Shows a build record on the loaded car: its paint, wheels, ride height, tint and fitted mods. The record is the whole
  // car, so anything it leaves out goes back to standard. Returns [{ field, why }] for what this car cannot show
  function applyBuild(build) {
    if (!car || !car.base) throw new Error('applyBuild: load a car first');
    const plan = planBuild(build, car.manifest);
    for (const id in pick) pick[id] = plan.pick[id] || null;
    for (const id in custom) delete custom[id];
    for (const id in finish) delete finish[id];
    car.base(plan.base); car.apply(pick);
    return plan.skipped;
  }
  // A PNG data URL of the car on a plain background. view: front34, side, rear34 or wheel (the four guided photos)
  async function snapshot(options = {}) {
    if (!car || !car.nose) throw new Error('snapshot: load a car first');
    return snap(stage, carGroup, car, options);
  }
  // no model file: the hand-built car, where every mod is a real part
  function showFallback() {
    car = buildCar(); car.apply(pick);
    // the hand-built car cannot say when its shape changes, so every apply counts
    const apply = car.apply; car.apply = (...a) => { const r = apply(...a); shadow.touch(); return r; };
    carGroup.clear(); carGroup.add(car.group); shadow.touch();
    contact.scale.set(car.length * 1.3, car.width * 1.45, 1);
    return car;
  }
  // scans arrive facing any way: turn the model on the pad a quarter turn
  function turn() { if (shown) { turns = (turns + 1) % 4; place(shown); } }

  // keep the whole car in view on tall phone screens: widen the lens as the screen narrows, and lift the car clear of the controls
  const HALF = 0.36;
  function fit() {
    const a = innerWidth / innerHeight; camera.aspect = a;
    camera.fov = moves.seated ? 72 : a < 1.25 ? THREE.MathUtils.radToDeg(2 * Math.atan(HALF / a)) : 32;
    if (a < 1) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.06, innerWidth, innerHeight); else camera.clearViewOffset();
    camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); lamps.resize(innerWidth, innerHeight);
  }
  addEventListener('resize', fit); fit();

  // one frame
  const loop = () => {
    moves.step();
    tickAnims();
    if (car) car.tick();
    controls.update();
    shadow.update(carGroup);
    lamps.render();
  };
  renderer.setAnimationLoop(loop);

  // put the camera at a fixed place round the car: degrees round from the side, degrees down from straight above, metres away
  function lookFrom(thetaDeg, phiDeg, radius) {
    moves.recentre(); controls.autoRotate = false;
    camera.position.setFromSpherical(new THREE.Spherical(radius, THREE.MathUtils.degToRad(phiDeg), THREE.MathUtils.degToRad(thetaDeg))).add(controls.target);
    controls.update();
  }
  // for tests: stop the camera and the page's own frame loop, so the caller draws each frame itself with loop() and every run draws the same frames
  // (damping off, because it keeps turning the camera a little for a hundred frames after the slow orbit stops)
  function still() { moves.stop(); controls.autoRotate = false; controls.enableDamping = false; controls.update(); renderer.setAnimationLoop(null); }

  return {
    stage, pick, custom, finish, lamps, moves, loop, lookFrom, still,
    // settles once the room's lighting is the photographed studio (true) or it could not be loaded (false)
    envReady: stage.envReady,
    get car() { return car; },
    showScan, showModel, showFallback, turn, fit,
    loadCar, applyBuild, snapshot,
    // put another wheel design on the car: an id from car.wheels
    // Move the camera to a named view: front34, side, rear34, wheel (the snapshot angles) or interior (the driver's seat).
    // Returns false when the car on show does not have that view. views() lists the ones it has
    view(name) {
      if (!moves.views(car).includes(name)) return false;
      const inside = name === 'interior';
      if (car.sit && inside !== moves.seated) car.sit(inside);     // cabin light and the inside menu go with the seat
      moves.view(name, car); fit();
      return true;
    },
    views: () => moves.views(car),
    setWheel(id) { if (!car || !car.setWheel) return null; const now = car.setWheel(id); car.apply(pick); return now; },
    apply() { if (car) car.apply(pick); },
    capture: soft => capture(stage, soft),
    viewOf: () => viewOf(stage),
  };
}
