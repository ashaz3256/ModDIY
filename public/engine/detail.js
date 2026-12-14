import * as THREE from 'three';

// Levels of detail without a second model: which parts of a car can be left out of a picture nobody looks at closely
// (the floor's reflection, the shadow map) or of the main picture when they are too small on screen to see.
// Everything is measured against the car's own size, so it works whatever units the model came in.

// The meshes of `root` that are showing, with where they are and how big: [{ mesh, centre, radius, box }] in the room's coordinates.
// Call again when the car has changed shape.
export function measureParts(root) {
  root.updateWorldMatrix(true, true);
  const parts = [];
  const shown = o => { for (let p = o; p && p !== root.parent; p = p.parent) if (!p.visible) return false; return true; };
  root.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || !shown(o)) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const box = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld), s = box.getBoundingSphere(new THREE.Sphere());
    parts.push({ mesh: o, centre: s.center, radius: s.radius, box });
  });
  return parts;
}
export const hullOf = parts => parts.reduce((b, p) => b.union(p.box), new THREE.Box3());

// Parts that sit wholly inside the cabin: seats, dashboard, steering wheel. To count, a part must stay `skin` in from
// the car's outer box at the sides, ends and top (as a share of each side), and start above `floor` of the car's height,
// so sills, exhausts, brakes and the underside, which a low camera and the floor's reflection do see, never count
// hull: the car's outer box (car.shell()); without one, the box round all the parts
export function insideParts(parts, hull = hullOf(parts), skin = 0.07, floor = 0.3) {
  const size = hull.getSize(new THREE.Vector3()), inner = hull.clone();
  inner.min.addScaledVector(size, skin); inner.max.addScaledVector(size, -skin);
  inner.min.y = hull.min.y + size.y * floor;
  return parts.filter(p => inner.containsBox(p.box));
}
// Parts smaller than `share` of the car's length
export function smallParts(parts, share, hull = hullOf(parts)) {
  const size = hull.getSize(new THREE.Vector3()), limit = Math.max(size.x, size.y, size.z) * share / 2;
  return parts.filter(p => p.radius < limit);
}
// Parts that would be under `minPx` pixels across from where the camera is. heightPx: the picture's height in pixels
export function tinyParts(parts, camera, heightPx, minPx) {
  const perMetre = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)), eye = camera.getWorldPosition(new THREE.Vector3());
  return parts.filter(p => { const d = eye.distanceTo(p.centre) - p.radius; return d > 0 && 2 * p.radius * perMetre / d < minPx; });
}
// Draw something with some meshes left out, and put them back. Only meshes that were showing are touched
export function without(meshes, draw) {
  const hidden = []; for (const m of meshes) if (m.visible) { m.visible = false; hidden.push(m); }
  try { return draw(); } finally { for (const m of hidden) m.visible = true; }
}
