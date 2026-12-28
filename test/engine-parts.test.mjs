// The small engine modules that had no tests of their own: anim.js, parts.js, lamps.js, capture.js, loader.js.
// stage.js and engine.js need a real graphics context; test/studio-smoke.mjs and test/studio-builds.mjs cover them in a browser.
import assert from 'node:assert/strict';
import test from 'node:test';

const { THREE } = await import('./engine-harness.mjs');
const { run, tickAnims, animating } = await import('../public/engine/anim.js');
const parts = await import('../public/engine/parts.js');
const { createLamps } = await import('../public/engine/lamps.js');
const { capture, viewOf } = await import('../public/engine/capture.js');
const { loader, loadModel, loadFile } = await import('../public/engine/loader.js');
const { LoadError } = await import('../public/engine/loading.js');
const { session } = await import('../public/engine/state.js');

// a clock the test moves by hand, and timed animation switched on (the harness runs everything "calm")
async function withClock(work) {
  const real = performance.now, was = session.calm; let now = 1000;
  performance.now = () => now; session.calm = false;
  try { return await work(ms => { now += ms; tickAnims(); }); }
  finally { for (let i = 0; i < 400 && animating(); i++) { now += 1000; tickAnims(); } performance.now = real; session.calm = was; }
}

// ---------- anim.js ----------
test('anim: with reduced motion an animation lands at once and nothing is left running', () => {
  assert.equal(session.calm, true);
  const seen = []; run(500, e => seen.push(e));
  assert.deepEqual(seen, [1]); assert.equal(animating(), false);
});

test('anim: starts at 0, eases out, ends on exactly 1, and its clock starts on the second frame', () => withClock(tick => {
  const seen = []; run(1000, e => seen.push(e));
  assert.deepEqual(seen, [0]); assert.equal(animating(), true);
  tick(5000); tick(0);                               // a slow first frame (a shader compiling) must not swallow the move
  assert.equal(seen.at(-1), 0, 'still at the start after two frames, however long they took');
  tick(500);
  assert.ok(Math.abs(seen.at(-1) - 0.875) < 1e-9, 'half the time is 87.5% of the way: fast first, slow last');
  tick(250); assert.ok(seen.at(-1) > 0.875 && seen.at(-1) < 1);
  tick(250); assert.equal(seen.at(-1), 1); assert.equal(animating(), false);
  const n = seen.length; tick(1000); assert.equal(seen.length, n, 'a finished animation is not called again');
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], 'never runs backwards');
}));

test('anim: several run at once and each stops on its own time', () => withClock(tick => {
  const a = [], b = []; run(100, e => a.push(e)); run(300, e => b.push(e));
  tick(0); tick(0); tick(100);
  assert.equal(a.at(-1), 1); assert.ok(b.at(-1) < 1); assert.equal(animating(), true);
  tick(200); assert.equal(b.at(-1), 1); assert.equal(animating(), false);
}));

// ---------- parts.js ----------
test('parts: PM makes a physical material with the given colour and overrides', () => {
  const m = parts.PM(0x112233, { roughness: 0.2, clearcoat: 1 });
  assert.ok(m.isMeshPhysicalMaterial); assert.equal(m.color.getHex(), 0x112233);
  assert.equal(m.roughness, 0.2); assert.equal(m.metalness, 0); assert.equal(m.clearcoat, 1);
  assert.equal(parts.PM(0).roughness, 0.5);
});

// the pieces of three.js's own shader that the paint shader hooks into. If a three.js update renames one, the paint
// would silently lose its wipe or flake; this test and the next one fail first
const HOOKS = { vertex: ['#include <begin_vertex>'], fragment: ['#include <color_fragment>', '#include <normal_fragment_maps>'] };
test('parts: the paint shader\'s hooks exist in the vendored three.js physical shader', () => {
  const lib = THREE.ShaderLib.physical;
  for (const h of HOOKS.vertex) assert.ok(lib.vertexShader.includes(h), h);
  for (const h of HOOKS.fragment) assert.ok(lib.fragmentShader.includes(h), h);
});

