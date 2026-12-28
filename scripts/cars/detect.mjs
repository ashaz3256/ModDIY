// Steps 6 and 7: which part of the car is which, how sure we are, and what looks like a badge or a number plate.
// Every answer carries a confidence from 0 to 1 and the reasons for it, for the review page. Below SURE a part is not
// offered as a mod: the car can be looked at but that part cannot be changed.
import { SIDES, boxOf, covers, fills, islands, midOf, sizeOf, thinness } from './pieces.mjs';

export const SURE = 0.75;
const WORDS = {
  paint: /paint|body(?!.*(dark|black|glass|kit|under))|car.?paint|(?<!b)lack|pintura|coach|exterior.?colou?r/i,
  glass: /glass|window|windshield|wind.?screen|vidro/i, lamp: /light|lamp|farol|lanterna|led|indicator|reflector/i,
  wheel: /wheel|whl|(?<![tp])rim(?!e)|alloy|felge|roda|spoke|llanta|jante/i, tyre: /tyre|tire|rubber|reifen|pneu|neum[aá]tic/i, brake: /caliper|disc|disk|brake|rotor|freio/i,
  bumper: /bumper|para.?choque|sto(ss|ß)stange/i, spoiler: /spoiler|wing(?!.?mirror)|aerofoil|ducktail/i,
  badge: /badge|logo|emblem|decal|sticker|letters|lettering/i, wiper: /wh?ip+er|scheibenwisch|limpia/i, plate: /licen[cs]e|number.?plate|(^|[_ -])plate|regist|(^|[_ -])reg([_ -]|$)/i,
};
const says = (p, re) => re.test(p.name) || re.test(p.material) || p.path.slice(0, -1).some((n) => re.test(n) && n !== 'car');
const clamp = (n) => +Math.max(0, Math.min(1, n)).toFixed(2), exact = (names) => '^(' + names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')$';

// how many dots of each piece can be seen, per side and in all
export function seenFrom(list, views) {
  const out = list.map(() => Object.fromEntries([...SIDES.map((s) => [s, 0]), ['all', 0]]));
  for (const s of SIDES) for (const w of views[s].who) if (w >= 0) { out[w][s]++; out[w].all++; }
  return out;
}

// The pieces that are called wheels or tyres and are where wheels are: low down, and with nothing between the corners. Door seals
// are "rubber" too, and a steering wheel is a "wheel"
export function wheelish(list) {
  const all = boxOf(list), mid = midOf(all), [W, H, L] = sizeOf(all);
  return list.filter((p) => {
    if (!(says(p, WORDS.wheel) || says(p, WORDS.tyre)) || /steer|volante|arch|well|liner/i.test(p.path.join(' ')) || p.min[1] > H * 0.35 || p.max[1] > H * 0.62) return false;
    let off = 0; for (let t = 0; t < p.idx.length; t += 3) { const at = (d) => (p.pos[p.idx[t] * 3 + d] + p.pos[p.idx[t + 1] * 3 + d] + p.pos[p.idx[t + 2] * 3 + d]) / 3 - mid[d]; if (Math.abs(at(0)) < W * 0.17 || Math.abs(at(2)) < L * 0.1) off++; }
    return off <= p.tris * 0.01;
  });
}

