// Step 4: every car the same way up, the right size, facing the same way, centred, tyres on the ground.
// Also tidies the file: one node per piece, each with its own plain name, so a part can be named exactly later on.
import { boxOf, midOf, pieces, sizeOf, triCount } from './pieces.mjs';

const FRONT = /front|bonnet|hood|head.?l(ight|amp)|grill|windshield|wind.?screen|farol|(^|[_ .-])f[lr]([_ .-]|$)/i, REAR = /rear|back(?!ground)|trunk|boot|tail|exhaust|muffler|lanterna|(^|[_ .-])r[lr]([_ .-]|$)/i;
const ROUND = /wheel|whl|tyre|tire|(?<![tp])rim(?!e)|roda|pneu|felge|reifen|llanta|neum[aá]tic/i;
// how far each measurement may be from the real car's before the size is flagged
const NEAR = 0.08;

// three.js and our selectors both trip over some characters in names, and two pieces with one name cannot be told apart
export function tidyNames(doc) {
  const used = new Map(), clean = (s, d) => { const base = (String(s || d).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || d).slice(0, 80); const n = used.get(base) || 0; used.set(base, n + 1); return n ? base + '_n' + n : base; };
  const root = doc.getRoot(), scene = root.getDefaultScene() || root.listScenes()[0];
  root.listScenes().filter((s) => s !== scene).forEach((s) => s.dispose());      // spare scenes are never shown
  root.listAnimations().forEach((a) => a.dispose()); root.listCameras().forEach((c) => c.dispose());
  const mats = new Map(); root.listMaterials().forEach((m, i) => { let n = String(m.getName() || 'material_' + i).replace(/[^A-Za-z0-9_-]+/g, '_'); while (mats.has(n)) n += '_b'; mats.set(n, 1); m.setName(n); });
  const visit = (node) => {
    node.setName(clean(node.getName(), 'piece'));
    const mesh = node.getMesh(), prims = mesh ? mesh.listPrimitives() : [];
    node.listChildren().forEach(visit);
    if (prims.length > 1) {
      prims.forEach((p) => { const m = doc.createMesh().addPrimitive(p.clone()); node.addChild(doc.createNode(clean(node.getName() + '_' + ((p.getMaterial() && p.getMaterial().getName()) || 'plain'), 'piece')).setMesh(m)); });
      node.setMesh(null);
    }
  };
  scene.listChildren().forEach(visit);
  // (three.js renames a node that shares a name with a mesh, so meshes get names no node has)
  root.listMeshes().forEach((m, i) => m.setName('shape_' + i));
  root.setDefaultScene(scene);
  return scene;
}

// Which way the nose points, from what the parts are called and where the wheels and glass sit. votes > 0: towards +
export function findNose(list, axis) {
  const all = boxOf(list), centre = midOf(all)[axis], long = sizeOf(all)[axis], votes = [];
  const vote = (why, side, weight) => { if (Math.abs(side) > 0.02 * long) votes.push({ why, to: Math.sign(side), weight }); };
  const named = (re, not) => list.filter((p) => p.path.some((n) => re.test(n)) || re.test(p.material)).filter((p) => !p.path.some((n) => not.test(n)) && !not.test(p.material));
  const mean = (l) => l.reduce((n, p) => n + (p.min[axis] + p.max[axis]) / 2 * p.tris, 0) / triCount(l) - centre;
  const f = named(FRONT, REAR), r = named(REAR, FRONT);
  if (f.length) vote('parts named as front', mean(f), 0.5); if (r.length) vote('parts named as rear', -mean(r), 0.4);
  // on nearly every car the highest point is behind the middle and the front of the cabin slopes more than the back
  const glass = list.filter((p) => /glass|window|vidro|windshield/i.test(p.material + ' ' + p.name) && p.min[1] > all.min[1] + 0.3 * (all.max[1] - all.min[1]));
  if (glass.length) vote('the cabin sits towards the back', -mean(glass), 0.15);
  const sum = votes.reduce((n, v) => n + v.to * v.weight, 0), total = votes.reduce((n, v) => n + v.weight, 0);
  return { to: sum >= 0 ? 1 : -1, sure: total ? Math.min(1, Math.abs(sum) / Math.max(total, 0.5)) : 0, why: votes.map((v) => v.why) };
}