test('parts: wipeKit adds the wipe and the flake to every paint material, sharing one set of controls', () => {
  const mats = [parts.PM(0xff0000), parts.PM(0x00ff00)], wipe = parts.wipeKit(mats);
  const shaders = mats.map(m => {
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    m.onBeforeCompile(sh); return sh;
  });
  for (const sh of shaders) {
    assert.match(sh.vertexShader, /vFlake = \(modelMatrix \* vec4\(transformed, 1\.0\)\)\.xyz; vWipe = vFlake\.x;/);
    assert.match(sh.fragmentShader, /mix\(wipeOld, diffuseColor\.rgb, wq\)/);
    assert.match(sh.fragmentShader, /normal = normalize\(normal \+ tilt \* show\)/);
    // the flake goes after the model's own normal map and before the lacquer reads its normal, so the lacquer stays smooth
    assert.ok(sh.fragmentShader.indexOf('tilt * show') < sh.fragmentShader.indexOf('#include <clearcoat_normal_fragment_maps>'));
    for (const name of ['wipeOld', 'wipeEdge', 'flake']) assert.equal(sh.uniforms[name], shaders[0].uniforms[name], name + ' is one value for all paint');
  }
  assert.equal(mats[0].customProgramCacheKey(), 'paint');
  const u = shaders[0].uniforms;
  assert.equal(u.wipeEdge.value, -99, 'no wipe in progress: the edge is parked off the car');
  assert.equal(wipe.flakeNow, 0); wipe.flake(0.28); assert.equal(u.flake.value, 0.28); assert.equal(wipe.flakeNow, 0.28); wipe.flake(undefined); assert.equal(u.flake.value, 0);
});

test('parts: a colour wipe keeps the old colour, sweeps nose to tail and parks again; a newer wipe takes over', () => withClock(tick => {
  const m = parts.PM(0xffffff), wipe = parts.wipeKit([m]), sh = { uniforms: {}, vertexShader: '', fragmentShader: '' };
  m.onBeforeCompile(sh); const u = sh.uniforms;
  wipe(new THREE.Color(0x336699));
  assert.equal(u.wipeOld.value.getHex(), 0x336699); assert.equal(u.wipeEdge.value, 2.7, 'starts ahead of the nose');
  tick(0); tick(0); tick(300); const mid = u.wipeEdge.value;
  assert.ok(mid < 2.7 && mid > -2.7, 'part way along the car: ' + mid);
  wipe(new THREE.Color(0x000000));                   // the customer picks again mid-wipe
  assert.equal(u.wipeEdge.value, 2.7); assert.equal(u.wipeOld.value.getHex(), 0);
  tick(0); tick(0); tick(2000);
  assert.equal(u.wipeEdge.value, -99, 'parked when done, and the first wipe did not move it after the second began');
  session.calm = true; wipe(new THREE.Color(0x123456)); assert.equal(u.wipeEdge.value, -99, 'reduced motion: no sweep');
}));

// a car-shaped cloud of points: a rounded nose and straight sills
function outline() {
  const front = [], side = [];
  for (let x = -0.9; x <= 0.9001; x += 0.02) for (const y of [0.18, 0.3, 0.5]) front.push(new THREE.Vector3(x, y, 2.1 - 0.25 * x * x + (y - 0.18) * -0.1));
  for (let z = -2; z <= 2.0001; z += 0.03) for (const sg of [1, -1]) for (const y of [0.2, 0.4]) side.push(new THREE.Vector3(sg * (0.9 - (y - 0.2) * 0.05), y, z));
  return { front, side };
}
const box = o => new THREE.Box3().setFromObject(o);

test('parts: cutBlades cuts a lip, a splitter and two skirts to the car\'s own outline, all hidden to start', () => {
  const { front, side } = outline(), blades = parts.cutBlades(front, side, 2.1, -2.1);
  assert.deepEqual(Object.keys(blades).sort(), ['lip', 'skirts', 'splitter']);
  for (const b of Object.values(blades)) assert.equal(b.visible, false);
  const lip = box(blades.lip), split = box(blades.splitter), skirts = box(blades.skirts);
  // the lip follows the nose: as wide as the points it was cut from, just ahead of them, at the lowest edge
  assert.ok(Math.abs(lip.min.x + 0.8) < 0.03 && Math.abs(lip.max.x - 0.8) < 0.03, 'lip width ' + lip.min.x + '..' + lip.max.x);
  assert.ok(lip.max.z > 2.1 && lip.max.z < 2.1 + 0.03, 'lip stands a little proud of the nose: ' + lip.max.z);
  assert.ok(Math.abs(lip.max.y - 0.18) < 0.02, 'lip sits at the bumper\'s lowest edge: ' + lip.max.y);
  assert.ok(Math.abs(lip.min.x + lip.max.x) < 1e-6, 'the same both sides');
  assert.ok(split.max.z > lip.max.z + 0.03, 'the splitter reaches further forward than the lip');
  assert.equal(blades.splitter.children.length, 3, 'a blade and two end plates');
  assert.equal(blades.skirts.children.length, 2, 'one skirt each side');
  assert.ok(skirts.max.x > 0.9 && skirts.max.x < 0.96 && Math.abs(skirts.min.x + skirts.max.x) < 1e-6, 'skirts just outside the sills: ' + skirts.max.x);
  assert.ok(skirts.min.z > -2.1 + 0.5 && skirts.max.z < 2.1 - 0.5, 'skirts stay between the wheels');
  blades.lip.traverse(o => { if (o.isMesh) assert.equal(o.castShadow, true); });
});