export function findWheels(list, real) {
  const why = [], all = boxOf(list), mid = midOf(all), named = wheelish(list);
  if (!named.length) return { sure: 0, why: ['nothing is named like a wheel or a tyre'] };
  let sure = 0.25; why.push(named.length + ' pieces named as wheels or tyres');
  const corner = (p) => { const x = p.min[0] > mid[0] ? 'L' : p.max[0] < mid[0] ? 'R' : '', z = p.min[2] > mid[2] ? 'F' : p.max[2] < mid[2] ? 'R' : ''; return x && z ? z + x : ''; };
  const at = { FL: [], FR: [], RL: [], RR: [] }; let shared = 0;
  for (const p of named) { const c = corner(p); if (c) at[c].push(p); else shared++; }
  if (Object.values(at).some((l) => !l.length)) return { sure: clamp(shared ? sure : 0.1), layout: shared ? 'merged' : null, pieces: named, why: [...why, shared ? 'the four wheels share one piece' : 'could not find one at each corner'] };
  if (shared) why.push(shared + ' wheel pieces are not at one corner'); else { sure += 0.2; why.push('one at each corner'); }

  // the node that holds each wheel and nothing else: what gets turned, and swapped for another design
  const inCorner = new Map(); for (const [c, l] of Object.entries(at)) l.forEach((p) => inCorner.set(p, c));
  const hubs = {}, under = (n) => list.filter((p) => p.path.includes(n));
  for (const [c, l] of Object.entries(at)) hubs[c] = l[0].path.slice(0, -1).filter((n) => under(n).every((p) => inCorner.get(p) === c)).at(-1) || null;
  const own = Object.values(hubs).every(Boolean) && new Set(Object.values(hubs)).size === 4;
  if (own) { sure += 0.1; why.push('each wheel is its own part'); }
  const wheel = Object.fromEntries(Object.entries(at).map(([c, l]) => { const b = boxOf(l), s = sizeOf(b); return [c, { mid: midOf(b), high: s[1], long: s[2], wide: s[0], low: b.min[1] }]; })), W = Object.values(wheel);
  if (W.every((w) => Math.abs(w.high / w.long - 1) < 0.08 && w.high > 0.48 && w.high < 0.9)) { sure += 0.2; why.push('all four are round, ' + Math.round(W[0].high * 1000) + ' mm across'); } else why.push('they do not measure as round');
  if (W.every((w) => w.low < 0.03) && Math.abs(wheel.FL.mid[0] + wheel.FR.mid[0]) < 0.04 && Math.abs(wheel.FL.mid[2] - wheel.FR.mid[2]) < 0.04) { sure += 0.15; why.push('all on the ground, left and right match'); }
  const base = Math.round((wheel.FL.mid[2] + wheel.FR.mid[2] - wheel.RL.mid[2] - wheel.RR.mid[2]) * 500);
  if (real && real.wheelbase) { const ok = Math.abs(base / real.wheelbase - 1) < 0.04; sure += ok ? 0.1 : -0.1; why.push('front to back is ' + base + ' mm; the real car is ' + real.wheelbase + ' mm'); }
  return { sure: clamp(sure), why, layout: own ? 'hubs' : 'merged', hubs, pieces: named, rims: named.filter((p) => !says({ ...p, path: [p.name, ''] }, WORDS.tyre) && !says({ ...p, path: [p.name, ''] }, WORDS.brake)), tyres: named.filter((p) => WORDS.tyre.test(p.name + ' ' + p.material)), wheelbase: base, wheel };
}

export function findPaint(list, seen, wheels) {
  const onWheel = new Set(wheels.pieces || []), by = new Map(), all = boxOf(list), size = sizeOf(all);
  list.forEach((p, i) => { if (onWheel.has(p) || !p.material) return; const e = by.get(p.material) || { material: p.material, list: [], seen: 0 }; e.list.push(p); e.seen += seen[i].all; by.set(p.material, e); });
  const total = [...by.values()].reduce((n, e) => n + e.seen, 0) || 1, scored = [...by.values()].map((e) => {
    const why = [], share = e.seen / total, box = boxOf(e.list), s = sizeOf(box); let sure = 0;
    const alpha = e.list[0].mat && (e.list[0].mat.getAlphaMode() === 'BLEND' || e.list[0].mat.getBaseColorFactor()[3] < 0.9);
    if (WORDS.paint.test(e.material)) { sure += 0.35; why.push('named "' + e.material + '"'); } else if (e.list.some((p) => WORDS.paint.test(p.name))) { sure += 0.2; why.push('pieces named as body'); }
    if (WORDS.glass.test(e.material) || WORDS.tyre.test(e.material) || alpha) sure -= 0.5;
    sure += Math.min(0.35, share * 0.8); why.push(Math.round(share * 100) + '% of what you see from outside');
    if (s[2] > size[2] * 0.85 && s[0] > size[0] * 0.75) { sure += 0.15; why.push('runs the whole length and width'); }
    if (Math.abs(midOf(box)[0]) < 0.05) sure += 0.05;
    const tex = e.list[0].mat && e.list[0].mat.getBaseColorTexture(); if (!tex) { sure += 0.1; why.push('one plain colour, so it recolours cleanly'); } else { why.push('uses a picture for its colour: check the recolour looks right'); }
    return { ...e, share, sure: clamp(sure), why };
  }).sort((a, b) => b.sure - a.sure || b.seen - a.seen);
  const best = scored[0]; if (!best) return { sure: 0, why: ['no materials'] };
  const next = scored[1]; if (next && next.sure > best.sure - 0.1) { best.sure = clamp(best.sure - 0.15); best.why.push('"' + next.material + '" looks almost as likely'); }
  return best;
}
export function findGlass(list, seen) {
  const top = boxOf(list).max[1], hits = list.map((p, i) => ({ p, i })).filter(({ p }) => says(p, WORDS.glass) && !says(p, WORDS.lamp));
  if (!hits.length) return { sure: 0, why: ['nothing is named like glass'] };
  const high = hits.filter(({ p }) => p.max[1] > top * 0.6), clear = hits.some(({ p }) => p.mat && (p.mat.getAlphaMode() === 'BLEND' || p.mat.getExtension('KHR_materials_transmission')));
  return { sure: clamp(0.4 + (high.length ? 0.2 : 0) + (clear ? 0.2 : 0) + (hits.reduce((n, h) => n + seen[h.i].all, 0) > 2000 ? 0.15 : 0)), pieces: hits.map((h) => h.p), why: ['named "' + [...new Set(hits.map((h) => h.p.material))].join('", "') + '"', ...(high.length ? ['reaches the windows'] : []), ...(clear ? ['see-through'] : [])] };
}
// a bumper or a spoiler can only be swapped if the model has it as a part of its own
function ownPart(list, re, what) {
  const hits = list.filter((p) => says(p, re)); if (!hits.length) return { sure: 0.1, why: ['not a separate part of this model, so it cannot be swapped'] };
  return { sure: 0.8, pieces: hits, why: [hits.length + ' piece' + (hits.length > 1 ? 's' : '') + ' named as a ' + what] };
}