// real: { length, width, height, wheelbase } of the real car in millimetres, with the page it came from (or null)
export function normalise(doc, real) {
  const scene = tidyNames(doc), flags = [], first = pieces(doc);
  if (!first.length) throw new Error('there is no 3D shape in it');
  // size from the solid pieces: a floor or shadow sheet is a few triangles a long way out
  const total = triCount(first), solid = first.filter((p) => p.tris >= total * 0.002), box = boxOf(solid), size = sizeOf(box);
  const up = size[1] <= Math.max(size[0], size[2]) ? 1 : 0;
  if (!up) flags.push({ kind: 'size', text: 'The model may be lying on its side or nose: it is taller than it is long.' });
  const along = size[0] > size[2] ? 0 : 2, nose = findNose(solid, along);
  if (nose.sure < 0.5) flags.push({ kind: 'facing', text: 'Not sure which end is the front. Check the "front" picture.' });
  let scale = real && real.length ? real.length / 1000 / size[along] : 0;
  if (!scale) { scale = [1, 100, 0.01, 0.001, 0.0254, 1000].find((k) => size[along] * k > 3 && size[along] * k < 6) || 4.4 / size[along]; flags.push({ kind: 'size', text: 'We have no real length for this car, so its size is a guess (' + (size[along] * scale).toFixed(2) + ' m).' }); }

  // sheets and markers well outside the car
  const reach = size.map((v) => v * 0.25), stray = first.filter((p) => p.tris < total * 0.005 && [0, 1, 2].some((d) => p.min[d] < box.min[d] - reach[d] || p.max[d] > box.max[d] + reach[d]));
  stray.forEach((p) => p.node.setMesh(null));
  if (stray.length) flags.push({ kind: 'stray', text: stray.length + ' loose piece' + (stray.length > 1 ? 's' : '') + ' well outside the car taken out: ' + stray.map((p) => p.name).slice(0, 5).join(', ') + '.' });

  // a flat sheet on the ground is a painted shadow, a floor, or a strip lying beside the car. We draw our own
  const sheet = first.filter((p) => !stray.includes(p) && (p.max[1] - p.min[1]) * scale < 0.03 && (p.max[1] - box.min[1]) * scale < 0.06 && !ROUND.test(p.name + ' ' + p.material + ' ' + p.path.join(' ')));
  sheet.forEach((p) => p.node.setMesh(null)); if (sheet.length) flags.push({ kind: 'stray', text: (sheet.length > 1 ? sheet.length + ' flat sheets' : 'A flat sheet') + ' on the ground taken out: ' + sheet.map((p) => p.name).slice(0, 5).join(', ') + '.' });

  // one node above everything holds the whole change, so nothing inside the model has to be rewritten
  const angle = along === 2 ? (nose.to > 0 ? 0 : Math.PI) : nose.to > 0 ? -Math.PI / 2 : Math.PI / 2;
  const car = doc.createNode('car').setRotation([0, Math.sin(angle / 2), 0, Math.cos(angle / 2)]).setScale([scale, scale, scale]);
  scene.listChildren().forEach((n) => { if (n !== car) car.addChild(n); }); scene.addChild(car);
  const now = pieces(doc), body = boxOf(now.filter((p) => p.tris >= total * 0.002)), round = now.filter((p) => ROUND.test(p.name) || ROUND.test(p.material) || p.path.some((n) => ROUND.test(n)));
  const mid = midOf(body), floor = Math.min(...(round.length ? round : now).map((p) => p.min[1]));
  car.setTranslation([-mid[0], -floor, -mid[2]]);

  const done = pieces(doc), end = sizeOf(boxOf(done.filter((p) => p.tris >= total * 0.002))), mm = (v) => Math.round(v * 1000);
  const measured = { length: mm(end[2]), width: mm(end[0]), height: mm(end[1]) };
  if (real) for (const k of ['width', 'height']) if (real[k]) {
    // mirrors stick out past the width a maker quotes
    const off = measured[k] / real[k] - 1; if (off > (k === 'width' ? 0.2 : NEAR) || off < -NEAR) flags.push({ kind: 'size', text: 'With the length right, the ' + k + ' is ' + measured[k] + ' mm but the real car is ' + real[k] + ' mm.' });
  }
  if (Math.abs(floor - now.reduce((m, p) => Math.min(m, p.min[1]), Infinity)) > 0.03) flags.push({ kind: 'ground', text: 'Something hangs lower than the tyres. Check the side picture.' });
  return { scale: +scale.toFixed(6), nose: { ...nose, sure: +nose.sure.toFixed(2) }, measured, real: real || null, flags };
}
