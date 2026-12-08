// Putting a model on the turntable: centred, sitting on the floor, about 4.2 m long, its length along the room's x axis.
import * as THREE from 'three';

export const LENGTH = 4.2;
// obj: the model. turns: extra quarter turns (a scan can arrive facing any way). Returns the size it ends up, in metres
export function placeOnPad(obj, turns = 0) {
  obj.position.set(0, 0, 0); obj.scale.setScalar(1); obj.rotation.set(0, 0, 0); obj.updateMatrixWorld(true);
  const s0 = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
  // lay the long side along the car's length, then apply any quarter turns the user asked for
  obj.rotation.y = (s0.z > s0.x ? Math.PI / 2 : 0) + turns * Math.PI / 2; obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3());
  const k = LENGTH / Math.max(size.x, size.z); obj.scale.setScalar(k); obj.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(obj), c = b2.getCenter(new THREE.Vector3());
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= b2.min.y;
  obj.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
}
