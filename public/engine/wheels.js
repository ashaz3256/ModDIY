import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// swap in a different wheel design: one wheel file, fitted to each hub at the size of the wheel it replaces
// hubs: the names of the four hub nodes, from the manifest
export function fitWheels(root, wheel, hubs) {
  root.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(wheel).getSize(new THREE.Vector3());
  hubs.forEach(name => {
    const hub = root.getObjectByName(name); if (!hub) return;
    const box = new THREE.Box3().setFromObject(hub), c = box.getCenter(new THREE.Vector3()), old = box.getSize(new THREE.Vector3());
    const w = wheel.clone(true), k = old.y / size.y;
    const world = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.x < 0 ? Math.PI : 0), new THREE.Vector3(k, k, k));
    hub.clear(); hub.add(w);
    w.matrix.copy(hub.matrixWorld).invert().multiply(world); w.matrix.decompose(w.position, w.quaternion, w.scale);
  });
}

// ---------- wheels drawn by code, for the shared catalogue (wheel-designs.js) ----------
// A wheel is made lying on its axle: the axle is the x axis and +x is the face you see from outside the car.
// R: radius to the tread. W: width of the tyre. Both in whatever units the car model uses.
const turned = (points, steps = 48) => new THREE.LatheGeometry(points.map(([r, a]) => new THREE.Vector2(r, a)), steps).rotateZ(-Math.PI / 2);   // spun round the axle
// One spoke in the wheel's face, from one point to another, wider at the first end, with softened edges so it catches the light.
// p: [up, forward] in the plane of the wheel. x: how far out along the axle its back face sits
function spoke(x, thick, wide0, wide1, p0, p1) {
  const dy = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dy, dz), edge = Math.min(thick, wide1) * 0.3;
  const outline = new THREE.Shape([new THREE.Vector2(-wide0 / 2, 0), new THREE.Vector2(wide0 / 2, 0), new THREE.Vector2(wide1 / 2, len), new THREE.Vector2(-wide1 / 2, len)]);
  const g = new THREE.ExtrudeGeometry(outline, { depth: thick - edge, bevelEnabled: true, bevelThickness: edge, bevelSize: edge, bevelSegments: 2, curveSegments: 1 });
  // drawn flat with its length up and its thickness towards the viewer: stand the thickness along the axle, then lean it to its angle
  return g.rotateY(Math.PI / 2).rotateX(Math.atan2(dz, dy)).translate(x, p0[0], p0[1]);
}
export function tyreGeometry(R, W) {
  const rim = R * 0.7;
  // one side of the tyre from the rim out to the tread: a sidewall that bulges a little, then a rounded shoulder.
  // A square shoulder is the first thing to cut into an arch when the car is lowered
  const half = [[rim, 0.47], [R * 0.82, 0.5], [R * 0.9, 0.49], [R * 0.95, 0.46], [R * 0.98, 0.41], [R * 0.995, 0.35], [R, 0.28]];
  return turned([...half.map(([r, k]) => [r, -W * k]), ...half.reverse().map(([r, k]) => [r, W * k])]);
}
export function rimGeometry(design, R, W) {
  const rim = R * 0.7, face = W * 0.34, thick = W * 0.1, hub = R * 0.17, at = a => [Math.cos(a), Math.sin(a)], reach = rim * 0.97;
  const parts = [
    // the barrel the tyre sits on, with a lip at each edge, and the hub with its cap
    turned([[rim * 1.03, -W / 2], [rim, -W * 0.46], [rim * 0.9, -W * 0.3], [rim * 0.88, W * 0.2], [rim, W * 0.46], [rim * 1.03, W / 2]]),
    new THREE.CylinderGeometry(hub, hub * 1.15, thick * 1.8, 32).rotateZ(-Math.PI / 2).translate(face, 0, 0),
    new THREE.CylinderGeometry(hub * 0.45, hub * 0.5, thick, 24).rotateZ(-Math.PI / 2).translate(face + thick, 0, 0),
  ];
  const wide = R * design.wide, n = design.spokes;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, [cy, cz] = at(a), from = r => [cy * r, cz * r];
    if (design.style === 'single') parts.push(spoke(face, thick, wide * 1.25, wide * 0.8, from(hub * 0.7), from(reach)));
    // pairs that start together at the hub and open out to the rim
    if (design.style === 'twin') for (const side of [-1, 1]) { const [by, bz] = at(a + side * 0.17); parts.push(spoke(face, thick, wide, wide * 0.8, [cy * hub * 0.8 - side * cz * wide * 0.7, cz * hub * 0.8 + side * cy * wide * 0.7], [by * reach, bz * reach])); }
    // two layers leaning opposite ways, so they cross
    if (design.style === 'cross') for (const side of [-1, 1]) { const [by, bz] = at(a + side * Math.PI / n * 1.6); parts.push(spoke(face - (side > 0 ? 0 : thick * 0.45), thick * 0.75, wide, wide * 0.85, from(hub * 0.9), [by * reach, bz * reach])); }
  }
  // the pieces are built with different extras (the turned ones carry no flat-shading info): keep what they all share
  const plain = parts.map(g => { const p = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(p.attributes)) if (!['position', 'normal', 'uv'].includes(k)) p.deleteAttribute(k); return p; });
  return mergeGeometries(plain, false);
}
// One wheel: a group holding the rim and the tyre. The two materials are shared by all four wheels of a car
export function makeWheel(design, R, W, rimMat, tyreMat) {
  const g = new THREE.Group(); g.name = 'wheel:' + design.id;
  const rim = new THREE.Mesh(rimGeometry(design, R, W), rimMat), tyre = new THREE.Mesh(tyreGeometry(R, W), tyreMat);
  for (const m of [rim, tyre]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
  return g;
}
