// The studio room: renderer, reflections, floor, back wall, lights, camera and orbit controls. Built once per page.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { TIERS, startRatio } from './quality.js';
import { without } from './detail.js';

// The photo studio the car is lit by: a real one, photographed all the way round (see THIRD_PARTY.md)
const STUDIO_HDR = '/env/studio_small_09_1k.hdr';
// how bright it is, and which way it is turned so its big soft boxes sit over and beside the car
export const ENV = { intensity: 0.3, turn: 0, fallbackIntensity: 1.5 };

// tier: what to draw on this kind of device (quality.js)
export function createStage(view, tier = TIERS.full) {
  const renderer = new THREE.WebGLRenderer({ antialias:true, preserveDrawingBuffer:true });
  renderer.setPixelRatio(startRatio(tier, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  // Colours come out as they were asked for: the "neutral" curve only rolls off highlights, where the filmic one this
  // replaced also shifted and washed out strong colours (a customer's red paint came out orange)
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.86;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  view.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x08090b);
  scene.fog = new THREE.Fog(0x08090b, 9, 22);
  // Studio lighting for reflections: a dark room with soft-box panels, like a car photo studio.
  // The long panels are what draw the bright streaks along the car's paint and glass.
  function studioEnv() {
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.BoxGeometry(40, 20, 40), new THREE.MeshBasicMaterial({ color:0x030304, side:THREE.BackSide })));
    const panel = (w, h, x, y, z, rx, ry, power, tint = [1, 1, 1]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color:new THREE.Color(tint[0] * power, tint[1] * power, tint[2] * power), side:THREE.DoubleSide }));
      m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m);
    };
    panel(9, 1.1, 0, 6, 0, Math.PI / 2, 0, 9);            // main overhead soft box
    panel(9, 0.5, 0, 6, -2.6, Math.PI / 2, 0, 6);          // overhead strips either side
    panel(9, 0.5, 0, 6, 2.6, Math.PI / 2, 0, 6);
    panel(7, 1.6, -9, 2.6, 0, 0, Math.PI / 2, 3.2);        // side fill
    panel(7, 1.6, 9, 2.6, 0, 0, -Math.PI / 2, 2.2);
    panel(5, 1.2, 0, 2.2, -9, 0, 0, 2.6, [1, 0.86, 0.62]); // warm panel behind
    panel(14, 0.25, 0, 0.5, 9, 0, Math.PI, 1.6);           // low front strip for the sills
    return env;
  }
  // The drawn panels light the car at once; the photographed studio takes over when its file is in (and if it never
  // arrives, the panels stay). envReady settles either way
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studioEnv(), 0.03).texture;
  scene.environmentIntensity = scene.userData.envIntensity = ENV.fallbackIntensity;
  // (the file is 1.6 MB, so it is asked for only once lightUp() is called: after the car, not in its way)
  let lit = null;
  const lightUp = () => lit || (lit = new RGBELoader().loadAsync(STUDIO_HDR).then(hdr => {
    const drawn = scene.environment, dim = scene.environmentIntensity / scene.userData.envIntensity;      // dim: "Lights on" may have dimmed the room meanwhile
    scene.environment = pmrem.fromEquirectangular(hdr).texture; hdr.dispose(); drawn.dispose();
    scene.environmentRotation.y = ENV.turn;
    scene.userData.studio = true;
    scene.userData.envIntensity = ENV.intensity; scene.environmentIntensity = ENV.intensity * dim;
    return true;
  }).catch(() => false).finally(() => pmrem.dispose()));
  let settle; const envReady = new Promise(done => { settle = done; });

  const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 100);
  // where the camera rests once the opening move is over: near enough that the car fills most of the space between the
  // panels on a desktop, and most of the width of a phone (it was a fifth further away, and the car looked small)
  camera.position.set(5.92, 1.95, 6.08);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.55, 0); controls.enableDamping = true; controls.dampingFactor = 0.06;
  controls.minDistance = 5; controls.maxDistance = 14; controls.maxPolarAngle = Math.PI * 0.49; controls.minPolarAngle = Math.PI * 0.18;
  controls.enablePan = false; controls.autoRotate = true; controls.autoRotateSpeed = 0.6;

  // soft gradient textures (drawn once on a canvas) for glows and the contact shadow
  function gradTex(stops, radial = true, w = 256, h = 256) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    const gr = radial ? g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2) : g.createLinearGradient(0, 0, 0, h);
    stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const flat = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m); return m; };

  // floor: a mirror underneath, with dark polished concrete laid over it at ~80% so reflections stay soft
  const mirror = new Reflector(new THREE.CircleGeometry(30, 64), { clipBias:0.003, textureWidth:Math.min(tier.mirror, innerWidth), textureHeight:Math.min(tier.mirror, innerHeight), color:0x8a8f99 });
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.002; scene.add(mirror);
  // the reflection can be drawn with some meshes left out (see detail.js): set with trim.mirror([...])
  const trim = { skip: [], mirror(meshes) { trim.skip = meshes; } }, drawMirror = mirror.onBeforeRender;
  mirror.onBeforeRender = (...a) => without(trim.skip, () => drawMirror.apply(mirror, a));
  const floor = flat(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color:0x24272d, roughness:0.7, metalness:0, transparent:true, opacity:0.86 }), 0);
  floor.receiveShadow = true;
  // pool of light on the floor under the overhead soft box
  flat(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({ map:gradTex([[0, 'rgba(190,196,210,.20)'], [0.45, 'rgba(120,126,140,.07)'], [1, 'rgba(0,0,0,0)']]), transparent:true, depthWrite:false, blending:THREE.AdditiveBlending }), 0.003);
  // turntable: thin lit ring with a soft glow
  flat(new THREE.RingGeometry(3.16, 3.19, 128), new THREE.MeshBasicMaterial({ color:0xffcf33, transparent:true, opacity:0.9 }), 0.006);
  flat(new THREE.RingGeometry(2.7, 3.7, 128, 1), new THREE.MeshBasicMaterial({ map:gradTex([[0, 'rgba(255,207,51,0)'], [0.84, 'rgba(255,207,51,0)'], [0.92, 'rgba(255,207,51,.22)'], [1, 'rgba(255,207,51,0)']]), transparent:true, depthWrite:false, blending:THREE.AdditiveBlending }), 0.005);
  // contact shadow: sized to the car in place()
  // (the wide, faint part of the shadow: the room's light that the car as a whole keeps off the floor)
  const contact = flat(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map:gradTex([[0, 'rgba(0,0,0,.5)'], [0.5, 'rgba(0,0,0,.3)'], [1, 'rgba(0,0,0,0)']]), transparent:true, depthWrite:false }), 0.004);
  const shadow = contactShadow(renderer, scene);

  // overhead soft box and strips (visible in the floor reflection and when you look up)
  const lightMat = new THREE.MeshBasicMaterial({ color:new THREE.Color(2.4, 2.35, 2.2) });
  const box = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.04, 0.9), lightMat); box.position.set(0, 5.4, 0); scene.add(box);
  const ceiling = [box];                       // put away on tall phone screens, whose wide lens would show them across the top (engine.js)
  for (const z of [-2.4, 2.4]) { const st = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.04, 0.16), lightMat); st.position.set(0, 5.4, z); scene.add(st); ceiling.push(st); }

  // back wall: dark panels, vertical light slats, and a warm wash along the base
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(44, 10), new THREE.MeshStandardMaterial({ color:0x0b0c0f, roughness:0.85 }));
  wall.position.set(0, 5, -9); scene.add(wall);
  for (let i = -7; i <= 7; i++) {
    const lit = i % 3 === 0;
    const sl = new THREE.Mesh(new THREE.BoxGeometry(lit ? 0.05 : 0.03, 6.5, 0.05), new THREE.MeshBasicMaterial({ color: lit ? new THREE.Color(1.5, 1.45, 1.3) : 0x16181c }));
    sl.position.set(i * 1.4, 3.25, -8.9); scene.add(sl);
    if (lit) { const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 7), new THREE.MeshBasicMaterial({ map:gradTex([[0, 'rgba(255,240,210,.16)'], [1, 'rgba(0,0,0,0)']]), transparent:true, depthWrite:false, blending:THREE.AdditiveBlending })); gl.position.set(i * 1.4, 3.25, -8.85); scene.add(gl); }
  }
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(44, 3.2), new THREE.MeshBasicMaterial({ map:gradTex([[0, 'rgba(0,0,0,0)'], [1, 'rgba(255,196,120,.16)']], false), transparent:true, depthWrite:false, blending:THREE.AdditiveBlending }));
  wash.position.set(0, 1.6, -8.8); scene.add(wash);

  // lights: soft key from the overhead box, cool fill, warm rim from behind
  const key = new THREE.DirectionalLight(0xffffff, 1.35); key.position.set(2.5, 8, 2.5); key.castShadow = true;
  key.shadow.mapSize.set(tier.shadowMap, tier.shadowMap); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left:-4, right:4, top:4, bottom:-4, near:1, far:20 }); scene.add(key);
  const fill = new THREE.DirectionalLight(0xcfdcff, 0.9); fill.position.set(5, 2.5, 7); scene.add(fill);
  const back = new THREE.DirectionalLight(0xdfe6ff, 1.5); back.position.set(-7, 3, 3); scene.add(back);
  const rim = new THREE.SpotLight(0xffd9a0, 24, 24, Math.PI / 6, 0.8); rim.position.set(-5, 5, -6); rim.target.position.set(0, 0.6, 0); scene.add(rim, rim.target);
  const rim2 = new THREE.SpotLight(0xdfe8ff, 44, 24, Math.PI / 5, 0.7); rim2.position.set(6, 3.5, -5); rim2.target.position.set(0, 0.6, 0); scene.add(rim2, rim2.target);
  const hemi = new THREE.HemisphereLight(0x8fa0b8, 0x0c0d10, 0.5); scene.add(hemi);
  return {
    renderer, scene, camera, controls, contact, shadow, envReady, ceiling, room: [key, fill, back, rim, rim2, hemi], tier, trim,
    // fetch the photographed studio and light the room with it. Safe to call more than once
    lightUp() { lightUp().then(settle); return envReady; },
    // what the measuring script reports
    sizes: () => ({ mirror: [Math.min(tier.mirror, innerWidth), Math.min(tier.mirror, innerHeight)], shadowMap: tier.shadowMap }),
  };
}

