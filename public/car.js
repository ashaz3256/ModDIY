// Parts-based generic car for the Build Studio. Every mod on the menu is a real part or material here,
// so picking one changes the 3D car straight away. Generic shapes, no maker badges.
// One body is drawn in a fixed space (x runs rear (0) to nose (4.2), y is up, z is across), with the rear of the
// roof line changed per body type (PROFILES below), then scaled to the customer's car's size (buildCar(spec)).
// It stands in for any car we have no 3D model of. buildCar() centres it on the origin.
import * as THREE from 'three';

const AX = [0.74, 3.32], WY = 0.315, RA = 0.372, TRACK = 0.772;
const lerp = THREE.MathUtils.lerp, V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// monotone cubic through [x, y] points: smooth, never overshoots
function curve(pts) {
  const n = pts.length, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return x => {
    if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return ys[i] * (2 * t3 - 3 * t2 + 1) + h * m[i] * (t3 - 2 * t2 + t) + ys[i + 1] * (-2 * t3 + 3 * t2) + h * m[i + 1] * (t3 - t2);
  };
}

// ---- body lines (metres), for the hatchback; PROFILES swaps the rear of the roof line for other body types ----
const HATCH_TOP = [[0.06,0.70],[0.10,0.80],[0.15,0.92],[0.20,1.0],[0.28,1.10],[0.38,1.225],[0.47,1.33],[0.54,1.39],[0.64,1.415],[1.0,1.443],[1.7,1.468],[2.2,1.468],[2.42,1.45],[2.52,1.426],[2.7,1.325],[2.9,1.19],[3.05,1.085],[3.14,1.03],[3.4,0.995],[3.7,0.955],[3.95,0.895],[4.08,0.84],[4.14,0.80]];
const HATCH_RAIL = [[0.06,0.64],[0.2,0.70],[0.54,0.615],[0.85,0.60],[2.3,0.60],[2.52,0.605],[2.85,0.67],[3.14,0.74],[3.5,0.755],[3.9,0.73],[4.08,0.68],[4.14,0.64]];
// the front of every body is the hatchback's, from the windscreen forward
const FRONT_TOP = HATCH_TOP.filter(p => p[0] >= 1.7), FRONT_RAIL = HATCH_RAIL.filter(p => p[0] >= 0.85);
// Body types. top / rail: the roof line and the roof edge's half width from the tail to the B-pillar (x < 1.7).
// glass: where the side windows end at the back (bottom, top). screen: the rear window's x range and the direction it
// faces. spoiler: how the spoiler drawn for the hatch moves (dx, dy, x scale). tail: tail lamp heights.
export const PROFILES = {
  hatchback: { top: HATCH_TOP.filter(p => p[0] < 1.7), rail: HATCH_RAIL.filter(p => p[0] < 0.85), glass: [1.06, 1.36], screen: [0.245, 0.515, [0.7, -0.7]], spoiler: [0, 0, 1], tail: [0.8, 0.94] },
  saloon: { top: [[0.06,0.80],[0.10,0.92],[0.16,1.0],[0.3,1.035],[0.5,1.05],[0.62,1.07],[0.74,1.15],[0.88,1.27],[1.02,1.37],[1.18,1.425],[1.4,1.452]],
    rail: [[0.06,0.66],[0.25,0.74],[0.55,0.735],[0.75,0.66]], glass: [1.2, 1.4], screen: [0.66, 1.12, [0.6, -0.8]], spoiler: [-0.24, -0.36, 0.7], tail: [0.84, 0.99] },
  estate: { top: [[0.06,0.72],[0.09,0.85],[0.13,1.0],[0.18,1.15],[0.24,1.28],[0.3,1.37],[0.36,1.415],[0.5,1.44],[1.0,1.455],[1.4,1.462]],
    rail: [[0.06,0.64],[0.2,0.66],[0.4,0.625]], glass: [0.42, 0.52], screen: [0.15, 0.33, [0.9, -0.44]], spoiler: [-0.09, 0.03, 1], tail: [0.8, 0.94] },
  coupe: { top: [[0.06,0.80],[0.12,0.93],[0.2,1.0],[0.32,1.05],[0.5,1.13],[0.7,1.24],[0.9,1.33],[1.1,1.40],[1.3,1.44]],
    rail: [[0.06,0.66],[0.25,0.73],[0.5,0.70],[0.75,0.63]], glass: [1.25, 1.45], screen: [0.5, 1.12, [0.5, -0.86]], spoiler: [-0.24, -0.33, 0.7], tail: [0.84, 0.99] },
};
// other shapes the scan or the request form can name, drawn as the closest of the four (SUVs and vans are taller)
export const BODY_ALIASES = { suv: 'estate', mpv: 'estate', van: 'estate', pickup: 'saloon', convertible: 'coupe', other: 'hatchback' };
let top, rail, railW, profile;
function useProfile(type) {
  profile = PROFILES[type] || PROFILES.hatchback;
  top = curve([...profile.top, ...FRONT_TOP]); railW = curve([...profile.rail, ...FRONT_RAIL]); rail = x => top(x) - crown(x);
}
const crown = curve([[0.06,0.03],[0.54,0.04],[0.75,0.055],[2.4,0.055],[2.52,0.05],[3.14,0.04],[4.14,0.035]]);
const belt = curve([[0.06,0.60],[0.12,0.74],[0.2,0.90],[0.3,0.975],[0.5,1.0],[1.2,0.985],[2.0,0.965],[2.6,0.95],[3.0,0.94],[3.14,0.93],[3.5,0.905],[3.8,0.865],[4.0,0.81],[4.14,0.74]]);
const beltW = curve([[0.06,0.74],[0.12,0.79],[0.25,0.845],[0.5,0.88],[0.9,0.89],[3.2,0.89],[3.55,0.882],[3.8,0.86],[3.98,0.81],[4.09,0.74],[4.14,0.68]]);
function bottomY(x) {
  for (const xc of AX) { const dx = x - xc; if (Math.abs(dx) <= RA + 1e-6) return WY + Math.sqrt(Math.max(0, RA * RA - dx * dx)); }
  return x < 0.5 ? 0.27 : x > 3.5 ? 0.2 : 0.17;
}
const TUCK = 0.05, LEAN = 0.032, SH = 0.14;
// side of the body: widest at the shoulder line, leaning in above it and tucking under towards the sill
const sideAt = (wB, yB, y) => { const yS = yB - SH; return y >= yS ? wB - LEAN * Math.pow((y - yS) / SH, 1.4) : wB - TUCK * Math.pow((yS - y) / (yS - 0.17), 2); };
const sideZ = (x, y) => sideAt(beltW(x), belt(x), y);