// Things that look like a maker's badge, a model name or a number plate. Two ways to be noticed: what it is called, or being
// a small loose shape in the middle of the nose or tail. The reviewer decides: nothing is taken off without them
// ink(piece, triangles): how much the picture on them changes from dot to dot (makeInk, below). Paint is even; writing is not
const WRITING = 22;
// A grille is one small shape over and over. How many shapes of the same size a shape has round it in its own piece, on its end of the car
const MESH = 10;
function meshOf(list, end) {
  const of = new Set(), sizes = list.map(sizeOf), here = list.map((e, g) => g).filter((g) => (end === 'front') === (midOf(list[g])[2] > 0) && sizes[g][0] < 0.2 && sizes[g][1] < 0.2);
  const like = (a, b) => [0, 1].every((d) => Math.abs(a[d] - b[d]) <= Math.max(a[d], b[d]) * 0.15);
  for (const g of here) { let n = 0; for (const k of here) if (k !== g && like(sizes[g], sizes[k]) && ++n >= MESH) { of.add(g); break; } }
  // the cells along its edge are cut short, so they are other sizes: anything small in the same piece that touches a cell goes with it
  if (of.size) for (const g of here) if (!of.has(g) && [...of].some((k) => [0, 1, 2].every((d) => list[g].min[d] < list[k].max[d] + 0.004 && list[g].max[d] > list[k].min[d] - 0.004)) && sizes[g][0] < 0.13 && sizes[g][1] < 0.06) of.add(g);
  return of;
}
// Two characters side by side, like "A3" or "M3": the same height within a third, level, and close together
const pair = (parts, list) => {
  if (parts.length !== 2) return false; const [a, b] = parts.map((g) => list[g]), [s, t] = [sizeOf(a), sizeOf(b)];
  return [s, t].every((v) => v[1] > 0.012 && v[1] < 0.06 && v[0] > v[1] * 0.4 && v[0] < v[1] * 2 && v[2] < 0.04) && Math.min(s[1], t[1]) / Math.max(s[1], t[1]) > 0.66 && Math.abs(midOf(a)[1] - midOf(b)[1]) < 0.01 && (a.max[0] < b.min[0] + 0.004 || b.max[0] < a.min[0] + 0.004);
};
export function findBadges(list, views, paint, ink = () => null) {
  const isles = new Map(), isleOf = (id) => { if (!isles.has(id)) isles.set(id, islands(list[id])); return isles.get(id); };
  const trisOf = (id, parts) => { const { of } = isleOf(id), want = new Set(parts), out = []; for (let t = 0; t < of.length; t++) if (want.has(of[t])) out.push(t); return out; };
  const meshes = new Map(), mesh = (id, end) => { const k = end + id; if (!meshes.has(k)) meshes.set(k, end === 'front' || end === 'rear' ? meshOf(isleOf(id).list, end) : new Set()); return meshes.get(k); };
  const written = (id, parts) => (ink(list[id], trisOf(id, parts)) || 0) > WRITING;
  const all = boxOf(list), found = [], loose = [], size = sizeOf(all), skip = new Set(list.filter((p) => says(p, WORDS.glass) || says(p, WORDS.tyre)));
  list.forEach((p, id) => {
    // (a "sticker" as wide as a window is its black edge, and one on the glass is not a badge either)
    if (/sticker|decal/i.test(p.name + ' ' + p.material) && !/badge|logo|emblem|letter/i.test(p.name + ' ' + p.material) && (p.max[0] - p.min[0] > 0.7 || says(p, WORDS.glass))) return;
    if (says(p, WORDS.plate) || says(p, WORDS.badge)) { found.push({ kind: says(p, WORDS.plate) ? 'plate' : 'badge', end: midOf(p)[2] > 0 ? 'front' : 'rear', id, parts: null, box: { min: p.min, max: p.max }, why: 'called "' + p.name + '"' }); return; }
    if (skip.has(p) || p.tris < 2 || says(p, WORDS.wiper)) return;
    let isle = null;
    for (const end of ['front', 'rear', 'left', 'right']) {
      const v = views[end], count = new Map();
      for (let k = 0; k < v.who.length; k++) if (v.who[k] === id) { isle = isle || isleOf(id); const g = isle.of[v.tri[k]]; count.set(g, (count.get(g) || 0) + 1); }
      if (!isle) continue;
      const near = [...count].filter(([, n]) => n >= 6).map(([g, n]) => ({ g, n, ...isle.list[g] })).filter((e) => {
        const s = sizeOf(e), m = midOf(e);
        // the flanks: only the letters of a name count, because a door handle or an indicator is also small and alone
        if (end === 'left' || end === 'right') { e.plate = false; return p.material !== paint.material && m[1] > 0.25 && m[1] < size[1] * 0.75 && s[2] < 0.22 && s[1] < 0.12 && s[0] < 0.05 && s[1] > 0.008; }
        if (mesh(id, end).has(e.g) || m[1] < 0.3 || m[1] > size[1] * 0.85 || (end === 'front' ? m[2] < size[2] * 0.3 : m[2] > -size[2] * 0.3)) return false;
        // a plate is long and low (520 x 111 mm), or short and tall (330 x 165), and flat even when it leans back: an air intake is not
        const long = s[0] / s[1], shape = (long > 4 && long < 5.8) || (long > 1.7 && long < 2.4 && s[0] < 0.37), plate = s[0] > 0.3 && s[0] < 0.6 && s[1] > 0.08 && shape && s[2] < Math.min(0.09, s[1] * 0.7) && Math.abs(m[0]) < 0.4 && fills(p, trisOf(id, [e.g])) > 0.6;
        // (the four rings, or a big star, stand on the middle line and are wider than any other badge. A plain panel there is a cover)
        if (!plate && p.material !== paint.material && Math.abs(m[0]) < 0.03 && s[0] >= 0.22 && s[0] < 0.31 && s[1] > 0.07 && s[1] < 0.16 && s[2] < 0.14 && covers(p, trisOf(id, [e.g])) < 0.85) { e.plate = false; return true; }
        e.plate = plate; return plate || (p.material !== paint.material && s[0] < 0.22 && s[1] < 0.16 && s[2] < 0.1 && s[0] > 0.008 && Math.abs(m[0]) < 0.6 && !(s[1] > 0.09 && s[1] > s[0] * 2.2));      // (tall and thin: a bar of the grille)
      });
      // letters of one word, or the rings of one badge, are one thing
      const groups = [];
      for (const e of near) { const g = groups.find((q) => q.plate === e.plate && [0, 1, 2].every((d) => e.min[d] < q.max[d] + 0.03 && e.max[d] > q.min[d] - 0.03)); if (!g) groups.push({ plate: e.plate, min: [...e.min], max: [...e.max], parts: [e.g], dots: e.n }); else { g.parts.push(e.g); g.dots += e.n; for (let d = 0; d < 3; d++) { g.min[d] = Math.min(g.min[d], e.min[d]); g.max[d] = Math.max(g.max[d], e.max[d]); } } }
      for (const g of groups) {
        const s = sizeOf(g), m = midOf(g), flank = end === 'left' || end === 'right', middle = !flank && Math.abs(m[0]) < 0.07;
        if (flank) { if (g.parts.length > 2 && s[2] > s[1] * 2 && s[2] < 0.6) found.push({ kind: 'badge', end, id, parts: g.parts, box: g, why: 'a row of small shapes on the side, like a model name' }); else loose.push({ end, id, parts: g.parts, box: g }); continue; }
        if (g.plate) found.push({ kind: 'plate', end, id, parts: g.parts, box: g, why: 'flat and the size of a number plate' });
        // the boss of a rear wiper is small and in the middle too, but it is a knob, and a badge is flat
        else if (middle && end === 'rear' && s[0] < 0.08 && thinness(p, trisOf(id, g.parts)) > 0.42) continue;
        else if (middle || (g.parts.length > 2 && s[0] > s[1] * 2) || pair(g.parts, isleOf(id).list)) found.push({ kind: 'badge', end, id, parts: g.parts, box: g, why: middle ? 'a small shape in the middle of the ' + (end === 'front' ? 'nose' : 'tail') : 'a row of small shapes, like a model name' });
        else loose.push({ end, id, parts: g.parts, box: g });
      }
    }
  });
  // the same badge is often a chrome shape on a black one: shapes that touch are one thing, whatever they are made of
  const things = [];
  for (const f of found) {
    const own = f.parts && list[f.id].material === paint.material && !(f.kind === 'plate' && written(f.id, f.parts)), wide = f.box.max[0] - f.box.min[0];
    if (f.kind === 'badge' && f.parts && wide > 0.32) continue;                            // a grille, not a badge
    const t = !own && things.find((q) => !q.own && q.kind === f.kind && q.end === f.end && [0, 1, 2].every((d) => f.box.min[d] < q.max[d] + 0.012 && f.box.max[d] > q.min[d] - 0.012));
    const item = { piece: list[f.id].name, parts: f.parts };
    if (!t) things.push({ kind: f.kind, end: f.end, own, why: f.why, min: [...f.box.min], max: [...f.box.max], items: [item] });
    else { t.items.push(item); for (let d = 0; d < 3; d++) { t.min[d] = Math.min(t.min[d], f.box.min[d]); t.max[d] = Math.max(t.max[d], f.box.max[d]); } }
  }
  // one letter in another colour, like the red R of a "Type R", belongs to the name it stands beside
  for (let round = 0; round < 3; round++) for (const l of loose) {
    if (l.used || mesh(l.id, l.end).size) continue; const t = things.find((q) => !q.own && q.kind === 'badge' && q.end === l.end && [0, 1, 2].every((d) => l.box.min[d] < q.max[d] + 0.03 && l.box.max[d] > q.min[d] - 0.03)); if (!t) continue;
    l.used = true; t.items.push({ piece: list[l.id].name, parts: l.parts }); for (let d = 0; d < 3; d++) { t.min[d] = Math.min(t.min[d], l.box.min[d]); t.max[d] = Math.max(t.max[d], l.box.max[d]); }
  }
  // the last letter of a name can be too small to be seen from five metres: small shapes of the same piece that carry the word on
  for (const t of things) if (t.kind === 'badge' && !t.own) for (const i of t.items) {
    if (!i.parts) continue; const id = list.findIndex((p) => p.name === i.piece), of = isleOf(id).list; let more = true;
    while (more) { more = false; of.forEach((e, g) => { const s = sizeOf(e); if (i.parts.includes(g) || s[0] > 0.08 || s[1] > 0.06 || s[2] > 0.06 || things.some((q) => q !== t && q.items.some((k) => k.piece === i.piece && (!k.parts || k.parts.includes(g))))) return; if ([0, 1, 2].every((d) => e.min[d] < t.max[d] + 0.02 && e.max[d] > t.min[d] - 0.02) && Math.abs(midOf(e)[1] - midOf(t)[1]) < 0.03) { i.parts.push(g); for (let d = 0; d < 3; d++) { t.min[d] = Math.min(t.min[d], e.min[d]); t.max[d] = Math.max(t.max[d], e.max[d]); } more = true; } }); }
  }
  // a plate is often a frame with its face made separately, sometimes in the body's own paint and in strips: everything flat
  // inside the outline goes with it, except plain paint, which is the panel behind
  for (const t of things) {
    if (t.kind !== 'plate' || t.own) continue;
    list.forEach((p, id) => {
      if ([0, 1, 2].some((d) => p.min[d] > t.max[d] + 0.012 || p.max[d] < t.min[d] - 0.012)) return;
      const inside = isleOf(id).list.flatMap((e, g) => ([0, 1, 2].every((d) => e.min[d] > t.min[d] - 0.012 && e.max[d] < t.max[d] + 0.012) && !mesh(id, t.end).has(g) && !things.some((q) => q.items.some((i) => i.piece === p.name && (!i.parts || i.parts.includes(g)))) ? [g] : []));
      const take = p.material === paint.material ? inside.filter((g) => written(id, [g])) : inside; if (take.length) t.items.push({ piece: p.name, parts: take });
    });
  }
  // remove: what we suggest. A plate-sized shape in the body's own paint is usually just the panel behind the plate
  return things.map((t, i) => ({ key: t.kind + '_' + t.end + '_' + (i + 1), kind: t.kind, end: t.end, remove: !t.own, why: t.own ? t.why + ', but painted as part of the body' : t.why, items: t.items, at: midOf(t).map((n) => +n.toFixed(3)), size: sizeOf(t).map((n) => Math.round(n * 1000)) }));
}