test('parts: cutBlades leaves out a blade it has too few points to cut, and does not throw', () => {
  const few = [new THREE.Vector3(0, 0.2, 2), new THREE.Vector3(0.1, 0.2, 2)];
  const blades = parts.cutBlades(few, [], 2.1, -2.1);
  assert.equal(blades.lip, undefined); assert.equal(blades.splitter, undefined);
  assert.equal(blades.skirts.children.length, 0);
});

test('parts: lampKit makes two beams aimed ahead, two glows, a cabin lamp and the ambient LEDs, all off', () => {
  const extras = new THREE.Group(), k = parts.lampKit(extras, 0.7, 0.65, 2.0, [0, 1.1, 0.2], [[0.4, 0.3, 0.6], [-0.4, 0.3, 0.6]]);
  assert.equal(k.beams.length, 2); assert.equal(k.glows.length, 2); assert.equal(k.glowIn.length, 2);
  assert.deepEqual(k.beams.map(l => l.position.x), [-0.7, 0.7]);
  for (const l of k.beams) { assert.ok(l.isSpotLight); assert.equal(l.intensity, 0); assert.ok(l.target.position.z > l.position.z + 4, 'aimed ahead of the car'); assert.equal(l.target.parent, extras); }
  for (const g of k.glows) { assert.equal(g.visible, false); assert.equal(g.material.toneMapped, false); }
  assert.equal(k.cabin.intensity, 0); assert.deepEqual(k.cabin.position.toArray(), [0, 1.1, 0.2]);
  assert.equal(parts.kit.beams, k.beams, 'the car on show\'s lamps are what lamps.js fades');
  assert.equal(extras.children.length, 2 * 2 + 2 + 1 + 2);
});

// ---------- lamps.js ----------
function lampRig() {
  const scene = new THREE.Scene(); scene.userData.envIntensity = 0.3; scene.environmentIntensity = 0.3;
  const room = [new THREE.DirectionalLight(0xffffff, 1.35), new THREE.DirectionalLight(0xffffff, 0.9)];
  const drawn = [], renderer = { render: (s, c) => drawn.push([s, c]), getDrawingBufferSize: v => v.set(800, 500) };
  const car = { lit: [], lights(on) { this.lit.push(on); } };
  const k = parts.lampKit(new THREE.Group(), 0.7, 0.65, 2, [0, 1, 0], []);
  return { scene, room, drawn, car, k, camera: new THREE.PerspectiveCamera(), lamps: createLamps({ renderer, scene, camera: null, room }, () => car) };
}

test('lamps: lights on dims the room and the reflections and brings up the beams; off puts everything back', () => {
  const { scene, room, car, k, lamps } = lampRig();
  lamps.set(true);                                    // calm: lands at once
  assert.ok(Math.abs(room[0].intensity - 1.35 * 0.22) < 1e-9); assert.ok(Math.abs(room[1].intensity - 0.9 * 0.22) < 1e-9);
  assert.ok(Math.abs(scene.environmentIntensity - 0.3 * 0.3) < 1e-9);
  assert.deepEqual(k.beams.map(l => l.intensity), [90, 90]); assert.equal(parts.kit.glowMat.opacity, 1);
  assert.deepEqual(car.lit, [true], 'the car is told to show its lamps');
  lamps.set(false);
  assert.equal(room[0].intensity, 1.35); assert.equal(room[1].intensity, 0.9); assert.equal(scene.environmentIntensity, 0.3);
  assert.deepEqual(k.beams.map(l => l.intensity), [0, 0]); assert.equal(parts.kit.glowMat.opacity, 0);
  assert.deepEqual(car.lit, [true, false]);
});