// ---------- the soft shadow where the car meets the floor ----------
// The car is looked at from underneath, straight up, and every point of it is drawn darker the nearer it is to the floor:
// black where a tyre touches, fading to nothing REACH metres up. That picture is blurred and laid on the floor. So the
// shadow is tight under the tyres and sills, soft under the body, and follows the real shape: a splitter, a lowered car.
// It is drawn again only when the car changes, not every frame.
const WIDE = 5.6, DEEP = 3.4, REACH = 0.5, DARK = 0.82;
function contactShadow(renderer, scene) {
  const size = [448, 272], target = () => { const t = new THREE.WebGLRenderTarget(size[0], size[1]); t.texture.generateMipmaps = false; return t; };
  const seen = target(), soft = target();
  const below = new THREE.OrthographicCamera(-WIDE / 2, WIDE / 2, DEEP / 2, -DEEP / 2, 0, REACH + 0.01); below.rotation.x = Math.PI / 2; below.updateMatrixWorld(true);
  const height = new THREE.ShaderMaterial({
    uniforms: { reach: { value: REACH } }, side: THREE.DoubleSide, blending: THREE.NoBlending,
    vertexShader: 'varying float up; void main() { vec4 w = modelMatrix * vec4(position, 1.0); up = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform float reach; varying float up; void main() { float k = clamp(1.0 - up / reach, 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, k * k); }',
  });
  // a blur along one direction, run twice (across, then along)
  const blur = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, step: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform vec2 step; varying vec2 at; void main() { float a = 0.0, n = 0.0; for (int i = -7; i <= 7; i++) { float w = exp(-float(i * i) / 18.0); a += texture2D(map, at + step * float(i)).a * w; n += w; } gl_FragColor = vec4(0.0, 0.0, 0.0, a / n); }',
  });
  const pass = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur), flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // laid face up on the floor, its picture turned over so it lines up with what the camera underneath saw
  // (face up only: from below, which is where the floor's mirror looks from, it must not be there)
  const sheet = new THREE.PlaneGeometry(WIDE, DEEP); for (let i = 0; i < sheet.attributes.uv.count; i++) sheet.attributes.uv.setY(i, 1 - sheet.attributes.uv.getY(i));
  const plane = new THREE.Mesh(sheet, new THREE.MeshBasicMaterial({ map: seen.texture, transparent: true, opacity: DARK, depthWrite: false, toneMapped: false }));
  plane.rotation.x = -Math.PI / 2; plane.position.y = 0.0045; plane.renderOrder = 1; scene.add(plane);
  let stale = true;
  return {
    plane,
    // for tests: how dark the shadow picture is, as [darkest, average] from 0 to 1
    ink() { const px = new Uint8Array(size[0] * size[1] * 4); renderer.readRenderTargetPixels(seen, 0, 0, size[0], size[1], px); let max = 0, sum = 0; for (let i = 3; i < px.length; i += 4) { max = Math.max(max, px[i]); sum += px[i]; } return [max / 255, sum / (px.length / 4) / 255]; },
    // the car changed shape: draw the shadow again on the next frame
    touch() { stale = true; },
    // call once a frame, before the frame is drawn. group: what holds the car
    update(group) {
      if (!stale) return false;
      stale = false;
      const away = scene.children.filter(o => o !== group && o.visible); away.forEach(o => { o.visible = false; });
      const was = { background: scene.background, over: scene.overrideMaterial, target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), shadows: renderer.shadowMap.autoUpdate };
      scene.background = null; scene.overrideMaterial = height; renderer.setClearColor(0x000000, 0); renderer.shadowMap.autoUpdate = false;
      try {
        renderer.setRenderTarget(seen); renderer.clear(); renderer.render(scene, below);
        scene.overrideMaterial = null;
        for (const [from, to, x, y] of [[seen, soft, 1, 0], [soft, seen, 0, 1], [seen, soft, 1.6, 0], [soft, seen, 0, 1.6]]) {
          blur.uniforms.map.value = from.texture; blur.uniforms.step.value.set(x / size[0], y / size[1]);
          renderer.setRenderTarget(to); renderer.clear(); renderer.render(pass, flatCam);
        }
      } finally {
        scene.background = was.background; scene.overrideMaterial = was.over; away.forEach(o => { o.visible = true; });
        renderer.setRenderTarget(was.target); renderer.setClearColor(was.colour, was.alpha); renderer.shadowMap.autoUpdate = was.shadows;
      }
      return true;
    },
  };
}