// half cross-section at x, from the inner flange at the bottom up to the roof centreline: [z, y]
const N1 = 9, N2 = 18, H = 1 + N1 + N2 + 1;
function section(x, ins = 0) {
  const yb = bottomY(x) + ins, wB = beltW(x) - ins, wR = railW(x) - ins * 0.85, yC = top(x) - ins * 0.55, yR = yC - crown(x);
  const yB = Math.min(belt(x), yR - 0.035);
  const side = y => sideAt(wB, yB, Math.min(y, yB)), wC = wB - LEAN;
  const pts = [[side(yb) - 0.07, yb]];
  for (let j = 0; j < N1; j++) { const y = lerp(yb, yB, j / N1); pts.push([side(y), y]); }
  const P = (z, y) => V3(0, y, z);
  const cr = new THREE.CatmullRomCurve3([
    P(side(yB - 0.06), yB - 0.06), P(wC, yB), P(lerp(wC, wR, 0.5) + 0.012, lerp(yB, yR, 0.5)), P(lerp(wC, wR, 0.88), lerp(yB, yR, 0.88)),
    P(wR * 0.9, lerp(yR, yC, 0.42)), P(wR * 0.5, lerp(yR, yC, 0.85)), P(0, yC), P(-wR * 0.5, lerp(yR, yC, 0.85)),
  ], false, 'centripetal');
  for (let j = 0; j <= N2; j++) { const p = cr.getPoint(lerp(1 / 7, 6 / 7, j / N2)); pts.push([j === N2 ? 0 : p.z, p.y]); }
  return pts;
}

