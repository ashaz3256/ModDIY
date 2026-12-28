// The 3D engine behind the Build Studio: one room, one car on show, the mods applied to it, and the camera.
// studio.html owns the buttons and text; everything drawn in 3D is here and in the modules beside this file.
import * as THREE from 'three';
import { buildCar } from '../car.js';
import { pick, custom, finish, session } from './state.js';
import { tickAnims, animating } from './anim.js';
import { createStage } from './stage.js';
import { TIERS, pickTier, startRatio, createGovernor } from './quality.js';
import { measureParts, insideParts, smallParts, tinyParts, without } from './detail.js';
import { createLamps } from './lamps.js';
import { createMoves } from './camera.js';
import { loader, loadModel, loadFile } from './loader.js';
import { explainLoad, canRetry } from './loading.js';
import { createCar } from './car.js';
import { capture, viewOf } from './capture.js';
import { planBuild } from './build.js';
import { snap, shownBox } from './snapshot.js';
import { placeOnPad } from './pad.js';
import { freeModel } from './free.js';

// view: the element the canvas goes in. calm: reduced motion. show: the showcase reel. prepared: colours from a /scan photo session.
// onMove: called when the camera stops its slow orbit because a person or a move took over
// tier: 'phone' or 'full' to force what is drawn; left out, the screen decides (quality.js)
// onLoading: told how each load is going, for the page's progress bar and messages:
//   { state: 'loading', share, bytes }   share 0..1, or null when the server gave no size; bytes received so far
//   { state: 'ready' }
//   { state: 'failed', reason, message, retry }   message is for the customer; retry: trying again may help
// inPage: the picture fills `view` inside a normal page, instead of the whole window
export function createEngine(view, { calm = false, show = false, prepared = null, onMove = () => {}, tier = null, onLoading = () => {}, inPage = false } = {}) {
  session.calm = calm; session.prepared = prepared;
  const quality = TIERS[tier] || pickTier({ width: innerWidth, height: innerHeight, coarse: matchMedia('(pointer: coarse)').matches });
  const stage = createStage(view, quality), { renderer, scene, camera, controls, contact, shadow } = stage;
  controls.addEventListener('start', () => { controls.autoRotate = false; onMove(); });
  let car = null;                                   // the car the mods work on; null while a plain scan is on show
  const lamps = createLamps(stage, () => car);
  const moves = createMoves(stage, { calm, show, onMove });

  // ---------- car ----------
  const carGroup = new THREE.Group(); scene.add(carGroup);

  // ---------- levels of detail (the phone tier only) ----------
  // The cabin and the smallest parts are left out of the floor's reflection and cast no shadow; parts under TINY pixels
  // across are left out of the main picture. All of it is worked out again a moment after the car changes shape.
  const TINY = 2.5, SMALL = 0.04;
  let parts = [], tiny = [], unlit = [], stale = 0, frame = 0;
  let marker = null;
  const reshaped = () => { shadow.touch(); if (quality.trim && !stale) stale = 1; };
  // the key light and the car both stand still, so on a phone the shadow map is drawn again only while something moves
  if (quality.trim) renderer.shadowMap.autoUpdate = false;
  function trimNow() {
    stale = 0;
    unlit.forEach(m => { m.castShadow = true; }); unlit = []; parts = []; tiny = [];
    if (!car || !car.shell) return stage.trim.mirror([]);
    parts = measureParts(carGroup);
    const hull = car.shell(), out = [...new Set([...insideParts(parts, hull), ...smallParts(parts, SMALL, hull)].map(p => p.mesh))];
    stage.trim.mirror(out);
    unlit = out.filter(m => m.castShadow); unlit.forEach(m => { m.castShadow = false; });
  }
  function trimStep() {
    if (!quality.trim) return;
    if (stale || animating() || frame < 3) renderer.shadowMap.needsUpdate = true;
    if (stale && ++stale > 12) { trimNow(); renderer.shadowMap.needsUpdate = true; }             // not on every frame of a ride-height ease
    if (frame++ % 20 === 0) tiny = parts.length ? tinyParts(parts, camera, renderer.domElement.height, TINY * renderer.getPixelRatio()).map(p => p.mesh) : [];
  }
  let turns = 0, shown = null;                      // quarter turns asked for, and the model on the pad
  // Takes the old car off the pad for good and gives its memory back: three.js keeps a model's shapes and pictures on the
  // graphics card until it is told to let go, and a phone runs out after a few cars
  function clearPad(next) {
    const old = carGroup.children.filter(o => o !== next && !o.userData.ghost);
    carGroup.clear(); old.forEach(freeModel);
  }
  function place(obj) {
    const fin = placeOnPad(obj, turns);
    obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    clearPad(obj); carGroup.add(obj); reshaped();
    stage.lightUp();                                  // the studio lighting file, now that the car is not waiting behind it
    contact.scale.set(fin.x * 1.35, fin.z * 1.5, 1);
  }
  // a customer's scan: one fused shape, shown as it is. Mods are previewed in the render
  async function showScan(url, turn = 0) {
    return loading(async tell => {
      const { root, built } = await loadFile(url, tell);
      shown = root; turns = turn; car = null;
      place(shown); built();
    });
  }
  // Runs one load, telling the page how it goes. While nothing is on the pad a faint stand-in car is, so the room is
  // never empty. A failure leaves whatever was on the pad where it was, and is thrown on as a LoadError
  async function loading(work) {
    if (!carGroup.children.length) showGhost();
    onLoading({ state: 'loading', share: 0, bytes: 0 });
    try { const out = await work(at => onLoading({ state: 'loading', ...at })); onLoading({ state: 'ready' }); return out; }
    catch (error) {
      const e = explainLoad(error, { online: navigator.onLine !== false });
      onLoading({ state: 'failed', reason: e.reason, message: e.message, retry: canRetry(e.reason) });
      throw e;
    }
  }
  // the stand-in: the hand-built car's outline in faint lines, with none of its lamps
  let ghost = null;
  function showGhost() {
    if (!ghost) {
      ghost = buildCar().group;
      const lines = new THREE.MeshBasicMaterial({ color: 0x8fa0b8, wireframe: true, transparent: true, opacity: 0.1, depthWrite: false, fog: false });
      const drop = []; ghost.traverse(o => { if (o.isMesh) { o.material = lines; o.castShadow = o.receiveShadow = false; } else if (o.isLight || o.isSprite) drop.push(o); });
      drop.forEach(o => o.removeFromParent());
      ghost.userData.ghost = true;
    }
    clearPad(ghost); carGroup.add(ghost);
  }
  // a parts-based model the mods work on. beforeSwap runs once the file is in, just before the old car is replaced
  // entry: the car's line in /models/cars.json ({ manifest, turn }), or one from the car library, which also says where its
  // files are ({ manifest, from, file }, see loadModel)
  async function showModel(entry, beforeSwap = () => {}) {
    return loading(async tell => {
    const { root, manifest, built } = await loadModel(entry.manifest, tell, { from: entry.from, file: entry.file });
    beforeSwap();
    shown = root; turns = entry.turn || 0;
    car = createCar(root, manifest, file => loader.loadAsync('/models/' + file).then(g => g.scene)); car.onShape = reshaped;
    // colours the customer gave on /scan become this car's standard paint and wheels
    if (session.prepared) car.base({ paint: { hex: session.prepared.paint }, wheels: { hex: session.prepared.wheels } });
    place(shown); built();
    return car;
    });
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
  // spec: optional { type, length, width, height } (public/car.js bodySpec) so the stand-in takes the customer's car's shape and size
  function showFallback(spec) {
    car = buildCar(spec); car.apply(pick);
    // the hand-built car cannot say when its shape changes, so every apply counts
    const apply = car.apply; car.apply = (...a) => { const r = apply(...a); reshaped(); return r; };
    clearPad(car.group); carGroup.add(car.group); reshaped(); stage.lightUp();
    contact.scale.set(car.length * 1.3, car.width * 1.45, 1);
    return car;
  }
  // scans arrive facing any way: turn the model on the pad a quarter turn
  function turn() { if (shown) { turns = (turns + 1) % 4; place(shown); } }

  // keep the whole car in view on tall phone screens: widen the lens as the screen narrows, and lift the car clear of the controls
  const HALF = 0.36;
  function fit() {
    const W = inPage ? Math.max(1, view.clientWidth) : innerWidth, H = inPage ? Math.max(1, view.clientHeight) : innerHeight;
    const a = W / H; camera.aspect = a;
    camera.fov = moves.seated ? 72 : a < 1.25 ? THREE.MathUtils.radToDeg(2 * Math.atan(HALF / a)) : 32;
    if (a < 1 && !inPage) camera.setViewOffset(W, H, 0, H * 0.06, W, H); else camera.clearViewOffset();
    stage.ceiling.forEach(o => { o.visible = a >= 1; });
    camera.updateProjectionMatrix(); renderer.setSize(W, H); lamps.resize(W, H);
  }
  addEventListener('resize', fit); fit();

  // ---------- frame rate: the governor lowers the pixel ratio when frames run slow (quality.js) ----------
  const governor = createGovernor({ start: startRatio(quality, devicePixelRatio), min: Math.min(quality.minRatio, startRatio(quality, devicePixelRatio)) });
  // (only frames drawn one after another are timed: a frame after a rest says nothing about the frame rate)
  let last = 0, ran = false;
  function govern(time, drew) {
    const ms = last && ran ? time - last : 0; last = time; ran = drew;
    const ratio = drew ? governor.sample(ms) : null;
    if (ratio !== null) { renderer.setPixelRatio(ratio); fit(); }
  }

  // true when this frame would be the same picture as the last one drawn: camera where it was (to a hundredth of a
  // millimetre: the orbit's damping never quite reaches zero), no animation, no part changing
  const eye = new THREE.Matrix4().makeScale(0, 0, 0); let lens = 0, rest = 0;
  function resting() {
    camera.updateMatrixWorld();
    const a = eye.elements, b = camera.matrixWorld.elements; let same = lens === camera.fov && !stale && !animating() && !!(car && car.shell);
    for (let i = 0; same && i < 16; i++) if (Math.abs(a[i] - b[i]) > 1e-5) same = false;
    if (!same) rest = 0;
    return same;
  }
  const drawn = () => { eye.copy(camera.matrixWorld); lens = camera.fov; };

  // one frame. time: the browser's clock, given when the page's own frame loop calls (not when a test draws a frame)
  const loop = time => {
    moves.step();
    tickAnims();
    if (car) car.tick();
    controls.update();
    // on a phone, a picture in which nothing has moved is not drawn again (it is already on the screen): the battery's
    // biggest saving. One frame in thirty is drawn regardless, in case something changed that gave no sign of it
    const skip = quality.trim && typeof time === 'number' && resting() && ++rest % 30 !== 0;
    if (typeof time === 'number') govern(time, !skip);
    if (skip) return;
    drawn();
    shadow.update(carGroup);
    trimStep();
    without(tiny, () => lamps.render());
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

  // What one frame costs, for scripts/measure-phone.mjs. Draws `frames` frames one after another and waits for the
  // graphics card to finish each. Returns the middle frame time, what a frame draws, and a rough count of the memory
  // the page holds on the graphics card (geometry, textures with their smaller copies, and the drawing surfaces)
  function measure(frames = 60) {
    const info = renderer.info, gl = renderer.getContext(), times = [];
    info.autoReset = false;
    for (let i = 0; i < frames; i++) { info.reset(); const t = performance.now(); loop(); gl.finish(); times.push(performance.now() - t); }
    const calls = info.render.calls, triangles = info.render.triangles; info.autoReset = true;
    const geo = new Set(), tex = new Set();
    scene.traverse(o => {
      if (o.geometry) geo.add(o.geometry);
      for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v && v.isTexture) tex.add(v);
    });
    let geoBytes = 0, texBytes = 0;
    for (const g of geo) { for (const a of Object.values(g.attributes)) geoBytes += a.array.byteLength; if (g.index) geoBytes += g.index.array.byteLength; }
    for (const t of tex) { const im = t.image; if (im && im.width) texBytes += im.width * im.height * 4 * (t.generateMipmaps || (t.mipmaps && t.mipmaps.length > 1) ? 4 / 3 : 1); }
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    times.sort((a, b) => a - b);
    return {
      frameMs: +times[frames >> 1].toFixed(2), slowMs: +times[Math.floor(frames * 0.95)].toFixed(2), calls, triangles,
      width: size.x, height: size.y, pixelRatio: renderer.getPixelRatio(),
      geometryMB: +(geoBytes / 1048576).toFixed(1), textureMB: +(texBytes / 1048576).toFixed(1),
      // the screen is drawn with 4 samples a pixel and then resolved, with a depth surface beside it
      // plus the floor reflection's picture with its depth, and the shadow map
      surfaceMB: +((size.x * size.y * (4 * 4 + 4 + 4) + stage.sizes().mirror[0] * stage.sizes().mirror[1] * 8 + stage.sizes().shadowMap ** 2 * 4) / 1048576).toFixed(1),
      tier: quality.name, ...stage.sizes(), shadowEveryFrame: renderer.shadowMap.autoUpdate,
      heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    };
  }

  return {
    stage, pick, custom, finish, lamps, moves, loop, lookFrom, still, measure,
    // settles once the room's lighting is the photographed studio (true) or it could not be loaded (false)
    envReady: stage.envReady,
    get car() { return car; },
    // what stands on the pad: 'car' (a model or scan), 'fallback' (the hand-built car), 'ghost' (the loading stand-in) or 'empty'
    onPad: () => { const on = carGroup.children[0]; return !on ? 'empty' : on.userData.ghost ? 'ghost' : on === shown ? 'car' : 'fallback'; },
    // the device tier in use, and the pixel ratio the governor has settled on
    quality: () => ({ tier: quality.name, pixelRatio: renderer.getPixelRatio() }),
    showScan, showModel, showFallback, turn, fit,
    loadCar, applyBuild, snapshot,
    // the box round the car as it is on show now: give two of these, joined, to snapshot({ box }) to frame stock and modded alike
    shownBox: () => (car ? shownBox(carGroup) : null),
    // how many shapes and pictures are on the graphics card, to check that changing car gives the old one's back
    held: () => ({ ...renderer.info.memory }),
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
    // Where the car is in the picture: [left, top, right, bottom] as shares of the canvas, 0 to 1 from the top left, cut
    // to the canvas. It is the outline of the box round the car, so a little loose. null when no car is in view
    box() {
      const b = new THREE.Box3().setFromObject(carGroup); if (b.isEmpty()) return null;
      stage.camera.updateMatrixWorld(); const v = new THREE.Vector3(), out = [1, 1, 0, 0]; let ahead = 0;
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(stage.camera);
        if (v.z > 1) continue;                        // behind the camera
        ahead++; const x = (v.x + 1) / 2, y = (1 - v.y) / 2;
        out[0] = Math.min(out[0], x); out[1] = Math.min(out[1], y); out[2] = Math.max(out[2], x); out[3] = Math.max(out[3], y);
      }
      if (!ahead) return null;
      const cut = out.map(n => Math.min(1, Math.max(0, n)));
      return cut[2] > cut[0] && cut[3] > cut[1] ? cut.map(n => Math.round(n * 1e4) / 1e4) : null;
    },
    // Which part of the car is under a point of the page (clientX, clientY)? { id, point } with an id from
    // public/car-parts.js and the place on the car in the room, or null when the point is not on the car
    partAt(x, y) {
      if (!car || !car.partOf) return null;
      const r = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height * 2 - 1)), camera);
      const shown = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
      const hit = ray.intersectObject(carGroup, true).find(h => h.object.isMesh && shown(h.object) && [].concat(h.object.material).every(m => m.visible !== false && m.opacity !== 0));
      if (!hit) return null;
      const mat = Array.isArray(hit.object.material) ? hit.object.material[hit.face ? hit.face.materialIndex : 0] : hit.object.material;
      return { id: car.partOf(hit.object, mat, hit.point), point: hit.point.toArray() };
    },
    // a small lit marker on the car at a point in the room (as partAt gives it), or none
    mark(point) {
      if (!marker) {
        marker = new THREE.Group(); marker.renderOrder = 999;
        const dot = (size, opacity) => { const m = new THREE.Mesh(new THREE.SphereGeometry(size, 20, 12), new THREE.MeshBasicMaterial({ color: 0xffcf33, transparent: true, opacity, depthTest: false, fog: false })); m.renderOrder = 999; return m; };
        marker.add(dot(0.028, 1), dot(0.075, 0.28)); scene.add(marker);
      }
      marker.visible = !!point; if (point) marker.position.fromArray(point);
      reshaped(); eye.makeScale(0, 0, 0);        // draw the next frame even on a phone at rest
    },
    capture: soft => { if (marker) marker.visible = false; return capture(stage, soft); },
    viewOf: () => viewOf(stage),
  };
}
