// A downloaded .glb is a stranger's file. This reads its outline and refuses anything that is not a plain, self-contained
// 3D model, before the real reader is let near it. A .glb holds no programs; what could go wrong is a file that lies about
// its sizes, asks us to fetch something from the internet, or is so big it uses up the computer.
export const LIMITS = { json: 64 * 1048576, triangles: 8e6, nodes: 50000, images: 300, image: 80 * 1048576 };
const KNOWN = new Set(['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_mesh_quantization', 'EXT_texture_webp', 'KHR_texture_basisu', 'KHR_texture_transform', 'KHR_materials_pbrSpecularGlossiness', 'KHR_materials_unlit', 'KHR_materials_clearcoat', 'KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_sheen', 'KHR_materials_emissive_strength', 'KHR_materials_iridescence', 'KHR_materials_anisotropy', 'KHR_materials_dispersion', 'KHR_lights_punctual', 'EXT_mesh_gpu_instancing']);
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const whole = (n) => Number.isSafeInteger(n) && n >= 0;

// Throws in plain words at the first thing wrong. Returns { triangles, nodes, images, extensions, animated, source }
export function checkGlb(buf, limits = LIMITS) {
  const bad = (why) => { throw new Error('unsafe or damaged file: ' + why); };
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) bad('it is not a .glb');
  if (buf.readUInt32LE(4) !== 2) bad('it is not glTF version 2');
  if (buf.readUInt32LE(8) !== buf.length) bad('it says it is ' + buf.readUInt32LE(8) + ' bytes but is ' + buf.length);
  const n = buf.readUInt32LE(12); if (buf.readUInt32LE(16) !== 0x4e4f534a) bad('its first part is not the description');
  if (n > limits.json || 20 + n > buf.length) bad('its description is too long');
  let j; try { j = JSON.parse(buf.toString('utf8', 20, 20 + n)); } catch { bad('its description cannot be read'); }
  if (!j || typeof j !== 'object' || Array.isArray(j)) bad('its description cannot be read');
  let bin = null; const at = 20 + n;
  if (at < buf.length) { if (at + 8 > buf.length) bad('it is cut short'); const size = buf.readUInt32LE(at); if (buf.readUInt32LE(at + 4) !== 0x004e4942 || at + 8 + size > buf.length) bad('its data part is damaged'); bin = buf.subarray(at + 8, at + 8 + size); }
  const list = (k) => { const v = j[k] === undefined ? [] : j[k]; if (!Array.isArray(v) || v.some((x) => !x || typeof x !== 'object')) bad('"' + k + '" is not a list'); return v; };
  for (const x of j.extensionsRequired || []) if (!KNOWN.has(x)) bad('it needs an extension we do not know, "' + String(x).slice(0, 60) + '"');

  // everything must be inside the file: an address would make our computer, or a visitor's, fetch something
  const buffers = list('buffers'), views = list('bufferViews'), accessors = list('accessors'), images = list('images'), nodes = list('nodes'), meshes = list('meshes');
  buffers.forEach((b, i) => { const spare = b.extensions && b.extensions.EXT_meshopt_compression; if (b.uri !== undefined) bad('it points to another file'); if (!whole(b.byteLength)) bad('a buffer has no size'); if (i === 0 && !spare && bin && b.byteLength > bin.length) bad('its data is shorter than it says'); });
  const inside = (v, what) => { const b = buffers[v.buffer], o = v.byteOffset || 0; if (!b || !whole(o) || !whole(v.byteLength) || o + v.byteLength > b.byteLength) bad(what + ' reaches outside the file'); };
  views.forEach((v) => { inside(v, 'a data block'); const x = v.extensions && v.extensions.EXT_meshopt_compression; if (x) inside(x, 'a packed data block'); });
  accessors.forEach((a) => {
    const size = SIZE[a.componentType], wide = WIDE[a.type]; if (!size || !wide || !whole(a.count)) bad('a list of numbers is of no known kind');
    if (a.count > limits.triangles * 3) bad('it has too many points');
    if (a.bufferView === undefined) return;
    const v = views[a.bufferView], o = a.byteOffset || 0; if (!v || !whole(o)) bad('a list of numbers has no data');
    if (v.byteStride !== undefined && !(whole(v.byteStride) && v.byteStride <= 252)) bad('a data block has an impossible stride');
    if (a.count && o + (v.byteStride || size * wide) * (a.count - 1) + size * wide > v.byteLength) bad('a list of numbers reaches outside its data');
  });
  if (images.length > limits.images) bad('it has ' + images.length + ' pictures');
  images.forEach((im) => {
    if (im.uri !== undefined) bad('a picture points to another file');
    const v = views[im.bufferView]; if (!v) bad('a picture has no data'); if (v.byteLength > limits.image) bad('a picture is too big');
    if (!bin || v.buffer !== 0) return;
    const h = bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + 12), ok = h.subarray(0, 4).toString('hex') === '89504e47' || h.subarray(0, 3).toString('hex') === 'ffd8ff' || (h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP') || h.subarray(1, 7).toString('latin1') === 'KTX 20';
    if (!ok) bad('a picture is not a PNG, JPEG, WebP or KTX2');
  });
  if (nodes.length > limits.nodes) bad('it has ' + nodes.length + ' pieces');
  // a part that contains itself would send any reader round for ever
  const seen = new Uint8Array(nodes.length), stack = (j.scenes ? list('scenes').flatMap((s) => s.nodes || []) : []).slice(); let visits = 0;
  while (stack.length) { const i = stack.pop(); if (!nodes[i]) bad('it lists a piece that is not there'); if (seen[i] || ++visits > nodes.length) bad('its pieces contain each other'); seen[i] = 1; for (const c of nodes[i].children || []) stack.push(c); }

  let triangles = 0;
  const drawn = nodes.filter((x) => x.mesh !== undefined);
  for (const node of drawn) { const m = meshes[node.mesh]; if (!m || !Array.isArray(m.primitives)) bad('a piece has no shape'); for (const p of m.primitives) { const a = accessors[p.indices !== undefined ? p.indices : p.attributes && p.attributes.POSITION]; if (!a) bad('a piece has no points'); if ((p.mode === undefined ? 4 : p.mode) === 4) triangles += a.count / 3; } }
  if (!triangles) bad('there is no 3D shape in it');
  if (triangles > limits.triangles) bad('it has ' + Math.round(triangles / 1e6) + ' million triangles');
  const extras = (j.asset && j.asset.extras) || {}, plain = (v) => (typeof v === 'string' ? v.slice(0, 300) : '');
  return { triangles: Math.round(triangles), nodes: nodes.length, images: images.length, extensions: j.extensionsUsed || [], animated: list('animations').length > 0, skinned: list('skins').length > 0, source: { title: plain(extras.title), author: plain(extras.author), licence: plain(extras.license), url: plain(extras.source) } };
}
