// Makes a car model smaller without changing how it looks or what its parts are called, using glTF Transform (MIT).
//   node scripts/compress-model.mjs public/models/golf.glb            writes over the file, prints before and after
//   node scripts/compress-model.mjs in.glb out.glb                  writes a new file
//   node scripts/compress-model.mjs in.glb --dry                    prints what it would save, writes nothing
// What it does, and why each step is safe for a manifest (docs/ENGINE_MANIFEST.md):
//   - corners that are exactly the same point, facing and texture place become one (weld). Nothing moves.
//   - geometry and pictures stored twice are stored once. Materials are never merged: manifests find parts by material name.
//   - positions are stored as whole numbers (under 0.1 mm steps on a car) if they are not already.
//   - PNG textures are rewritten as lossless WebP: the same pixels in a smaller file.
//   - everything is packed with meshopt, which the studio already knows how to open.
// It never joins meshes, flattens the tree, removes empty nodes or simplifies shapes: names, wheel hubs and cuts stay as they were.
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { weld, dedup, reorder, quantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';

const args = process.argv.slice(2), dry = args.includes('--dry'), files = args.filter(a => !a.startsWith('--'));
if (!files.length) { console.error('Usage: node scripts/compress-model.mjs <model.glb> [out.glb] [--dry]'); process.exit(1); }
const src = files[0], out = files[1] || src;

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder, 'draco3d.decoder': await draco3d.createDecoderModule() });
const doc = await io.read(src), root = doc.getRoot();
doc.setLogger({ debug() {}, info() {}, warn: console.warn, error: console.error });
const count = () => { let verts = 0, tris = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const n = p.getAttribute('POSITION').getCount(); verts += n; tris += (p.getIndices() ? p.getIndices().getCount() : n) / 3; } return { verts, tris, meshes: root.listMeshes().length, materials: root.listMaterials().length, nodes: root.listNodes().length, textures: root.listTextures().length }; };
const names = () => JSON.stringify([root.listNodes().map(n => n.getName()), root.listMaterials().map(m => m.getName())]);
const before = count(), namesBefore = names();

const quantized = root.listExtensionsUsed().some(e => e.extensionName === 'KHR_mesh_quantization');
const steps = [dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE] }), weld()];
// fine steps for the facing of each surface: coarser ones (the default is 10 bits) visibly shift the reflections on paint
  if (!quantized) steps.push(quantize({ quantizePosition: 16, quantizeNormal: 16, quantizeTexcoord: 16 }));
if (root.listTextures().some(t => t.getMimeType() === 'image/png')) steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', lossless: true, formats: /png/ }));
steps.push(reorder({ encoder: MeshoptEncoder, level: 'medium' }));
await doc.transform(...steps);
// a draco model becomes a meshopt one: one decoder for every car
for (const e of root.listExtensionsUsed()) if (e.extensionName === 'KHR_draco_mesh_compression') e.dispose();
// meshopt's extra filters pack surface facings into fewer bits. A model that already arrived packed that way loses nothing
// more (the M5 came out pixel for pixel the same); on one that did not they shifted paint reflections (the F20), so it goes without
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: quantized ? EXTMeshoptCompression.EncoderMethod.FILTER : EXTMeshoptCompression.EncoderMethod.QUANTIZE });

const after = count();
if (names() !== namesBefore || after.tris !== before.tris || after.meshes !== before.meshes || after.materials !== before.materials || after.nodes !== before.nodes) {
  console.error('Stopped: the parts changed, which would break the manifest.', { before, after }); process.exit(1);
}
const bytes = await io.writeBinary(doc), kb = n => Math.round(n / 1024) + ' KB';
const was = readFileSync(src);
console.log(src + (out !== src ? ' -> ' + out : ''));
console.log('  corners   ' + before.verts + ' -> ' + after.verts + '   (triangles ' + after.tris + ', meshes ' + after.meshes + ', materials ' + after.materials + ': unchanged)');
console.log('  file      ' + kb(was.length) + ' -> ' + kb(bytes.length));
console.log('  gzipped   ' + kb(gzipSync(was).length) + ' -> ' + kb(gzipSync(bytes).length) + '   (what a browser downloads from a host that compresses)');
if (dry) console.log('  --dry: nothing written');
else if (bytes.length >= was.length) console.log('  not smaller: nothing written');
else { const { writeFileSync } = await import('node:fs'); writeFileSync(out, bytes); }