test('lamps: the fade is gradual, a newer switch cancels an older one, and off() is immediate', () => withClock(tick => {
  const { room, k, car, lamps } = lampRig();
  lamps.set(true); tick(0); tick(0); tick(300);
  const mid = room[0].intensity;
  assert.ok(mid < 1.35 && mid > 1.35 * 0.22, 'part way down: ' + mid);
  assert.ok(k.beams[0].intensity > 0 && k.beams[0].intensity < 90);
  lamps.set(false); tick(0); tick(0); tick(5000);
  assert.equal(room[0].intensity, 1.35, 'back to full, with the first fade no longer pulling it down');
  assert.deepEqual(car.lit, [true, false]);
  lamps.set(true); tick(0); tick(0); tick(200); lamps.off();
  assert.equal(room[0].intensity, 1.35); assert.equal(k.beams[0].intensity, 0);
  tick(5000); assert.equal(room[0].intensity, 1.35, 'the dropped fade stays dropped');
}));

test('lamps: draws plainly while the bloom pass is not loaded, and keeps the beams on the fade level', () => {
  const { drawn, k, lamps, scene } = lampRig();
  lamps.render(); assert.equal(drawn.length, 1); assert.equal(drawn[0][0], scene);
  assert.equal(lamps.bloomLoaded, false);
  lamps.set(true); k.beams.forEach(l => { l.intensity = 5; });      // something else (car.apply) set the beams
  lamps.render(); assert.deepEqual(k.beams.map(l => l.intensity), [90, 90]);
  assert.doesNotThrow(() => lamps.resize(640, 480));
  lamps.off();
});

test('lamps: a car with no lamps of its own (a scan) is fine', () => {
  const scene = new THREE.Scene(); scene.userData.envIntensity = 0.3;
  const lamps = createLamps({ renderer: { render() {}, getDrawingBufferSize: v => v.set(1, 1) }, scene, camera: null, room: [] }, () => null);
  assert.doesNotThrow(() => { lamps.set(true); lamps.set(false); lamps.off(); });
});

// ---------- capture.js ----------
const stageAt = (x, y, z, target = [0, 0.6, 0]) => { const camera = new THREE.PerspectiveCamera(40, 1.6); camera.position.set(x, y, z); return { camera, controls: { target: new THREE.Vector3(...target) } }; };

test('capture: viewOf says where the camera is round the car, and which way the nose points on screen', () => {
  // the engine's car has its nose towards +z; the angle is measured from +x
  assert.deepEqual(viewOf(stageAt(0, 0.6, 7)), { a: 90, nose: 'right', up: 0 });
  assert.deepEqual(viewOf(stageAt(0, 0.6, -7)), { a: -90, nose: 'left', up: 0 });
  const side = viewOf(stageAt(7, 0.6, 0)); assert.equal(side.a, 0); assert.equal(side.up, 0);
  const high = viewOf(stageAt(0, 7.6, 7)); assert.equal(high.up, 45); assert.equal(high.a, 90);
  const q = viewOf(stageAt(5, 0.6, 5)); assert.equal(q.a, 45);
  // measured from where the camera looks, not from the middle of the room
  assert.deepEqual(viewOf(stageAt(3, 1, 7, [3, 1, 0])), { a: 90, nose: 'right', up: 0 });
});

test('capture: crops a 16:10 window round the car and gives the AI a soft copy', () => {
  const made = [], real = globalThis.document;
  globalThis.document = { createElement: () => { const c = { width: 0, height: 0, draws: [], getContext: () => ({ drawImage: (...a) => c.draws.push(a), set imageSmoothingEnabled(v) {}, set imageSmoothingQuality(v) {} }), toDataURL: (type, q) => `data:${type};${c.width}x${c.height};${q}` }; made.push(c); return c; } };
  try {
    const shoot = (w, h, soft) => {
      made.length = 0; let renders = 0;
      const src = { width: w, height: h }, camera = new THREE.PerspectiveCamera(40, w / h);
      const out = capture({ renderer: { domElement: src, render: () => renders++ }, scene: {}, camera }, soft);
      assert.equal(renders, 1, 'a fresh frame is drawn first');
      const [s, sx, sy, sw, sh, dx, dy, dw, dh] = made[0].draws[0];
      assert.equal(s, src); assert.deepEqual([dx, dy, dw, dh], [0, 0, 1024, 640]);
      assert.ok(Math.abs(sw / sh - 1.6) < 1e-9, 'the crop is 16:10');
      assert.ok(sx >= 0 && sy >= 0 && sx + sw <= w + 1e-9 && sy + sh <= h + 1e-9, 'the crop is inside the canvas');
      assert.ok(Math.abs(sx + sw / 2 - w / 2) < 1e-9, 'centred side to side');
      return { out, crop: [sx, sy, sw, sh] };
    };
    const wide = shoot(1600, 1000);
    assert.equal(wide.out.sharp, 'data:image/jpeg;1024x640;0.88');
    assert.equal(wide.out.draft, 'data:image/jpeg;1024x640;0.85');
    assert.equal(made.length, 3, 'the sharp picture, a small copy, and the small copy blown up again');
    assert.deepEqual([made[1].width, made[1].height], [400, 250]);
    assert.ok(wide.crop[2] < 1600, 'tighter than the whole view');
    const tall = shoot(600, 1200);                  // a phone held upright
    assert.ok(tall.crop[3] <= 1200 * 0.8 + 1e-9); assert.ok(tall.crop[2] <= 600 + 1e-9);
    const sharpOnly = shoot(1600, 1000, 1024);
    assert.equal(sharpOnly.out.draft, sharpOnly.out.sharp, 'no softening asked for: one picture');
    assert.equal(made.length, 1);
  } finally { globalThis.document = real; }
});

