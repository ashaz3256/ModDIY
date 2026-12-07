// One car, built from its model file and its manifest (docs/ENGINE_MANIFEST.md). Nothing in here knows a particular car:
// the manifest names the parts, and every mod works on those parts by role.
import * as THREE from 'three';
import { swatch, flags } from './mods.js';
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

export function createCar(root, M) {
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
  const carPoint = (o, i) => axes.toCar(v.fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld), K);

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
        if (M.look === 'own' && !claimed.has(o)) { if (!clones.has(o.material)) clones.set(o.material, o.material.clone()); o.material = clones.get(o.material); claimed.set(o, role); }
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
      const m = def.palette ? palette[def.palette] : def.like ? R[def.like].mats[0].clone() : original.clone();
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
  Object.values(R).forEach(role => role.mats.forEach(m => { m.userData.factory = m.userData.was = { color: m.color.clone(), metalness: m.metalness, roughness: m.roughness, opacity: m.opacity, map: m.map, emissive: m.emissive ? m.emissive.clone() : null, emissiveIntensity: m.emissiveIntensity, emissiveMap: m.emissiveMap }; }));
  const glow = (M.lights && M.lights.glow) || [];
  glow.forEach(g => { if (g.init) mats(g.role).forEach(m => setProps(m, g.init)); });

  // ---------- 4. wheels: four hubs, or one mesh for all four that is cut into four so each can turn ----------
  const W = M.wheels || {}, hubs = [], pivots = [];
  let tyreBox = null;
  let tyreQuads = null;                               // with one tyre piece for all four wheels: the box of each wheel's share
  let wheelLocal = null;                              // the front left wheel's box in the model's own space, for the wheel photo
  if (W.layout === 'hubs') ['FL', 'FR', 'RL', 'RR'].forEach(k => { const h = root.getObjectByName(W.hubs[k]); if (h) { h.userData.r0 = h.rotation.x; hubs.push(h); } else warn('no wheel hub "' + W.hubs[k] + '"'); });
  if (W.layout === 'merged') {
    const tyre = (find(W.merged.tyres)[0] || {}).o;
    if (!tyre) warn('wheels.merged.tyres matches nothing');
    else {
      const P = (o, i) => new THREE.Vector3().fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld);
      tyreBox = new THREE.Box3().setFromObject(tyre);
      const mid = tyreBox.getCenter(new THREE.Vector3()).dot(forward), quad = p => (p.dot(left) > 0 ? 0 : 1) + (p.dot(forward) > mid ? 0 : 2);
      const boxes = [0, 1, 2, 3].map(() => new THREE.Box3()); for (let i = 0; i < tyre.geometry.attributes.position.count; i++) { const p = P(tyre, i); boxes[quad(p)].expandByPoint(p); }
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
  if (W.layout === 'hubs' && hubs.length === 4) hubs.forEach((h, k) => site(h, new THREE.Box3().setFromObject(h), k % 2 === 0, [...h.children]));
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
    }
    sites.forEach(s => s.own.forEach(({ o, shown }) => { o.visible = shown && !design; }));
    drawn.forEach((four, key) => four.forEach(g => { g.visible = !!design && key === design.id; }));
    return wheelNow;
  }

  // ---------- 5. ride height: everything except the wheels moves down, so the wheels stay on the ground ----------
  const fixed = ((M.ride && M.ride.fixed) || []).map(matcher), isFixed = info => fixed.some(t => t(info));
  const drop = Math.abs((M.ride && M.ride.loweredMm) || 0) / 1000, body = [];
  infos.forEach(info => {
    if (isFixed(info)) return;
    const o = info.o; body.push(o); o.userData.p0 = o.position.clone();
    // one metre straight down, in this mesh's own parent's units
    o.userData.down = new THREE.Vector3(0, -1 / K, 0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(o.parent.matrixWorld.clone().invert()));
  });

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
  const on = (m, yes) => { if (m) m.visible = yes; };
  const paint = mats('paint'), roof = mats('roof');
  const wipeBody = wipeKit(paint), wipeRoof = wipeKit(roof);
  // the colour a part shows, for the wipe to start from. A textured part has no single colour, so the manifest may name one
  const seen = list => list[0] ? (list[0].map && T.wipeFrom ? new THREE.Color(T.wipeFrom) : list[0].color.clone()) : new THREE.Color();
  // ride and rideTo: metres the body sits below standard, now and where it is heading
  let lit = false, inside = false, first = true, rimWas = '', ride = 0, rideTo = 0, rideId = 0;
  const pose = () => { extras.position.y = -ride; body.forEach(o => { o.position.copy(o.userData.p0).addScaledVector(o.userData.down, ride); }); };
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
    set(paint, wrap, wrapFinish || { metalness: T.wrap.metalness, roughness: satin ? T.wrap.satinRoughness : T.wrap.roughness });
    paint.forEach(m => { m.clearcoat = wrapFinish ? wrapFinish.clearcoat : satin ? 0 : !wrap && B.finish ? B.finish.clearcoat : 1; });
    if (R.roof) {
      const original = T.roof.black === 'original';
      R.roof.cuts.forEach(c => { if (c.slot > 0) c.o.material[c.slot] = pick.roof && original ? c.original : c.mat; });
      if (pick.roof && !original) roof.forEach(m => setProps(m, T.roof.black));
      else if (!pick.roof) roof.forEach(m => {
        if (!wrap && T.roof.unwrapped) return setProps(m, T.roof.unwrapped);
        const p = paint[0]; if (!p) return;
        m.color.copy(p.color); m.metalness = p.metalness; m.roughness = p.roughness; if (T.roof.followClearcoat) m.clearcoat = p.clearcoat;
      });
    }
    set(mats('rims'), sw('wheels'), chosen('wheels') || T.rims); set(mats('calipers'), sw('calipers'), T.calipers);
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
    show(own('spoiler'), !!pick.spoiler);
    show(own('splitter'), !!pick.splitter); show(own('skirts'), !!pick.skirts);
    const cut = [opt('splitter').blade, opt('skirts').blade]; Object.entries(blades).forEach(([name, m]) => on(m, cut.includes(name)));
    show(own('diffuser'), !!pick.rear);
    // transitions: paint wipes from nose to tail, wheels turn once, the body eases down
    const want = pick.stance ? Math.max(drop, B.sink) : B.sink, rimNow = sw('wheels') || '';
    if (first) { ride = rideTo = want; pose(); }
    else {
      if (!seen(paint).equals(oldPaint)) wipeBody(oldPaint); if (!seen(roof).equals(oldRoof)) wipeRoof(oldRoof);
      if (rimNow !== rimWas) run(600, e => { const turn = e < 1 ? e * Math.PI * 2 : 0; hubs.forEach(h => { h.rotation.x = h.userData.r0 + turn; }); pivots.forEach(q => q.quaternion.setFromAxisAngle(q.userData.axis, turn)); });   // one full turn ends exactly where it began
      if (want !== rideTo) { const a = ride, id = ++rideId; rideTo = want; run(600, e => { if (id !== rideId) return; ride = a + (want - a) * e; pose(); }); } else pose();
    }
    first = false; rimWas = rimNow;
  }

  // ---------- 8. what the page needs to know ----------
  // the lowest point of the wheels on show, in millimetres above the floor: it must not move when the body does
  const wheelLow = () => { root.updateMatrixWorld(true); const box = new THREE.Box3(); sites.forEach(s => [s.parent, ...s.own.map(w => w.o)].forEach(top => top.traverseVisible(o => { if (o.isMesh) box.expandByObject(o); }))); return box.isEmpty() ? null : Math.round(box.min.y * 1000); };
  const mods = M.mods, OUT = mods.outside, IN = mods.inside || [], cams = M.cameras || {};
  frame.updateMatrix();
  const local = p => new THREE.Vector3(...p).applyMatrix4(frame.matrix).toArray();     // car space to the model's own space
  const me = {
    group: root, manifest: M, apply, base, tick() {},
    // the wheel designs this car can wear (the one it came with first), which is on, and how to change it. Call apply() afterwards
    wheels: sites.length === 4 ? [{ id: fitted, label: fittedLabel, note: 'As fitted' }, ...WHEEL_DESIGNS.map(({ id, label, note }) => ({ id, label, note }))] : [],
    get wheel() { return wheelNow; }, setWheel,
    // which way the nose points in the room, and where the front left wheel is: for the snapshot camera
    nose() { root.updateMatrixWorld(true); return new THREE.Vector3(0, 0, 1).transformDirection(frame.matrixWorld); },
    wheelBox() { root.updateMatrixWorld(true); return hubs[0] ? new THREE.Box3().setFromObject(hubs[0]) : wheelLocal ? wheelLocal.clone().applyMatrix4(root.matrixWorld) : new THREE.Box3().setFromObject(root); },
    // what is on show, in plain values, for tests
    state() { const hex = list => list[0] ? '#' + list[0].color.getHexString() : null, g = mats('glassRear')[0]; return { paint: hex(paint), rims: hex(mats('rims')), finish: paint[0] ? { metalness: paint[0].metalness, roughness: paint[0].roughness, clearcoat: paint[0].clearcoat } : null, rimsFinish: mats('rims')[0] ? { metalness: mats('rims')[0].metalness, roughness: mats('rims')[0].roughness } : null, sinkMm: Math.round(rideTo * 1000), wheel: wheelNow, wheelLowMm: wheelLow(), tinted: !!g && g.opacity !== g.userData.factory.opacity, pick: { ...pick } }; },
    lights(yes) { lit = yes; apply(); },
    cats: OUT, all: [...OUT, ...IN], hide: mods.hide || [], names: mods.labels || {},
  };
  if (cams.driver && cams.backSeat && IN.length) {
    me.seats = { front: [local(cams.driver.eye), local(cams.driver.look)], back: [local(cams.backSeat.eye), local(cams.backSeat.look)] };
    me.sit = yes => { inside = yes; me.cats = yes ? IN : OUT; apply(); };
  }
  return me;
}
