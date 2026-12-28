// Makes every car's wheels the same to work with, before anything looks for them. Models come with the four tyres in one piece, the
// rims in another, or the front wheels turned as if parked. Here each corner gets one node of its own, wheel_FL to wheel_RR, with
// its middle at the middle of the wheel and everything that turns with it inside, pointing straight ahead.
import { compactPrimitive } from '@gltf-transform/functions';
import { wheelish } from './detect.mjs';
import { boxOf, midOf, pieces } from './pieces.mjs';

export const CORNERS = ['FL', 'FR', 'RL', 'RR'];
const TURNED = 1.5, MOST = 45;                          // degrees: less than this is straight, more is not a steered wheel but a mistake of ours
const times = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], turn = (a) => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];

// Which way a wheel points, in degrees: seen from above it is a long thin shape, and the thin way is the axle
export function steer(list) {
  const [cx, , cz] = midOf(boxOf(list)); let xx = 0, zz = 0, xz = 0;
  for (const p of list) for (let i = 0; i < p.pos.length; i += 3) { const x = p.pos[i] - cx, z = p.pos[i + 2] - cz; xx += x * x; zz += z * z; xz += x * z; }
  const long = 0.5 * Math.atan2(2 * xz, zz - xx);          // from straight ahead (+z) towards +x
  return long * 180 / Math.PI;
}

// Returns { ok, split, turned: { FL: degrees, … } }. When it cannot be done without bending something, the car is left as it was
export function gatherWheels(doc) {
  const list = pieces(doc), all = boxOf(list), mid = midOf(all), at = { FL: [], FR: [], RL: [], RR: [] }, corner = (x, z) => (z > mid[2] ? 'F' : 'R') + (x > mid[0] ? 'L' : 'R'), jobs = []; let split = 0;
  for (const p of wheelish(list)) {
    const parts = { FL: [], FR: [], RL: [], RR: [] };
    for (let t = 0; t < p.idx.length; t += 3) { const m = (d) => (p.pos[p.idx[t] * 3 + d] + p.pos[p.idx[t + 1] * 3 + d] + p.pos[p.idx[t + 2] * 3 + d]) / 3; parts[corner(m(0), m(2))].push(p.idx[t], p.idx[t + 1], p.idx[t + 2]); }
    const used = CORNERS.filter((c) => parts[c].length); if (used.length > 1) split++;
    for (const c of used) at[c].push({ p, idx: used.length > 1 ? parts[c] : null });
  }
  if (CORNERS.some((c) => !at[c].length)) return { ok: false, split: 0, turned: {} };
  const hub = {}, turned = {};
  for (const c of CORNERS) {
    // a piece in several corners counts only with the triangles it has here
    const here = at[c].map(({ p, idx }) => { if (!idx) return p; const pos = new Float32Array(idx.length * 3); idx.forEach((v, i) => { for (let d = 0; d < 3; d++) pos[i * 3 + d] = p.pos[v * 3 + d]; }); const min = [0, 1, 2].map((d) => { let m = Infinity; for (let i = d; i < pos.length; i += 3) if (pos[i] < m) m = pos[i]; return m; }), max = [0, 1, 2].map((d) => { let m = -Infinity; for (let i = d; i < pos.length; i += 3) if (pos[i] > m) m = pos[i]; return m; }); return { pos, min, max }; });
    const box = boxOf(here), deg = steer(here); hub[c] = { mid: midOf(box), box }; turned[c] = Math.abs(deg) > TURNED && Math.abs(deg) < MOST ? +deg.toFixed(1) : 0;
  }
  // whatever sits wholly inside a wheel belongs to it, whatever it is called: a nut, a cap, a brake disc
  const taken = new Set(CORNERS.flatMap((c) => at[c].map((a) => a.p)));
  for (const p of list) if (!taken.has(p)) for (const c of CORNERS) if ([0, 1, 2].every((d) => p.min[d] > hub[c].box.min[d] - 0.005 && p.max[d] < hub[c].box.max[d] + 0.005)) { at[c].push({ p, idx: null }); break; }

  const scene = doc.getRoot().getDefaultScene(), test = doc.createNode('test');
  for (const c of CORNERS) for (const { p, idx } of at[c]) {
    const m = times(times(turn(-turned[c] * Math.PI / 180), move(...hub[c].mid.map((v) => -v))), p.node.getWorldMatrix()); test.setMatrix(m);
    if (test.getMatrix().some((v, i) => Math.abs(v - m[i]) > 1e-4 * Math.max(1, ...m.slice(0, 11).map(Math.abs)))) { test.dispose(); return { ok: false, split: 0, turned: {} }; }
    jobs.push({ c, p, idx, m });
  }
  test.dispose();
  // the hubs hang from the node that turns and sizes the whole car, and undo it, so inside a hub everything is metres, straight ahead
  const car = scene.listChildren().find((n) => n.getName() === 'car'), t = car.getTranslation(), r = car.getRotation(), s = car.getScale()[0], yaw = 2 * Math.atan2(r[1], r[3]), nodes = {}, buffer = doc.getRoot().listBuffers()[0];
  for (const c of CORNERS) { const v = hub[c].mid.map((n, d) => (n - t[d]) / s), k = Math.cos(yaw), q = Math.sin(yaw); nodes[c] = doc.createNode('wheel_' + c).setTranslation([v[0] * k - v[2] * q, v[1], v[0] * q + v[2] * k]).setRotation([0, -r[1], 0, r[3]]).setScale([1 / s, 1 / s, 1 / s]); car.addChild(nodes[c]); }
  const left = new Set();
  for (const { c, p, idx, m } of jobs) {
    const prim = p.prim.clone(); if (idx) { prim.setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(Uint32Array.from(idx))); compactPrimitive(prim); }
    const name = idx ? p.name + '_' + c : p.name; left.add(p);
    nodes[c].addChild(doc.createNode(name).setMatrix(m).setMesh(doc.createMesh('shape_wheel_' + c + '_' + name).addPrimitive(prim)));
  }
  // (a moved piece leaves its old node behind empty, under another name, so that a name still means one thing)
  for (const p of left) { p.node.setMesh(null); p.node.setName('was_' + p.name); }
  return { ok: true, split, turned: Object.fromEntries(Object.entries(turned).filter(([, d]) => d)) };
}
