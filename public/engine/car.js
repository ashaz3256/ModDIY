// One car, built from its model file and its manifest (docs/ENGINE_MANIFEST.md). Nothing in here knows a particular car:
// the manifest names the parts, and every mod works on those parts by role.
import * as THREE from 'three';
import { swatch, flags, CATS, boltless } from './mods.js';
import { pick, custom, finish } from './state.js';
import { run } from './anim.js';
import { wipeKit, cutBlades, lampKit } from './parts.js';
import { matcher, triangleTest, islandTest, tuningFor } from './manifest.js';
import { WHEEL_DESIGNS, WHEEL_COLOUR } from './wheel-designs.js';
import { makeWheel } from './wheels.js';

const PROPS = ['metalness', 'roughness', 'clearcoat', 'clearcoatRoughness', 'opacity', 'emissiveIntensity', 'transparent'];
// the finishes a manifest may set on a material
function setProps(m, set) {
  if (set.color !== undefined && set.color !== null) m.color.set(set.color);
  if (set.emissive !== undefined) { if (set.emissive === 'color') m.emissive.copy(m.color); else m.emissive.set(set.emissive); }
  for (const k of PROPS) if (set[k] !== undefined) m[k] = set[k];
}
// model axes to car space (metres, nose towards +z, the car's left towards +x) and back, as exact swaps so no rounding creeps in
const AXES = {
  '+z': { toCar: (v, K) => [v.x * K, v.y * K, v.z * K], forward: [0, 0, 1], left: [1, 0, 0], turn: 0 },
  '-z': { toCar: (v, K) => [-v.x * K, v.y * K, -v.z * K], forward: [0, 0, -1], left: [-1, 0, 0], turn: Math.PI },
  '+x': { toCar: (v, K) => [-v.z * K, v.y * K, v.x * K], forward: [1, 0, 0], left: [0, 0, -1], turn: Math.PI / 2 },
  '-x': { toCar: (v, K) => [v.z * K, v.y * K, -v.x * K], forward: [-1, 0, 0], left: [0, 0, 1], turn: -Math.PI / 2 },
};

