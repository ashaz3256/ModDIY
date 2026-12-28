// Camera moves (public/engine/camera.js) on the real cars, in Node: the named views, the glide to a changed part and back,
// and getting in and out of the seats. The orbit controls and the clock are stand-ins, so every frame is the same each run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openCar, cars, THREE } from './engine-harness.mjs';
import { CATS } from '../public/engine/mods.js';
const { createMoves, NAMED } = await import('../public/engine/camera.js');
const { VIEWS: SHOTS } = await import('../public/engine/snapshot.js');

// a stage as stage.js makes it, without a canvas: the same camera, the same starting limits
function stage({ calm = false, aspect = 1.6 } = {}) {
  const camera = new THREE.PerspectiveCamera(32, aspect, 0.1, 100); camera.position.set(7.4, 2.3, 7.6);
  const listeners = [], controls = {
    target: new THREE.Vector3(0, 0.55, 0), autoRotate: true, enabled: true, minDistance: 5, maxDistance: 14, minPolarAngle: Math.PI * 0.18, maxPolarAngle: Math.PI * 0.49, rotateSpeed: 1,
    addEventListener: (type, fn) => { if (type === 'start') listeners.push(fn); }, grab: () => listeners.forEach(fn => fn()),
    update() { camera.lookAt(controls.target); camera.updateMatrixWorld(true); },
  };
  let t = 1000, taken = 0;
  const moves = createMoves({ camera, controls }, { calm, show: false, onMove: () => { taken++; }, now: () => t });
  controls.update();
  // play frames of 16 ms until the camera has stopped (or for `ms`). Returns the camera position at each frame
  const play = (ms = Infinity) => { const path = [camera.position.clone()], end = t + ms; while (t < end && (ms !== Infinity || moves.moving)) { t += 16; moves.step(); controls.update(); path.push(camera.position.clone()); if (path.length > 2000) throw new Error('the camera never stopped'); } return path; };
  return { camera, controls, moves, play, taken: () => taken, pose: () => ({ pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov }) };
}
const steps = path => path.slice(1).map((p, i) => p.distanceTo(path[i]));
// eased and unbroken: it starts and ends gently, never jumps, and does not stall on the way
function smooth(path, what) {
  const d = steps(path), total = d.reduce((a, b) => a + b, 0), top = Math.max(...d);
  assert.ok(d.length > 30, what + ': takes more than half a second (' + d.length + ' frames)');
  assert.ok(total > 0.5, what + ': the camera went somewhere');
  assert.ok(top < 4 * total / d.length, what + ': no jump (largest step ' + top.toFixed(3) + ' m, average ' + (total / d.length).toFixed(3) + ')');
  assert.ok(d[0] < top * 0.2 && d[d.length - 1] < top * 0.2, what + ': eases in and out');
  assert.ok(d.slice(3, -3).every(x => x > 0), what + ': keeps moving until it arrives');
}
// every corner of a box is inside the picture
function inFrame(camera, box, what) {
  camera.updateMatrixWorld(true); camera.updateProjectionMatrix();
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const p = new THREE.Vector3(x, y, z).project(camera);
    assert.ok(Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1, what + ': a corner of it is out of the picture (' + p.x.toFixed(2) + ', ' + p.y.toFixed(2) + ')');
  }
}
const close = (a, b, eps, what) => assert.ok(a.distanceTo(b) <= eps, what + ': ' + a.distanceTo(b).toFixed(4) + ' m apart');
const carBox = root => new THREE.Box3().setFromObject(root);
const mid = b => b.getCenter(new THREE.Vector3());

