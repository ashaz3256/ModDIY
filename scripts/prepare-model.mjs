// Lists what is inside a car model, as the first step of writing its manifest (docs/ENGINE_MANIFEST.md).
//   node scripts/prepare-model.mjs public/models/golf.glb            a table of materials and the pieces that use them
//   node scripts/prepare-model.mjs public/models/golf.glb --parts    every piece, with its size and place
import { readGlb, listParts } from './glb.mjs';

const file = process.argv[2];
if (!file) { console.log('usage: node scripts/prepare-model.mjs <model.glb> [--parts]'); process.exit(1); }
const { json, bytes } = await readGlb(file), parts = listParts(json);
const f = n => (Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(2)).padStart(7);
const min = [0, 1, 2].map(a => parts.reduce((m, p) => Math.min(m, p.min[a]), Infinity)), max = [0, 1, 2].map(a => parts.reduce((m, p) => Math.max(m, p.max[a]), -Infinity));
console.log(`${file}: ${(bytes / 1048576).toFixed(1)} MB, ${parts.length} pieces, ${json.materials.length} materials, ${(json.textures || []).length} textures, ${parts.reduce((n, p) => n + p.tris, 0)} triangles`);
console.log(`size x ${f(max[0] - min[0])}  y ${f(max[1] - min[1])}  z ${f(max[2] - min[2])}   (model units; a car is about 4.2 to 5 long)`);
console.log(`compression: ${(json.extensionsUsed || []).join(', ') || 'none'}`);
if (process.argv.includes('--parts')) {
  console.log('\nnode | parent | material | triangles | x from..to | y from..to | z from..to');
  for (const p of parts) console.log([p.node, p.parent, p.material, p.tris, f(p.min[0]) + f(p.max[0]), f(p.min[1]) + f(p.max[1]), f(p.min[2]) + f(p.max[2])].join(' | '));
} else {
  const by = new Map();
  for (const p of parts) { const e = by.get(p.material) || { n: 0, tris: 0, nodes: new Set() }; e.n++; e.tris += p.tris; e.nodes.add(p.node || p.parent); by.set(p.material, e); }
  console.log('\nmaterial | pieces | triangles | used by');
  for (const [name, e] of [...by].sort((a, b) => b[1].tris - a[1].tris)) { const nodes = [...e.nodes]; console.log([name || '(none)', e.n, e.tris, nodes.slice(0, 4).join(', ') + (nodes.length > 4 ? ` … +${nodes.length - 4}` : '')].join(' | ')); }
}
