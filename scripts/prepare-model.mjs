// Lists what is inside a car model and drafts its manifest (docs/ENGINE_MANIFEST.md, docs/ADD_A_CAR.md).
//   node scripts/prepare-model.mjs public/models/golf.glb            a table of materials and the pieces that use them
//   node scripts/prepare-model.mjs public/models/golf.glb --parts    every piece, with its size and place
//   node scripts/prepare-model.mjs public/models/new.glb --draft make-model-code --name "Make Model"
//                                                                    prints a first manifest, guessed from the names in the file
//   node scripts/prepare-model.mjs --check public/models/manifests/vw-golf-mk6.json
//                                                                    checks a manifest against its model: every selector must find something
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readGlb, listParts, loadedName } from './glb.mjs';
import { checkManifest, matcher } from '../public/engine/manifest.js';
import { CATS } from '../public/engine/mods.js';

const args = process.argv.slice(2), flag = name => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] || ''; };
// a piece as the studio will see it once three.js has loaded the file
const seenAs = p => ({ name: loadedName(p.node), parent: loadedName(p.parent), material: p.material, path: p.path.map(loadedName) });

if (args.includes('--check')) {
  const path = flag('--check'), m = checkManifest(JSON.parse(readFileSync(path, 'utf8')));
  const { json } = await readGlb(join(dirname(path), '..', m.file)), infos = listParts(json).map(seenAs);
  const names = new Set(); json.nodes.forEach(n => names.add(loadedName(n.name)));
  // a wheel design fitted from its own file brings its own pieces
  for (const o of (m.wheels && m.wheels.options) || []) if (o.file) infos.push(...listParts((await readGlb(join(dirname(path), '..', o.file))).json).map(seenAs));
  let bad = 0; const say = (ok, text) => { if (!ok) bad++; console.log((ok ? '  ok    ' : '  EMPTY ') + text); };
  const count = (sel, where) => { if (!['material', 'mesh', 'name', 'parent', 'node'].some(k => sel[k] !== undefined)) return; const n = infos.filter(matcher(sel)).length; say(n > 0, where + ': ' + n + ' piece' + (n === 1 ? '' : 's') + '   ' + JSON.stringify(sel)); };
  console.log(m.id + ' against ' + m.file + ' (' + infos.length + ' pieces)');
  for (const k of ['remove', 'hide']) ((m.cleanup || {})[k] || []).forEach((s, i) => { if (k === 'remove') { const hit = [...names].some(n => matcher(s)({ name: n, parent: '', material: '', path: [n] })); say(hit || infos.some(matcher(s)), 'cleanup.remove[' + i + ']   ' + JSON.stringify(s)); } else count(s, 'cleanup.hide[' + i + ']'); });
  (m.materials || []).forEach((r, i) => count(r.match, 'materials[' + i + ']'));
  // a piece taken out by cleanup.remove is gone before roles are read
  for (const [name, defs] of Object.entries(m.roles || {})) defs.forEach((s, i) => count(s, 'roles.' + name + '[' + i + ']'));
  ((m.ride || {}).fixed || []).forEach((s, i) => count(s, 'ride.fixed[' + i + ']'));
  const w = m.wheels || {};
  if (w.layout === 'hubs') for (const [k, n] of Object.entries(w.hubs)) say(names.has(n), 'wheels.hubs.' + k + ': node "' + n + '"');
  if (w.layout === 'merged') { count(w.merged.tyres, 'wheels.merged.tyres'); w.merged.spin.forEach((s, i) => count(s, 'wheels.merged.spin[' + i + ']')); }
  ((m.tuning || {}).blades || {}).from?.forEach((s, i) => count(s, 'tuning.blades.from[' + i + ']'));
  console.log(bad ? bad + ' selector' + (bad === 1 ? '' : 's') + ' found nothing. Fix the pattern or remove it.' : 'Every selector finds something. Cuts ("where") are only tested in the studio: open the car and read the browser console.');
  process.exit(bad ? 1 : 0);
}

