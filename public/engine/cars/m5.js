import * as THREE from 'three';
import { CATS } from '../mods.js';
import { pick, custom } from '../state.js';
import { run } from '../anim.js';
import { PM, wipeKit, lampKit } from '../parts.js';

// ---------- a textured model that keeps its own look (the M5): mods recolour its parts or switch its own carbon parts on ----------
export function simpleCar(root) {
  const stray = []; root.traverse(o => { if (/gauge_emissive/.test(o.name)) stray.push(o); }); stray.forEach(o => o.removeFromParent());   // a part far from the car that throws its size off
  root.updateMatrixWorld(true);
  const meshes = []; root.traverse(o => { if (o.isMesh) meshes.push(o); });
  const by = re => meshes.filter(o => re.test(o.name) || re.test(o.parent.name));   // the loader renames a mesh that shares its parent's name
  const v = new THREE.Vector3(), W = (o, i) => v.fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld);
  // cut one mesh into parts by a test on each triangle, so each part can take its own finish or be hidden
  const split = (o, mats, pickPart) => {
    const idx = o.geometry.index, parts = mats.map(() => []), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); A.copy(W(o, a)); B.copy(W(o, b)); C.copy(W(o, c)); parts[pickPart(A, B, C)].push(a, b, c); }
    o.geometry = o.geometry.clone(); o.geometry.setIndex(parts.flat()); o.geometry.clearGroups(); let at = 0; parts.forEach((q, k) => { o.geometry.addGroup(at, q.length, k); at += q.length; });
    o.material = mats;
  };
  const own = list => list.map(o => (o.material = o.material.clone()));
  const paint = own(by(/_Carpaint_0$/)), rims = own(by(/M_Rim_Main_Max_0$|rimsiulver|_137_Rim_Blurred_0$/)), calipers = own(by(/Brake_Caliper/));
  const leather = own(by(/INT_LEATHER|INT_TOPLEATHER|_int_seat_0$/)), stitch = own(by(/_stiches_0$/)), dash = own(by(/int_ao2_pianoblack|INT_CARBON_3/));
  const white = own(by(/_384_/)), red = own(by(/rearligh3|reartail|_redg_0|rearred/));
  // roof: carbon as built. It starts in body colour so the black roof mod has something to change
  const roofMesh = by(/_EXT_CARBON_0$/)[0]; let carbon = null;
  const roofPaint = paint[0] ? paint[0].clone() : PM(0); roofPaint.map = null;
  if (roofMesh) { carbon = roofMesh.material; split(roofMesh, [carbon, roofPaint], (A, B, C) => Math.min(A.y, B.y, C.y) > 1.3 && Math.max(Math.abs(A.z), Math.abs(B.z), Math.abs(C.z)) < 0.85 ? 1 : 0); }
  // rear glass: cut from the one glass mesh so the tint leaves the front alone
  const glassMesh = by(/EXt_GLASS/)[0]; let rearGlass = null;
  if (glassMesh) { rearGlass = glassMesh.material.clone(); split(glassMesh, [glassMesh.material, rearGlass], (A, B, C) => Math.max(A.x, B.x, C.x) < -0.25 && Math.min(A.y, B.y, C.y) > 0.9 ? 1 : 0); }
  // the car's own carbon kit is one mesh: front lip, side skirts and rear diffuser become three switchable parts
  const kitMesh = by(/_126_/)[0]; let kit = [];
  if (kitMesh) { kit = [0, 1, 2].map(() => kitMesh.material.clone()); split(kitMesh, kit, (A, B, C) => { const x = (A.x + B.x + C.x) / 3; return x > 1.55 ? 0 : x < -1.6 ? 2 : 1; }); }
  const lipSpoiler = by(/_125_diffuser/);
  const all = [...paint, ...rims, ...calipers, ...leather, ...stitch, ...dash, ...(rearGlass ? [rearGlass] : [])];
  all.forEach(m => { m.userData.was = { color: m.color.clone(), metalness: m.metalness, roughness: m.roughness, opacity: m.opacity, map: m.map }; });
  [...white, ...red].forEach(m => { m.userData.was = { e: m.emissive.clone(), i: m.emissiveIntensity, em: m.emissiveMap }; });
  // the four wheels are one mesh per finish: cut each into four, hung on a pivot at its wheel's centre, so the wheels can turn
  const pivots = [], tyre = by(/EXT_Tyre/)[0];
  if (tyre) {
    const tb = new THREE.Box3().setFromObject(tyre), midX = (tb.min.x + tb.max.x) / 2, quad = p => (p.x > midX ? 0 : 1) + (p.z > 0 ? 0 : 2);
    const boxes = [0, 1, 2, 3].map(() => new THREE.Box3()); for (let i = 0; i < tyre.geometry.attributes.position.count; i++) { const p = W(tyre, i); boxes[quad(p)].expandByPoint(p); }
    const centres = boxes.map(b => b.getCenter(new THREE.Vector3()));
    by(/EXT_Tyre|M_Rim|_137_Rim_Blurred|rimsiulver/).forEach(o => {
      const idx = o.geometry.index, parts = [[], [], [], []], inv = o.parent.matrixWorld.clone().invert();
      for (let i = 0; i < idx.count; i += 3) parts[quad(W(o, idx.getX(i)))].push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
      parts.forEach((ids, q) => {
        if (!ids.length) return;
        const g = new THREE.BufferGeometry(); for (const n in o.geometry.attributes) g.setAttribute(n, o.geometry.attributes[n]); g.setIndex(ids);
        const piv = new THREE.Group(), c = centres[q].clone().applyMatrix4(inv); piv.position.copy(c); o.parent.add(piv);
        const m = new THREE.Mesh(g, o.material); m.position.copy(o.position).sub(c); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); piv.add(m);
        piv.userData.axis = new THREE.Vector3(0, 0, 1).transformDirection(inv); pivots.push(piv);
      });
      o.visible = false;
    });
  }
  const wipe = wipeKit([...paint, roofPaint]), shown = new THREE.Color(0x050506);
  let first = true, wrapWas = '', rimWas = '', ride = 0, rideTo = 0, rideId = 0;
  // the four wheels are one piece per finish, so the body drops by moving every other piece down
  const wheel = /EXT_Tyre|M_Rim|_137_Rim_Blurred|rimsiulver|Brake_|logo_bmw_m_001|metal_003/, body = [];
  meshes.forEach(o => { if (!wheel.test(o.name)) { body.push(o); o.userData.p0 = o.position.clone(); o.userData.down = new THREE.Vector3(0, -1, 0).transformDirection(o.parent.matrixWorld.clone().invert()); o.userData.k = 1 / o.parent.getWorldScale(new THREE.Vector3()).y; } });
  // lamps and cabin lights sit in a frame turned so its front is +z, like the shared kit expects (this car's nose points along +x)
  const frame = new THREE.Group(); frame.rotation.y = Math.PI / 2; root.add(frame); const extras = new THREE.Group(); frame.add(extras);
  const { beams, glows, cabin, glowIn } = lampKit(extras, 0.62, 0.7, 2.2, [0, 1.25, 0], [[-0.4, 0.4, 0.6], [0.4, 0.4, 0.6], [-0.7, 0.6, 0], [0.7, 0.6, 0], [0, 0.4, -0.8]]);
  let lit = false, inside = false;
  const sw = id => { if (pick[id] === 'custom') return custom[id]; const o = CATS.find(c => c.id === id).opts.find(o => o[0] === pick[id]); return o && o[3]; };
  // a chosen colour replaces the part's texture; stock puts the texture and finish back
  const set = (list, col, o = {}) => list.forEach(m => { const w = m.userData.was, map = col ? null : w.map; if (m.map !== map) { m.map = map; m.needsUpdate = true; } if (col) m.color.set(col); else m.color.copy(w.color); m.metalness = col && o.metalness !== undefined ? o.metalness : w.metalness; m.roughness = col && o.roughness !== undefined ? o.roughness : w.roughness; });
  const glow = (list, on, col, k) => list.forEach(m => { const w = m.userData.was; if (on) { m.emissive.set(col); m.emissiveMap = m.map || w.em; m.emissiveIntensity = k; } else { m.emissive.copy(w.e); m.emissiveMap = w.em; m.emissiveIntensity = w.i; } m.needsUpdate = true; });
  function apply() {
    const satin = pick.wrap === 'wrap_satin_black' || pick.wrap === 'wrap_nardo_grey';
    set(paint, sw('wrap'), { metalness: 0.2, roughness: satin ? 0.5 : 0.15 }); paint.forEach(m => { if ('clearcoat' in m) m.clearcoat = satin ? 0 : 1; });
    if (sw('wrap')) { roofPaint.color.copy(paint[0].color); roofPaint.metalness = paint[0].metalness; roofPaint.roughness = paint[0].roughness; } else { roofPaint.color.set(0x030304); roofPaint.metalness = 0.6; roofPaint.roughness = 0.12; }
    if (roofMesh) roofMesh.material[1] = pick.roof ? carbon : roofPaint;
    set(rims, sw('wheels'), { metalness: 0.5, roughness: 0.3 }); set(calipers, sw('calipers'), { metalness: 0.2, roughness: 0.4 });
    set(leather, sw('seats'), { metalness: 0, roughness: 0.55 }); set(stitch, sw('stitch'), { metalness: 0, roughness: 0.8 });
    set(dash, sw('dash'), pick.dash === 'dash_silver' ? { metalness: 0.9, roughness: 0.4 } : { metalness: 0, roughness: 0.12 });
    if (rearGlass) { const t = pick.tint === 'tint_rear', w = rearGlass.userData.was; rearGlass.opacity = t ? 0.94 : w.opacity; rearGlass.transparent = true; if (t) rearGlass.color.set(0x030405); else rearGlass.color.copy(w.color); }
    if (kit.length) { kit[0].visible = !!pick.splitter; kit[1].visible = !!pick.skirts; }
    lipSpoiler.forEach(o => { o.visible = !!pick.spoiler; });
    glow(white, lit || pick.lights === 'led_headlights', 0xffffff, 3); glow(red, lit, 0xff2a1a, 2.5);
    glows.forEach(g => { g.visible = lit; }); beams.forEach(l => { l.intensity = lit ? 90 : 0; });
    const amb = sw('ambient'); glowIn.forEach(l => { l.color.set(amb || '#000000'); l.intensity = amb ? 0.9 : 0; }); cabin.intensity = inside ? (amb ? 0.5 : 1.6) : 0;
    const want = pick.stance === 'lowered' ? 1 : 0, wrapNow = sw('wrap') || '', rimNow = sw('wheels') || '';
    if (first) { ride = rideTo = want; pose(); }
    else {
      if (wrapNow !== wrapWas) wipe(shown);
      if (rimNow !== rimWas) run(600, e => pivots.forEach(q => q.quaternion.setFromAxisAngle(q.userData.axis, -e * Math.PI * 2)));
      if (want !== rideTo) { const a = ride, id = ++rideId; rideTo = want; run(600, e => { if (id !== rideId) return; ride = a + (want - a) * e; pose(); }); } else pose();
    }
    if (wrapNow) shown.set(wrapNow); else shown.set(0x050506);
    first = false; wrapWas = wrapNow; rimWas = rimNow;
  }
  const pose = () => { extras.position.y = -0.04 * ride; body.forEach(o => { o.position.copy(o.userData.p0).addScaledVector(o.userData.down, 0.04 * ride * o.userData.k); }); };
  const OUT = ['wrap', 'wheels', 'calipers', 'roof', 'spoiler', 'splitter', 'skirts', 'tint', 'lights', 'stance'], IN = ['seats', 'stitch', 'ambient', 'dash'];
  const me = { group: root, apply, lights(on) { lit = on; apply(); }, sit(on) { inside = on; me.cats = on ? IN : OUT; apply(); }, tick() {}, cats: OUT, all: [...OUT, ...IN],
    seats: { front: [[-0.22, 1.13, -0.36], [1.0, 0.92, -0.3]], back: [[-0.95, 1.08, 0], [1.0, 0.85, 0]] }, hide: ['front_splitter'],
    names: { spoiler: ['Boot spoiler', 'Carbon lip'], roof_black: ['Carbon roof', 'Gloss carbon'], front_lip: ['Front lip', 'Gloss carbon'], side_blades: ['Side skirts', 'Gloss carbon'] } };
  return me;
}