// Puts each flagged shape in nodes of its own, named flag_<key>_<n>, so taking it off is dropping those nodes. The pieces
// they came out of are cut once, at the end, so the triangle numbers found above stay true while we work
export function splitFlags(doc, list, flags) {
  const buffer = doc.getRoot().listBuffers()[0], work = new Map();
  const corners = (p, tris) => doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(Uint32Array.from(tris.flatMap((t) => [p.idx[t * 3], p.idx[t * 3 + 1], p.idx[t * 3 + 2]])));
  for (const f of flags) {
    f.nodes = [];
    f.items.forEach((item, n) => {
      const p = list.find((x) => x.name === item.piece); if (!p) return;
      if (!item.parts) { f.nodes.push(p.name); return; }                                   // the whole piece is the badge
      if (!work.has(p)) work.set(p, { isle: islands(p), left: new Set(Array.from({ length: p.idx.length / 3 }, (_, t) => t)) });
      const { isle, left } = work.get(p), want = new Set(item.parts), take = [...left].filter((t) => want.has(isle.of[t])); if (!take.length) return;
      const name = 'flag_' + f.key + '_' + (n + 1);
      p.node.addChild(doc.createNode(name).setMesh(doc.createMesh('shape_' + name).addPrimitive(p.prim.clone().setIndices(corners(p, take)))));
      take.forEach((t) => left.delete(t)); f.nodes.push(name);
    });
    delete f.items;
  }
  // what is left gets a shape of its own, because a model may use one shape in two places and only this one was cut. Nothing
  // left: the piece was all badge, and an empty shape cannot be saved
  for (const [p, { left }] of work) p.node.setMesh(left.size ? doc.createMesh('shape_rest_' + p.name).addPrimitive(p.prim.clone().setIndices(corners(p, [...left]))) : null);
  return flags.filter((f) => f.nodes.length);
}

