// The 3D part viewer: one renderer shows the chosen part and also draws the small pictures in the grid.
// ?part=<id> opens on that part, so other pages can link straight to one.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const FINISHES = {
  wheel: [['Silver', '#b9bcc2', 0.28], ['Gloss black', '#0c0d0f', 0.18], ['Gunmetal', '#4a4d54', 0.32], ['Bronze', '#7a5a3a', 0.3], ['White', '#e9eaec', 0.35]],
};
const $ = id => document.getElementById(id);
const canvas = $('view'), stage = $('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1.6, 0.01, 50);

// a small photo studio to reflect: dark room, a big soft light overhead and long strips either side
function studio() {
  const room = new THREE.Scene(); room.background = new THREE.Color(0x24272c);
  const panel = (w, h, at, look, power) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(...at); m.lookAt(...look); room.add(m); };
  panel(6, 4, [0, 5, 0], [0, 0, 0], 4); panel(1.2, 7, [-5, 2, 1], [0, 0.5, 0], 7); panel(1.2, 7, [5, 2.5, -1], [0, 0.5, 0], 5); panel(5, 1, [0, 1.5, 6], [0, 0.5, 0], 2.5); panel(8, 8, [0, -3, 0], [0, 0, 0], 0.4); panel(7, 3, [0, 2, -6], [0, 0.5, 0], 1.6); panel(3, 2, [3, 1, 5], [0, 0.3, 0], 3);
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(room, 0.03).texture; pm.dispose(); return env;
}
scene.environment = studio();
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(1.5, 3, 2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; scene.add(key);
const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.45 })); floor.receiveShadow = true; scene.add(floor);
const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.enablePan = false; controls.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches; controls.autoRotateSpeed = 1.6;
canvas.addEventListener('pointerdown', () => { controls.autoRotate = false; });

const loader = new GLTFLoader(), cache = new Map();
const load = part => { if (!cache.has(part.id)) cache.set(part.id, loader.loadAsync('/models/parts/' + part.file).then(g => g.scene)); return cache.get(part.id); };
let holder = null, current = null;
// put a part on the floor, facing the camera three-quarters on, and frame it
function show(model, part) {
  if (holder) scene.remove(holder);
  holder = new THREE.Group(); holder.add(model); scene.add(holder);
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  model.rotation.set(0, part.kind === 'wheel' ? -Math.PI / 2 : part.kind === 'exhaust' ? Math.PI : 0, 0);     // wheels show their face, the exhaust its open end
  model.position.set(0, 0, 0); holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  model.position.set(-mid.x, -box.min.y, -mid.z);
  const r = size.length() / 2, d = r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.05;
  controls.target.set(0, size.y / 2, 0); camera.position.set(d * 0.55, size.y / 2 + d * 0.3, d * 0.78); controls.minDistance = r * 1.2; controls.maxDistance = d * 2.5;
  key.shadow.camera.left = key.shadow.camera.bottom = -r * 1.5; key.shadow.camera.right = key.shadow.camera.top = r * 1.5; key.shadow.camera.updateProjectionMatrix();
  controls.update();
}
function fit() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
new ResizeObserver(fit).observe(stage); fit();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

function finishes(part, model) {
  const row = $('finish'), list = FINISHES[part.kind]; row.replaceChildren(); row.hidden = !list; if (!list) return;
  const rims = []; model.traverse(o => { if (o.isMesh && o.material.name === 'rim') rims.push(o.material); });
  list.forEach(([label, colour, rough], i) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', String(i === 0));
    const dot = document.createElement('i'); dot.style.background = colour; b.append(dot, label);
    b.addEventListener('click', () => { rims.forEach(m => { m.color.set(colour); m.roughness = rough; }); row.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
    row.append(b);
  });
  rims.forEach(m => { m.color.set(list[0][1]); m.roughness = list[0][2]; });
}
async function choose(part, push = true) {
  current = part.id; $('part-name').textContent = part.name; $('part-about').textContent = 'Loading…';
  document.querySelectorAll('#grid button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === part.id)));
  try {
    const model = await load(part); if (current !== part.id) return;
    show(model, part); finishes(part, model); $('part-about').textContent = part.about + ' Fits to the ' + part.mounts + '.';
    if (push) history.replaceState(null, '', '?part=' + encodeURIComponent(part.id));
  } catch { if (current === part.id) $('part-about').textContent = 'This part could not be loaded. Check your connection and try again.'; }
}

const { parts } = await (await fetch('/models/parts/parts.json')).json();
const grid = $('grid');
for (const part of parts) {
  const li = document.createElement('li'), b = document.createElement('button'), img = document.createElement('img'), label = document.createElement('span'), kind = document.createElement('small');
  b.type = 'button'; b.dataset.id = part.id; b.setAttribute('aria-pressed', 'false'); img.alt = ''; img.loading = 'lazy'; kind.textContent = part.kind; label.append(part.name, kind);
  b.append(img, label); b.addEventListener('click', () => { controls.autoRotate = false; choose(part); stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }); li.append(b); grid.append(li);
}
const wanted = new URLSearchParams(location.search).get('part'), first = parts.find(p => p.id === wanted) || parts[0];
// small pictures: show each part once and keep the frame
for (const part of parts) {
  try { const model = await load(part); show(model.clone(true), part); renderer.render(scene, camera); grid.querySelector(`[data-id="${part.id}"] img`).src = canvas.toDataURL('image/webp', 0.8); } catch { /* the card keeps its blank picture */ }
}
await choose(first, false);
window.__parts = { ready: true, choose: id => choose(parts.find(p => p.id === id)), still: () => { controls.autoRotate = false; }, view: (a, e) => { const t = controls.target, d = camera.position.distanceTo(t); camera.position.set(t.x + d * Math.cos(e) * Math.sin(a), t.y + d * Math.sin(e), t.z + d * Math.cos(e) * Math.cos(a)); controls.update(); } };
