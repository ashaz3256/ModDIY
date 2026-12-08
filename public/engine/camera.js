// Camera moves: the fly-in at the start, the swing to a mod category, the named views, the glide in on a part that
// changed (and back), and the seats inside. Every move goes from one pose to another along the same eased path.
import * as THREE from 'three';
import { VIEWS as SHOTS, fitDistance, shownBox } from './snapshot.js';

// [theta, phi, radius]: degrees round the car from its right side towards its nose, degrees down from straight above, metres away
const VIEWS = { front:[58, 80, 7.2], wheels:[22, 83, 7.2], wrap:[44, 74, 8.6], rear:[-52, 80, 7.2], spoiler:[-58, 68, 7.4], lights:[70, 82, 6.6], stance:[6, 86, 7.8], trim:[28, 78, 7.4], tint:[-30, 76, 7.6] };
const CLOSE = { front:[66, 80, 5.6], wheels:[38, 86, 5.2], wrap:[50, 70, 7.8], roof:[35, 52, 6.6], calipers:[40, 87, 5], rear:[-60, 80, 5.6], spoiler:[-70, 66, 5.6], splitter:[78, 84, 5.2], skirts:[5, 86, 5.6], lights:[82, 82, 5.4], stance:[0, 88, 6.4], trim:[28, 78, 6], tint:[-40, 74, 6] };
// The views a person can ask for by name. The first four are the guided-photo angles of snapshot.js, so what is on screen
// matches the picture snapshot() takes; `interior` is the driver's seat
export const NAMED = ['front34', 'side', 'rear34', 'wheel', 'interior'];

// what the orbit controls allow: outside the car, in a seat, and while a move is under way (anything)
const ALL_ROUND = { minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity };
const OUTSIDE = { minDistance: 5, maxDistance: 14, minPolarAngle: Math.PI * 0.18, maxPolarAngle: Math.PI * 0.49, rotateSpeed: 1, ...ALL_ROUND };
const SEAT = { minDistance: 0.05, maxDistance: 0.05, minPolarAngle: Math.PI * 0.25, maxPolarAngle: Math.PI * 0.72, rotateSpeed: -0.35, ...ALL_ROUND };
const OPEN = { minDistance: 0.01, maxDistance: 60, minPolarAngle: 0.001, maxPolarAngle: Math.PI - 0.001, ...ALL_ROUND };

const rad = THREE.MathUtils.degToRad;
const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));                 // the short way round from angle a to angle b
const mixSph = (a, b, e) => new THREE.Spherical(a.radius + (b.radius - a.radius) * e, a.phi + (b.phi - a.phi) * e, a.theta + turnTo(a.theta, b.theta) * e);
const easeOut = k => 1 - Math.pow(1 - k, 3), easeInOut = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;

