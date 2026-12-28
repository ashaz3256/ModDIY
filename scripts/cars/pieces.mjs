// A car model as a flat list of pieces with their corners where they really are, plus the small geometry tools the other
// steps share. "Car space" is metres, y up, nose towards +z, the car's own left towards +x, tyres on y = 0.
export const mul = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

// Every drawn piece: { node, prim, name, path, material, tris, pos (Float32Array, x y z per corner), idx, min, max }
export function pieces(doc) {
  const out = [], root = doc.getRoot(), parents = new Map();
  const walk = (node, path) => {
    const names = [node.getName() || '', ...path], mesh = node.getMesh();
    if (mesh) {
      const m = node.getWorldMatrix();
      mesh.listPrimitives().forEach((prim, k) => {
        if (prim.getMode() !== 4) return;
        const a = prim.getAttribute('POSITION'), ix = prim.getIndices(); if (!a) return;
        const n = a.getCount(), pos = new Float32Array(n * 3), v = [0, 0, 0], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < n; i++) { a.getElement(i, v); const p = mul(m, v[0], v[1], v[2]); for (let d = 0; d < 3; d++) { pos[i * 3 + d] = p[d]; if (p[d] < min[d]) min[d] = p[d]; if (p[d] > max[d]) max[d] = p[d]; } }
        const idx = ix ? Uint32Array.from(ix.getArray()) : Uint32Array.from({ length: n - n % 3 }, (_, i) => i), mat = prim.getMaterial();
        out.push({ node, prim, k, name: names[0], parent: names[1] || '', path: names, material: mat ? mat.getName() : '', mat, tris: idx.length / 3, pos, idx, min, max });
      });
    }
    for (const c of node.listChildren()) { parents.set(c, node); walk(c, names); }
  };
  for (const s of root.listScenes()) for (const n of s.listChildren()) walk(n, []);
  return out;
}
export const triCount = (list) => list.reduce((n, p) => n + p.tris, 0);
export const boxOf = (list) => ({ min: [0, 1, 2].map((d) => Math.min(...list.map((p) => p.min[d]))), max: [0, 1, 2].map((d) => Math.max(...list.map((p) => p.max[d]))) });
export const sizeOf = (b) => b.max.map((v, d) => v - b.min[d]);
export const midOf = (b) => b.max.map((v, d) => (v + b.min[d]) / 2);

// The connected parts of a piece. Corners at the same place (to a tenth of a millimetre) count as one, so a surface that
// is only cut for its texture stays whole. Returns { of: part number per triangle, list: [{ tris, min, max }] }
export function islands(p, grid = 1e4) {
  const n = p.pos.length / 3, size = 1 << Math.ceil(Math.log2(Math.max(16, n * 2))), slot = new Int32Array(size).fill(-1), id = new Int32Array(n), q = new Int32Array(n * 3);
  for (let i = 0; i < n * 3; i++) q[i] = Math.round(p.pos[i] * grid);
  for (let i = 0; i < n; i++) {
    let h = (Math.imul(q[i * 3], 73856093) ^ Math.imul(q[i * 3 + 1], 19349663) ^ Math.imul(q[i * 3 + 2], 83492791)) & (size - 1);
    for (;;) { const j = slot[h]; if (j < 0) { slot[h] = i; id[i] = i; break; } if (q[j * 3] === q[i * 3] && q[j * 3 + 1] === q[i * 3 + 1] && q[j * 3 + 2] === q[i * 3 + 2]) { id[i] = j; break; } h = (h + 1) & (size - 1); }
  }
  const par = Int32Array.from({ length: n }, (_, i) => i), top = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < p.idx.length; t += 3) { const a = top(id[p.idx[t]]); par[top(id[p.idx[t + 1]])] = a; par[top(id[p.idx[t + 2]])] = a; }
  const number = new Map(), list = [], of = new Int32Array(p.idx.length / 3);
  for (let t = 0; t < of.length; t++) {
    const g = top(id[p.idx[t * 3]]); let k = number.get(g);
    if (k === undefined) { k = list.length; number.set(g, k); list.push({ tris: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }); }
    of[t] = k; const e = list[k]; e.tris++;
    for (let c = 0; c < 3; c++) for (let d = 0; d < 3; d++) { const v = p.pos[p.idx[t * 3 + c] * 3 + d]; if (v < e.min[d]) e.min[d] = v; if (v > e.max[d]) e.max[d] = v; }
  }
  return { of, list };
}