// Reads the colour pictures once, then answers for any set of triangles: the spread of brightness over them, 0 (one even
// colour) upwards, or null when they have no picture
export async function makeInk(doc, sharp) {
  const seen = new Map();
  for (const t of doc.getRoot().listTextures()) { const bytes = t.getImage(); if (!bytes) continue; try { const { data, info } = await sharp(Buffer.from(bytes), { limitInputPixels: 8192 * 8192 }).resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).greyscale().raw().toBuffer({ resolveWithObject: true }); seen.set(t, { data, w: info.width, h: info.height, step: info.channels }); } catch { /* a picture we cannot read has nothing to say */ } }
  return (p, tris) => {
    const pic = p.mat && seen.get(p.mat.getBaseColorTexture()), uv = pic && p.prim.getAttribute('TEXCOORD_' + (p.mat.getBaseColorTextureInfo()?.getTexCoord() || 0)); if (!uv || !tris.length) return null;
    const at = [[], [], []], wrap = (v) => v - Math.floor(v); let n = 0, sum = 0, sq = 0; const each = Math.max(1, Math.ceil(600 / tris.length));
    for (const t of tris) {
      for (let c = 0; c < 3; c++) uv.getElement(p.idx[t * 3 + c], at[c]);
      for (let k = 0; k < each; k++) { let a = (k * 0.754877666 + 0.13) % 1, b = (k * 0.569840291 + 0.37) % 1; if (a + b > 1) { a = 1 - a; b = 1 - b; } const u = at[0][0] + a * (at[1][0] - at[0][0]) + b * (at[2][0] - at[0][0]), v = at[0][1] + a * (at[1][1] - at[0][1]) + b * (at[2][1] - at[0][1]), g = pic.data[(Math.min(pic.h - 1, Math.floor(wrap(v) * pic.h)) * pic.w + Math.min(pic.w - 1, Math.floor(wrap(u) * pic.w))) * pic.step]; n++; sum += g; sq += g * g; }
    }
    return Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2));
  };
}

