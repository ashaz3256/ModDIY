// Reading a car manifest (docs/ENGINE_MANIFEST.md): checking it, and turning its selectors into tests on meshes.
// No three.js in here, so it can be unit tested in Node.
import { CATS } from './mods.js';

const TOP = ['schema', 'id', 'name', 'file', 'credit', 'frame', 'cleanup', 'look', 'palette', 'materials', 'fallback', 'roles', 'wheels', 'ride', 'attach', 'variants', 'lights', 'cameras', 'mods', 'viewOnly', 'tuning', 'notes'];
const SELECTOR = ['material', 'mesh', 'name', 'parent', 'node', 'not', 'where', 'dropRest', 'palette', 'like', 'set', 'original'];
const WHERE = ['minX', 'maxX', 'minY', 'maxY', 'minZ', 'maxZ', 'maxAbsX', 'centreX', 'centreY', 'centreZ', 'normalUp', 'islands'];
export const FORWARD = ['+z', '-z', '+x', '-x'];

// Throws a plain-English error for the first thing wrong with a manifest. Returns the manifest.
export function checkManifest(m) {
  const bad = why => { throw new Error('Manifest ' + (m && m.id ? m.id : '(no id)') + ': ' + why); };
  if (!m || typeof m !== 'object') bad('not an object');
  for (const k of Object.keys(m)) if (!TOP.includes(k)) bad('unknown key "' + k + '"');
  if (m.schema !== 1) bad('schema must be 1');
  for (const k of ['id', 'name', 'file']) if (typeof m[k] !== 'string' || !m[k]) bad('"' + k + '" is missing');
  const frame = m.frame || {};
  if (frame.scale !== undefined && !(frame.scale > 0)) bad('frame.scale must be a positive number');
  if (frame.forward !== undefined && !FORWARD.includes(frame.forward)) bad('frame.forward must be one of ' + FORWARD.join(' '));
  if (!['own', 'restyle'].includes(m.look)) bad('look must be "own" or "restyle"');
  if (m.look === 'restyle' && (!m.palette || !m.fallback || !m.palette[m.fallback])) bad('a restyle car needs a palette and a fallback that is in it');
  const selector = (s, where) => {
    if (!s || typeof s !== 'object') bad(where + ': a selector must be an object');
    for (const k of Object.keys(s)) if (!SELECTOR.includes(k)) bad(where + ': unknown selector key "' + k + '"');
    for (const k of ['material', 'mesh', 'name', 'parent', 'node']) if (s[k] !== undefined) { try { new RegExp(s[k]); } catch { bad(where + ': "' + s[k] + '" is not a valid pattern'); } }
    if (s.not) selector(s.not, where + '.not');
    if (s.where) for (const k of Object.keys(s.where)) if (!WHERE.includes(k)) bad(where + ': unknown test "' + k + '"');
    if (s.palette !== undefined && !(m.palette && m.palette[s.palette])) bad(where + ': palette has no "' + s.palette + '"');
  };
  const list = (v, where) => { if (!Array.isArray(v)) bad(where + ' must be a list'); v.forEach((s, i) => selector(s, where + '[' + i + ']')); };
  for (const [name, defs] of Object.entries(m.roles || {})) list(defs, 'roles.' + name);
  for (const k of ['remove', 'hide']) if (m.cleanup && m.cleanup[k]) list(m.cleanup[k], 'cleanup.' + k);
  (m.materials || []).forEach((r, i) => { if (!r.match) bad('materials[' + i + '] needs "match"'); selector(r.match, 'materials[' + i + '].match'); if (r.use !== undefined && !(m.palette && m.palette[r.use])) bad('materials[' + i + ']: palette has no "' + r.use + '"'); });
  const roles = m.roles || {}, role = (name, where) => { if (name !== undefined && !roles[name]) bad(where + ': there is no role "' + name + '"'); };
  for (const [part, a] of Object.entries(m.attach || {})) {
    if (!['splitter', 'skirts', 'spoiler', 'diffuser'].includes(part)) bad('attach: unknown part "' + part + '"');
    if (!['generated', 'own', 'none'].includes(a.kind)) bad('attach.' + part + '.kind must be generated, own or none');
    if (a.kind === 'own') { if (!a.role) bad('attach.' + part + ' needs "role"'); role(a.role, 'attach.' + part); }
    for (const [k, b] of Object.entries(a.bolts || {})) if (typeof b.file !== 'string' || !Array.isArray(b.at) || b.at.length !== 3 || !b.at.every(Number.isFinite)) bad('attach.' + part + '.bolts.' + k + ' needs "file" and "at": [x, y, z] in metres');
    if (a.kind === 'generated' && !['splitter', 'skirts'].includes(part)) bad('attach.' + part + ': only the splitter and skirts can be generated');
  }
  if (m.attach && Object.values(m.attach).some(a => a.kind === 'generated') && !m.tuning?.blades?.from) bad('generated parts need tuning.blades.from (the pieces whose outline they follow)');
  (m.lights?.glow || []).forEach((g, i) => { role(g.role, 'lights.glow[' + i + ']'); if (!Array.isArray(g.when)) bad('lights.glow[' + i + '] needs "when"'); });
  const w = m.wheels;
  if (w) {
    if (!['hubs', 'merged'].includes(w.layout)) bad('wheels.layout must be hubs or merged');
    if (w.layout === 'hubs' && !['FL', 'FR', 'RL', 'RR'].every(k => w.hubs && typeof w.hubs[k] === 'string')) bad('wheels.hubs needs FL, FR, RL and RR');
    if (w.layout === 'merged') { if (!w.merged || !w.merged.tyres || !w.merged.spin) bad('wheels.merged needs "tyres" and "spin"'); selector(w.merged.tyres, 'wheels.merged.tyres'); list(w.merged.spin, 'wheels.merged.spin'); }
    if (w.options && !w.options.some(o => o.id === (w.default || 'stock'))) bad('wheels.default is not one of wheels.options');
  }
  if (m.ride && m.ride.fixed) list(m.ride.fixed, 'ride.fixed');
  if (m.ride) {
    const r = m.ride; for (const k of ['standardMm', 'loweredMm', 'minMm', 'maxMm']) if (r[k] !== undefined && !Number.isFinite(r[k])) bad('ride.' + k + ' must be a number of millimetres');
    if (r.loweredMm > 0 || r.minMm > 0) bad('ride.loweredMm and ride.minMm are below standard, so zero or negative');
    if (r.maxMm < 0) bad('ride.maxMm is above standard, so zero or positive');
    if (Number.isFinite(r.minMm) && Number.isFinite(r.loweredMm) && r.loweredMm < r.minMm) bad('ride.loweredMm (' + r.loweredMm + ') is lower than ride.minMm (' + r.minMm + '), the lowest this car goes without its tyres cutting the arches');
  }
  const mods = m.mods || {};
  if (!Array.isArray(mods.outside) || (!mods.outside.length && m.viewOnly !== true)) bad('mods.outside must list at least one category');
  // every mod on offer must be one the menu has, and the car must have the part that mod works on
  for (const id of [...mods.outside, ...(mods.inside || [])]) {
    const cat = CATS.find(c => c.id === id); if (!cat) bad('mods: "' + id + '" is not a category in the mod menu');
    const n = cat.needs, where = 'mods: "' + id + '" needs ';
    if (n.role && !roles[n.role]) bad(where + 'a role "' + n.role + '"');
    if (n.attach && !(m.attach && m.attach[n.attach] && m.attach[n.attach].kind !== 'none')) bad(where + 'attach.' + n.attach);
    if (n.ride && !(m.ride && m.ride.loweredMm)) bad(where + 'ride.loweredMm');
    if (n.lights && !(m.lights && m.lights[n.lights])) bad(where + 'lights.' + n.lights);
  }
  return m;
}