// loadPart: gives the scene of a model file under /models/ (a promise). Without it, wheels stay as drawn by code
export function createCar(root, M, loadPart = null) {
  const T = tuningFor(M), K = (M.frame && M.frame.scale) || 1, axes = AXES[(M.frame && M.frame.forward) || '+z'];
  const forward = new THREE.Vector3(...axes.forward), left = new THREE.Vector3(...axes.left), v = new THREE.Vector3();
  const warn = text => console.warn('[' + M.id + '] ' + text);

  // ---------- 1. tidy the model, then list its meshes ----------
  const describe = o => { const path = []; for (let p = o; p && p !== root.parent; p = p.parent) path.push(p.name || ''); return { o, name: o.name || '', parent: o.parent ? o.parent.name || '' : '', material: o.material && !Array.isArray(o.material) ? o.material.name || '' : '', path }; };
  for (const sel of (M.cleanup && M.cleanup.remove) || []) { const test = matcher(sel), gone = []; root.traverse(o => { if (o !== root && test(describe(o))) gone.push(o); }); gone.forEach(o => o.removeFromParent()); }
  root.updateMatrixWorld(true);
  const infos = []; root.traverse(o => { if (o.isMesh) infos.push(describe(o)); });
  const find = sel => { const test = matcher(sel); return infos.filter(test); };
  if (M.cleanup && M.cleanup.noTransmission) infos.forEach(i => { if (i.o.material.transmission) i.o.material.transmission = 0; });
  // (a skinned piece's corners are where its bones put them)
  const carPoint = (o, i) => axes.toCar((o.isSkinnedMesh ? o.getVertexPosition(i, v) : v.fromBufferAttribute(o.geometry.attributes.position, i)).applyMatrix4(o.matrixWorld), K);

  // ---------- 2. materials: either our own palette (restyle) or the model's, with a few corrections ----------
  const palette = {};
  if (M.palette) {
    for (const [name, def] of Object.entries(M.palette)) if (!def.like) palette[name] = new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, ...def });
    for (const [name, def] of Object.entries(M.palette)) if (def.like) palette[name] = palette[def.like].clone();
  }
  const hide = ((M.cleanup && M.cleanup.hide) || []).map(matcher), rules = (M.materials || []).map(r => ({ test: matcher(r.match), ...r }));
  for (const info of infos) {
    if (hide.some(t => t(info))) { info.o.visible = false; info.hidden = true; continue; }
    const rule = rules.find(r => r.test(info));
    if (M.look === 'restyle') info.o.material = palette[rule ? rule.use : M.fallback];
    else if (rule && rule.set) setProps(info.o.material, rule.set);
  }

  // ---------- 3. roles: the named sets of parts that mods work on ----------
  // mats: the materials to recolour. meshes: whole meshes (shown or hidden as one). cuts: parts carved out of a shared mesh
  const R = {}, pending = new Map(), claimed = new Map();
  // a role's own copy of a material. Paint, roof and rims take a lacquer, so theirs is always the kind of material that has one
  const LACQUERED = ['paint', 'roof', 'rims'];
  const copyFor = (role, m) => { if (!LACQUERED.includes(role) || m.isMeshPhysicalMaterial || !m.isMeshStandardMaterial) return m.clone(); const p = new THREE.MeshPhysicalMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(p, m); return p; };
  for (const [name, defs] of Object.entries(M.roles || {})) {
    const role = R[name] = { name, mats: [], meshes: [], cuts: [] }, clones = new Map();
    for (const def of defs) {
      const selects = ['material', 'mesh', 'name', 'parent', 'node'].some(k => def[k] !== undefined);
      if (!selects) { if (def.palette) role.mats.push(palette[def.palette]); continue; }
      const hits = find(def).filter(i => !i.hidden);
      if (!hits.length) warn('role "' + name + '": nothing matches ' + JSON.stringify(def));
      for (const info of hits) {
        if (def.where) { if (!pending.has(info.o)) pending.set(info.o, []); pending.get(info.o).push({ role, def }); continue; }
        const o = info.o;
        // a model that keeps its own look gets its own copy of each material for the role, so recolouring it cannot leak onto other parts
        if (M.look === 'own' && !claimed.has(o)) { if (!clones.has(o.material)) clones.set(o.material, copyFor(name, o.material)); o.material = clones.get(o.material); claimed.set(o, role); }
        if (def.set) setProps(o.material, def.set);
        if (!role.mats.includes(o.material)) role.mats.push(o.material);
        role.meshes.push(o);
      }
    }
  }
  // cuts: split a mesh's triangles between its roles. The first role whose test passes takes the triangle; the rest stay as they were
  for (const [o, cuts] of pending) {
    const idx = o.geometry.index; if (!idx) { warn('cannot cut "' + o.name + '": it has no index'); continue; }
    const n = o.geometry.attributes.position.count, points = new Array(n), index = Array.from(idx.array);
    for (let i = 0; i < n; i++) points[i] = carPoint(o, i);
    const tests = cuts.map(({ def }) => { const tri = triangleTest(def.where), isle = def.where.islands ? islandTest(points, index, def.where.islands) : null; return (a, b, c) => (!isle || isle(a)) && tri(points[a], points[b], points[c]); });
    const rest = [], taken = cuts.map(() => []);
    for (let i = 0; i < index.length; i += 3) { const a = index[i], b = index[i + 1], c = index[i + 2], k = tests.findIndex(t => t(a, b, c)); (k < 0 ? rest : taken[k]).push(a, b, c); }
    taken.forEach((q, k) => { if (!q.length) warn('role "' + cuts[k].role.name + '": the cut takes nothing from "' + o.name + '"'); });
    const original = o.material, mats = cuts.map(({ role, def }, k) => {
      const m = def.palette ? palette[def.palette] : def.like ? R[def.like].mats[0].clone() : copyFor(role.name, original);
      if (def.like) m.map = null;
      if (def.set) setProps(m, def.set);
      if (!role.mats.includes(m)) role.mats.push(m);
      role.cuts.push({ o, slot: k + 1, mat: m, original });
      return m;
    });
    o.geometry = o.geometry.clone();
    if (cuts.length === 1 && cuts[0].def.dropRest) { o.geometry.setIndex(taken[0]); o.material = mats[0]; cuts[0].role.cuts[cuts[0].role.cuts.length - 1].slot = -1; continue; }
    o.geometry.setIndex([...rest, ...taken.flat()]); o.geometry.clearGroups();
    let at = 0; [rest, ...taken].forEach((q, k) => { o.geometry.addGroup(at, q.length, k); at += q.length; });
    o.material = [original, ...mats];
  }
  const mats = name => R[name] ? (R[name].drawn ? [...R[name].mats, R[name].drawn] : R[name].mats) : [];
  // what "Stock" goes back to. `factory` is the car as modelled; `was` starts the same and base() below can change it
  Object.values(R).forEach(role => role.mats.forEach(m => { m.userData.factory = m.userData.was = { color: m.color.clone(), metalness: m.metalness, roughness: m.roughness, clearcoat: m.clearcoat, clearcoatRoughness: m.clearcoatRoughness, opacity: m.opacity, map: m.map, emissive: m.emissive ? m.emissive.clone() : null, emissiveIntensity: m.emissiveIntensity, emissiveMap: m.emissiveMap }; }));
  const glow = (M.lights && M.lights.glow) || [];
  glow.forEach(g => { if (g.init) mats(g.role).forEach(m => setProps(m, g.init)); });

  // ---------- 4. wheels: four hubs, or one mesh for all four that is cut into four so each can turn ----------
  const W = M.wheels || {}, hubs = [], pivots = [];
  let tyreBox = null;
  let tyreQuads = null;                               // with one tyre piece for all four wheels: the box of each wheel's share
  let wheelLocal = null;                              // the front left wheel's box in the model's own space, for the wheel photo
  if (W.layout === 'hubs') ['FL', 'FR', 'RL', 'RR'].forEach(k => { const h = root.getObjectByName(W.hubs[k]); if (h) { h.userData.r0 = h.rotation.x; hubs.push(h); } else warn('no wheel hub "' + W.hubs[k] + '"'); });
  if (W.layout === 'merged') {
    // one tyre piece for all four wheels, or several (one per wheel, or one per side): all of them together
    const tyres = find(W.merged.tyres).map(i => i.o);
    if (!tyres.length) warn('wheels.merged.tyres matches nothing');
    else {
      const P = (o, i) => new THREE.Vector3().fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld);
      tyreBox = new THREE.Box3(); tyres.forEach(t => tyreBox.expandByObject(t));
      const mid = tyreBox.getCenter(new THREE.Vector3()).dot(forward), quad = p => (p.dot(left) > 0 ? 0 : 1) + (p.dot(forward) > mid ? 0 : 2);
      const boxes = [0, 1, 2, 3].map(() => new THREE.Box3()); tyres.forEach(tyre => { for (let i = 0; i < tyre.geometry.attributes.position.count; i++) { const p = P(tyre, i); boxes[quad(p)].expandByPoint(p); } });
      const centres = boxes.map(b => b.getCenter(new THREE.Vector3())), spin = W.merged.spin.map(matcher);
      tyreQuads = boxes;
      wheelLocal = boxes[0].clone().applyMatrix4(root.matrixWorld.clone().invert());
      infos.filter(i => spin.some(t => t(i))).forEach(({ o }) => {
        const idx = o.geometry.index, cut = [[], [], [], []], inv = o.parent.matrixWorld.clone().invert();
        for (let i = 0; i < idx.count; i += 3) cut[quad(P(o, idx.getX(i)))].push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
        cut.forEach((ids, q) => {
          if (!ids.length) return;
          const g = new THREE.BufferGeometry(); for (const n in o.geometry.attributes) g.setAttribute(n, o.geometry.attributes[n]); g.setIndex(ids);
          const piv = new THREE.Group(), c = centres[q].clone().applyMatrix4(inv); piv.position.copy(c); o.parent.add(piv);
          const w = new THREE.Mesh(g, o.material); w.castShadow = true; w.position.copy(o.position).sub(c); w.quaternion.copy(o.quaternion); w.scale.copy(o.scale); piv.add(w);
          piv.userData.axis = left.clone().transformDirection(inv); piv.userData.q = q; piv.userData.own = w; pivots.push(piv);
        });
        o.visible = false;
      });
    }
  }

  // ---------- 4b. the shared wheel catalogue: any design, drawn to the size of the wheel the car came with ----------
  // sites: where each of the four wheels is. own: the pieces of the car's own wheel there, hidden while another design is on
  root.updateMatrixWorld(true);
  const sites = [], across = new THREE.Vector3(Math.abs(left.x), Math.abs(left.y), Math.abs(left.z));
  const site = (parent, box, isLeft, own) => {
    const size = box.getSize(new THREE.Vector3()), out = left.clone().multiplyScalar(isLeft ? 1 : -1), up = new THREE.Vector3(0, 1, 0);
    // the wheel's own x axis (its outer face) points away from the car, its y axis up
    const world = new THREE.Matrix4().makeBasis(out, up, new THREE.Vector3().crossVectors(out, up)).setPosition(box.getCenter(new THREE.Vector3()));
    sites.push({ parent, own: own.map(o => ({ o, shown: o.visible })), radius: size.y / 2, width: size.dot(across), local: parent.matrixWorld.clone().invert().multiply(world) });
  };
  // precise: a wheel piece turned inside its hub (the Civic's are) would otherwise give a box up to 1.4 times too big
  if (W.layout === 'hubs' && hubs.length === 4) hubs.forEach((h, k) => site(h, new THREE.Box3().setFromObject(h, true), k % 2 === 0, [...h.children]));
  if (W.layout === 'merged' && tyreQuads) for (let q = 0; q < 4; q++) { const mine = pivots.filter(v => v.userData.q === q); if (mine.length && !tyreQuads[q].isEmpty()) site(mine[0], tyreQuads[q], q % 2 === 0, mine.map(v => v.userData.own)); }
  const fitted = W.default || 'stock', fittedLabel = ((W.options || []).find(o => o.id === fitted) || {}).label || 'As fitted';
  const drawn = new Map();                             // design id -> its four wheels, made the first time it is asked for
  let wheelNow = fitted, drawnRim = null, drawnTyre = null;
  function setWheel(id) {
    const design = sites.length === 4 && WHEEL_DESIGNS.find(d => d.id === id);
    wheelNow = design ? design.id : fitted;
    if (design && !drawn.has(design.id)) {
      if (!drawnRim) {
        drawnRim = new THREE.MeshPhysicalMaterial({ color: WHEEL_COLOUR, metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide }); drawnRim.name = 'wheel:rim';
        drawnTyre = new THREE.MeshStandardMaterial({ color: '#0b0b0c', metalness: 0, roughness: 0.92 }); drawnTyre.name = 'wheel:tyre';
        // the drawn rim takes wheel colours like the car's own rims do
        const w = { color: drawnRim.color.clone(), metalness: drawnRim.metalness, roughness: drawnRim.roughness, opacity: 1, map: null, emissive: drawnRim.emissive.clone(), emissiveIntensity: 1, emissiveMap: null };
        drawnRim.userData.factory = drawnRim.userData.was = w;
        if (R.rims) R.rims.drawn = drawnRim;
      }
      drawn.set(design.id, sites.map(s => { const g = makeWheel(design, s.radius, s.width, drawnRim, drawnTyre); g.matrixAutoUpdate = false; g.matrix.copy(s.local); s.parent.add(g); return g; }));
      if (design.model && loadPart) loadPart(design.model).then(scene => finer(design, scene)).catch(() => {});
    }
    sites.forEach(s => s.own.forEach(({ o, shown }) => { o.visible = shown && !design; }));
    drawn.forEach((four, key) => four.forEach(g => { g.visible = !!design && key === design.id; }));
    return wheelNow;
  }

  // the modelled version of a drawn design has arrived: put it where the drawn wheels are, in the same two materials
  // so wheel colours and finishes still reach it, and scaled to the wheel the car came with
  function finer(design, scene) {
    const four = drawn.get(design.id); if (!four) return;
    scene.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3()); if (!(size.y > 0)) return;
    const extra = new Map();
    scene.traverse(o => {
      if (!o.isMesh) return;
      const name = o.material.name;
      if (name === 'rim') o.material = drawnRim; else if (name === 'tyre') o.material = drawnTyre;
      else { if (!extra.has(name)) extra.set(name, o.material); o.material = extra.get(name); }
      o.castShadow = true; o.receiveShadow = true;
    });
    sites.forEach((s, k) => {
      const old = four[k], g = new THREE.Group(), w = scene.clone(true), f = s.radius * 2 / size.y;
      g.name = old.name; w.scale.multiplyScalar(f); g.add(w);
      g.matrixAutoUpdate = false; g.matrix.copy(old.matrix); g.visible = old.visible;
      old.parent.add(g); old.parent.remove(old); four[k] = g;
    });
    if (me.onShape) me.onShape();
  }

  // ---------- 5. ride height: everything except the wheels moves down, so the wheels stay on the ground ----------
  const fixed = ((M.ride && M.ride.fixed) || []).map(matcher), isFixed = info => fixed.some(t => t(info));
  // sinkMin and sinkMax: how far the body may sit below standard, in metres (negative: above). Past minMm a tyre cuts into an arch
  const ride0 = M.ride || {}, drop = Math.abs(ride0.loweredMm || 0) / 1000, body = [];
  const sinkMax = Math.abs(ride0.minMm !== undefined ? ride0.minMm : ride0.loweredMm || 0) / 1000, sinkMin = -Math.abs(ride0.maxMm !== undefined ? ride0.maxMm : 40) / 1000;
  const movers = new Set();
  infos.forEach(info => {
    if (isFixed(info)) return;
    // a skinned piece is drawn where its bones are, wherever the piece itself is put, so its top bones are what moves
    const o = info.o, tops = o.isSkinnedMesh ? o.skeleton.bones.filter(b => !(b.parent && b.parent.isBone)) : [o];
    tops.forEach(t => movers.add(t));
  });
  movers.forEach(o => {
    for (let p = o.parent; p; p = p.parent) if (movers.has(p)) return;       // it already moves with the piece it hangs from
    body.push(o); o.userData.p0 = o.position.clone();
    // one metre straight down, in this piece's own parent's units
    o.userData.down = new THREE.Vector3(0, -1 / K, 0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(o.parent.matrixWorld.clone().invert()));
  });

  // ---------- 5b. measuring the arches (for tests and scripts/measure-ride.mjs; the page never calls it) ----------
  // How far each wheel on show cuts through the body's outer panels as the car is posed now, in millimetres (0: not at all),
  // and how far the lowest part of the body is above the bottom of the wheels. Works from points about a centimetre apart.
  const STEP = 0.01, BIN = 0.004;
  // every triangle of a mesh that touches the box [lo, hi] (car space), as points about STEP apart
  const sample = (o, lo, hi, each) => {
    const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count, at = i => idx ? idx.getX(i) : i, seen = new Map();
    const point = i => { let p = seen.get(i); if (!p) seen.set(i, p = carPoint(o, i)); return p; };
    for (let t = 0; t + 2 < n; t += 3) {
      const a = point(at(t)), b = point(at(t + 1)), c = point(at(t + 2)); let out = false;
      for (let k = 0; k < 3; k++) if (Math.max(a[k], b[k], c[k]) < lo[k] || Math.min(a[k], b[k], c[k]) > hi[k]) out = true;
      if (out) continue;
      const m = Math.min(40, Math.max(1, Math.ceil(Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2])) / STEP)));
      for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, w = j / m, q = 1 - u - w; each(a[0] * q + b[0] * u + c[0] * w, a[1] * q + b[1] * u + c[1] * w, a[2] * q + b[2] * u + c[2] * w); }
    }
  };
  const shown = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  function arches() {
    root.updateMatrixWorld(true); infos.forEach(i => { if (i.o.isSkinnedMesh) i.o.skeleton.update(); });
    const bodyNow = infos.filter(i => !isFixed(i) && !i.hidden && shown(i.o)).map(i => i.o), far = [-1e9, -1e9, -1e9], FAR = [1e9, 1e9, 1e9];
    let floor = Infinity, low = Infinity;
    const cuts = sites.map(s => {
      const c = axes.toCar(v.setFromMatrixPosition(s.parent.matrixWorld.clone().multiply(s.local)), K), r = s.radius * K, w = s.width * K, side = Math.sign(c[0]), face = Math.abs(c[0]) + w / 2;
      // the wheel as a solid of revolution: for each distance from the axle, how far out its side reaches (relative to its outer face)
      const reach = new Array(Math.ceil(r * 1.1 / BIN) + 1).fill(-Infinity), wheel = new Set(); let rmax = 0;
      [s.parent, ...s.own.map(x => x.o)].forEach(top => top.traverseVisible(o => { if (o.isMesh && shown(o)) wheel.add(o); }));
      wheel.forEach(o => sample(o, far, FAR, (x, y, z) => { const rho = Math.hypot(y - c[1], z - c[2]), k = Math.floor(rho / BIN); if (k < reach.length && x * side - face > reach[k]) reach[k] = x * side - face; if (rho > rmax) rmax = rho; if (y < floor) floor = y; }));
      for (let k = reach.length - 2; k >= 0; k--) reach[k] = Math.max(reach[k], reach[k + 1]);
      // the body's outer skin round the top half of the wheel: the outermost point in each square centimetre seen from the side.
      // Anything more than 6 cm inside the wheel's face is the inside of the wheel well, which the wheel is meant to hide,
      // and anything nearer the axle than the tyre is behind the rim (hub, suspension), not an arch
      const skin = new Map(), x0 = (face - 0.06) * side, x1 = (face + 0.2) * side;
      const lo = [Math.min(x0, x1), c[1] - 0.02, c[2] - rmax], hi = [Math.max(x0, x1), c[1] + rmax, c[2] + rmax];
      bodyNow.forEach(o => sample(o, lo, hi, (x, y, z) => {
        const off = x * side - face, dy = y - c[1], dz = z - c[2], rho = Math.hypot(dy, dz); if (off < -0.06 || off > 0.2 || dy < -0.02 || rho >= rmax || rho < rmax * 0.6) return;
        const key = Math.round(dy / STEP) * 4096 + Math.round(dz / STEP), e = skin.get(key); if (!e || off > e[0]) skin.set(key, [off, dy, dz]);
      }));
      let cut = 0; for (const [off, dy, dz] of skin.values()) cut = Math.max(cut, reach[Math.floor(Math.hypot(dy, dz) / BIN)] - off);
      return Math.max(0, Math.round(cut * 1000));
    });
    Object.values(blades).forEach(b => b.traverse(o => { if (o.isMesh && shown(o)) bodyNow.push(o); }));   // the cut-to-fit splitter and skirts hang lowest
    bodyNow.forEach(o => { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const y = carPoint(o, i)[1]; if (y < low) low = y; } });
    return { cutMm: cuts, clearMm: Math.round((low - floor) * 1000) };
  }
  // ---------- 6. bolt-on parts, lamps and cabin lights, in a metre-sized frame that faces the way the car does ----------
  const frame = new THREE.Group(); frame.scale.setScalar(1 / K); frame.rotation.y = axes.turn; root.add(frame);
  const extras = new THREE.Group(); frame.add(extras);
  const A = M.attach || {}, generated = ['splitter', 'skirts'].filter(k => A[k] && A[k].kind === 'generated');
  let blades = {};
  const L = M.lights || {};
  const bladesNow = () => {
    // blades cut to the car's own outline, low down ahead of the front wheels and along the sills
    let ground, zF, zR;
    const fwd = p => p.dot(forward) * K;
    if (W.layout === 'hubs' && hubs.length === 4) { ground = new THREE.Box3().setFromObject(hubs[0]).min.y * K; zF = fwd(hubs[0].getWorldPosition(new THREE.Vector3())); zR = fwd(hubs[2].getWorldPosition(new THREE.Vector3())); }
    else if (tyreBox) { const r = (tyreBox.max.y - tyreBox.min.y) * K / 2, a = fwd(tyreBox.min), b = fwd(tyreBox.max); ground = tyreBox.min.y * K; zF = Math.max(a, b) - r; zR = Math.min(a, b) + r; }
    else return warn('generated parts need wheels to measure from');
    const from = T.blades.from.map(matcher), front = [], side = [];
    infos.filter(i => !isFixed(i) && i.o.visible && from.some(t => t(i))).forEach(({ o }) => {
      const n = o.geometry.attributes.position.count;
      for (let i = 0; i < n; i++) { const p = carPoint(o, i); if (p[1] > ground + T.blades.below) continue; if (p[2] > zF + 0.45) front.push(new THREE.Vector3(...p)); else if (p[2] < zF - 0.5 && p[2] > zR + 0.5) side.push(new THREE.Vector3(...p)); }
    });
    blades = cutBlades(front, side, zF, zR); Object.values(blades).forEach(m => extras.add(m));
  };
  const lampsNow = () => lampKit(extras, L.headlamps.x, L.headlamps.y, L.headlamps.z, L.cabin, L.ambient);
  // (the order the two are made in is kept from the hand-written cars; it only decides which is drawn first)
  let lampParts;
  if (T.blades && T.blades.first) { if (generated.length) bladesNow(); lampParts = lampsNow(); } else { lampParts = lampsNow(); if (generated.length) bladesNow(); }
  const { beams, glows, cabin, glowIn } = lampParts;

  // ---------- 7. the mods ----------
  const sw = id => swatch(id, pick, custom), opt = id => flags(id, pick);
  // a chosen colour replaces the part's texture; stock puts the texture and finish back
  const set = (list, col, o = {}) => list.forEach(m => {
    const w = m.userData.was, map = col ? null : w.map; if (m.map !== map) { m.map = map; m.needsUpdate = true; }
    if (col) m.color.set(col); else m.color.copy(w.color);
    m.metalness = col && o.metalness !== undefined ? o.metalness : w.metalness; m.roughness = col && o.roughness !== undefined ? o.roughness : w.roughness;
  });
  const show = (role, yes) => { if (!role) return; role.meshes.forEach(o => { o.visible = yes; }); role.cuts.forEach(c => { c.mat.visible = yes; }); };
  const own = part => A[part] && A[part].kind === 'own' ? R[A[part].role] : null;
  const bolts = (A.spoiler && A.spoiler.bolts) || {}, bolted = new Map();   // option flag -> where its model goes; and the ones put on so far
  const on = (m, yes) => { if (m) m.visible = yes; };
  const paint = mats('paint'), roof = mats('roof');
  const wipeBody = wipeKit(paint), wipeRoof = wipeKit(roof);
  // the colour a part shows, for the wipe to start from. A textured part has no single colour, so the manifest may name one
  const seen = list => list[0] ? (list[0].map && T.wipeFrom ? new THREE.Color(T.wipeFrom) : list[0].color.clone()) : new THREE.Color();
  // ride and rideTo: metres the body sits below standard, now and where it is heading
  let lit = false, inside = false, first = true, rimWas = '', ride = 0, rideTo = 0, rideId = 0;
  const pose = () => { extras.position.y = -ride; body.forEach(o => { o.position.copy(o.userData.p0).addScaledVector(o.userData.down, ride); }); if (me.onShape) me.onShape(); };
  // the car before any mod: its own colour, finish, ride height and tint, from a build record (docs/BUILD_SCHEMA.md).
  // "Stock" in the menu then means this, not the model as it came. Call apply() afterwards
  const B = { finish: null, rims: null, sink: 0, tint: false };
  function base(next = {}) {
    const restock = (list, hex, fin) => list.forEach(m => {
      const f = m.userData.factory, w = m.userData.was = { ...f, color: f.color.clone() };
      if (hex) { w.color.set(hex); w.map = null; }
      if (fin) { w.metalness = fin.metalness; w.roughness = fin.roughness; }
    });
    B.finish = (next.paint && next.paint.finish && T.finish[next.paint.finish]) || null;
    B.rims = (next.wheels && next.wheels.hex) || null;
    restock(paint, next.paint && next.paint.hex, B.finish);
    B.sink = next.rideMm ? -next.rideMm / 1000 : 0; B.tint = !!next.tint;
    setWheel(next.wheelStyle || fitted);
    first = true;                                     // a different car to start from: show it at once, with no wipe or ease
  }

  function apply() {
    // the customer's own wheel colour is put on here, not in base(), so a wheel design drawn later gets it too
    mats('rims').forEach(m => { const f = m.userData.factory; if (!f) return; const w = m.userData.was = { ...f, color: f.color.clone() }; if (B.rims) { w.color.set(B.rims); w.map = null; } });
    const oldPaint = seen(paint), oldRoof = seen(roof);
    const wrap = sw('wrap'), satin = !!opt('wrap').satin;
    // a finish chosen for the colour wins; otherwise a wrap is gloss or satin as its option says
    const chosen = id => (sw(id) && T.finish[finish[id]]) || null, wrapFinish = chosen('wrap');
    // what the paint is made of: the finish chosen for a colour, else a wrap's own (gloss or satin vinyl), else the finish
    // the car arrived with. With none of those it is the paint as modelled, under a full lacquer
    const look = wrapFinish || (wrap ? { metalness: T.wrap.metalness, roughness: satin ? T.wrap.satinRoughness : T.wrap.roughness, clearcoat: satin ? 0 : 1, clearcoatRoughness: T.wrap.clearcoatRoughness, flake: 0 } : B.finish);
    set(paint, wrap, look || {});
    paint.forEach(m => {
      if (!m.isMeshPhysicalMaterial) return;
      const w = m.userData.was;
      m.clearcoat = look ? look.clearcoat : T.lacquer.clearcoat;
      m.clearcoatRoughness = look ? look.clearcoatRoughness : w.clearcoatRoughness || T.lacquer.clearcoatRoughness;
    });
    wipeBody.flake(look ? look.flake : 0);
    if (R.roof) {
      const original = T.roof.black === 'original';
      R.roof.cuts.forEach(c => { if (c.slot > 0) c.o.material[c.slot] = pick.roof && original ? c.original : c.mat; });
      wipeRoof.flake(0);
      if (pick.roof && !original) roof.forEach(m => setProps(m, T.roof.black));
      else if (!pick.roof) roof.forEach(m => {
        if (!wrap && T.roof.unwrapped) return setProps(m, T.roof.unwrapped);
        const p = paint[0]; if (!p) return;
        m.color.copy(p.color); m.metalness = p.metalness; m.roughness = p.roughness; if (T.roof.followClearcoat) { m.clearcoat = p.clearcoat; m.clearcoatRoughness = p.clearcoatRoughness; }
        wipeRoof.flake(wipeBody.flakeNow);            // an unwrapped roof is the same paint as the body
      });
    }
    const rimFinish = chosen('wheels');
    set(mats('rims'), sw('wheels'), rimFinish || T.rims); set(mats('calipers'), sw('calipers'), T.calipers);
    mats('rims').forEach(m => { if (!m.isMeshPhysicalMaterial) return; const w = m.userData.was; m.clearcoat = rimFinish ? rimFinish.clearcoat : w.clearcoat || 0; m.clearcoatRoughness = rimFinish ? rimFinish.clearcoatRoughness : w.clearcoatRoughness || 0; });
    set(mats('seats'), sw('seats'), T.seats); set(mats('stitching'), sw('stitch'), T.stitching);
    set(mats('dashTrim'), sw('dash'), T.dash[opt('dash').finish] || T.dash.other);
    set(mats('trim'), pick.trim ? T.trim.color : null, T.trim);
    const tint = !!pick.tint || B.tint;
    mats('glassRear').forEach(m => { const w = m.userData.was; m.opacity = tint ? T.tint.opacity : w.opacity; if (tint && T.tint.color) m.color.set(T.tint.color); else m.color.copy(w.color); });
    const led = !!pick.lights;
    glow.forEach(g => {
      const yes = g.when.some(k => k === 'lit' ? lit : k === 'led' ? led : false);
      mats(g.role).forEach(m => {
        const w = m.userData.was;
        if (yes) { setProps(m, g.on); if (g.on.emissiveMap === 'map') m.emissiveMap = m.map || w.emissiveMap; }
        else if (g.off === 'restore') { m.emissive.copy(w.emissive); m.emissiveMap = w.emissiveMap; m.emissiveIntensity = w.emissiveIntensity; }
        else setProps(m, g.off);
        if (g.refresh) m.needsUpdate = true;
      });
    });
    glows.forEach(g => { g.visible = lit; }); beams.forEach(l => { l.intensity = lit ? 90 : 0; });
    const amb = sw('ambient'); glowIn.forEach(l => { l.color.set(amb || '#000000'); l.intensity = amb ? 0.9 : 0; }); cabin.intensity = inside ? (amb ? 0.5 : 1.6) : 0;
    const bolt = opt('spoiler').bolt;                   // a spoiler that is its own model file, bolted on where the manifest says
    show(own('spoiler'), !!pick.spoiler && !bolt);
    if (bolt && bolts[bolt] && !bolted.has(bolt) && loadPart) {
      const spec = bolts[bolt], g = new THREE.Group(); g.name = 'bolt:' + bolt; g.position.fromArray(spec.at); g.scale.setScalar(spec.scale || 1); if (spec.turn) g.rotation.y = THREE.MathUtils.degToRad(spec.turn);
      extras.add(g); bolted.set(bolt, g);
      loadPart(spec.file).then(scene => { scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); g.add(scene); if (me.onShape) me.onShape(); }).catch(() => {});
    }
    bolted.forEach((g, key) => { g.visible = key === bolt; });
    show(own('splitter'), !!pick.splitter); show(own('skirts'), !!pick.skirts);
    const cut = [opt('splitter').blade, opt('skirts').blade]; Object.entries(blades).forEach(([name, m]) => on(m, cut.includes(name)));
    show(own('diffuser'), !!pick.rear);
    // transitions: paint wipes from nose to tail, wheels turn once, the body eases down
    const want = Math.min(sinkMax, Math.max(sinkMin, pick.stance ? Math.max(drop, B.sink) : B.sink)), rimNow = sw('wheels') || '';
    if (first) { ride = rideTo = want; pose(); }
    else {
      if (!seen(paint).equals(oldPaint)) wipeBody(oldPaint); if (!seen(roof).equals(oldRoof)) wipeRoof(oldRoof);
      if (rimNow !== rimWas) run(600, e => { const turn = e < 1 ? e * Math.PI * 2 : 0; hubs.forEach(h => { h.rotation.x = h.userData.r0 + turn; }); pivots.forEach(q => q.quaternion.setFromAxisAngle(q.userData.axis, turn)); });   // one full turn ends exactly where it began
      if (want !== rideTo) { const a = ride, id = ++rideId; rideTo = want; run(600, e => { if (id !== rideId) return; ride = a + (want - a) * e; pose(); }); } else pose();
    }
    first = false; rimWas = rimNow;
    if (me.onShape) me.onShape();
  }

  // ---------- 7b. where a part is, for the camera ----------
  // The boxes, in the room, round what a mod category changes: one per wheel, one per side skirt, one for a spoiler.
  // Empty when the category changes the whole car (a wrap, the ride height) or something with no place (cabin lights)
  const boxOfCut = c => { const box = new THREE.Box3(), g = c.o.geometry, at = c.slot < 0 ? { start: 0, count: g.index.count } : g.groups[c.slot]; for (let i = at.start; i < at.start + at.count; i++) box.expandByPoint(v.fromBufferAttribute(g.attributes.position, g.index.getX(i)).applyMatrix4(c.o.matrixWorld)); return box; };
  const boxOfRole = role => {
    const box = new THREE.Box3(); role.meshes.forEach(o => box.expandByObject(o)); role.cuts.forEach(c => box.union(boxOfCut(c)));
    // a role given only as a palette colour: the pieces drawn in that colour
    if (box.isEmpty()) infos.forEach(i => { if (!i.hidden && !Array.isArray(i.o.material) && role.mats.includes(i.o.material)) box.expandByObject(i.o); });
    return box;
  };
  const boxOfSite = s => new THREE.Box3(new THREE.Vector3(-s.width / 2, -s.radius, -s.radius), new THREE.Vector3(s.width / 2, s.radius, s.radius)).applyMatrix4(s.parent.matrixWorld.clone().multiply(s.local));
  function focus(id) {
    const cat = CATS.find(c => c.id === id), n = cat && cat.needs, some = list => list.filter(b => !b.isEmpty());
    if (!n || n.ride || n.role === 'paint') return [];
    root.updateMatrixWorld(true);
    if (n.role === 'rims' || n.role === 'calipers') return sites.map(boxOfSite);
    if (n.role) return R[n.role] ? some([boxOfRole(R[n.role])]) : [];
    if (n.attach) {
      if (own(n.attach)) return some([boxOfRole(own(n.attach))]);
      // the cut-to-fit blades of this category, each on its own (a skirt on each side)
      const names = cat.opts.map(o => o[4] && o[4].blade).filter(Boolean), out = [];
      names.forEach(name => {
        const b = blades[name]; if (!b) return;
        const each = (b.isMesh ? [b] : b.children).map(m => new THREE.Box3().setFromObject(m)), apart = each.every((p, i) => each.every((q, j) => i === j || !p.intersectsBox(q)));
        if (apart) out.push(...each); else out.push(new THREE.Box3().setFromObject(b));       // a blade with its end plates is one part
      });
      return some(out);
    }
    return [];
  }

  // ---------- 7c. which part of the car a point on it belongs to (the page's "tap a part") ----------
  // object: the mesh that was hit. material: the material of the triangle hit. point: where, in the room.
  // Returns a part id from public/car-parts.js. Pieces the manifest names by role are told by that; plain bodywork is
  // told by where on the car the point is (so "bonnet" and "doors" are regions of the paint, a little loose at the edges).
  const ROLE_PART = { headlights: 'headlights', headlightBowl: 'headlights', headlightLens: 'headlights', taillights: 'taillights', taillightLens: 'taillights',
    glassFront: 'windscreen', glassRear: 'windows', roof: 'roof', calipers: 'brakes', trim: 'trim', seats: 'seats', stitching: 'seats', dashTrim: 'dash' };
  function partOf(object, material, point) {
    root.updateMatrixWorld(true);
    const under = top => { for (let o = object; o; o = o.parent) if (o === top) return true; return false; };
    for (const g of bolted.values()) if (under(g)) return 'spoiler';
    for (const [name, b] of Object.entries(blades)) if (b && under(b)) return name === 'skirts' ? 'sills' : 'frontBumper';
    if (own('spoiler') && own('spoiler').meshes.includes(object)) return 'spoiler';
    // a wheel: the tyre is the outer part of it, the rim the rest. Brake pieces that sit inside a wheel are brakes
    for (const s of sites) {
      const box = boxOfSite(s), c = box.getCenter(new THREE.Vector3()), from = Math.hypot(point.y - c.y, point.clone().sub(c).dot(forward.clone().transformDirection(frame.matrixWorld)));
      const reach = (box.max.y - box.min.y) / 2;                      // the wheel's radius as it stands in the room, whatever units the model is in
      if (!box.clone().expandByScalar(reach * 0.08).containsPoint(point)) continue;
      if (/disc|brake|caliper/i.test(object.name + ' ' + (object.parent ? object.parent.name : '') + ' ' + (material ? material.name : ''))) return 'brakes';
      return from > reach * 0.72 ? 'tyres' : 'wheels';
    }
    // bodywork and everything else, by where it is on the car: u from -1 (tail) to 1 (nose), h from 0 (ground) to 1 (roof), side from 0 (middle) to 1
    const shell = me.shell(), lo = frame.worldToLocal(shell.min.clone()), hi = frame.worldToLocal(shell.max.clone()), q = frame.worldToLocal(point.clone());
    const zMin = Math.min(lo.z, hi.z), zMax = Math.max(lo.z, hi.z), xHalf = Math.abs(hi.x - lo.x) / 2 || 1, top = shell.max.y || 1;
    const u = ((q.z - zMin) / (zMax - zMin || 1)) * 2 - 1, h = point.y / top, side = Math.abs(q.x - (lo.x + hi.x) / 2) / xHalf;
    for (const [role, part] of Object.entries(ROLE_PART)) {
      const r = R[role]; if (!r || !(r.mats.includes(material) || r.meshes.includes(object))) continue;
      // the "front glass" of a model is the windscreen and the front door glass together; low down it is a lamp lens
      if (part === 'windscreen') { if (h < 0.5) break; return side > 0.8 ? 'frontWindows' : 'windscreen'; }
      return part;
    }
    if (inside) return h > 0.62 ? 'dash' : 'seats';
    // see-through pieces that no role names: glass by where it is, and a clear lens at either end is a lamp
    if (material && material.transparent && material.opacity < 0.95) {
      if (h >= 0.5) return side > 0.8 ? (u > -0.05 ? 'frontWindows' : 'windows') : u > 0 ? 'windscreen' : 'windows';
      if (u > 0.6) return 'headlights'; if (u < -0.6) return 'taillights';
    }
    if (side > 0.93 && h > 0.5 && h < 0.75 && u > 0.1 && u < 0.5) return 'mirrors';
    if (h > 0.86) return 'roof';
    if (u > 0.8 && h < 0.5) return 'frontBumper';
    if (u > 0.36 && h >= 0.45 && side < 0.8) return 'bonnet';
    if (u < -0.8 && h < 0.42) return 'rearBumper';
    if (u < -0.72 && side < 0.85) return 'tailgate';
    if (h < 0.2 && Math.abs(u) < 0.55) return 'sills';
    return 'doors';
  }

  // ---------- 8. what the page needs to know ----------
  // the lowest point of the wheels on show, in millimetres above the floor: it must not move when the body does
  const wheelLow = () => { root.updateMatrixWorld(true); const box = new THREE.Box3(); sites.forEach(s => [s.parent, ...s.own.map(w => w.o)].forEach(top => top.traverseVisible(o => { if (o.isMesh) box.expandByObject(o); }))); return box.isEmpty() ? null : Math.round(box.min.y * 1000); };
  const mods = M.mods, OUT = mods.outside, IN = mods.inside || [], cams = M.cameras || {};
  frame.updateMatrix();
  const local = p => new THREE.Vector3(...p).applyMatrix4(frame.matrix).toArray();     // car space to the model's own space
  const me = {
    group: root, manifest: M, apply, base, tick() {}, arches, focus, partOf,
    // the car's outer box in the room: its painted panels and its wheels (not stray pieces a model may carry inside)
    shell() { root.updateMatrixWorld(true); const box = R.paint ? boxOfRole(R.paint) : new THREE.Box3(); sites.forEach(s => box.union(boxOfSite(s))); return box.isEmpty() ? box.setFromObject(root) : box; },
    // set by the engine: called whenever the car's outline may have changed (a part shown, the body moved), for the shadow under it
    onShape: null,
    // the wheel designs this car can wear (the one it came with first), which is on, and how to change it. Call apply() afterwards
    wheels: sites.length === 4 ? [{ id: fitted, label: fittedLabel, note: 'As fitted' }, ...WHEEL_DESIGNS.map(({ id, label, note }) => ({ id, label, note }))] : [],
    get wheel() { return wheelNow; }, setWheel,
    // which way the nose points in the room, and where the front left wheel is: for the snapshot camera
    nose() { root.updateMatrixWorld(true); return new THREE.Vector3(0, 0, 1).transformDirection(frame.matrixWorld); },
    wheelBox() { root.updateMatrixWorld(true); return hubs[0] ? new THREE.Box3().setFromObject(hubs[0]) : wheelLocal ? wheelLocal.clone().applyMatrix4(root.matrixWorld) : new THREE.Box3().setFromObject(root); },
    // what is on show, in plain values, for tests
    state() { const hex = list => list[0] ? '#' + list[0].color.getHexString() : null, g = mats('glassRear')[0]; return { paint: hex(paint), rims: hex(mats('rims')), finish: paint[0] ? { metalness: paint[0].metalness, roughness: paint[0].roughness, clearcoat: paint[0].clearcoat } : null, lacquerRoughness: paint[0] ? paint[0].clearcoatRoughness : null, flake: wipeBody.flakeNow, rimsLacquer: mats('rims')[0] ? mats('rims')[0].clearcoat || 0 : null, rimsFinish: mats('rims')[0] ? { metalness: mats('rims')[0].metalness, roughness: mats('rims')[0].roughness } : null, sinkMm: Math.round(rideTo * 1000), wheel: wheelNow, wheelLowMm: wheelLow(), tinted: !!g && g.opacity !== g.userData.factory.opacity, pick: { ...pick } }; },
    lights(yes) { lit = yes; apply(); },
    cats: OUT, all: [...OUT, ...IN], hide: [...(mods.hide || []), ...boltless(M)], names: mods.labels || {},
  };
  if (cams.driver && cams.backSeat && IN.length) {
    me.seats = { front: [local(cams.driver.eye), local(cams.driver.look)], back: [local(cams.backSeat.eye), local(cams.backSeat.look)] };
    me.sit = yes => { inside = yes; me.cats = yes ? IN : OUT; apply(); };
  }
  return me;
}