function bodyGeometry() {
  let xs = [];
  for (let x = 0.07; x <= 4.13 + 1e-6; x += 0.04) xs.push(x);
  const arch = [];
  for (const xc of AX) { for (let i = 0; i <= 26; i++) arch.push(xc + RA * Math.cos(Math.PI * i / 26)); arch.push(xc - RA - 0.005, xc + RA + 0.005); }
  xs = xs.filter(x => !arch.some(a => Math.abs(a - x) < 0.012)).concat(arch).sort((a, b) => a - b);

  const pos = [], idx = [], K = 2 * H - 1, R = 0.07, FIL = [1, 2, 3, 4].map(i => i * Math.PI / 8);
  const ring = (x, ins, xp) => { const h = section(x, ins); for (let k = 0; k < H; k++) pos.push(xp, h[k][1], h[k][0]); for (let k = H - 2; k >= 0; k--) pos.push(xp, h[k][1], -h[k][0]); };
  let n = 0;
  for (const t of [...FIL].reverse()) { ring(0.07, R * (1 - Math.cos(t)), 0.07 - R * Math.sin(t)); n++; }
  for (const x of xs) { ring(x, 0, x); n++; }
  for (const t of FIL) { ring(4.13, R * (1 - Math.cos(t)), 4.13 + R * Math.sin(t)); n++; }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < K - 1; k++) { const a = i * K + k, b = a + 1, c = a + K, d = c + 1; idx.push(a, c, b, b, c, d); }

  // end caps: straight rows between mirrored ring points, with a little bow so the nose and tail aren't dead flat
  const cap = (ringI, dir, bow) => {
    const base = ringI * K, NC = 14, rows = [];
    const wMax = Math.max(...Array.from({ length: H }, (_, k) => Math.abs(pos[(base + k) * 3 + 2])));
    for (let k = 1; k < H; k++) {
      const a = base + k, b = base + K - 1 - k, row = [a];
      const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2], w = Math.abs(az) / wMax;
      for (let s = 1; s < NC; s++) { const t = s / NC; pos.push(ax + dir * bow * (1 - (2 * t - 1) ** 2) * Math.pow(w, 1.5), ay, lerp(az, -az, t)); row.push(pos.length / 3 - 1); }
      row.push(b); rows.push(row);
    }
    for (let r = 0; r < rows.length - 1; r++) for (let s = 0; s < NC; s++) {
      const a = rows[r][s], b = rows[r][s + 1], c = rows[r + 1][s], d = rows[r + 1][s + 1];
      if (dir > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  };
  cap(n - 1, 1, 0.045); cap(0, -1, 0.03);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// Drops flat features onto the body: for a direction, finds the first point of the body a ray would meet.
class Projector {
  constructor(geo, dir) {
    this.d = dir.clone().normalize();
    const up = Math.abs(this.d.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0);
    this.a = V3().crossVectors(up, this.d).normalize(); this.b = V3().crossVectors(this.d, this.a).normalize();
    const p = geo.attributes.position, n = p.count, v = V3();
    const A = this.A = new Float32Array(n), B = this.B = new Float32Array(n), C = this.C = new Float32Array(n);
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i); A[i] = v.dot(this.a); B[i] = v.dot(this.b); C[i] = v.dot(this.d); a0 = Math.min(a0, A[i]); a1 = Math.max(a1, A[i]); b0 = Math.min(b0, B[i]); b1 = Math.max(b1, B[i]); }
    const G = this.G = 72; this.a0 = a0; this.b0 = b0; this.sa = G / (a1 - a0 + 1e-6); this.sb = G / (b1 - b0 + 1e-6);
    this.bins = Array.from({ length: G * G }, () => []); this.idx = geo.index.array;
    for (let t = 0; t < this.idx.length; t += 3) {
      const i = this.idx[t], j = this.idx[t + 1], k = this.idx[t + 2];
      const u0 = Math.max(0, Math.floor((Math.min(A[i], A[j], A[k]) - a0) * this.sa)), u1 = Math.min(G - 1, Math.floor((Math.max(A[i], A[j], A[k]) - a0) * this.sa));
      const v0 = Math.max(0, Math.floor((Math.min(B[i], B[j], B[k]) - b0) * this.sb)), v1 = Math.min(G - 1, Math.floor((Math.max(B[i], B[j], B[k]) - b0) * this.sb));
      for (let u = u0; u <= u1; u++) for (let w = v0; w <= v1; w++) this.bins[u * G + w].push(t);
    }
  }
  hit(p) {
    const pa = p.dot(this.a), pb = p.dot(this.b), G = this.G, u = Math.floor((pa - this.a0) * this.sa), w = Math.floor((pb - this.b0) * this.sb);
    if (u < 0 || w < 0 || u >= G || w >= G) return null;
    const { A, B, C, idx } = this; let best = Infinity;
    for (const t of this.bins[u * G + w]) {
      const i = idx[t], j = idx[t + 1], k = idx[t + 2];
      const d = (B[j] - B[k]) * (A[i] - A[k]) + (A[k] - A[j]) * (B[i] - B[k]); if (Math.abs(d) < 1e-12) continue;
      const w0 = ((B[j] - B[k]) * (pa - A[k]) + (A[k] - A[j]) * (pb - B[k])) / d, w1 = ((B[k] - B[i]) * (pa - A[k]) + (A[i] - A[k]) * (pb - B[k])) / d, w2 = 1 - w0 - w1;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
      const c = w0 * C[i] + w1 * C[j] + w2 * C[k]; if (c < best) best = c;
    }
    return best === Infinity ? null : V3().addScaledVector(this.a, pa).addScaledVector(this.b, pb).addScaledVector(this.d, best);
  }
}

