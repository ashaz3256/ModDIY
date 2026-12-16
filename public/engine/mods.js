// The mod menu: categories and options. The list itself is data/mods-catalogue.json (docs/MODS_CATALOGUE.md), the one
// file the studio, the parts finder and the AI render prompts all read; nothing about what a mod is called, costs to
// fit or looks like on a card is written here. This module reads that file and adds what only the engine needs to know.
// Keys are the same as /api/preview and the `mods` list in docs/BUILD_SCHEMA.md; zones describe fitting complexity.
// Each option is [key, label, note, swatch colour, flags].
// `needs` is what a car must have for the category to work on it, in the words of its manifest (docs/ENGINE_MANIFEST.md):
// role: a named set of parts. attach: a bolt-on part. ride: a lowered ride height. lights: a kind of lamp.
// The engine only ever works on these, so a new car gets every mod its manifest has the parts for.
// Flags say how an option differs from its neighbours: satin (no clearcoat), finish (which dash finish), blade (which cut blade).
// The finishes a colour can have: [id, label, note]. The numbers for each are `finish` in TUNING (public/engine/manifest.js).
// A category marked `finish:true` below offers them once a colour is picked; paint.finish in a build record uses the same ids.
export const FINISHES = [['gloss', 'Gloss', 'Wet shine'], ['metallic', 'Metallic', 'Flake under lacquer'], ['satin', 'Satin', 'Soft sheen'], ['matte', 'Matte', 'No shine']];

// ---------- what only the engine needs to know ----------
// needs: per category, what a car must have for it to work (see above). A studio category with no line here cannot be
//   shown on any car, so it is left out of the menu with a warning; the tests fail on it first.
// finish: the categories whose colour can take a paint finish
// flags: per option key
export const ENGINE = {
  needs: {
    front: { attach: 'bumper' }, wheels: { role: 'rims' }, wrap: { role: 'paint' }, roof: { role: 'roof' }, calipers: { role: 'calipers' },
    rear: { attach: 'diffuser' }, spoiler: { attach: 'spoiler' }, splitter: { attach: 'splitter' }, skirts: { attach: 'skirts' },
    seats: { role: 'seats' }, stitch: { role: 'stitching' }, ambient: { lights: 'ambient' }, dash: { role: 'dashTrim' },
    lights: { role: 'headlights' }, stance: { ride: true }, trim: { role: 'trim' }, tint: { role: 'glassRear' },
  },
  finish: ['wheels', 'wrap'],
  flags: {
    wrap_satin_black: { satin: true }, wrap_nardo_grey: { satin: true },
    wing: { bolt: 'wing' },
    front_lip: { blade: 'lip' }, front_splitter: { blade: 'splitter' }, side_blades: { blade: 'skirts' },
    dash_silver: { finish: 'silver' }, dash_red: { finish: 'other' },
  },
};

// ---------- reading the catalogue ----------
// In the browser it comes from the server (GET /api/mods-catalogue serves the file); in Node, for tests and scripts,
// straight from the file. Either way this module is not ready until it is in, so everything that imports CATS waits.
async function readCatalogue() {
  if (import.meta.url.startsWith('file:')) {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(new URL('../../data/mods-catalogue.json', import.meta.url), 'utf8'));
  }
  const res = await fetch('/api/mods-catalogue');
  if (!res.ok) throw new Error('The mods catalogue did not load (' + res.status + ')');
  return res.json();
}
// The menu the engine works from: the catalogue's studio categories, each with its engine-only fields added.
// Exported for tests, which feed it catalogues of their own
export function menuFrom(catalogue, engine = ENGINE, warn = text => console.warn(text)) {
  if (!catalogue || !Array.isArray(catalogue.categories)) throw new Error('The mods catalogue has no categories');
  const out = [];
  for (const c of catalogue.categories) {
    if (c.studio === false) continue;                 // in the catalogue for the finder or the render only
    const needs = engine.needs[c.id];
    if (!needs) { warn('mods: category "' + c.id + '" is in the catalogue for the studio but the engine has no "needs" for it, so it is not offered'); continue; }
    out.push({
      id: c.id, needs, label: c.label,
      ...(c.live ? { live: true } : {}), ...(c.any ? { any: true } : {}), ...(engine.finish.includes(c.id) ? { finish: true } : {}),
      zone: [c.zone.class, c.zone.label], ...(c.legal ? { law: c.legal } : {}),
      opts: c.options.map(o => engine.flags[o.key] ? [o.key, o.label, o.note, o.swatch, engine.flags[o.key]] : [o.key, o.label, o.note, o.swatch]),
    });
  }
  return out;
}
const catalogue = await readCatalogue();
export const CATS = menuFrom(catalogue);
// What the parts finder should search for, per option key ("Gloss black" on the wheels tab is "gloss black alloy
// wheels" to a shop). The page hands these over with "Find all parts"
export const finderPhrases = data => Object.fromEntries(data.categories.flatMap(c => c.options.filter(o => o.finderPhrase).map(o => [o.key, o.finderPhrase])));
export const FINDER_PHRASES = finderPhrases(catalogue);
// the flags of what is picked in a category ({} when nothing is, or it has none)
export function flags(id, pick) { const o = CATS.find(c => c.id === id).opts.find(o => o[0] === pick[id]); return (o && o[4]) || {}; }
// the swatch colour of what is picked in a category: the option's own, or the customer's colour. Undefined when nothing is picked
export function swatch(id, pick, custom) { if (pick[id] === 'custom') return custom[id]; const o = CATS.find(c => c.id === id).opts.find(o => o[0] === pick[id]); return o && o[3]; }
// the options that are a bolt-on model (mods.js: flag `bolt`) which this car's manifest gives no place for: left off its menu
export const boltless = M => CATS.flatMap(c => c.opts.filter(o => o[4] && o[4].bolt && !(M.attach && M.attach[c.id] && M.attach[c.id].bolts && M.attach[c.id].bolts[o[4].bolt])).map(o => o[0]));