for (const entry of cars) {
  test(entry.id + ': the four outside views are the snapshot angles, show the whole car (or wheel) and are reached smoothly', async () => {
    const { car, root } = await openCar(entry.id, m => m, { onPad: true }), s = stage();
    assert.deepEqual(s.moves.views(car), NAMED, 'all five views');
    const nose = car.nose(), left = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), nose);
    for (const name of ['front34', 'side', 'rear34', 'wheel']) {
      assert.equal(s.moves.view(name, car), true);
      assert.equal(s.controls.autoRotate, false, 'the slow orbit stops');
      smooth(s.play(), name);
      const from = s.camera.position.clone().sub(s.controls.target), flat = from.clone().setY(0).normalize();
      const turn = THREE.MathUtils.radToDeg(Math.atan2(flat.dot(left), flat.dot(nose)));
      assert.ok(Math.abs(turn - SHOTS[name].turn) < 0.5, name + ': ' + turn.toFixed(1) + ' degrees round from the nose, towards the car\'s left');
      const box = name === 'wheel' ? car.wheelBox() : carBox(root);
      close(s.controls.target, mid(box), name === 'wheel' ? 0.01 : 0.35, name + ': looks at the middle of it');
      inFrame(s.camera, box, name);
      // and not from so far away that it is small: it fills at least a third of the picture one way
      const size = box.getSize(new THREE.Vector3()), wide = Math.max(size.x, size.z), across = 2 * from.length() * Math.tan(THREE.MathUtils.degToRad(16)) * 1.6;
      assert.ok(wide / across > (name === 'wheel' ? 0.15 : 0.3), name + ': fills the picture (' + (wide / across).toFixed(2) + ')');
      assert.ok(s.camera.position.y > 0.05, name + ': above the floor');
      assert.ok(from.length() >= s.controls.minDistance && from.length() <= s.controls.maxDistance, name + ': the controls allow where it ended, so the first touch does not snap it');
    }
    assert.ok(s.camera.position.distanceTo(s.controls.target) < 5, 'the wheel view is a close-up');
    assert.ok(Number.isFinite(s.controls.minAzimuthAngle), 'from a close-up the camera cannot be swung round into the car');
    s.moves.flyTo('wrap', car); s.play();
    assert.equal(s.controls.minDistance, 5); assert.equal(s.controls.minAzimuthAngle, -Infinity);
    close(s.controls.target, new THREE.Vector3(0, 0.55, 0), 1e-9, 'a category tab goes back to circling the middle of the car');
  });

  test(entry.id + ': picking a mod glides to the part, holds, and returns exactly to where the camera was', async () => {
    const { car } = await openCar(entry.id, m => m, { onPad: true });
    for (const id of car.cats) {
      const s = stage(), home = s.pose(), boxes = car.focus(id), limits = { ...s.controls };
      s.moves.glideTo(id, id, car);
      const inPath = s.play(704);
      const there = s.pose(), held = s.play(880);
      assert.ok(Math.max(...steps(held)) < 1e-9, id + ': holds still on the part');
      if (boxes.length) {
        const nearest = Math.min(...boxes.map(b => mid(b).distanceTo(there.pos))), before = Math.min(...boxes.map(b => mid(b).distanceTo(home.pos)));
        assert.ok(nearest < before - 1, id + ': the camera came closer to the part (' + before.toFixed(1) + ' m to ' + nearest.toFixed(1) + ')');
        assert.ok(there.target.distanceTo(home.target) > 0.05 || boxes.every(b => mid(b).distanceTo(home.target) < 0.6), id + ': it looks at the part, not the middle of the car');
        const box = boxes.reduce((a, b) => mid(a).distanceTo(there.pos) <= mid(b).distanceTo(there.pos) ? a : b);
        inFrame(s.camera, box, id + ' close up');
        assert.ok(there.pos.distanceTo(there.target) >= 2.4, id + ': not so close it is inside the part');
      } else close(there.target, home.target, 1e-9, id + ': a mod on the whole car keeps the middle of the car in view');
      assert.ok(there.pos.y > 0.05, id + ': above the floor');
      smooth(inPath, id + ' glide in'); smooth(s.play(), id + ' glide back');
      close(s.camera.position, home.pos, 1e-6, id + ': back where it was'); close(s.controls.target, home.target, 1e-6, id + ': looking where it did');
      for (const k of ['minDistance', 'maxDistance', 'minPolarAngle', 'maxPolarAngle']) assert.equal(s.controls[k], limits[k], id + ': ' + k + ' as before');
      assert.equal(s.moves.moving, false);
    }
  });

  test(entry.id + ': sitting inside and coming back out are moves, not cuts', async () => {
    const { car, root } = await openCar(entry.id, m => m, { onPad: true }), s = stage(), home = s.pose();
    const eye = which => root.localToWorld(new THREE.Vector3(...car.seats[which][0]));
    assert.equal(s.moves.view('interior', car), true); assert.equal(s.moves.seated, true);
    assert.equal(s.controls.enabled, false, 'the camera cannot be grabbed half way into the car');
    smooth(s.play(), 'getting in');
    close(s.camera.position, eye('front'), 1e-6, 'in the driver\'s seat'); assert.equal(s.camera.fov, 72); assert.equal(s.controls.enabled, true);
    assert.equal(s.controls.maxDistance, 0.05); assert.equal(s.controls.rotateSpeed, -0.35);
    assert.equal(s.moves.swapSeat(car), true); s.play(); close(s.camera.position, eye('back'), 1e-6, 'in the back seat');
    s.moves.flyTo('wheels', car); s.moves.glideTo('wheels', 'wheels', car); assert.equal(s.moves.moving, false, 'tab and option moves wait while seated');
    assert.equal(s.moves.view('interior', car), true); s.play(); close(s.camera.position, eye('front'), 1e-6, 'the interior view is the driver\'s seat');
    assert.equal(s.moves.toggleSeat(car), false); assert.equal(s.moves.seated, false);
    smooth(s.play(), 'getting out');
    close(s.camera.position, home.pos, 1e-6, 'back outside where it was'); close(s.controls.target, home.target, 1e-6, 'looking where it did');
    assert.equal(s.camera.fov, 32); assert.equal(s.camera.near, 0.1); assert.equal(s.controls.minDistance, 5); assert.equal(s.controls.enabled, true);
    // straight from a seat to an outside view
    s.moves.toggleSeat(car); s.play(); assert.equal(s.moves.view('side', car), true); assert.equal(s.moves.seated, false);
    smooth(s.play(), 'seat to side view');
    assert.equal(s.camera.fov, 32); assert.equal(s.camera.near, 0.1); assert.equal(s.controls.enabled, true); inFrame(s.camera, carBox(root), 'side view after the seat');
  });
}

