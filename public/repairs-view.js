// The 3D "where is it on my car" view for /repairs. A stand-in car with the body shape and size of the customer's
// car (public/car-shapes.js + public/car.js), and the part for the chosen repair lit up on it. Parts under the
// bonnet or dashboard are shown by making the body see-through. It is a guide to roughly where a part sits on most
// front-engined cars, not an exact model of the customer's car; the page says so.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildCar } from '/car.js';
import { standIn } from '/car-shapes.js';
import { SPOTS } from '/repairs.js';

const BASE_LENGTH = 4.2;
const GLOW = 0xffcf33;

function partMesh(shape, mat) {
  switch (shape) {
    case 'disc': { const g = new THREE.Group(); const d = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.035, 40), mat); d.rotation.x = Math.PI / 2; g.add(d); const c = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.07), mat); c.position.set(-0.13, 0.05, 0.02); g.add(c); return g; }
    case 'cylinder': return new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 24), mat);
    case 'bar': return new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 1.2), mat);
    case 'belt': { const t = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 10, 40), mat); t.scale.set(1, 1.6, 1); return t; }
    case 'engine': return new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, 0.6), mat);
    case 'lamp': { const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), mat); return m; }
    default: return new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.26), mat);
  }
}

// view: the element to draw in. Returns { show(carName, spotKey), dispose() }.
export function createRepairView(view, { calm = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  view.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  const controls = new OrbitControls(camera, renderer.domElement);
  renderer.domElement.style.touchAction = 'pan-y';          // a swipe up or down moves the page; sideways turns the car
  controls.enableDamping = true; controls.enablePan = false; controls.minDistance = 3; controls.maxDistance = 11;
  controls.maxPolarAngle = Math.PI * 0.49; controls.target.set(0, 0.6, 0);
  controls.autoRotate = !calm; controls.autoRotateSpeed = 0.6;
  controls.addEventListener('start', () => { controls.autoRotate = false; });

  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x1a1a1a, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(4, 6, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9db8ff, 0.8); rim.position.set(-5, 3, -4); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4.2, 64), new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);

  const holder = new THREE.Group(); scene.add(holder);
  let car = null, marker = null, ring = null, carKey = '', bodyMats = [];

  function setCar(name) {
    const spec = standIn(name);
    const k = JSON.stringify(spec);
    if (k === carKey) return;
    carKey = k;
    holder.clear();
    car = buildCar(spec);
    holder.add(car.group);
    bodyMats = [];
    car.group.traverse((o) => {
      if (!o.isMesh) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      // keep the originals so the body can go back to solid
      for (const m of list) if (!bodyMats.some((b) => b.m === m)) bodyMats.push({ m, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite });
    });
  }

  function ghost(on) {
    for (const b of bodyMats) {
      b.m.transparent = on ? true : b.transparent;
      b.m.opacity = on ? Math.min(b.opacity, 0.16) : b.opacity;
      b.m.depthWrite = on ? false : b.depthWrite;
      b.m.needsUpdate = true;
    }
  }

  function setSpot(spotKey) {
    if (marker) { holder.remove(marker); marker = null; }
    if (ring) { holder.remove(ring); ring = null; }
    const s = SPOTS[spotKey];
    if (!s || !car) return;
    ghost(s.inside);
    const sx = car.length / BASE_LENGTH, sz = car.width / 1.78, sy = (car.body?.height || 1.468) / 1.468;
    const pos = new THREE.Vector3(s.x * sx - car.length / 2, s.y * sy, s.z * sz);
    const mat = new THREE.MeshStandardMaterial({ color: GLOW, emissive: GLOW, emissiveIntensity: 0.9, roughness: 0.4, depthTest: !s.inside });
    marker = partMesh(s.shape, mat);
    marker.position.copy(pos);
    marker.renderOrder = 10;
    marker.traverse((o) => { o.renderOrder = 10; });
    holder.add(marker);
    // a soft halo so the spot reads from any angle
    ring = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 16), new THREE.MeshBasicMaterial({ color: GLOW, transparent: true, opacity: 0.16, depthWrite: false, depthTest: false }));
    ring.position.copy(pos); ring.renderOrder = 9;
    holder.add(ring);
    // turn the camera to face the spot's side
    const side = Math.sign(pos.z) || 1, front = pos.x > 0 ? 1 : -1;
    const want = new THREE.Vector3(pos.x + front * 2.4, s.inside ? 3.0 : 1.7, side * 4.0);
    if (calm) { camera.position.copy(want); } else { fly.from = camera.position.clone(); fly.to = want; fly.t = 0; fly.start = performance.now(); }
    controls.target.set(pos.x * 0.6, 0.55, 0);
    controls.autoRotate = false;
  }

  const fly = { from: null, to: null, t: 1, start: 0 };
  camera.position.set(4.4, 2.1, 5.2);

  function size() {
    const w = view.clientWidth || 300, h = view.clientHeight || 240;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(size); ro.observe(view); size();

  let raf = 0, t0 = performance.now();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const t = (now - t0) / 1000;
    if (fly.t < 1 && fly.to) { fly.t = Math.min(1, (now - fly.start) / 900); const e = 1 - Math.pow(1 - fly.t, 3); camera.position.lerpVectors(fly.from, fly.to, e); }
    if (ring && !calm) { const k = 1 + 0.18 * Math.sin(t * 3); ring.scale.setScalar(k); ring.material.opacity = 0.12 + 0.08 * Math.sin(t * 3); }
    controls.update();
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  return {
    show(carName, spotKey) { setCar(carName); setSpot(spotKey); },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); },
  };
}