// ---------- loader.js ----------
// the network and the model reader, replaced: what loadModel asks for, in order, and what it does with the answers
async function withNet({ manifest = { ok: true }, model = 'ok', wheels = 'ok' }, work) {
  const realFetch = globalThis.fetch, realLoad = loader.loadAsync, asked = [];
  const { manifestOf } = await import('./engine-harness.mjs'), m = await manifestOf('bmw-1-series-f20');
  globalThis.fetch = async url => { asked.push(url); if (manifest.throws) throw manifest.throws; return { ok: manifest.ok, status: manifest.status || (manifest.ok ? 200 : 404), json: async () => manifest.body || m }; };
  loader.loadAsync = async (url, onProgress) => {
    asked.push(url); const kind = url.endsWith(m.file) ? model : wheels;
    if (kind instanceof Error) throw kind;
    if (onProgress) { onProgress({ lengthComputable: true, loaded: 50, total: 100 }); onProgress({ lengthComputable: true, loaded: 100, total: 100 }); }
    const scene = new THREE.Group(); scene.name = url; return { scene };
  };
  try { return await work(asked, m); } finally { globalThis.fetch = realFetch; loader.loadAsync = realLoad; }
}
const fails = async (promise, reason) => { const e = await promise.then(() => null, e => e); assert.ok(e instanceof LoadError, 'a LoadError, got ' + e); assert.equal(e.reason, reason); assert.ok(e.message.length > 20 && !/undefined|Error:|\bat \w+\.js/.test(e.message), 'words for a customer: ' + e.message); return e; };

test('loader: loadModel fetches the manifest then the model it names, and reports progress up to 1', () => withNet({}, async (asked, m) => {
  const seen = [], { root, manifest, built } = await loadModel('manifests/x.json', at => seen.push(at.share));
  assert.equal(asked[0], '/models/manifests/x.json'); assert.equal(asked[1], '/models/' + m.file);
  assert.equal(root.name, '/models/' + m.file); assert.equal(manifest.id, m.id);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], 'progress never runs backwards: ' + seen);
  assert.ok(seen.length >= 3); assert.ok(seen.at(-1) < 1, 'not finished until the car is built: ' + seen.at(-1));
  built(); assert.equal(seen.at(-1), 1);
}));

test('loader: every way the manifest or the model can fail comes out as a LoadError with a reason', async () => {
  await withNet({ manifest: { ok: false, status: 404 } }, () => fails(loadModel('manifests/x.json'), 'missing'));
  await withNet({ manifest: { ok: false, status: 503 } }, () => fails(loadModel('manifests/x.json'), 'server'));
  await withNet({ manifest: { throws: new TypeError('Failed to fetch') } }, () => fails(loadModel('manifests/x.json'), 'network'));
  await withNet({ manifest: { ok: true, body: { id: 'nope' } } }, () => fails(loadModel('manifests/x.json'), 'broken'));
  await withNet({ model: new Error('fetch for "/models/m5.glb" responded with 404: Not Found') }, () => fails(loadModel('manifests/x.json'), 'missing'));
  await withNet({ model: new SyntaxError('Unexpected token < in JSON at position 0') }, () => fails(loadModel('manifests/x.json'), 'broken'));
  const dropped = new TypeError('Failed to fetch'); await withNet({ model: dropped, wheels: dropped }, () => fails(loadFile('/models/scan.glb'), 'network'));
});

test('loader: loadFile opens one model file with the same progress', () => withNet({}, async asked => {
  const seen = [], { root, built } = await loadFile('/models/scan.glb', at => seen.push(at.share));
  assert.deepEqual(asked, ['/models/scan.glb']); assert.equal(root.name, '/models/scan.glb');
  assert.ok(seen.at(-1) < 1); built(); assert.equal(seen.at(-1), 1);
}));