test('a second pick during a glide still returns to the first place; a pick during a tab swing returns to the tab\'s view', async () => {
  const { car } = await openCar('vw-golf-mk6', m => m, { onPad: true }), s = stage(), home = s.pose();
  s.moves.glideTo('wheels', 'wheels', car); s.play(400); s.moves.glideTo('roof', 'wheels', car); s.play(300); s.moves.glideTo('spoiler', 'wheels', car); s.play();
  close(s.camera.position, home.pos, 1e-6, 'home after three picks');
  s.moves.flyTo('rear', car); s.play(200); s.moves.glideTo('rear', 'rear', car); s.play();
  const flat = s.camera.position.clone().sub(s.controls.target), theta = THREE.MathUtils.radToDeg(Math.atan2(flat.x, flat.z));
  assert.ok(Math.abs(theta - -52) < 0.01 && Math.abs(flat.length() - 7.2) < 1e-6, 'at the rear tab\'s view (' + theta.toFixed(1) + ')');
});

test('taking hold of the camera stops any move where it is, and nothing snaps afterwards', async () => {
  const { car } = await openCar('bmw-1-series-f20', m => m, { onPad: true });
  for (const start of [s => s.moves.view('wheel', car), s => s.moves.glideTo('wheels', 'wheels', car), s => s.moves.flyTo('rear', car), s => s.moves.view('rear34', car)]) {
    const s = stage(); start(s); s.play(350);
    const at = s.pose(); s.controls.grab();
    assert.equal(s.moves.moving, false); s.play(200);
    close(s.camera.position, at.pos, 1e-9, 'stays put'); close(s.controls.target, at.target, 1e-9, 'keeps looking at the same place');
    const r = at.pos.distanceTo(at.target);
    assert.ok(r >= s.controls.minDistance && r <= s.controls.maxDistance, 'the controls allow this distance (' + r.toFixed(2) + ' m)');
    s.moves.flyTo('wrap', car); s.play(); assert.equal(s.controls.minDistance, 5); close(s.controls.target, new THREE.Vector3(0, 0.55, 0), 1e-9, 'the next tab puts things back');
  }
});