// A patch that follows the body. fn(u, v) gives a rough point; it is snapped onto the surface and lifted a few mm.
function decal(proj, fn, nu, nv, mat, lift = 0.003, round = 0) {
  const pos = [], uv = [], ok = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    let u = i / nu, v = j / nv;
    if (round) { const U = 2 * u - 1, W = 2 * v - 1; u = (U * Math.sqrt(1 - round * W * W / 2) + 1) / 2; v = (W * Math.sqrt(1 - round * U * U / 2) + 1) / 2; }
    const h = proj.hit(fn(u, v)); ok.push(!!h);
    if (h) { h.addScaledVector(proj.d, -lift); pos.push(h.x, h.y, h.z); } else pos.push(0, 0, 0);
    uv.push(i / nu, j / nv);
  }
  const P = i => V3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), nrm = V3();
  const tri = (a, b, c) => { nrm.crossVectors(P(b).sub(P(a)), P(c).sub(P(a))); if (nrm.dot(proj.d) > 0) idx.push(a, c, b); else idx.push(a, b, c); };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    if (ok[a] && ok[b] && ok[c] && ok[d]) { tri(a, b, c); tri(b, d, c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.renderOrder = Math.round(lift * 1000); return m;
}

function pattern(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#050506'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#34373c'; g.lineWidth = 5;
  if (kind === 'hex') {
    const r = 21.33, hx = r * Math.sqrt(3);
    for (let row = -1; row < 6; row++) for (let col = -1; col < 5; col++) {
      const cx = col * hx + (row % 2 ? hx / 2 : 0), cy = row * r * 1.5; g.beginPath();
      for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; g[k ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a)); }
      g.closePath(); g.stroke();
    }
  } else { g.lineWidth = 9; for (let y = 16; y < 128; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const PAINTS = {
  stock: { color: 0xb9bdc3, metalness: 0.85, roughness: 0.34, clearcoat: 1 },
  wrap_satin_black: { color: 0x141415, metalness: 0.35, roughness: 0.52, clearcoat: 0 },
  wrap_nardo_grey: { color: 0x858a8d, metalness: 0, roughness: 0.3, clearcoat: 0.7 },
  wrap_deep_blue: { color: 0x123a92, metalness: 0.65, roughness: 0.28, clearcoat: 1 },
  wrap_british_green: { color: 0x0b3f29, metalness: 0.45, roughness: 0.28, clearcoat: 1 },
  wrap_red: { color: 0xb3121b, metalness: 0.45, roughness: 0.28, clearcoat: 1 },
  wrap_white: { color: 0xe9eaec, metalness: 0.2, roughness: 0.28, clearcoat: 1 },
};
const WHEELS = {
  stock: { style: 'twin5', color: 0xb4b8be, roughness: 0.3 },
  wheels_gloss_black: { style: 'multi', color: 0x0a0a0b, roughness: 0.16 },
  wheels_bronze: { style: 'multi', color: 0x8c6335, roughness: 0.42 },
  wheels_silver: { style: 'five', color: 0xe2e5e9, roughness: 0.18 },
};

function wheel(spec, mats) {
  const g = new THREE.Group(), rim = new THREE.MeshStandardMaterial({ color: spec.color, metalness: 0.92, roughness: spec.roughness });
  const lathe = (pts, mat) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 56), mat); m.rotation.x = Math.PI / 2; return m; };
  g.add(lathe([[0.226,-0.1],[0.288,-0.108],[0.307,-0.096],[0.315,-0.07],[0.315,0.07],[0.307,0.096],[0.288,0.108],[0.226,0.1]], mats.tyre));
  const barrel = lathe([[0.229,-0.106],[0.222,-0.094],[0.204,-0.078],[0.2,0.05],[0.21,0.088],[0.231,0.106]], rim); barrel.material = rim.clone(); barrel.material.side = THREE.DoubleSide; g.add(barrel);
  const spoke = (w0, w1, r0, r1, ang, depth = 0.022) => {
    const s = new THREE.Shape([[-w0 / 2, r0], [w0 / 2, r0], [w1 / 2, r1], [-w1 / 2, r1]].map(p => new THREE.Vector2(p[0], p[1])));
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }), rim);
    m.rotation.z = ang; m.position.z = 0.062; return m;
  };
  const T = Math.PI * 2;
  if (spec.style === 'twin5') for (let k = 0; k < 5; k++) for (const o of [-0.17, 0.17]) g.add(spoke(0.03, 0.022, 0.03, 0.212, k * T / 5 + o));
  if (spec.style === 'multi') for (let k = 0; k < 15; k++) g.add(spoke(0.02, 0.014, 0.04, 0.212, k * T / 15));
  if (spec.style === 'five') for (let k = 0; k < 5; k++) g.add(spoke(0.085, 0.05, 0.02, 0.212, k * T / 5, 0.026));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.05, 28), rim); hub.rotation.x = Math.PI / 2; hub.position.z = 0.07; g.add(hub);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.014, 40), mats.disc); disc.rotation.x = Math.PI / 2; disc.position.z = 0.02; g.add(disc);
  const cal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.05), mats.caliper); cal.position.set(-0.13, 0.03, 0.03); g.add(cal);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// The standard size of the drawn body, in metres: what the scale in buildCar is measured from.