const file = args.find(a => !a.startsWith('--') && a !== flag('--draft') && a !== flag('--name'));
if (!file) { console.log('usage: node scripts/prepare-model.mjs <model.glb> [--parts | --draft <id> --name "<name>"]\n       node scripts/prepare-model.mjs --check <manifest.json>'); process.exit(1); }
const { json, bytes } = await readGlb(file), parts = listParts(json);
// with --draft the manifest alone goes to standard output, so it can be saved with > ; everything else is said on the side
const say = args.includes('--draft') ? console.error : console.log;
const f = n => (Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(2)).padStart(7);
const min = [0, 1, 2].map(a => parts.reduce((m, p) => Math.min(m, p.min[a]), Infinity)), max = [0, 1, 2].map(a => parts.reduce((m, p) => Math.max(m, p.max[a]), -Infinity));
say(`${file}: ${(bytes / 1048576).toFixed(1)} MB, ${parts.length} pieces, ${json.materials.length} materials, ${(json.textures || []).length} textures, ${parts.reduce((n, p) => n + p.tris, 0)} triangles`);
say(`size x ${f(max[0] - min[0])}  y ${f(max[1] - min[1])}  z ${f(max[2] - min[2])}   (model units; a car is about 4.2 to 5 long)`);
say(`compression: ${(json.extensionsUsed || []).join(', ') || 'none'}`);
if (args.includes('--draft')) draft();
else if (args.includes('--parts')) {
  console.log('\nnode | parent | material | triangles | x from..to | y from..to | z from..to');
  for (const p of parts) console.log([p.node, p.parent, p.material, p.tris, f(p.min[0]) + f(p.max[0]), f(p.min[1]) + f(p.max[1]), f(p.min[2]) + f(p.max[2])].join(' | '));
} else {
  const by = new Map();
  for (const p of parts) { const e = by.get(p.material) || { n: 0, tris: 0, nodes: new Set() }; e.n++; e.tris += p.tris; e.nodes.add(p.node || p.parent); by.set(p.material, e); }
  console.log('\nmaterial | pieces | triangles | used by');
  for (const [name, e] of [...by].sort((a, b) => b[1].tris - a[1].tris)) { const nodes = [...e.nodes]; console.log([name || '(none)', e.n, e.tris, nodes.slice(0, 4).join(', ') + (nodes.length > 4 ? ` … +${nodes.length - 4}` : '')].join(' | ')); }
}