test('reduced motion: views and seats are cuts, a pick does not move the camera, and nothing is left running', async () => {
  const { car, root } = await openCar('vw-golf-mk6', m => m, { onPad: true }), s = stage({ calm: true }), home = s.pose();
  s.moves.glideTo('wheels', 'wheels', car); assert.equal(s.moves.moving, false); close(s.camera.position, home.pos, 0, 'a pick leaves the camera alone');
  for (const name of ['front34', 'side', 'rear34', 'wheel']) { assert.equal(s.moves.view(name, car), true); assert.equal(s.moves.moving, false, name); s.controls.update(); inFrame(s.camera, name === 'wheel' ? car.wheelBox() : carBox(root), name); }
  s.moves.view('interior', car); assert.equal(s.moves.moving, false); assert.equal(s.moves.seated, true); assert.equal(s.camera.fov, 72);
  close(s.camera.position, root.localToWorld(new THREE.Vector3(...car.seats.front[0])), 1e-6, 'in the seat at once');
  s.moves.view('side', car); assert.equal(s.moves.seated, false); assert.equal(s.camera.fov, 32); assert.equal(s.camera.near, 0.1);
});

test('a car that cannot say where its parts or seats are still gets the views it can have', () => {
  const s = stage(), group = new THREE.Group(); group.add(new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 1.8))); group.children[0].position.y = 0.7; group.updateMatrixWorld(true);
  const plain = { group };                           // the hand-built fallback car: a group and nothing else the camera knows
  assert.deepEqual(s.moves.views(plain), ['front34', 'side', 'rear34']); assert.deepEqual(s.moves.views(null), []);
  assert.equal(s.moves.view('wheel', plain), false); assert.equal(s.moves.view('interior', plain), false); assert.equal(s.moves.view('nowhere', plain), false); assert.equal(s.moves.moving, false);
  assert.equal(s.moves.view('side', plain), true); s.play(); inFrame(s.camera, carBox(group), 'side');
  const home = s.pose(); s.moves.glideTo('wheels', 'wheels', plain); s.play(); close(s.camera.position, home.pos, 1e-6, 'the glide by angle alone still returns');
});

test('on a tall phone screen the named views still show the whole car', async () => {
  const { car, root } = await openCar('bmw-1-series-f20', m => m, { onPad: true }), s = stage({ aspect: 0.5 });
  s.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(0.36 / 0.5)); s.camera.updateProjectionMatrix();     // what engine.fit() sets on a narrow screen
  for (const name of ['front34', 'side', 'rear34']) { s.moves.view(name, car); s.play(); inFrame(s.camera, carBox(root), name + ' on a phone'); }
});

test('every outside category has a close view and every category with a tab view exists in the menu', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../public/engine/camera.js', import.meta.url), 'utf8');
  const keys = name => [...src.match(new RegExp('const ' + name + ' = \\{([^}]*)\\}'))[1].matchAll(/(\w+):\[/g)].map(m => m[1]);
  const ids = CATS.map(c => c.id), inside = ['seats', 'stitch', 'ambient', 'dash'];
  for (const k of [...keys('VIEWS'), ...keys('CLOSE')]) assert.ok(ids.includes(k), k);
  for (const id of ids.filter(i => !inside.includes(i))) assert.ok(keys('CLOSE').includes(id), 'a close view for ' + id);
});