export const BASE = { length: 4.2, width: 1.78, height: 1.468 };
// spec: { type: 'hatchback' | 'saloon' | 'estate' | 'coupe' | an alias, length, width, height } in metres (any left out:
// the standard size). Sizes are kept to a range the shape still looks right at.
export function bodySpec(spec = {}) {
  const raw = String(spec.type || 'hatchback').toLowerCase(), type = PROFILES[raw] ? raw : BODY_ALIASES[raw] || 'hatchback';
  const tall = raw === 'suv' || raw === 'van' || raw === 'mpv' || raw === 'pickup';
  const num = (v, d, lo, hi) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const length = num(spec.length, type === 'saloon' ? 4.6 : type === 'estate' ? 4.55 : type === 'coupe' ? 4.4 : 4.2, 3.4, 5.2);
  const width = num(spec.width, tall ? 1.85 : 1.78, 1.6, 2.0);
  const height = num(spec.height, tall ? 1.68 : type === 'coupe' ? 1.36 : 1.468, 1.25, 1.95);
  return { type, shape: raw, length, width, height };
}
export function buildCar(spec) {
  const B = bodySpec(spec); useProfile(B.type);
  const sx = B.length / BASE.length, sy = B.height / BASE.height, sz = B.width / BASE.width;
  // the customer's own colours (from their photos) replace the stock silver paint and rims; mods still override them
  const hex = v => /^#[0-9a-f]{6}$/i.test(v || '') ? parseInt(v.slice(1), 16) : null;
  const ownPaint = hex(spec?.paint), ownWheels = hex(spec?.wheels);
  const STOCK_PAINT = ownPaint === null ? PAINTS.stock : { ...PAINTS.stock, color: ownPaint };
  const STOCK_WHEELS = ownWheels === null ? WHEELS.stock : { ...WHEELS.stock, color: ownWheels };
  const root = new THREE.Group(), car = new THREE.Group(), body = new THREE.Group(), wheels = new THREE.Group();
  const rugged = ['suv', 'van', 'mpv', 'pickup'].includes(B.shape);
  // SUVs sit higher on bigger wheels: the body is lifted and the wheels grow to stay on the ground, filling the arches
  const LIFT = rugged ? 0.045 : 0, WK = (WY * sy + LIFT) / (WY * sy);
  car.position.x = -B.length / 2; root.add(car); car.add(body, wheels);
  // the body is scaled to the car's size; the wheels keep their shape and grow with the height, so they stay round and fill the arches
  body.scale.set(sx, sy, sz); body.position.y = LIFT;
  const std = (o, cls = THREE.MeshStandardMaterial) => new cls({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...o });
  const M = {
    paint: new THREE.MeshPhysicalMaterial({ ...PAINTS.stock, clearcoatRoughness: 0.06 }),
    glass: std({ color: 0x0a0e12, metalness: 0.35, roughness: 0.2, envMapIntensity: 0.45 }, THREE.MeshPhysicalMaterial),
    glassRear: std({ color: 0x0a0e12, metalness: 0.35, roughness: 0.2, envMapIntensity: 0.45 }, THREE.MeshPhysicalMaterial),
    gloss: std({ color: 0x07080a, roughness: 0.22, metalness: 0.3 }), matte: std({ color: 0x0e0f10, roughness: 0.8 }), line: std({ color: 0x030303, roughness: 1 }),
    trim: std({ color: 0xe6e9ed, metalness: 1, roughness: 0.14 }), chrome: std({ color: 0xe6e9ed, metalness: 1, roughness: 0.12 }),
    lamp: std({ color: 0xc9d1d8, metalness: 1, roughness: 0.2, emissive: 0x20262b }), lens: std({ color: 0x3a444d, metalness: 1, roughness: 0.05 }), amber: std({ color: 0xd9861a, roughness: 0.3, metalness: 0.4 }), lampSmoke: std({ color: 0x14171b, metalness: 0.8, roughness: 0.15 }),
    drl: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.3, 3.6), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    bulb: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.5, 1.6), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    tail: std({ color: 0x7a0c12, emissive: 0xa80e16, emissiveIntensity: 0.4, roughness: 0.18, metalness: 0.3 }), tailLit: std({ color: 0xff3a30, emissive: 0xff2a22, emissiveIntensity: 1.1, roughness: 0.3 }), red: std({ color: 0xc8141c, emissive: 0x8a0a10, emissiveIntensity: 0.5, roughness: 0.4 }),
    plateW: std({ color: 0xf0f0ea, roughness: 0.5 }), plateY: std({ color: 0xe6bf1e, roughness: 0.5 }),
    hex: std({ color: 0xffffff, map: pattern('hex'), roughness: 0.5 }), slat: std({ color: 0xffffff, map: pattern('slat'), roughness: 0.5 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.9 }), disc: new THREE.MeshStandardMaterial({ color: 0x5b5f64, metalness: 0.9, roughness: 0.4 }),
    caliper: new THREE.MeshStandardMaterial({ color: 0x2a2c2f, roughness: 0.6 }),
  };

  // shell, plus a black inside so nothing shows through the arches
  const geo = bodyGeometry();
  const shell = new THREE.Mesh(geo, M.paint); shell.castShadow = shell.receiveShadow = true; body.add(shell);
  body.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x020202, side: THREE.BackSide })));

  const add = (m, to = body) => { to.add(m); return m; };
  const grp = () => add(new THREE.Group());
  const D = { side: s => V3(0, 0, -s), front: V3(-1, 0, 0), rear: V3(1, 0, 0), frontD: s => V3(-0.77, 0, -s * 0.64), rearD: s => V3(0.77, 0, -s * 0.64), screen: V3(-0.55, -0.83, 0), back: V3(profile.screen[2][0], profile.screen[2][1], 0) };
  const pF = new Projector(geo, D.front), pR = new Projector(geo, D.rear), pW = new Projector(geo, D.screen), pB = new Projector(geo, D.back);
  const noseX = z => 4.2 - (z > 0.6 ? 0.25 * Math.pow((z - 0.6) / 0.23, 1.6) : 0), tailX = z => (z > 0.6 ? 0.2 * Math.pow((z - 0.6) / 0.25, 1.6) : 0);
  const rect = (x, z0, z1, y0, y1) => (u, v) => V3(x, lerp(y0, y1, v), lerp(z0, z1, u));

  const trimParts = [], S = {};
  const gBottom = x => belt(x) + 0.032, gTop = x => lerp(belt(x), rail(x), 0.84), xRear = v => lerp(profile.glass[0], profile.glass[1], v);
  for (const s of [1, -1]) {
    const pS = new Projector(geo, D.side(s)), pFD = new Projector(geo, D.frontD(s)), pRD = new Projector(geo, D.rearD(s));
    // side glass: black surround, two panes, bright strip along the waist
    add(decal(pS, (u, v) => { const x = lerp(xRear(v), 3.075, u); return V3(x, lerp(gBottom(x), gTop(x), v), s); }, 64, 8, M.matte, 0.002));
    add(decal(pS, (u, v) => { const x = lerp(2.0, 3.045, u); return V3(x, lerp(gBottom(x) + 0.014, gTop(x) - 0.014, v), s); }, 40, 8, M.glass, 0.004));
    add(decal(pS, (u, v) => { const x = lerp(xRear(v) + 0.035, 1.925, u); return V3(x, lerp(gBottom(x) + 0.014, gTop(x) - 0.014, v), s); }, 30, 8, M.glassRear, 0.004));
    trimParts.push(add(decal(pS, (u, v) => { const x = lerp(1.05, 3.08, u); return V3(x, belt(x) + lerp(0.012, 0.032, v), s); }, 70, 1, M.trim, 0.005)));
    // sill and arch trims (SUVs: deep plastic cladding)
    const clad = rugged ? 0.13 : 0.045, flare = rugged ? 0.07 : 0.022;
    add(decal(pS, (u, v) => { const x = lerp(AX[0] + RA + 0.01, AX[1] - RA - 0.01, u), y0 = bottomY(x); return V3(x, lerp(y0 + 0.004, y0 + clad, v), s); }, 30, 2, M.matte, 0.003));
    for (const xc of AX) add(decal(pS, (u, v) => { const a = Math.PI * u, r = RA + 0.004 + v * flare; return V3(xc + r * Math.cos(a), WY + r * Math.sin(a), s); }, 30, 2, rugged ? M.matte : M.gloss, 0.003));
    // roof rails on SUVs
    if (rugged) {
      const pts = []; for (let x = 0.55; x <= 2.35; x += 0.15) pts.push(V3(x, rail(x) + 0.035, s * (railW(x) - 0.07)));
      const bar = add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.014, 8), M.matte)); bar.castShadow = true;
      for (const x of [0.6, 2.3]) { const f = add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.03), M.matte)); f.position.set(x, rail(x) + 0.018, s * (railW(x) - 0.07)); }
    }
    // door shuts
    for (const [x0, y0] of [[2.9, 0.19], [1.96, 0.19], [1.14, 0.3]]) add(decal(pS, (u, v) => V3(x0 + (u - 0.5) * 0.009, lerp(y0, belt(x0) + 0.01, v), s), 1, 26, M.line, 0.0015));
    for (const [hx, hy] of [[2.13, 0.875], [1.34, 0.895]]) { const h = add(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.028, 0.03), M.paint)); h.position.set(hx, hy, s * (sideZ(hx, hy) + 0.006)); }
    // mirror
    const mir = add(new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), M.paint)); mir.scale.set(0.1, 0.058, 0.075); mir.position.set(2.99, 1.02, s * 0.965); mir.castShadow = true;
    const stalk = add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.1), M.matte)); stalk.position.set(3.0, 0.985, s * 0.89);
    // headlight: black bezel, then a bright clear lamp as standard or a smoked one with a running-light strip for the LED mod
    const hl = g => (u, v) => { const z = lerp(0.405 - g, 0.84 + g, u); return V3(noseX(z), lerp(lerp(0.622, 0.66, u) - g, lerp(0.728, 0.772, u) + g, v), s * z); };
    add(decal(pFD, hl(0.012), 20, 8, M.gloss, 0.003, 0.18));
    (S.lampStock ||= []).push(add(decal(pFD, hl(0), 20, 8, M.lamp, 0.0045, 0.18)));
    (S.lampLed ||= []).push(add(decal(pFD, hl(0), 20, 8, M.lampSmoke, 0.0045, 0.18)));
    const dot = (zc, yc, r, mat) => add(decal(pFD, (u, v) => { const z = zc + (u - 0.5) * 2 * r; return V3(noseX(z), yc + (v - 0.5) * 2 * r, s * z); }, 8, 8, mat, 0.006, 1));
    S.lampStock.push(dot(0.53, 0.686, 0.04, M.lens), dot(0.655, 0.7, 0.034, M.lens));
    S.lampStock.push(add(decal(pFD, (u, v) => { const z = lerp(0.74, 0.82, u); return V3(noseX(z), lerp(0.7, 0.74, v), s * z); }, 6, 3, M.amber, 0.006, 0.5)));
    S.lampLed.push(dot(0.53, 0.69, 0.03, M.bulb), dot(0.64, 0.7, 0.026, M.bulb));
    S.lampLed.push(add(decal(pFD, (u, v) => { const z = lerp(0.425, 0.825, u); return V3(noseX(z), lerp(0.632, 0.668, u) + lerp(0, 0.013, v), s * z); }, 22, 1, M.drl, 0.006)));
    S.lampLed.push(add(decal(pFD, (u, v) => { const z = 0.812 + u * 0.014; return V3(noseX(z), lerp(0.67, 0.762, v), s * z); }, 1, 8, M.drl, 0.006)));
    // tail light
    add(decal(pRD, (u, v) => { const z = lerp(0.5, 0.85, u); const [t0, t1] = profile.tail; return V3(tailX(z) + 0.12, lerp(t0, lerp(t1 - 0.015, t1 + 0.015, u), v), s * z); }, 16, 8, M.tail, 0.004, 0.3));
    add(decal(pRD, (u, v) => { const z = lerp(0.54, 0.82, u), t0 = profile.tail[0]; return V3(tailX(z) + 0.12, lerp(t0 + 0.045, t0 + 0.068, v), s * z); }, 14, 1, M.tailLit, 0.006));
    // front corners: fog recess as standard, fins for the hot-hatch bumper, big intake for the performance bumper
    const corner = (z0, z1, y0, y1) => (u, v) => { const z = lerp(z0, z1, u); return V3(noseX(z), lerp(y0, y1, v), s * z); };
    (S.frontStock ||= []).push(add(decal(pFD, corner(0.57, 0.77, 0.3, 0.4), 10, 5, M.matte, 0.004, 0.4)));
    S.frontStock.push(add(decal(pFD, corner(0.63, 0.71, 0.325, 0.375), 6, 6, M.lamp, 0.006, 1)));
    const fins = add(decal(pFD, corner(0.54, 0.79, 0.275, 0.45), 12, 6, M.slat.clone(), 0.004, 0.3)); fins.material.map = M.slat.map.clone(); fins.material.map.rotation = Math.PI / 2; fins.material.map.repeat.set(1.2, 5); (S.frontGti ||= []).push(fins);
    (S.frontR ||= []).push(add(decal(pFD, corner(0.47, 0.81, 0.265, 0.49), 14, 8, M.gloss, 0.004, 0.3)));
    S.frontR.push(add(decal(pFD, corner(0.52, 0.76, 0.435, 0.45), 12, 1, M.drl, 0.006)));
  }
  // bonnet shuts
  { const pT = new Projector(geo, V3(0, -1, 0)); for (const s of [1, -1]) add(decal(pT, (u, v) => { const x = lerp(3.12, 4.06, v); return V3(x, 1.2, s * (railW(x) - 0.012 + (u - 0.5) * 0.008)); }, 1, 40, M.line, 0.0015)); }
  // screens
  add(decal(pW, (u, v) => { const x = lerp(3.09, 2.575, v); return V3(x, top(x), (2 * u - 1) * (railW(x) - 0.065)); }, 24, 12, M.glass, 0.004, 0.25));
  add(decal(pB, (u, v) => { const x = lerp(profile.screen[0], profile.screen[1], v); return V3(x, top(x), (2 * u - 1) * (railW(x) - 0.075)); }, 24, 10, M.glassRear, 0.004, 0.25));
  // nose: grille with two bright bars, plate, lower intake per bumper
  const grille = add(decal(pF, rect(4.2, -0.42, 0.42, 0.625, 0.73), 24, 4, M.gloss, 0.003, 0.15));
  for (const y of [0.655, 0.69]) trimParts.push(add(decal(pF, rect(4.2, -0.4, 0.4, y, y + 0.011), 24, 1, M.trim, 0.006)));
  add(decal(pF, rect(4.2, -0.26, 0.26, 0.455, 0.565), 12, 3, M.plateW, 0.006));
  S.frontStock.push(add(decal(pF, rect(4.2, -0.5, 0.5, 0.29, 0.41), 28, 4, (() => { const m = M.slat.clone(); m.map = M.slat.map.clone(); m.map.repeat.set(1, 3); return m; })(), 0.003, 0.3)));
  const hexA = M.hex.clone(); hexA.map = M.hex.map.clone(); hexA.map.repeat.set(14, 2);
  const hexB = M.hex.clone(); hexB.map = M.hex.map.clone(); hexB.map.repeat.set(16, 2.6);
  S.frontGti.push(add(decal(pF, rect(4.2, -0.42, 0.42, 0.625, 0.73), 24, 4, hexA, 0.005, 0.15)), add(decal(pF, rect(4.2, -0.5, 0.5, 0.28, 0.43), 28, 4, hexB, 0.003, 0.3)), add(decal(pF, rect(4.2, -0.42, 0.42, 0.617, 0.63), 24, 1, M.red, 0.007)));
  S.frontR.push(add(decal(pF, rect(4.2, -0.4, 0.4, 0.27, 0.44), 24, 4, hexB, 0.003, 0.3)));
  // splitter under the performance bumper, following the nose in plan
  { const pts = [], zs = Array.from({ length: 25 }, (_, i) => -0.8 + i * 1.6 / 24);
    for (const z of zs) pts.push(new THREE.Vector2(noseX(Math.abs(z)) + 0.045, z)); for (const z of [...zs].reverse()) pts.push(new THREE.Vector2(noseX(Math.abs(z)) - 0.16, z));
    const sp = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.018, bevelEnabled: false }), M.gloss); sp.rotation.x = Math.PI / 2; sp.position.y = 0.245; sp.castShadow = true; S.frontR.push(add(sp)); }
  // tail: plate, black valance with one plain pipe as standard; finned diffuser with two bright tips as the mod
  add(decal(pR, rect(0, -0.26, 0.26, 0.47, 0.58), 12, 3, M.plateY, 0.006));
  S.rearStock = [add(decal(pR, rect(0, -0.6, 0.6, 0.3, 0.385), 28, 3, M.matte, 0.003, 0.3))];
  { const p = add(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.1, 16), M.caliper)); p.rotation.z = Math.PI / 2; p.position.set(0.09, 0.265, -0.42); S.rearStock.push(p); }
  S.diffuser = [add(decal(pR, rect(0, -0.68, 0.68, 0.285, 0.455), 30, 5, M.gloss, 0.004, 0.25))];
  for (const z of [-0.24, -0.12, 0, 0.12, 0.24]) { const f = add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.012), M.gloss)); f.position.set(0.06, 0.305, z); S.diffuser.push(f); }
  for (const z of [-0.47, 0.47]) { const t = add(new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.16, 28, 1, true), (() => { const m = M.chrome.clone(); m.side = THREE.DoubleSide; return m; })())); t.rotation.z = Math.PI / 2; t.position.set(0.02, 0.325, z); S.diffuser.push(t);
    const i = add(new THREE.Mesh(new THREE.CircleGeometry(0.045, 24), new THREE.MeshBasicMaterial({ color: 0x020202 }))); i.rotation.y = -Math.PI / 2; i.position.set(0.05, 0.325, z); S.diffuser.push(i); }
  // roof spoiler: small lip as standard, longer blade as the mod (always body colour)
  const [sdx, sdy, ssx] = profile.spoiler, at = (x, y) => [(x - 0.48) * ssx + 0.48 + sdx, y + sdy];
  const blade = (pts, w) => { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...at(p[0], p[1])))), { depth: w, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.006, bevelSegments: 3 }), M.paint); m.position.z = -w / 2; m.castShadow = true; return m; };
  S.spoilerStock = [add(blade([[0.68, 1.412], [0.54, 1.404], [0.48, 1.392], [0.49, 1.376], [0.59, 1.382]], 1.15))];
  S.spoiler = [add(blade([[0.7, 1.423], [0.48, 1.428], [0.295, 1.42], [0.28, 1.4], [0.44, 1.372], [0.6, 1.386]], 1.23))];
  for (const [arr, x, y] of [[S.spoilerStock, 0.474, 1.385], [S.spoiler, 0.276, 1.409]]) { const b = add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.34), M.red)); b.position.set(...at(x, y), 0); arr.push(b); }

  // wheels
  let wheelKey = null;
  function setWheels(key) {
    if (key === wheelKey) return; wheelKey = key; wheels.clear();
    for (const x of AX) for (const s of [1, -1]) { const w = wheel(key === 'stock' ? STOCK_WHEELS : WHEELS[key], M); w.scale.set(sy * WK, sy * WK, sz); w.position.set(x * sx, WY * sy + LIFT, s * TRACK * sz); if (s < 0) w.rotation.y = Math.PI; wheels.add(w); }
  }
  const show = (arr, on) => arr && arr.forEach(m => m.visible = on);
  let drop = 0, dropTo = 0;
  function apply(pick = {}) {
    const p = PAINTS[pick.wrap] || STOCK_PAINT; M.paint.color.setHex(p.color); M.paint.metalness = p.metalness; M.paint.roughness = p.roughness; M.paint.clearcoat = p.clearcoat;
    setWheels(WHEELS[pick.wheels] ? pick.wheels : 'stock');
    show(S.frontStock, !pick.front); show(S.frontGti, pick.front === 'bumper_gti_style'); show(S.frontR, pick.front === 'bumper_r_style'); grille.visible = pick.front !== 'bumper_gti_style';
    show(S.rearStock, pick.rear !== 'diffuser'); show(S.diffuser, pick.rear === 'diffuser');
    show(S.spoilerStock, pick.spoiler !== 'spoiler'); show(S.spoiler, pick.spoiler === 'spoiler');
    show(S.lampStock, pick.lights !== 'led_headlights'); show(S.lampLed, pick.lights === 'led_headlights');
    const del = pick.trim === 'chrome_delete'; M.trim.color.setHex(del ? 0x07080a : 0xe6e9ed); M.trim.metalness = del ? 0.3 : 1; M.trim.roughness = del ? 0.22 : 0.14;
    M.glassRear.color.setHex(pick.tint === 'tint_rear' ? 0x020203 : 0x0a0e12); M.glassRear.envMapIntensity = pick.tint === 'tint_rear' ? 0.3 : 0.55;
    dropTo = pick.stance === 'lowered' ? 0.04 : 0;
  }
  // eases the ride height; call every frame
  function tick() { if (Math.abs(drop - dropTo) > 1e-4) { drop += (dropTo - drop) * 0.12; body.position.y = LIFT - drop; } }
  apply();
  return { group: root, apply, tick, length: B.length, width: B.width, body: B };
}
