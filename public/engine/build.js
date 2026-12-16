// Reading a build record (docs/BUILD_SCHEMA.md) for one car: what to show, and what this car cannot show.
// No three.js in here, so it can be unit tested in Node.
import { CATS, FINISHES as PAINT_FINISHES, boltless } from './mods.js';
import { WHEEL_DESIGNS } from './wheel-designs.js';

export const FINISHES = PAINT_FINISHES.map(f => f[0]);
// how far a build may move the body from standard, in millimetres, on a car whose manifest does not say
export const RIDE = { min: -80, max: 40 };
// the limits for one car: its manifest's ride.minMm (the lowest it goes before a tyre cuts into an arch, measured per car
// by scripts/measure-ride.mjs) and ride.maxMm
export const rideLimits = m => { const r = (m && m.ride) || {}; return { min: typeof r.minMm === 'number' ? r.minMm : RIDE.min, max: typeof r.maxMm === 'number' ? r.maxMm : RIDE.max }; };
const HEX = /^#[0-9a-f]{6}$/i;

// build: the record. m: the manifest of the car that is loaded.
// Returns { base, pick, skipped }.
//   base: the car as it stands before any mod: { paint: { hex, finish } | null, wheels: { hex } | null, wheelStyle, rideMm, tint }
//         wheelStyle: a design from the shared catalogue (wheel-designs.js), or null for the wheels the car came with
//   pick: category id -> option key, for the mods already fitted
//   skipped: [{ field, why }] for everything in the build this car cannot show. Nothing is skipped silently.
// Throws only when the record cannot be for this car at all (not an object, wrong schema, another car's id).
export function planBuild(build, m) {
  if (!build || typeof build !== 'object' || Array.isArray(build)) throw new Error('applyBuild: the build is not an object');
  if (build.schema !== 1) throw new Error('applyBuild: build.schema must be 1');
  if (build.car !== m.id) throw new Error('applyBuild: this build is for "' + build.car + '" but the car loaded is "' + m.id + '"');
  const skipped = [], skip = (field, why) => { skipped.push({ field, why }); };
  const roles = m.roles || {}, mods = m.mods || {}, offered = [...(mods.outside || []), ...(mods.inside || [])], hide = [...(mods.hide || []), ...boltless(m)];
  const base = { paint: null, wheels: null, wheelStyle: null, rideMm: 0, tint: false }, pick = {};

  const paint = build.paint || {}, mine = {};
  if (paint.hex !== undefined || paint.finish !== undefined) {
    if (!roles.paint) skip('paint', 'this car has no paint part to colour');
    else {
      if (paint.hex !== undefined) { if (HEX.test(paint.hex)) mine.hex = paint.hex.toLowerCase(); else skip('paint.hex', 'not a colour like #a1b2c3'); }
      if (paint.finish !== undefined) { if (FINISHES.includes(paint.finish)) mine.finish = paint.finish; else skip('paint.finish', 'must be one of ' + FINISHES.join(', ')); }
      if (Object.keys(mine).length) base.paint = mine;
    }
  }

  const wheels = build.wheels || {}, w = m.wheels || {}, fitted = w.default || 'stock';
  if (wheels.style !== undefined && wheels.style !== 'unknown' && wheels.style !== fitted) {
    if (WHEEL_DESIGNS.some(d => d.id === wheels.style)) { if (m.wheels) base.wheelStyle = wheels.style; else skip('wheels.style', 'this car has no wheels the engine can change'); }
    else if (wheels.style === 'aftermarket') skip('wheels.style', 'an aftermarket wheel of unknown design cannot be drawn, so the fitted wheels are shown. Name a design from the catalogue instead');
    else if ((w.options || []).some(o => o.id === wheels.style && (o.file || o.id === 'stock'))) skip('wheels.style', 'that design is a model file that can only be fitted when the car loads; "' + fitted + '" is on');
    else if ((w.options || []).some(o => o.id === wheels.style)) {
      // a factory wheel with no model of its own: drawn as the shared design it looks like, if the manifest names one
      const o = w.options.find(o => o.id === wheels.style), like = WHEEL_DESIGNS.find(d => d.id === o.looksLike);
      if (like) { base.wheelStyle = like.id; skip('wheels.style', 'there is no model of that factory wheel yet, so the closest shared design (' + like.label.toLowerCase() + ') is drawn in its place'); }
      else skip('wheels.style', 'there is no model of that factory wheel yet, so the fitted wheels are shown');
    }
    else skip('wheels.style', 'this car has no wheel called "' + wheels.style + '"');
  }
  if (wheels.hex !== undefined) {
    if (!roles.rims) skip('wheels.hex', 'this car has no wheel part to colour');
    else if (!HEX.test(wheels.hex)) skip('wheels.hex', 'not a colour like #a1b2c3');
    else base.wheels = { hex: wheels.hex.toLowerCase() };
  }

  const ride = build.rideOffsetMm;
  if (ride !== undefined && ride !== 0) {
    if (typeof ride !== 'number' || !Number.isFinite(ride)) skip('rideOffsetMm', 'must be a number of millimetres');
    else if (!m.ride) skip('rideOffsetMm', 'this car cannot change ride height');
    else {
      const lim = rideLimits(m);
      base.rideMm = Math.max(lim.min, Math.min(lim.max, ride));
      if (base.rideMm !== ride) skip('rideOffsetMm', 'limited to ' + base.rideMm + ' mm (asked for ' + ride + '): ' + (ride < 0 ? 'any lower and the tyres cut into the arches of this model' : 'any higher and the wheels leave the arches'));
    }
  }

  for (const [part, want] of Object.entries(build.variants || {})) {
    if (want === 'standard') continue;
    const known = ((m.variants || {})[part] || []).some(o => o.id === want);
    skip('variants.' + part, known ? 'the "' + want + '" part has no model yet' : 'this car has no "' + want + '" ' + part);
  }

  if (build.tint && build.tint.rear === true) { if (roles.glassRear) base.tint = true; else skip('tint.rear', 'this car has no rear glass part to tint'); }

  if (build.mods !== undefined && !Array.isArray(build.mods)) skip('mods', 'must be a list of mod keys');
  for (const key of Array.isArray(build.mods) ? build.mods : []) {
    const cat = CATS.find(c => c.opts.some(o => o[0] === key));
    if (!cat) skip('mods.' + key, 'not a mod the studio knows');
    else if (!offered.includes(cat.id) || hide.includes(key)) skip('mods.' + key, 'this car does not have it');
    else if (pick[cat.id] === key) continue;
    else if (pick[cat.id]) skip('mods.' + key, 'only one ' + cat.label.toLowerCase() + ' option at a time, and "' + pick[cat.id] + '" is already on');
    else pick[cat.id] = key;
  }
  return { base, pick, skipped };
}