// A selector as a test. `info` describes one mesh: { name, parent, material, path } where path is the names of the mesh
// and everything above it, and material is the name the model file gave its material.
export function matcher(sel) {
  const re = k => sel[k] !== undefined ? new RegExp(sel[k]) : null;
  const material = re('material'), mesh = re('mesh'), name = re('name'), parent = re('parent'), node = re('node'), not = sel.not ? matcher(sel.not) : null;
  return info => (!material || material.test(info.material)) && (!mesh || mesh.test(info.name) || mesh.test(info.parent)) && (!name || name.test(info.name))
    && (!parent || parent.test(info.parent)) && (!node || info.path.some(n => node.test(n))) && !(not && not(info));
}

// The test for one triangle from a `where` block. a, b, c are corners as [x, y, z] in car space.
export function triangleTest(where) {
  const range = (v, r) => (r[0] === null || r[0] === undefined || v >= r[0]) && (r[1] === null || r[1] === undefined || v <= r[1]);
  return (a, b, c) => {
    if (where.minX !== undefined && Math.min(a[0], b[0], c[0]) < where.minX) return false;
    if (where.maxX !== undefined && Math.max(a[0], b[0], c[0]) > where.maxX) return false;
    if (where.minY !== undefined && Math.min(a[1], b[1], c[1]) < where.minY) return false;
    if (where.maxY !== undefined && Math.max(a[1], b[1], c[1]) > where.maxY) return false;
    if (where.minZ !== undefined && Math.min(a[2], b[2], c[2]) < where.minZ) return false;
    if (where.maxZ !== undefined && Math.max(a[2], b[2], c[2]) > where.maxZ) return false;
    if (where.maxAbsX !== undefined && Math.max(Math.abs(a[0]), Math.abs(b[0]), Math.abs(c[0])) > where.maxAbsX) return false;
    if (where.centreX && !range((a[0] + b[0] + c[0]) / 3, where.centreX)) return false;
    if (where.centreY && !range((a[1] + b[1] + c[1]) / 3, where.centreY)) return false;
    if (where.centreZ && !range((a[2] + b[2] + c[2]) / 3, where.centreZ)) return false;
    if (where.normalUp !== undefined) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (!(Math.abs(ny / (len || 1)) > where.normalUp)) return false;
    }
    return true;
  };
}

