// Putting a model on the turntable: centred, sitting on the floor, about 4.2 m long, its length along the room's x axis.
import * as THREE from 'three';

export const LENGTH = 4.2;
// obj: the model. turns: extra quarter turns (a scan can arrive facing any way). Returns the size it ends up, in metres
export function placeOnPad(obj, turns = 0) {
  obj.position.set(0, 0, 0); obj.scale.setScalar(1); obj.rotation.set(0, 0, 0); obj.updateMatrixWorld(true);
  const s0 = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
  // lay the long side along the car's length, then apply any quarter turns the user asked for
  obj.rotation.y = (s0.z > s0.x ? Math.PI / 2 : 0) + turns * Math.PI / 2; obj.updateMatrixWorld(true);
  // measured point by point (the `true`): the quick way boxes each part before turning it, and a wheel that is stored turned
  // then seems to reach 13 cm lower than it does, which left the car hanging in the air
  const box = new THREE.Box3().setFromObject(obj, true), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const k = LENGTH / Math.max(size.x, size.z); obj.scale.setScalar(k);
  obj.position.set(-c.x * k, -box.min.y * k, -c.z * k); obj.updateMatrixWorld(true);
  return size.multiplyScalar(k);
}
