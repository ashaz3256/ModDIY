// "Render this angle": a picture of the car for the AI render, and where the camera is relative to the car.
import * as THREE from 'three';

export function capture({ renderer, scene, camera }, SOFT = 400) {
  renderer.render(scene, camera);
  // crop a 16:10 window around the car so it fills the frame
  const src = renderer.domElement;
  const lens = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect, tall = camera.aspect < 1;
  let cw = src.width * Math.min(1, 0.334 / lens), ch = cw / 1.6;
  if (ch > src.height * 0.8) { ch = src.height * 0.8; cw = ch * 1.6; }
  const cx = (src.width - cw) / 2, cy = Math.max(0, Math.min(src.height - ch, src.height * (tall ? 0.40 : 0.46) - ch / 2));
  const c = document.createElement('canvas'); c.width = 1024; c.height = 640;
  c.getContext('2d').drawImage(src, cx, cy, cw, ch, 0, 0, c.width, c.height);
  const sharp = c.toDataURL('image/jpeg', 0.88);
  // the AI gets a soft, low-detail copy so it has to draw the real car instead of tracing our model
  if (SOFT >= 1024) return { sharp, draft: sharp };
  const sm = document.createElement('canvas'); sm.width = SOFT; sm.height = Math.round(SOFT * 0.625);
  sm.getContext('2d').drawImage(c, 0, 0, sm.width, sm.height);
  const d = document.createElement('canvas'); d.width = 1024; d.height = 640; const g = d.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(sm, 0, 0, 1024, 640);
  return { sharp, draft: d.toDataURL('image/jpeg', 0.85) };
}
// where the camera is relative to the car (0 = straight ahead of the nose, 180 = straight behind), and which way the nose points on screen
export function viewOf({ camera, controls }) {
  const c = camera.position.clone().sub(controls.target), dir = c.clone().negate().normalize();
  const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
  return { a: Math.round(THREE.MathUtils.radToDeg(Math.atan2(c.z, c.x))), nose: right.x >= 0 ? 'right' : 'left', up: Math.round(THREE.MathUtils.radToDeg(Math.atan2(c.y, Math.hypot(c.x, c.z)))) };
}