// How thick a shape is at its thinnest, over how long it is: near 0 for anything flat, however it leans; near 1 for a ball
const AROUND = Array.from({ length: 160 }, (_, i) => { const y = 1 - i / 159, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
export function thinness(p, tris) {
  const at = [...new Set(tris.flatMap((t) => [p.idx[t * 3], p.idx[t * 3 + 1], p.idx[t * 3 + 2]]))], reach = AROUND.map((d) => { let a = Infinity, z = -Infinity; for (const i of at) { const v = p.pos[i * 3] * d[0] + p.pos[i * 3 + 1] * d[1] + p.pos[i * 3 + 2] * d[2]; if (v < a) a = v; if (v > z) z = v; } return z - a; });
  return Math.min(...reach) / (Math.max(...reach) || 1);
}
// How much of its outline, seen from the front or the back, a shape fills: about 1 for a plate, much less for a frame or a mesh
export function fills(p, tris) {
  let area = 0; const min = [Infinity, Infinity], max = [-Infinity, -Infinity], P = p.pos;
  for (const t of tris) {
    const [a, b, c] = [p.idx[t * 3] * 3, p.idx[t * 3 + 1] * 3, p.idx[t * 3 + 2] * 3]; area += Math.abs((P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1])) / 2;
    for (const i of [a, b, c]) for (const d of [0, 1]) { if (P[i + d] < min[d]) min[d] = P[i + d]; if (P[i + d] > max[d]) max[d] = P[i + d]; }
  }
  return area / ((max[0] - min[0]) * (max[1] - min[1]) || 1);
}

// The car drawn flat from one side with no graphics card: for each dot, how near the surface is and which piece it is.
// This is how the pipeline knows what can be seen from outside, and how far a slimmed-down car is from the original.
// side: front, rear, left, right or top. step: metres per dot
const LOOK = { front: [0, 1, 2, 1], rear: [0, 1, 2, -1], left: [2, 1, 0, 1], right: [2, 1, 0, -1], top: [0, 2, 1, 1] };
export const SIDES = Object.keys(LOOK);
export function drawFlat(list, side, box, step = 0.006) {
  const [ax, ay, az, sign] = LOOK[side], x0 = box.min[ax], y0 = box.min[ay], w = Math.ceil((box.max[ax] - x0) / step) + 2, h = Math.ceil((box.max[ay] - y0) / step) + 2;
  const depth = new Float32Array(w * h).fill(-Infinity), who = new Int32Array(w * h).fill(-1), tri = new Int32Array(w * h).fill(-1);
  list.forEach((p, id) => {
    const P = p.pos, I = p.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const xa = (P[a + ax] - x0) / step, ya = (P[a + ay] - y0) / step, xb = (P[b + ax] - x0) / step, yb = (P[b + ay] - y0) / step, xc = (P[c + ax] - x0) / step, yc = (P[c + ay] - y0) / step;
      const area = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya); if (Math.abs(area) < 1e-9) continue;
      const za = P[a + az] * sign, zb = P[b + az] * sign, zc = P[c + az] * sign;
      const xl = Math.max(0, Math.ceil(Math.min(xa, xb, xc) - 0.5)), xh = Math.min(w - 1, Math.floor(Math.max(xa, xb, xc) - 0.5)), yl = Math.max(0, Math.ceil(Math.min(ya, yb, yc) - 0.5)), yh = Math.min(h - 1, Math.floor(Math.max(ya, yb, yc) - 0.5));
      for (let y = yl; y <= yh; y++) for (let x = xl; x <= xh; x++) {
        const px = x + 0.5, py = y + 0.5, u = ((xb - px) * (yc - py) - (xc - px) * (yb - py)) / area, v = ((xc - px) * (ya - py) - (xa - px) * (yc - py)) / area, q = 1 - u - v;
        if (u < 0 || v < 0 || q < 0) continue;
        const z = u * za + v * zb + q * zc, k = y * w + x; if (z > depth[k]) { depth[k] = z; who[k] = id; tri[k] = t / 3; }
      }
    }
  });
  return { side, w, h, step, depth, who, tri };
}
export const drawAll = (list, box = boxOf(list), step) => Object.fromEntries(SIDES.map((s) => [s, drawFlat(list, s, box, step)]));

// How far a slimmed-down car is from the original, seen from all five sides. outline: share of dots that are car in one and
// not the other. typical / worst: how far the surface moved, in millimetres (median, and the 98th in every 100 dots)
export function compareCars(before, after, step = 0.006) {
  const box = boxOf(before); let edge = 0, car = 0; const moved = [];
  for (const s of SIDES) {
    const a = drawFlat(before, s, box, step), b = drawFlat(after, s, box, step);
    for (let i = 0; i < a.depth.length; i++) {
      const A = a.who[i] >= 0, B = b.who[i] >= 0; if (!A && !B) continue; car++;
      if (A !== B) edge++; else moved.push(Math.abs(a.depth[i] - b.depth[i]) * 1000);
    }
  }
  moved.sort((x, y) => x - y); const at = (q) => +(moved[Math.min(moved.length - 1, Math.floor(moved.length * q))] || 0).toFixed(1);
  return { outline: +(edge / car).toFixed(4), typical: at(0.5), p90: at(0.9), worst: at(0.98) };
}
// The share of its outline, seen from the front, that a shape really covers: near 1 for a plain panel, about a half for four rings or
// a star. (fills counts the back of a shape as well, so it cannot tell these apart)
export function covers(p, tris, W = 48, H = 24) {
  const P = p.pos, at = tris.map((t) => [0, 1, 2].map((k) => { const i = p.idx[t * 3 + k] * 3; return [P[i], P[i + 1]]; })), all = at.flat(), lo = [0, 1].map((d) => Math.min(...all.map((v) => v[d]))), hi = [0, 1].map((d) => Math.max(...all.map((v) => v[d])));
  const hit = new Uint8Array(W * H), sx = W / (hi[0] - lo[0] || 1), sy = H / (hi[1] - lo[1] || 1);
  for (const t of at) {
    const [a, b, c] = t.map(([x, y]) => [(x - lo[0]) * sx, (y - lo[1]) * sy]), area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(area) < 1e-9) continue;
    const x1 = Math.min(W - 1, Math.floor(Math.max(a[0], b[0], c[0]))), y1 = Math.min(H - 1, Math.floor(Math.max(a[1], b[1], c[1])));
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= y1; y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= x1; x++) {
      const q = [x + 0.5, y + 0.5], u = ((b[0] - q[0]) * (c[1] - q[1]) - (c[0] - q[0]) * (b[1] - q[1])) / area, v = ((c[0] - q[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (c[1] - q[1])) / area; if (u >= 0 && v >= 0 && u + v <= 1) hit[y * W + x] = 1;
    }
  }
  return hit.reduce((n, v) => n + v, 0) / (W * H);
}