// calm: reduced motion. show: the showcase reel. onMove: called whenever a move takes the camera over from the slow orbit.
// now: the clock, in milliseconds (tests pass their own)
export function createMoves({ camera, controls }, { calm, show, onMove = () => {}, now = () => performance.now() }) {
  const IN = 700, HOLD = show ? 350 : 900, OUT = 800, FLY = 900, VIEW = 1100, SIT = 1100, SWAP = 800;
  const centre = controls.target.clone();           // the middle of the car on the pad: what the camera circles
  let track = null, intro = null, introPath = null, seat = null, limits = OUTSIDE;
  const takeOver = () => { controls.autoRotate = false; onMove(); };

  // ---------- poses: where the camera looks (target), where it is round that point (sph), its lens, and what the person may then do ----------
  const allow = l => { limits = l; Object.assign(controls, l); };
  const poseNow = () => ({ target: controls.target.clone(), sph: new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)), fov: camera.fov, limits });
  const put = p => {
    controls.target.copy(p.target); camera.position.setFromSpherical(p.sph).add(p.target);
    if (camera.fov !== p.fov) { camera.fov = p.fov; camera.updateProjectionMatrix(); }
  };
  const mix = (a, b, e) => ({ target: a.target.clone().lerp(b.target, e), sph: mixSph(a.sph, b.sph, e), fov: a.fov + (b.fov - a.fov) * e });
  // outside limits that fit a pose: close-up poses may come nearer than the usual five metres, and cannot swing round into the car
  const near = sph => sph.radius >= OUTSIDE.minDistance && sph.radius <= OUTSIDE.maxDistance ? OUTSIDE
    : { ...OUTSIDE, minDistance: Math.min(OUTSIDE.minDistance, sph.radius * 0.75), maxDistance: Math.max(OUTSIDE.maxDistance, sph.radius), ...(sph.radius < OUTSIDE.minDistance ? { minAzimuthAngle: sph.theta - 1, maxAzimuthAngle: sph.theta + 1 } : {}) };
  // a move: legs played one after another. A leg is { to, ms, ease } or { hold: ms }. done runs on arrival
  function go(legs, done) {
    let from = poseNow();
    legs = legs.map(l => { if (l.hold !== undefined) return l; const leg = { ...l, from }; from = l.to; return leg; });
    allow({ ...OPEN, rotateSpeed: limits.rotateSpeed });
    track = { legs, i: 0, t0: now(), end: from, done };
  }
  const arrive = () => { const t = track; track = null; put(t.end); allow(t.end.limits || near(t.end.sph)); controls.enabled = true; if (t.done) t.done(); };
  // getting into or out of a seat, or sitting in one: the other moves wait
  const busy = () => !!seat || !!(track && track.leaving);
  // someone took hold of the camera, or another move starts: stay where we are, with limits that do not snap the camera.
  // A move into, out of or between seats is not left half done: it jumps to its end
  function drop() {
    if (!track) return;
    if (busy()) return arrive();
    track = null; allow(near(poseNow().sph));
  }
  controls.addEventListener('start', () => { drop(); intro = null; });

  // which way the car's nose points on the pad, as an angle the tables above are turned by (none for a car facing +x)
  const noseOf = car => car && car.nose ? car.nose() : new THREE.Vector3(1, 0, 0);
  const swing = car => { const n = noseOf(car); return Math.atan2(n.x, n.z) - Math.PI / 2; };
  const sphOf = (v, car) => new THREE.Spherical(v[2], rad(v[1]), rad(v[0]) + swing(car));

  // ---------- each mod category swings round to the part it changes ----------
  function flyTo(id, car) {
    const v = VIEWS[id]; if (!v || busy()) return;
    drop(); intro = null; takeOver();
    go([{ to: { target: centre.clone(), sph: sphOf(v, car), fov: camera.fov, limits: OUTSIDE }, ms: FLY, ease: easeInOut }]);
    track.fly = true;
  }

  // ---------- picking a mod: the camera glides in on the part that changed, holds, then returns to where it was ----------
  // where to look from for a close view of what a category changes. With a car that can say where the part is
  // (car.focus), the camera looks at the part itself and comes as near as shows all of it
  function closeUp(id, car) {
    const v = CLOSE[id], sph = sphOf(v, car), boxes = car && car.focus ? car.focus(id) : [];
    if (!boxes.length) return { target: centre.clone(), sph, fov: camera.fov };
    const from = new THREE.Vector3().setFromSpherical(sph).add(centre), mid = b => b.getCenter(new THREE.Vector3());
    const box = boxes.reduce((a, b) => mid(a).distanceTo(from) <= mid(b).distanceTo(from) ? a : b);      // the one on the camera's side
    const dir = new THREE.Vector3().setFromSpherical(sph).normalize(), target = centre.clone().lerp(mid(box), 0.75);
    sph.radius = Math.min(v[2], Math.max(2.4, fitDistance(box, dir, camera.fov, camera.aspect, 2.6)));
    return { target, sph, fov: camera.fov };
  }
  // `cat` is the category tab that is open, which may still be flying to its own view
  function glideTo(id, cat, car) {
    if (!CLOSE[id] || busy() || calm) return;
    // come back to where the camera was heading: the earlier glide's home, the view a tab click is still flying to, or here
    const home = track && track.home ? track.home : track && track.fly ? track.end : { ...poseNow(), limits };
    drop(); intro = null; takeOver();
    go([{ to: closeUp(id, car), ms: IN, ease: easeInOut }, { hold: HOLD }, { to: home, ms: OUT, ease: easeInOut }]);
    track.home = home;
  }

  // ---------- named views ----------
  // the views this car has: all five for a car with seats and measured wheels, fewer for a scan or the hand-built car
  const views = car => NAMED.filter(n => n === 'interior' ? !!(car && car.seats) : n === 'wheel' ? !!(car && car.wheelBox) : !!car);
  // the pose of an outside view: the same direction snapshot.js photographs from, far enough back to show all of the car (or the wheel)
  function viewPose(name, car, fov) {
    const V = SHOTS[name], up = new THREE.Vector3(0, 1, 0), nose = noseOf(car), left = new THREE.Vector3().crossVectors(up, nose).normalize();
    const a = rad(V.turn), e = rad(V.up);
    const dir = nose.clone().multiplyScalar(Math.cos(a)).addScaledVector(left, Math.sin(a)).multiplyScalar(Math.cos(e)).addScaledVector(up, Math.sin(e)).normalize();
    const box = V.wheel ? car.wheelBox() : shownBox(car.group), sph = new THREE.Spherical().setFromVector3(dir);
    sph.phi = Math.min(sph.phi, OUTSIDE.maxPolarAngle);
    // more room than the snapshot leaves: the page's own text and buttons sit over the edges of the picture
    sph.radius = fitDistance(box, new THREE.Vector3().setFromSpherical(sph).normalize(), fov, camera.aspect, V.margin * (V.wheel ? 1.25 : 1.3));
    return { target: box.getCenter(new THREE.Vector3()), sph, fov };
  }
  // Move to a named view. Returns false when this car does not have it. With reduced motion the camera is put there at once.
  // `interior` gets in the driver's seat; any other view from inside gets out first (the page keeps its own buttons in step)
  function view(name, car) {
    if (!views(car).includes(name)) return false;
    if (name === 'interior') { if (!seat) toggleSeat(car); else if (seat.back) swapSeat(car); return true; }
    // from a seat (or on the way out of one) the camera goes straight to the view, with the lens it had outside
    const out = seat ? seat.out : track && track.leaving ? track.end : null;
    if (out) { track = null; seat = null; } else drop();
    intro = null; takeOver();
    const to = viewPose(name, car, out ? out.fov : camera.fov); to.limits = near(to.sph);
    const done = out ? outside : undefined;
    if (calm) { put(to); allow(to.limits); controls.enabled = true; if (done) done(); return true; }
    if (out) controls.enabled = false;
    go([{ to, ms: VIEW, ease: easeInOut }], done);
    if (out) track.leaving = true;
    return true;
  }
  const outside = () => { camera.near = 0.1; camera.updateProjectionMatrix(); };

  // ---------- intro: the camera sweeps in from high behind the car, then the slow orbit takes over. Any input stops both ----------
  function startIntro(carReady) {
    if (calm) return;
    const to = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const from = new THREE.Spherical(13.5, Math.PI * 0.27, to.theta - 2.2);
    camera.position.setFromSpherical(from).add(controls.target); controls.autoRotate = false;     // wait at the start pose until the car is in
    intro = { from, to, t0: 0 }; introPath = { from, to };
    carReady.then(() => { if (intro) intro.t0 = now(); });
  }
  // play the intro again from its start pose. False when there is no intro (reduced motion)
  function replayIntro() {
    if (!introPath || busy()) return false;
    drop(); allow(OUTSIDE); controls.target.copy(centre);
    camera.position.setFromSpherical(introPath.from).add(controls.target); intro = { ...introPath, t0: now() };
    return true;
  }

  // call once a frame, before controls.update()
  function step() {
    if (intro && (track || seat)) intro = null;
    if (intro && intro.t0) {
      const k = Math.min(1, (now() - intro.t0) / 2600), e = easeOut(k), a = intro.from, b = intro.to;
      camera.position.setFromSpherical(new THREE.Spherical(a.radius + (b.radius - a.radius) * e, a.phi + (b.phi - a.phi) * e, a.theta + (b.theta - a.theta) * e)).add(controls.target);
      if (k === 1) { intro = null; controls.autoRotate = !show; }
    }
    // a slow frame may finish one leg and start the next, so the time is carried over from leg to leg
    while (track) {
      const leg = track.legs[track.i], ms = leg.hold !== undefined ? leg.hold : leg.ms, t = now() - track.t0, k = ms > 0 ? Math.min(1, t / ms) : 1;
      if (leg.to) put(mix(leg.from, leg.to, leg.ease(k)));
      if (k < 1) break;
      track.t0 += ms; track.i++;
      if (track.i === track.legs.length) arrive();
    }
  }

  // ---------- inside view: the camera sits in a seat and turns like a head ----------
  // a seat as a pose: the eye is the camera, looking at a point five centimetres ahead of it
  function seatPose(car, back) {
    const [e, l] = back ? car.seats.back : car.seats.front;
    const eye = car.group.localToWorld(new THREE.Vector3(...e)), look = car.group.localToWorld(new THREE.Vector3(...l));
    const target = eye.clone().add(look.sub(eye).normalize().multiplyScalar(0.05));
    return { target, sph: new THREE.Spherical().setFromVector3(eye.sub(target)), fov: 72, limits: SEAT };
  }
  // two places to sit: the driver's seat (dash, wheel, stitching up close) and the back seat (whole cabin). Returns true when now in the back
  function swapSeat(car) {
    seat.back = !seat.back;
    const to = seatPose(car, seat.back);
    if (track) arrive();                              // still getting in: be in, then move
    if (calm) { put(to); allow(SEAT); controls.update(); return seat.back; }
    controls.enabled = false; go([{ to, ms: SWAP, ease: easeInOut }]);
    return seat.back;
  }
  // get in (the driver's seat first) or back out to where the camera was. Returns true when now inside.
  // The camera travels in and out; with reduced motion it is put there at once
  function toggleSeat(car) {
    const on = !seat; takeOver(); intro = null;
    if (on) {
      const out = track ? { ...(track.home || track.end) } : poseNow();
      if (!out.limits) out.limits = near(out.sph);
      drop();
      seat = { out, back: false };
      const to = seatPose(car, false);
      camera.near = 0.02; camera.updateProjectionMatrix();
      if (calm) { put(to); allow(SEAT); camera.updateProjectionMatrix(); controls.update(); return on; }
      controls.enabled = false; go([{ to, ms: SIT, ease: easeInOut }]);
    } else {
      const to = seat.out; track = null; seat = null;
      if (calm) { put(to); allow(to.limits); outside(); controls.enabled = true; controls.update(); return on; }
      controls.enabled = false; go([{ to, ms: SIT, ease: easeInOut }], outside); track.leaving = true;
    }
    return on;
  }
  return {
    flyTo, glideTo, view, views, startIntro, replayIntro, step, swapSeat, toggleSeat,
    // drop every move in progress and leave the camera where it is
    stop() { drop(); intro = null; },
    // back to circling the middle of the car from outside, for a caller that then places the camera itself
    recentre() { drop(); intro = null; if (seat) return; controls.target.copy(centre); allow(OUTSIDE); },
    get seated() { return !!seat; },
    get moving() { return !!track || !!(intro && intro.t0); },
  };
}