// Connected pieces of a mesh that pass an `islands` test. points: [x, y, z] per vertex in car space. index: corner numbers,
// three per triangle. Returns a function: vertex number -> true when its piece was chosen.
export function islandTest(points, index, rule) {
  const n = points.length, key = new Map(), id = new Int32Array(n);
  // corners at the same place (to 2 mm) count as one, so pieces that only touch at a seam still join up
  for (let i = 0; i < n; i++) { const q = points[i], k = Math.round(q[0] * 500) + ',' + Math.round(q[1] * 500) + ',' + Math.round(q[2] * 500); if (!key.has(k)) key.set(k, key.size); id[i] = key.get(k); }
  const par = Int32Array.from({ length: key.size }, (_, i) => i), top = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let i = 0; i < index.length; i += 3) { const a = top(id[index[i]]); par[top(id[index[i + 1]])] = a; par[top(id[index[i + 2]])] = a; }
  const box = new Map();
  for (let i = 0; i < n; i++) {
    const g = top(id[i]); if (!box.has(g)) box.set(g, { n: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
    const e = box.get(g), q = points[i]; e.n++; for (let a = 0; a < 3; a++) { e.min[a] = Math.min(e.min[a], q[a]); e.max[a] = Math.max(e.max[a], q[a]); }
  }
  const inside = (v, r) => !r || (v > r[0] && v < r[1]);
  const chosen = new Set([...box].filter(([, e]) => {
    const c = [0, 1, 2].map(a => (e.min[a] + e.max[a]) / 2);
    return (rule.minVerts === undefined || e.n >= rule.minVerts) && (rule.maxVerts === undefined || e.n < rule.maxVerts)
      && inside(c[0], rule.centreX) && inside(c[1], rule.centreY) && inside(c[2], rule.centreZ) && (rule.maxY === undefined || e.max[1] < rule.maxY);
  }).map(([g]) => g));
  return i => chosen.has(top(id[i]));
}

// Engine numbers a manifest may override under "tuning". These are the finishes each mod applies.
export const TUNING = {
  wrap: { metalness: 0.2, roughness: 0.15, satinRoughness: 0.5, clearcoatRoughness: 0.05 },
  roof: { black: { color: '#0a0a0b', metalness: 0.3, roughness: 0.2, clearcoat: 1 }, unwrapped: null, followClearcoat: true },
  rims: { metalness: 0.5, roughness: 0.3 },
  calipers: { metalness: 0.2 },
  seats: { metalness: 0, roughness: 0.55 },
  stitching: { metalness: 0, roughness: 0.8 },
  dash: { silver: { metalness: 0.9, roughness: 0.4 }, other: { metalness: 0, roughness: 0.12 } },
  trim: { color: '#07080a', metalness: 0.3, roughness: 0.22 },
  tint: { opacity: 0.93, color: '#030405' },
  // The four paint finishes, as layers: a base coat (metalness, roughness, flake) under a lacquer (clearcoat, clearcoatRoughness).
  // Used for the paint a car arrives with (paint.finish in a build record), a wrap or colour with a finish chosen, and wheels.
  //   gloss: solid pigment, which is not a metal, under a full mirror-smooth lacquer. All of its shine is the lacquer
  //   metallic: aluminium flake in the base, so the base itself reflects in the paint's colour and sparkles close up; same lacquer
  //   satin: no lacquer to speak of; a smooth-ish surface that spreads highlights wide
  //   matte: a rough surface that scatters nearly everything
  finish: {
    gloss: { metalness: 0, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.03, flake: 0 },
    metallic: { metalness: 0.75, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.03, flake: 0.28 },
    satin: { metalness: 0.1, roughness: 0.48, clearcoat: 0.12, clearcoatRoughness: 0.5, flake: 0 },
    matte: { metalness: 0, roughness: 0.86, clearcoat: 0, clearcoatRoughness: 1, flake: 0 },
  },
  // the lacquer on paint as modelled, where the model does not say
  lacquer: { clearcoat: 1, clearcoatRoughness: 0.04 },
  wipeFrom: null,
  blades: null,
};
export function tuningFor(m) {
  const out = {};
  for (const k of Object.keys(TUNING)) { const mine = m.tuning ? m.tuning[k] : undefined; out[k] = mine === undefined ? TUNING[k] : (TUNING[k] && typeof TUNING[k] === 'object' && mine && typeof mine === 'object' && !mine.replace ? { ...TUNING[k], ...mine } : mine); }
  return out;
}
