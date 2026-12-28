// A plain picture of the car from one of the four guided photo angles, so it can be laid beside the customer's own photo.
import * as THREE from 'three';

// turn: degrees round from dead ahead of the nose towards the car's left side. up: degrees above level.
// margin: how much room to leave round the car (1 = touching the edges)
export const VIEWS = {
  front34: { turn: 35, up: 10, margin: 1.08 },
  front: { turn: 0, up: 4, margin: 1.12 },
  side: { turn: 90, up: 3, margin: 1.08 },
  rear: { turn: 180, up: 4, margin: 1.12 },
  rear34: { turn: 145, up: 10, margin: 1.08 },
  wheel: { turn: 90, up: 0, margin: 1.7, wheel: true },
};
export const BACKGROUND = '#e9ebee';

// the box round the parts on show only: lamp beams, hidden kit parts and the like would push a camera back
export function shownBox(group) {
  group.updateMatrixWorld(true);
  const shown = new THREE.Box3(), add = o => { if (!o.visible) return; if (o.isMesh && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); shown.union(new THREE.Box3().copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); } o.children.forEach(add); };
  add(group);
  return shown;
}
// How far from the middle of a box a camera must be, looking along -dir, for every corner to be in the picture.
// fov: degrees, top to bottom. aspect: width over height. margin: room to leave (1 = touching the edges)
export function fitDistance(box, dir, fov, aspect, margin = 1) {
  const up = new THREE.Vector3(0, 1, 0), target = box.getCenter(new THREE.Vector3());
  const tanV = Math.tan(THREE.MathUtils.degToRad(fov / 2)), tanH = tanV * aspect;
  const right = new THREE.Vector3().crossVectors(up, dir).normalize(), camUp = new THREE.Vector3().crossVectors(dir, right);
  let dist = 0;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const rel = new THREE.Vector3(x, y, z).sub(target), along = rel.dot(dir);
    dist = Math.max(dist, along + Math.abs(rel.dot(right)) * margin / tanH, along + Math.abs(rel.dot(camUp)) * margin / tanV);
  }
  return dist;
}

// stage: the room. group: what holds the car on the pad. car: from createCar. Returns a PNG data URL
// box: optional THREE.Box3 to frame (see fixed below)
export function snap({ renderer, scene }, group, car, { view = 'front34', width = 1024, height = 640, box: fixed = null } = {}) {
  const V = VIEWS[view];
  if (!V) throw new Error('snapshot: view must be one of ' + Object.keys(VIEWS).join(', '));
  width = Math.round(Math.max(64, Math.min(2048, +width || 1024))); height = Math.round(Math.max(64, Math.min(2048, +height || 640)));
  group.updateMatrixWorld(true);
  const up = new THREE.Vector3(0, 1, 0), nose = car.nose(), left = new THREE.Vector3().crossVectors(up, nose).normalize();
  const a = THREE.MathUtils.degToRad(V.turn), e = THREE.MathUtils.degToRad(V.up);
  const dir = nose.clone().multiplyScalar(Math.cos(a)).addScaledVector(left, Math.sin(a)).multiplyScalar(Math.cos(e)).addScaledVector(up, Math.sin(e)).normalize();
  // fixed: a box to frame instead of what is on show now, so two pictures (stock and modded) line up exactly
  const box = fixed ? fixed.clone() : V.wheel ? car.wheelBox() : shownBox(group), target = box.getCenter(new THREE.Vector3());
  const cam = new THREE.PerspectiveCamera(32, width / height, 0.05, 100);
  cam.position.copy(target).addScaledVector(dir, fitDistance(box, dir, cam.fov, cam.aspect, V.margin)); cam.lookAt(target);

  // the room is put away for the picture: no floor, wall or fog, one flat colour behind the car
  const away = scene.children.filter(o => o !== group && !o.isLight && o.visible); away.forEach(o => { o.visible = false; });
  const was = { background: scene.background, fog: scene.fog, size: renderer.getSize(new THREE.Vector2()), ratio: renderer.getPixelRatio() };
  scene.background = new THREE.Color(BACKGROUND); scene.fog = null;
  renderer.setPixelRatio(1); renderer.setSize(width, height, false);
  let url;
  try { renderer.render(scene, cam); url = renderer.domElement.toDataURL('image/png'); }
  finally {
    scene.background = was.background; scene.fog = was.fog; away.forEach(o => { o.visible = true; });
    renderer.setPixelRatio(was.ratio); renderer.setSize(was.size.x, was.size.y, false);
  }
  return url;
}