// ---------- a first manifest, guessed from the names in the file ----------
function draft() {
  const id = flag('--draft'), name = flag('--name') || id, notes = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id || '')) { console.error('--draft needs an id like bmw-3-series-g20 (make-model-code, lower case)'); process.exit(1); }
  const total = parts.reduce((n, p) => n + p.tris, 0), seen = parts.map(p => ({ ...p, ...seenAs(p) }));
  // the car's size from its real pieces: a floor or shadow sheet is a few triangles a long way out, and would throw the measurements
  const solid = seen.filter(p => p.tris >= total * 0.005), lo = [0, 1, 2].map(a => Math.min(...solid.map(p => p.min[a]))), hi = [0, 1, 2].map(a => Math.max(...solid.map(p => p.max[a])));
  const along = hi[0] - lo[0] > hi[2] - lo[2] ? 0 : 2, across = 2 - along, long = hi[along] - lo[along];
  const scale = [1, 100, 0.01, 0.001, 0.0254, 1000].find(k => long * k > 3.2 && long * k < 5.8) || +(4.5 / long).toPrecision(2);
  if (![1, 100, 0.01, 0.001, 0.0254, 1000].includes(scale)) notes.push('frame.scale is a guess that makes the car 4.5 m long. Measure the real car and set it so length x scale is right.');

  const words = {
    // English and German names, and the Portuguese ones some Sketchfab cars use (pintura, roda, pneu, freio, farol, lanterna, vidro)
    paint: /paint|body(?!.*(dark|black|glass|kit))|carpaint|(?<!b)lack|pintura/i, rims: /(?<!t|p)rim|alloy|felge|roda|silver(?!.*(light|lamp))/i, tyres: /tyre|tire|rubber|reifen|pneu/i, calipers: /caliper|_freio$/i, discs: /disc|disk|brake|break|rotor|disco/i,
    trim: /chrome|cromad/i, headlights: /head.?l(ight|amp)|front.?l(ight|amp)|white.?glow|drl|farol/i, taillights: /tail.?l|(rear|back).?l(ight|amp)|red.?glow|glass.?red|lanterna|vermelh/i, seats: /seat|leather|banco/i, glass: /glass|window|windshield|wind.?screen|vidro/i,
  };
  const quote = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // which materials a word finds, biggest first. Falls back to node names when no material is named for it
  const found = {};
  for (const [role, re] of Object.entries(words)) {
    const by = new Map(); for (const p of seen) if (re.test(p.material) && !Object.entries(found).some(([, f]) => f.materials && f.materials.includes(p.material))) by.set(p.material, (by.get(p.material) || 0) + p.tris);
    const mats = [...by].sort((a, b) => b[1] - a[1]).map(([m]) => m);
    if (mats.length) { found[role] = { materials: mats, sel: { material: '^(' + mats.map(quote).join('|') + ')$' }, pieces: seen.filter(p => mats.includes(p.material)) }; continue; }
    const nodes = seen.filter(p => re.test(p.name) || re.test(p.parent));
    if (nodes.length) { const names = [...new Set(nodes.map(p => p.name || p.parent))]; found[role] = { sel: { mesh: '^(' + names.map(quote).join('|') + ')$' }, pieces: nodes }; }
  }
  if (found.paint && found.paint.materials && found.paint.materials.length > 1) { const m = found.paint.materials[0]; found.paint = { materials: [m], sel: { material: '^' + quote(m) + '$' }, pieces: seen.filter(p => p.material === m) }; notes.push('paint: several materials look like paint; the biggest was taken. Check it is the body.'); }
  if (!found.paint) notes.push('paint: no material or piece is named like paint or body. Find the body in the table (usually the most triangles) and add roles.paint, then "wrap" to mods.outside.');
  for (const r of ['rims', 'tyres']) if (!found[r]) notes.push(r + ': nothing is named like it. Add it by hand: the wheels and the ride height need it.');

  // which way is the nose: the headlights are at the front, the tail lights at the back
  const mid = list => list.reduce((n, p) => n + (p.min[along] + p.max[along]) / 2, 0) / list.length, centre = (lo[along] + hi[along]) / 2;
  let sign = 1;
  if (found.headlights) sign = mid(found.headlights.pieces) > centre ? 1 : -1; else if (found.taillights) sign = mid(found.taillights.pieces) > centre ? -1 : 1;
  else notes.push('frame.forward: could not tell the nose from the tail. If the car faces backwards in the studio, flip the sign.');
  const forward = (sign > 0 ? '+' : '-') + 'xyz'[along];
  // model axes to car space: metres, nose towards +z, the car's left towards +x (the same table as public/engine/car.js)
  const toCar = { '+z': p => [p[0], p[1], p[2]], '-z': p => [-p[0], p[1], -p[2]], '+x': p => [-p[2], p[1], p[0]], '-x': p => [p[2], p[1], -p[0]] }[forward];
  const car = p => toCar(p).map(v => v * scale), c1 = car(lo), c2 = car(hi), min = [0, 1, 2].map(a => Math.min(c1[a], c2[a])), max = [0, 1, 2].map(a => Math.max(c1[a], c2[a]));
  const L = max[2] - min[2], W = max[0] - min[0], H = max[1] - min[1], cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2, r = v => Math.round(v * 100) / 100;

  // small pieces a long way from the car (a floor sheet, a stray marker) would spoil the framing and the ground level
  const reach = [0, 1, 2].map(a => (hi[a] - lo[a]) * 0.25), stray = seen.filter(p => p.tris < total * 0.005 && [0, 1, 2].some(a => p.min[a] < lo[a] - reach[a] || p.max[a] > hi[a] + reach[a]));
  const remove = [...new Set(stray.map(p => p.name || p.parent))].filter(Boolean).map(n => ({ mesh: '^' + quote(n) + '$' }));
  if (remove.length) notes.push('cleanup.remove: ' + remove.length + ' small piece(s) sit well outside the car and are taken out. Check none of them is a real part.');

  const roles = {};
  for (const k of ['paint', 'rims', 'calipers', 'trim', 'headlights', 'taillights', 'seats']) if (found[k]) roles[k] = [found[k].sel];
  if (found.glass) notes.push('tint: the glass is ' + JSON.stringify(found.glass.sel) + '. To offer rear tint add roles.glassRear with a "where" cut that takes the glass behind the front seats (see "Cuts" in docs/ENGINE_MANIFEST.md), then add "tint" to mods.outside.');
  notes.push('roof: to offer a black roof add roles.roof, a "where" cut of the paint above the windows (copy the F20\'s), then add "roof" to mods.outside.');

  // wheels: four separate wheels under four named nodes, or one piece for all four
  const still = ['tyres', 'rims', 'calipers', 'discs'].filter(k => found[k]).map(k => found[k].sel), wheels = { options: [{ id: 'stock', label: 'As modelled' }], default: 'stock' };
  const hubNames = found.tyres ? [...new Set(found.tyres.pieces.map(p => p.path.find(n => /wheel|whl/i.test(n) && n !== p.name) || p.path.find(n => /tyre|tire/i.test(n) && n !== p.name) || ''))].filter(Boolean) : [];
  if (hubNames.length === 4) {
    const place = n => { const ps = found.tyres.pieces.filter(p => p.path.includes(n)), q = car([0, 1, 2].map(a => (Math.min(...ps.map(p => p.min[a])) + Math.max(...ps.map(p => p.max[a]))) / 2)); return { n, left: q[0] > cx, front: q[2] > cz }; };
    const at = hubNames.map(place), pick = (front, left) => (at.find(h => h.front === front && h.left === left) || {}).n;
    wheels.layout = 'hubs'; wheels.hubs = { FL: pick(true, true), FR: pick(true, false), RL: pick(false, true), RR: pick(false, false) };
    if (Object.values(wheels.hubs).some(n => !n)) { notes.push('wheels.hubs: could not place the four wheel nodes ' + hubNames.join(', ') + '. Set FL, FR, RL and RR by hand.'); for (const k in wheels.hubs) wheels.hubs[k] = wheels.hubs[k] || hubNames[0]; }
  } else if (found.tyres) { wheels.layout = 'merged'; wheels.merged = { tyres: found.tyres.sel, spin: ['tyres', 'rims'].filter(k => found[k]).map(k => found[k].sel) }; }

  const m = {
    schema: 1, id, name, file: file.replace(/\\/g, '/').split('/').pop(), credit: 'TODO: who made the model, and its licence',
    frame: { scale, forward }, ...(remove.length ? { cleanup: { remove } } : {}), look: 'own', roles,
    ...(wheels.layout ? { wheels } : {}),
    ride: { standardMm: 0, loweredMm: -40, fixed: still },
    attach: { splitter: { kind: 'none' }, skirts: { kind: 'none' }, spoiler: { kind: 'none' }, diffuser: { kind: 'none' } },
    variants: { frontBumper: [{ id: 'standard', label: 'Standard' }] },
    lights: {
      headlamps: { x: r(W * 0.33), y: r(min[1] + H * 0.46), z: r(max[2] - L * 0.06) }, cabin: [r(cx), r(min[1] + H * 0.85), r(cz - L * 0.03)],
      ambient: [[r(cx - 0.42), r(min[1] + 0.35), r(cz + L * 0.15)], [r(cx + 0.42), r(min[1] + 0.35), r(cz + L * 0.15)], [r(cx - 0.7), r(min[1] + 0.58), r(cz)], [r(cx + 0.7), r(min[1] + 0.58), r(cz)], [r(cx), r(min[1] + 0.35), r(cz - L * 0.15)]],
      glow: ['headlights', 'taillights'].filter(k => roles[k]).map(k => ({ role: k, init: { emissive: 'color', emissiveIntensity: 0 }, when: k === 'headlights' ? ['lit', 'led'] : ['lit'], on: { emissiveIntensity: 2.5 }, off: { emissiveIntensity: 0 } })),
    },
    cameras: { driver: { eye: [r(cx + 0.36), r(min[1] + H * 0.78), r(cz - L * 0.05)], look: [r(cx + 0.3), r(min[1] + H * 0.62), r(cz + L * 0.22)] }, backSeat: { eye: [r(cx), r(min[1] + H * 0.76), r(cz - L * 0.22)], look: [r(cx), r(min[1] + H * 0.6), r(cz + L * 0.2)] } },
    mods: { outside: [], inside: [] },
    notes,
  };
  // offer every mod the draft already has the part for
  const has = n => (n.role && roles[n.role]) || (n.ride && m.ride.fixed.length) || (n.lights && m.lights[n.lights]);
  const inside = ['seats', 'stitch', 'ambient', 'dash'];
  for (const c of CATS) if (has(c.needs)) (inside.includes(c.id) ? m.mods.inside : m.mods.outside).push(c.id);
  if (!m.mods.outside.length) { console.error('Nothing in this file is named in a way the draft can use (no paint, wheels or lights found). Write the roles by hand from the table: node scripts/prepare-model.mjs ' + file); process.exit(1); }
  notes.push('lights.headlamps, lights.cabin and cameras are placed by proportion. Turn the lights on and sit inside in the studio, then nudge them (metres; x is the car\'s left, y is up, z is forward).');
  notes.push('cameras.driver sits on the car\'s right (UK). Change the sign of x for a left-hand-drive car.');
  notes.push('attach: all "none". For a cut-to-fit splitter and skirts set kind "generated" and add tuning.blades.from (the body pieces whose outline they follow), then add "splitter" and "skirts" to mods.outside.');
  checkManifest(m);
  console.log(JSON.stringify(m, null, 1));
  console.error('\nDraft for ' + id + ': ' + Object.keys(roles).length + ' roles found (' + Object.keys(roles).join(', ') + '), offering ' + [...m.mods.outside, ...m.mods.inside].join(', ') + '.\nRead the "notes" in the draft: each is something to check or finish. Next steps are in docs/ADD_A_CAR.md.');
}
