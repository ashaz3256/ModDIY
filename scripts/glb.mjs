// Reads the description inside a .glb file (nodes, meshes, materials, sizes) without loading any geometry.
// No dependencies: a .glb is a small header, a JSON chunk, then binary data we do not need here.
import { readFile } from 'node:fs/promises';

export async function readGlb(path) {
  const buf = await readFile(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(path + ' is not a .glb file');
  const len = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error(path + ': first chunk is not JSON');
  return { json: JSON.parse(buf.subarray(20, 20 + len).toString('utf8')), bytes: buf.length };
}

// 4x4 matrices as 16 numbers, column-major (the glTF and three.js layout)
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}
const at = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];

// whole-number positions (KHR_mesh_quantization) may stand for fractions: the divisor for each number type
const FRACTION = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
// three.js changes node names as it loads them (spaces become _, and [ ] . : / go). Manifests match the changed names
export const loadedName = name => (name || '').replace(/\s/g, '_').replace(/[\[\]\.:\/]/g, '');

// Every drawn piece: { node, parent, path, mesh, material, verts, tris, min, max } with min/max in the file's own world space.
// path: the names of the node and everything above it, nearest first
export function listParts(json) {
  const out = [], scene = json.scenes[json.scene || 0];
  const walk = (i, world, parent, above) => {
    const n = json.nodes[i], m = mul(world, local(n)), path = [n.name || '', ...above];
    if (n.mesh !== undefined) json.meshes[n.mesh].primitives.forEach(p => {
      const acc = json.accessors[p.attributes.POSITION], idx = p.indices !== undefined ? json.accessors[p.indices] : null;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      const d = acc.normalized ? FRACTION[acc.componentType] || 1 : 1;
      if (acc.min && acc.max) for (let k = 0; k < 8; k++) { const q = at(m, [(k & 1 ? acc.max[0] : acc.min[0]) / d, (k & 2 ? acc.max[1] : acc.min[1]) / d, (k & 4 ? acc.max[2] : acc.min[2]) / d]); for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], q[a]); max[a] = Math.max(max[a], q[a]); } }
      out.push({ node: n.name || '', parent, path, mesh: json.meshes[n.mesh].name || '', material: p.material !== undefined ? json.materials[p.material].name || '' : '', verts: acc.count, tris: Math.round((idx ? idx.count : acc.count) / 3), min, max });
    });
    (n.children || []).forEach(c => walk(c, m, n.name || '', path));
  };
  scene.nodes.forEach(i => walk(i, I, '', []));
  return out;
}
