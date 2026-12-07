import * as THREE from 'three';
import { CATS } from '../mods.js';
import { pick, custom } from '../state.js';
import { run } from '../anim.js';
import { PM, wipeKit, cutBlades, lampKit } from '../parts.js';

// ---------- the 1 Series (F20): a 1/100-size file with named materials and the four wheels in one piece ----------
export function f20Car(root) {
  root.updateMatrixWorld(true);
  const K = 100, toM = new THREE.Matrix4().makeScale(K, K, K);            // the file is 1/100 size: work in metres
  const mats = {}, meshes = []; root.traverse(o => { if (o.isMesh) { meshes.push(o); mats[o.material.name] = o.material; if (o.material.transmission) o.material.transmission = 0; } });
  const find = re => Object.keys(mats).filter(n => re.test(n)).map(n => mats[n]);
  const paint = find(/^iBody1$/), rims = find(/^iRim/), calipers = find(/^iCalipers/), chrome = find(/^iChrome/);
  const white = find(/^iWhite_Glow/), red = find(/^iRed_Glow/);
  const v = new THREE.Vector3(), W = (o, i) => v.fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld).multiplyScalar(K);
  // split one mesh in two by a test on each triangle, so the second part can take its own finish
  const split = (o, mat, test) => {
    const idx = o.geometry.index, a = [], b = [];
    for (let i = 0; i < idx.count; i += 3) (test(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)) ? b : a).push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
    o.geometry = o.geometry.clone(); o.geometry.setIndex([...a, ...b]); o.geometry.clearGroups(); o.geometry.addGroup(0, a.length, 0); o.geometry.addGroup(a.length, b.length, 1);
    o.material = [o.material, mat];
  };
  // roof: the top skin of the body
  const bodyMesh = meshes.find(o => o.material === paint[0]), roof = paint[0].clone();
  if (bodyMesh) {
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), nrm = new THREE.Vector3();
    split(bodyMesh, roof, (i, j, k) => { A.copy(W(bodyMesh, i)); B.copy(W(bodyMesh, j)); C.copy(W(bodyMesh, k)); if (Math.min(A.y, B.y, C.y) < 1.3 || Math.min(A.z, B.z, C.z) < -3.02) return false; return Math.abs(nrm.crossVectors(B.sub(A), C.sub(A)).normalize().y) > 0.55; });
  }
  // seats: the cabin is one mesh, but the seats are separate shells inside it
  const cabinMesh = meshes.find(o => /^iInterior/.test(o.material.name)), leather = cabinMesh ? cabinMesh.material.clone() : PM(0);
  if (cabinMesh) {
    cabinMesh.material.color.set(0x24262a); cabinMesh.material.metalness = 0; cabinMesh.material.roughness = 0.7; leather.copy(cabinMesh.material); leather.color.set(0x17181b); leather.roughness = 0.5;
    const pos = cabinMesh.geometry.attributes.position, n = pos.count, key = new Map(), id = new Int32Array(n), P = [];
    for (let i = 0; i < n; i++) { const q = W(cabinMesh, i).clone(); P.push(q); const k = Math.round(q.x * 500) + ',' + Math.round(q.y * 500) + ',' + Math.round(q.z * 500); if (!key.has(k)) key.set(k, key.size); id[i] = key.get(k); }
    const par = Int32Array.from({ length: key.size }, (_, i) => i), top = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const idx = cabinMesh.geometry.index; for (let i = 0; i < idx.count; i += 3) { const a = top(id[idx.getX(i)]); par[top(id[idx.getX(i + 1)])] = a; par[top(id[idx.getX(i + 2)])] = a; }
    const box = new Map(); for (let i = 0; i < n; i++) { const g = top(id[i]); if (!box.has(g)) box.set(g, { n: 0, b: new THREE.Box3() }); const e = box.get(g); e.n++; e.b.expandByPoint(P[i]); }
    const seatish = new Set([...box].filter(([, e]) => { const c = e.b.getCenter(new THREE.Vector3()); return e.n >= 100 && e.n < 2000 && c.z > -2.8 && c.z < -1.3 && e.b.max.y < 1.25; }).map(([g]) => g));
    split(cabinMesh, leather, i => seatish.has(top(id[i])));
  }
  // rear glass is its own piece; give it its own material so the tint leaves the front glass alone
  const rearGlass = meshes.filter(o => /Glass_Black/.test(o.parent.name)).map(o => (o.material = o.material.clone()));
  const all = [...paint, roof, leather, ...rims, ...calipers, ...chrome, ...rearGlass];
  all.forEach(m => { m.userData.was = { color: m.color.clone(), metalness: m.metalness, roughness: m.roughness, opacity: m.opacity }; });
  [...white, ...red].forEach(m => { m.emissive.copy(m.color); m.emissiveIntensity = 0; });
  // the four wheels are one piece, so the body drops by moving every other piece down
  const wheel = /_(Rim|Tyres|Break|Calipers)$/, body = [];
  meshes.forEach(o => { if (!wheel.test(o.parent.name)) { body.push(o); o.userData.p0 = o.position.clone(); o.userData.down = new THREE.Vector3(0, -1, 0).transformDirection(o.parent.matrixWorld.clone().invert()); o.userData.k = 1 / o.parent.getWorldScale(new THREE.Vector3()).y / K; } });
  // blades, lamps and cabin lights live in a metre-sized group
  const frame = new THREE.Group(); frame.scale.setScalar(1 / K); root.add(frame); const extras = new THREE.Group(); frame.add(extras);
  const tyre = meshes.find(o => /_Tyres$/.test(o.parent.name)); let parts = {};
  if (tyre && bodyMesh) {
    const tb = new THREE.Box3().setFromObject(tyre), r = (tb.max.y - tb.min.y) * K / 2, ground = tb.min.y * K, zF = tb.max.z * K - r, zR = tb.min.z * K + r, front = [], side = [];
    meshes.filter(o => !wheel.test(o.parent.name) && /^i(Body|Black)/.test((o.material[0] || o.material).name)).forEach(o => { const c = o.geometry.attributes.position.count; for (let i = 0; i < c; i++) { const p = W(o, i); if (p.y > ground + 0.3) continue; if (p.z > zF + 0.45) front.push(p.clone()); else if (p.z < zF - 0.5 && p.z > zR + 0.5) side.push(p.clone()); } });
    parts = cutBlades(front, side, zF, zR); Object.values(parts).forEach(m => extras.add(m));
  }
  const { beams, glows, cabin, glowIn } = lampKit(extras, 0.61, 0.66, 0.6, [0, 1.25, -1.7], [[-0.4, 0.4, -1.0], [0.4, 0.4, -1.0], [-0.7, 0.6, -1.6], [0.7, 0.6, -1.6], [0, 0.4, -2.3]]);
  let lit = false, inside = false, first = true, wrapWas = '', rimWas = '', ride = 0, rideTo = 0, rideId = 0;
  // cut the one-piece wheels into four, each on a pivot at its own centre, so they can turn
  const pivots = [];
  if (tyre) {
    const R = (o, i) => new THREE.Vector3().fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld);
    const tb = new THREE.Box3().setFromObject(tyre), midZ = (tb.min.z + tb.max.z) / 2, quad = p => (p.x > 0 ? 0 : 1) + (p.z > midZ ? 0 : 2);
    const boxes = [0, 1, 2, 3].map(() => new THREE.Box3()); for (let i = 0; i < tyre.geometry.attributes.position.count; i++) { const p = R(tyre, i); boxes[quad(p)].expandByPoint(p); }
    const centres = boxes.map(b => b.getCenter(new THREE.Vector3()));
    meshes.filter(o => /_(Rim|Tyres)$/.test(o.parent.name)).forEach(o => {
      const idx = o.geometry.index, cut = [[], [], [], []], inv = o.parent.matrixWorld.clone().invert();
      for (let i = 0; i < idx.count; i += 3) cut[quad(R(o, idx.getX(i)))].push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
      cut.forEach((ids, q) => {
        if (!ids.length) return;
        const g = new THREE.BufferGeometry(); for (const n in o.geometry.attributes) g.setAttribute(n, o.geometry.attributes[n]); g.setIndex(ids);
        const piv = new THREE.Group(), c = centres[q].clone().applyMatrix4(inv); piv.position.copy(c); o.parent.add(piv);
        const w = new THREE.Mesh(g, o.material); w.castShadow = true; w.position.copy(o.position).sub(c); w.quaternion.copy(o.quaternion); w.scale.copy(o.scale); piv.add(w);
        piv.userData.axis = new THREE.Vector3(1, 0, 0).transformDirection(inv); pivots.push(piv);
      });
      o.visible = false;
    });
  }
  const wipe = wipeKit([...paint, roof]), STOCK = paint[0] ? paint[0].color.getHex() : 0x888888, shown = new THREE.Color(STOCK);
  const pose = () => { extras.position.y = -0.045 * ride; body.forEach(o => { o.position.copy(o.userData.p0).addScaledVector(o.userData.down, 0.045 * ride * o.userData.k); }); };
  const sw = id => { if (pick[id] === 'custom') return custom[id]; const o = CATS.find(c => c.id === id).opts.find(o => o[0] === pick[id]); return o && o[3]; };
  const set = (list, col, o = {}) => list.forEach(m => { const w = m.userData.was; if (col) m.color.set(col); else m.color.copy(w.color); m.metalness = col && o.metalness !== undefined ? o.metalness : w.metalness; m.roughness = col && o.roughness !== undefined ? o.roughness : w.roughness; });
  function apply() {
    const satin = pick.wrap === 'wrap_satin_black' || pick.wrap === 'wrap_nardo_grey', wrap = { metalness: 0.2, roughness: satin ? 0.5 : 0.15 };
    set(paint, sw('wrap'), wrap); paint.forEach(m => { m.clearcoat = satin ? 0 : 1; });
    if (pick.roof) set([roof], '#0a0a0b', { metalness: 0.3, roughness: 0.2 }); else set([roof], sw('wrap'), wrap); roof.clearcoat = pick.roof || !satin ? 1 : 0;
    set(rims, sw('wheels'), { metalness: 0.5, roughness: 0.3 }); set(calipers, sw('calipers'), { metalness: 0.2 });
    set([leather], sw('seats'), { metalness: 0, roughness: 0.55 });
    set(chrome, pick.trim === 'chrome_delete' ? '#07080a' : null, { metalness: 0.3, roughness: 0.22 });
    rearGlass.forEach(m => { m.opacity = pick.tint === 'tint_rear' ? 0.93 : m.userData.was.opacity; });
    white.forEach(m => { m.emissiveIntensity = lit || pick.lights === 'led_headlights' ? 2.5 : 0; }); red.forEach(m => { m.emissiveIntensity = lit ? 2 : 0; });
    glows.forEach(g => { g.visible = lit; }); beams.forEach(l => { l.intensity = lit ? 90 : 0; });
    const amb = sw('ambient'); glowIn.forEach(l => { l.color.set(amb || '#000000'); l.intensity = amb ? 0.9 : 0; }); cabin.intensity = inside ? (amb ? 0.5 : 1.6) : 0;
    const on = (m, yes) => { if (m) m.visible = yes; };
    on(parts.lip, pick.splitter === 'front_lip'); on(parts.splitter, pick.splitter === 'front_splitter'); on(parts.skirts, pick.skirts === 'side_blades');
    const want = pick.stance === 'lowered' ? 1 : 0, wrapNow = sw('wrap') || '', rimNow = sw('wheels') || '';
    if (first) { ride = rideTo = want; pose(); }
    else {
      if (wrapNow !== wrapWas) wipe(shown);
      if (rimNow !== rimWas) run(600, e => pivots.forEach(q => q.quaternion.setFromAxisAngle(q.userData.axis, e * Math.PI * 2)));
      if (want !== rideTo) { const a = ride, id = ++rideId; rideTo = want; run(600, e => { if (id !== rideId) return; ride = a + (want - a) * e; pose(); }); } else pose();
    }
    shown.set(wrapNow || STOCK); first = false; wrapWas = wrapNow; rimWas = rimNow;
  }
  const OUT = ['wrap', 'wheels', 'calipers', 'roof', 'splitter', 'skirts', 'tint', 'trim', 'lights', 'stance'], IN = ['seats', 'ambient'];
  const m = v => v.map(q => q / K);
  const me = { group: root, apply, lights(on) { lit = on; apply(); }, sit(on) { inside = on; me.cats = on ? IN : OUT; apply(); }, tick() {}, cats: OUT, all: [...OUT, ...IN],
    seats: { front: [m([-0.36, 1.14, -1.72]), m([-0.3, 0.9, -0.5])], back: [m([0, 1.1, -2.45]), m([0, 0.85, -0.8])] } };
  return me;
}
