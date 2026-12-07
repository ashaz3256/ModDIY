// The studio room: renderer, reflections, floor, back wall, lights, camera and orbit controls. Built once per page.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

export function createStage(view) {
  const renderer = new THREE.WebGLRenderer({ antialias:true, preserveDrawingBuffer:true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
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
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studioEnv(), 0.03).texture;
  scene.environmentIntensity = 1.5;

  const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 100);
  camera.position.set(7.4, 2.3, 7.6);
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
  const mirror = new Reflector(new THREE.CircleGeometry(30, 64), { clipBias:0.003, textureWidth:Math.min(1024, innerWidth), textureHeight:Math.min(1024, innerHeight), color:0x8a8f99 });
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.002; scene.add(mirror);
  const floor = flat(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color:0x0c0d10, roughness:0.7, metalness:0, transparent:true, opacity:0.86 }), 0);
  floor.receiveShadow = true;
  // pool of light on the floor under the overhead soft box
  flat(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({ map:gradTex([[0, 'rgba(190,196,210,.20)'], [0.45, 'rgba(120,126,140,.07)'], [1, 'rgba(0,0,0,0)']]), transparent:true, depthWrite:false, blending:THREE.AdditiveBlending }), 0.003);
  // turntable: thin lit ring with a soft glow
  flat(new THREE.RingGeometry(3.16, 3.19, 128), new THREE.MeshBasicMaterial({ color:0xffcf33, transparent:true, opacity:0.9 }), 0.006);
  flat(new THREE.RingGeometry(2.7, 3.7, 128, 1), new THREE.MeshBasicMaterial({ map:gradTex([[0, 'rgba(255,207,51,0)'], [0.84, 'rgba(255,207,51,0)'], [0.92, 'rgba(255,207,51,.22)'], [1, 'rgba(255,207,51,0)']]), transparent:true, depthWrite:false, blending:THREE.AdditiveBlending }), 0.005);
  // contact shadow: sized to the car in place()
  const contact = flat(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map:gradTex([[0, 'rgba(0,0,0,.85)'], [0.55, 'rgba(0,0,0,.55)'], [1, 'rgba(0,0,0,0)']]), transparent:true, depthWrite:false }), 0.004);

  // overhead soft box and strips (visible in the floor reflection and when you look up)
  const lightMat = new THREE.MeshBasicMaterial({ color:new THREE.Color(2.4, 2.35, 2.2) });
  const box = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.04, 0.9), lightMat); box.position.set(0, 5.4, 0); scene.add(box);
  for (const z of [-2.4, 2.4]) { const st = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.04, 0.16), lightMat); st.position.set(0, 5.4, z); scene.add(st); }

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
  const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(2.5, 8, 2.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left:-4, right:4, top:4, bottom:-4, near:1, far:20 }); scene.add(key);
  const fill = new THREE.DirectionalLight(0xcfdcff, 1.1); fill.position.set(5, 2.5, 7); scene.add(fill);
  const back = new THREE.DirectionalLight(0xdfe6ff, 0.9); back.position.set(-7, 3, 3); scene.add(back);
  const rim = new THREE.SpotLight(0xffd9a0, 30, 24, Math.PI / 6, 0.8); rim.position.set(-5, 5, -6); rim.target.position.set(0, 0.6, 0); scene.add(rim, rim.target);
  const rim2 = new THREE.SpotLight(0xdfe8ff, 35, 24, Math.PI / 5, 0.7); rim2.position.set(6, 3.5, -5); rim2.target.position.set(0, 0.6, 0); scene.add(rim2, rim2.target);
  const hemi = new THREE.HemisphereLight(0x8fa0b8, 0x08090b, 0.3); scene.add(hemi);
  return { renderer, scene, camera, controls, contact, room: [key, fill, back, rim, rim2, hemi] };
}