export function detect(list, views, real, ink) {
  const seen = seenFrom(list, views), wheels = findWheels(list, real), paint = findPaint(list, seen, wheels), glass = findGlass(list, seen);
  const parts = { paint, glass, wheels, bumpers: ownPart(list, WORDS.bumper, 'bumper'), spoiler: ownPart(list, WORDS.spoiler, 'spoiler') };
  return { parts, seen, badges: findBadges(list, views, paint, ink) };
}

// The engine's manifest (docs/ENGINE_MANIFEST.md) for the parts we are sure of. The size and direction are already right
export function manifestFor(car, parts, box) {
  const m = { schema: 1, id: car.slug, name: car.name, file: 'high.glb', credit: car.credit_line, frame: { scale: 1, forward: '+z' }, cleanup: { noTransmission: true }, look: 'own', roles: {}, mods: { outside: [] } };
  // where the engine's own lamps would sit, by proportion (the car is centred, on the ground, nose towards +z)
  const H = box.max[1], L = box.max[2] - box.min[2], W = box.max[0] - box.min[0], r = (v) => +v.toFixed(2);
  m.lights = { headlamps: { x: r(W * 0.32), y: r(H * 0.46), z: r(box.max[2] - L * 0.06) }, cabin: [0, r(H * 0.85), r(-L * 0.03)], ambient: [[-0.4, r(H * 0.25), 0.6], [0.4, r(H * 0.25), 0.6], [-0.66, r(H * 0.4), 0], [0.66, r(H * 0.4), 0], [0, r(H * 0.25), -0.6]], glow: [] };
  if (parts.paint.material) m.roles.paint = [{ material: exact([parts.paint.material]) }];
  // the back windows: only the pieces that have something behind the front seats
  const behind = (p) => { for (let t = 0; t < p.idx.length; t += 3) if (p.pos[p.idx[t] * 3 + 2] < -0.25 && p.pos[p.idx[t + 1] * 3 + 2] < -0.25 && p.pos[p.idx[t + 2] * 3 + 2] < -0.25) return true; return false; }, back = (parts.glass.pieces || []).filter(behind);
  if (back.length) m.roles.glassRear = [{ mesh: exact(back.map((p) => p.name)), where: { maxZ: -0.2 } }];
  const w = parts.wheels;
  if (w.layout && w.rims && w.rims.length) {
    m.roles.rims = [{ mesh: exact(w.rims.map((p) => p.name)) }];
    m.wheels = w.layout === 'hubs' ? { layout: 'hubs', hubs: w.hubs } : { layout: 'merged', merged: { tyres: { mesh: exact(w.tyres.map((p) => p.name)) }, spin: [{ mesh: exact(w.pieces.map((p) => p.name)) }] } };
    m.wheels.options = [{ id: 'stock', label: 'As modelled' }]; m.wheels.default = 'stock';
    m.ride = { standardMm: 0, loweredMm: -30, minMm: -30, maxMm: 40, fixed: w.layout === 'hubs' ? [{ node: exact(Object.values(w.hubs)) }] : [{ mesh: exact(w.pieces.map((p) => p.name)) }] };
  }
  // only what we are sure of may be changed, whatever was found (docs/CAR_LIBRARY.md: low confidence means view only)
  for (const [mod, found, part] of [['wrap', m.roles.paint, parts.paint], ['wheels', m.roles.rims, w], ['stance', m.ride, w]]) if (found && part.sure >= SURE) m.mods.outside.push(mod);
  return m;
}
