// Camera moves: the fly-in at the start, the swing to a mod category, the glide in on a part that changed, and the seats inside.
import * as THREE from 'three';

// [theta, phi, radius]: degrees round the car from the side, degrees down from straight above, metres away
const VIEWS = { front:[58, 80, 7.2], wheels:[22, 83, 7.2], wrap:[44, 74, 8.6], rear:[-52, 80, 7.2], spoiler:[-58, 68, 7.4], lights:[70, 82, 6.6], stance:[6, 86, 7.8], trim:[28, 78, 7.4], tint:[-30, 76, 7.6] };
const CLOSE = { front:[66, 80, 5.6], wheels:[38, 86, 5.2], wrap:[50, 70, 7.8], roof:[35, 52, 6.6], calipers:[40, 87, 5], rear:[-60, 80, 5.6], spoiler:[-70, 66, 5.6], splitter:[78, 84, 5.2], skirts:[5, 86, 5.6], lights:[82, 82, 5.4], stance:[0, 88, 6.4], trim:[28, 78, 6], tint:[-40, 74, 6] };
const sphOf = v => new THREE.Spherical(v[2], THREE.MathUtils.degToRad(v[1]), THREE.MathUtils.degToRad(v[0]));
const mixSph = (a, b, e) => { const d = Math.atan2(Math.sin(b.theta - a.theta), Math.cos(b.theta - a.theta)); return new THREE.Spherical(a.radius + (b.radius - a.radius) * e, a.phi + (b.phi - a.phi) * e, a.theta + d * e); };

// calm: reduced motion. show: the showcase reel. onMove: called whenever a move takes the camera over from the slow orbit
export function createMoves({ camera, controls }, { calm, show, onMove }) {
  const IN = 700, HOLD = show ? 350 : 900, OUT = 800;
  let fly = null, glide = null, intro = null, introPath = null, seat = null;
  const takeOver = () => { controls.autoRotate = false; onMove(); };

  // ---------- each mod category swings round to the part it changes ----------
  function flyTo(id) {
    const v = VIEWS[id]; if (!v || seat) return;
    glide = null; takeOver();
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    let dTheta = THREE.MathUtils.degToRad(v[0]) - sph.theta; dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    fly = { t0: performance.now(), from: sph, dTheta, dPhi: THREE.MathUtils.degToRad(v[1]) - sph.phi, dR: v[2] - sph.radius };
  }
  controls.addEventListener('start', () => { fly = null; glide = null; });
  // ---------- picking a mod: the camera glides in on the part that changed, holds, then returns to where it was ----------
  // `cat` is the category tab that is open, which may still be flying to its own view
  function glideTo(id, cat) {
    const v = CLOSE[id]; if (!v || seat || calm) return;
    const now = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    // come back to where the camera was heading: the earlier glide's home, or the view a tab click is still flying to
    const home = glide ? glide.home : fly && VIEWS[cat] ? sphOf(VIEWS[cat]) : now.clone();
    fly = null; intro = null; takeOver();
    glide = { t0: performance.now(), from: now, to: sphOf(v), home };
  }
  // ---------- intro: the camera sweeps in from high behind the car, then the slow orbit takes over. Any input stops both ----------
  function startIntro(carReady) {
    if (calm) return;
    const to = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const from = new THREE.Spherical(13.5, Math.PI * 0.27, to.theta - 2.2);
    camera.position.setFromSpherical(from).add(controls.target); controls.autoRotate = false;     // wait at the start pose until the car is in
    intro = { from, to, t0: 0 }; introPath = { from, to };
    carReady.then(() => { if (intro) intro.t0 = performance.now(); });
    controls.addEventListener('start', () => { intro = null; });
  }
  // play the intro again from its start pose. False when there is no intro (reduced motion)
  function replayIntro() {
    if (!introPath) return false;
    fly = null; glide = null; camera.position.setFromSpherical(introPath.from).add(controls.target); intro = { ...introPath, t0: performance.now() };
    return true;
  }
  // call once a frame, before controls.update()
  function step() {
    if (glide && seat) glide = null;
    if (glide) {
      const t = performance.now() - glide.t0, out = k => 1 - Math.pow(1 - Math.min(1, k), 3), io = k => { k = Math.min(1, k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
      const s = t < IN + HOLD ? mixSph(glide.from, glide.to, out(t / IN)) : mixSph(glide.to, glide.home, io((t - IN - HOLD) / OUT));
      camera.position.setFromSpherical(s).add(controls.target);
      if (t >= IN + HOLD + OUT) glide = null;
    }
    if (intro && (fly || seat)) intro = null;
    if (intro && intro.t0) {
      const k = Math.min(1, (performance.now() - intro.t0) / 2600), e = 1 - Math.pow(1 - k, 3), a = intro.from, b = intro.to;
      camera.position.setFromSpherical(new THREE.Spherical(a.radius + (b.radius - a.radius) * e, a.phi + (b.phi - a.phi) * e, a.theta + (b.theta - a.theta) * e)).add(controls.target);
      if (k === 1) { intro = null; controls.autoRotate = !show; }
    }
    if (fly) {
      const k = Math.min(1, (performance.now() - fly.t0) / 900), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      camera.position.setFromSpherical(new THREE.Spherical(fly.from.radius + fly.dR * e, fly.from.phi + fly.dPhi * e, fly.from.theta + fly.dTheta * e)).add(controls.target);
      if (k === 1) fly = null;
    }
  }
  // ---------- inside view: the camera sits in a seat and turns like a head ----------
  // two places to sit: the driver's seat (dash, wheel, stitching up close) and the back seat (whole cabin). Returns true when now in the back
  function swapSeat(car) {
    seat.back = !seat.back;
    const [e, l] = seat.back ? car.seats.back : car.seats.front;
    const eye = car.group.localToWorld(new THREE.Vector3(...e)), look = car.group.localToWorld(new THREE.Vector3(...l));
    camera.position.copy(eye); controls.target.copy(eye).add(look.sub(eye).normalize().multiplyScalar(0.05)); controls.update();
    return seat.back;
  }
  // get in (the driver's seat first) or back out to where the camera was. Returns true when now inside
  function toggleSeat(car) {
    const on = !seat; takeOver(); fly = null;
    if (on) {
      seat = { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
      seat.back = true; swapSeat(car);
      controls.minDistance = controls.maxDistance = 0.05; controls.minPolarAngle = Math.PI * 0.25; controls.maxPolarAngle = Math.PI * 0.72; controls.rotateSpeed = -0.35;
      camera.near = 0.02; camera.fov = 72;
    } else {
      camera.position.copy(seat.pos); controls.target.copy(seat.target); camera.fov = seat.fov; camera.near = 0.1;
      controls.minDistance = 5; controls.maxDistance = 14; controls.maxPolarAngle = Math.PI * 0.49; controls.minPolarAngle = Math.PI * 0.18; controls.rotateSpeed = 1;
      seat = null;
    }
    camera.updateProjectionMatrix(); controls.update();
    return on;
  }
  return {
    flyTo, glideTo, startIntro, replayIntro, step, swapSeat, toggleSeat,
    // drop every move in progress and leave the camera where it is
    stop() { fly = null; glide = null; intro = null; },
    get seated() { return !!seat; },
  };
}
