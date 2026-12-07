import * as THREE from 'three';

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
