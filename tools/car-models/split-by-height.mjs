// Cuts named meshes into N slices along one axis of the mesh's own space (by triangle centre), same material, same parent.
// Used for the Civic (whose body is one big mesh) so the ride, tap-a-part and quality code have pieces to work with:
//   node tools/car-models/split-by-height.mjs in.glb out.glb '^Honda_Civic_Body_(Body|Black)_MAT_0$' 5 2
// then node scripts/compress-model.mjs out.glb public/models/honda-civic.glb. Axis 2 is height in that file.
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { compactPrimitive, prune } from '@gltf-transform/functions';
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, out, pattern, nStr, axisStr] = process.argv.slice(2); const N = +nStr, axis = +(axisStr || 2), re = new RegExp(pattern);
const doc = await io.read(src); const root = doc.getRoot();
for (const node of root.listNodes()) {
  const mesh = node.getMesh(); if (!mesh || !re.test(node.getName())) continue;
  const prim = mesh.listPrimitives()[0]; const idx = prim.getIndices(), pos = prim.getAttribute('POSITION');
  const tri = idx ? idx.getCount() / 3 : pos.getCount() / 3, v = [0, 0, 0], at = i => idx ? idx.getScalar(i) : i;
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); lo = Math.min(lo, v[axis]); hi = Math.max(hi, v[axis]); }
  const bins = Array.from({ length: N }, () => []);
  for (let t = 0; t < tri; t++) { let c = 0; for (let k = 0; k < 3; k++) { pos.getElement(at(3 * t + k), v); c += v[axis] / 3; } bins[Math.min(N - 1, Math.floor((c - lo) / (hi - lo) * N))].push(t); }
  const parent = node.getParentNode() || null;
  bins.forEach((list, b) => {
    if (!list.length) return;
    const p2 = prim.clone(); const arr = new Uint32Array(list.length * 3); list.forEach((t, j) => { for (let k = 0; k < 3; k++) arr[3 * j + k] = at(3 * t + k); });
    p2.setIndices(doc.createAccessor().setType('SCALAR').setArray(arr).setBuffer(root.listBuffers()[0]));
    compactPrimitive(p2); const m2 = doc.createMesh(mesh.getName() + '_part' + b).addPrimitive(p2);
    const n2 = doc.createNode(node.getName() + '_part' + b).setMesh(m2).setMatrix(node.getMatrix());
    if (parent) parent.addChild(n2); else root.listScenes()[0].addChild(n2);
  });
  node.setMesh(null); console.log('split', node.getName(), tri, 'tris into', bins.map(b => b.length).join('/'));
}
await doc.transform(prune()); await io.write(out, doc);
