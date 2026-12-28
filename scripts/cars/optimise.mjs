// Step 5: the two versions of a car. Fewer triangles where nobody will notice, smaller pictures, packed tightly.
//   mobile: up to 80,000 triangles, 1K pictures, aim under 5 MB      high: up to 200,000, 2K, aim under 15 MB
// "If that would wreck the car, keep more detail and flag it": each version is measured against the original from five
// sides (pieces.mjs compareCars), and more triangles are kept until it is close enough. There is an end to that: a phone cannot
// load two million triangles, so past two and a half times the aim the closest try is used and the reviewer is told.
import { cloneDocument, compactPrimitive, dedup, meshopt, prune, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { compareCars, pieces, triCount } from './pieces.mjs';

export const LEVELS = {
  // moved: how far, in mm, 98 dots in 100 may shift. A phone shows a whole car at about 3 to 4 mm a dot, so 13 is 3 or 4 dots
  // shine: how much the way a surface catches the light counts against how far it moves (see thin, below)
  mobile: { triangles: 80000, picture: 1024, aimMB: 5, moved: 13, outline: 0.012, shine: 0.2 },
  high: { triangles: 200000, picture: 2048, aimMB: 15, moved: 6, outline: 0.006, shine: 0.5 },
};
const quiet = { debug() {}, info() {}, warn() {}, error() {} };

// Without `shine` a flat door keeps its shape but loses the points that shade it, and shiny paint comes out scarred: the Mercedes
// was, with only 1.8 mm of movement. Phones get less of it, because it costs triangles
function thin(doc, ratio, error, shine) {
  const e = [], buffer = doc.getRoot().listBuffers()[0], read = (a) => { const out = new Float32Array(a.getCount() * 3); for (let i = 0; i < a.getCount(); i++) { a.getElement(i, e); out[i * 3] = e[0]; out[i * 3 + 1] = e[1]; out[i * 3 + 2] = e[2]; } return out; };
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const at = p.getAttribute('POSITION'), normal = p.getAttribute('NORMAL'), index = p.getIndices(); if (!at || !index || p.getMode() !== 4) continue;
    const from = Uint32Array.from(index.getArray()), want = Math.max(3, Math.floor(from.length * ratio / 3) * 3);
    const [to] = normal ? MeshoptSimplifier.simplifyWithAttributes(from, read(at), 3, read(normal), 3, [shine, shine, shine], null, want, error, []) : MeshoptSimplifier.simplify(from, read(at), 3, want, error, []);
    if (to.length && to.length < from.length) { p.setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(to)); compactPrimitive(p); }
  }
}

// keep: the most triangles this version may have. Each piece gives up the same share, but none is allowed to move its
// surface by more than `error` of its own size, so small round things (a wheel nut, a lamp) keep their shape
async function slim(source, keep, shine) {
  const doc = cloneDocument(source); doc.setLogger(quiet);
  await doc.transform(weld());
  const start = triCount(pieces(doc)); let now = start;
  for (const error of [0.0005, 0.001, 0.002, 0.004, 0.008, 0.016]) {
    if (now <= keep) break;
    thin(doc, keep / now, error, shine);
    now = triCount(pieces(doc));
  }
  return { doc, triangles: now };
}

export async function makeLevel(source, name, sharp, original = pieces(source)) {
  const L = LEVELS[name], full = triCount(original), tried = []; let best = null;
  await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
  for (const more of [1, 1.35, 1.8, 2.5]) {
    const keep = Math.min(full, Math.round(L.triangles * more));
    const got = keep >= full && full <= L.triangles * more ? { doc: cloneDocument(source), triangles: full } : await slim(source, keep, L.shine);
    const off = compareCars(original, pieces(got.doc)), good = off.worst <= L.moved && off.outline <= L.outline;
    tried.push({ triangles: got.triangles, ...off }); if (!best || good || off.worst + off.outline * 500 < best.off.worst + best.off.outline * 500) best = { ...got, off, good };
    if (good || keep >= full) break;
  }
  const doc = best.doc; doc.setLogger(quiet);
  await doc.transform(dedup({ keepUniqueNames: true }), prune({ keepLeaves: false, keepExtras: true, keepAttributes: false }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [L.picture, L.picture], quality: name === 'high' ? 86 : 80 }));
  return { doc, triangles: best.triangles, off: best.off, tried, bent: !best.good, over: best.triangles > L.triangles * 1.02 };
}
// Packs a finished version into the bytes the app loads
export async function pack(io, doc) {
  const copy = cloneDocument(doc); copy.setLogger(quiet);
  await copy.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  return Buffer.from(await io.writeBinary(copy));
}
export async function pictures(doc) {
  return doc.getRoot().listTextures().map((t) => { const s = t.getSize() || [0, 0]; return { name: t.getName() || t.getURI() || '', width: s[0], height: s[1], kb: Math.round((t.getImage() || []).length / 1024) }; });
}
