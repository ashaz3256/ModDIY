// The mod menu: categories and options. Keys are the same as /api/preview and the `mods` list in docs/BUILD_SCHEMA.md;
// zones describe fitting complexity. Each option is [key, label, note, swatch colour, flags].
// `needs` is what a car must have for the category to work on it, in the words of its manifest (docs/ENGINE_MANIFEST.md):
// role: a named set of parts. attach: a bolt-on part. ride: a lowered ride height. lights: a kind of lamp.
// The engine only ever works on these, so a new car gets every mod its manifest has the parts for.
// Flags say how an option differs from its neighbours: satin (no clearcoat), finish (which dash finish), blade (which cut blade).
// The finishes a colour can have: [id, label, note]. The numbers for each are `finish` in TUNING (public/engine/manifest.js).
// A category marked `finish:true` below offers them once a colour is picked; paint.finish in a build record uses the same ids.
export const FINISHES = [['gloss', 'Gloss', 'Wet shine'], ['metallic', 'Metallic', 'Flake under lacquer'], ['satin', 'Satin', 'Soft sheen'], ['matte', 'Matte', 'No shine']];
export const CATS = [
  { id:'front', needs:{ attach:'bumper' }, label:'Front', zone:['z-amb','Fitter'], opts:[
    ['bumper_gti_style','Hot-hatch bumper','Honeycomb grille, red line','#c0392b'],
    ['bumper_r_style','Performance bumper','Big black intakes, splitter','#111'] ] },
  { id:'wheels', needs:{ role:'rims' }, label:'Wheels', any:true, finish:true, zone:['z-amb','Fitter'], opts:[
    ['wheels_gloss_black','Gloss black','Same wheels, new colour','#0b0b0b'], ['wheels_bronze','Bronze','Same wheels, new colour','#8c6a3c'], ['wheels_silver','Silver','Same wheels, new colour','#c9ccd1'] ] },
  { id:'wrap', needs:{ role:'paint' }, label:'Wrap', any:true, finish:true, zone:['z-amb','Pro job'], opts:[
    ['wrap_satin_black','Satin black','Vinyl wrap','#1b1b1b', { satin:true }], ['wrap_nardo_grey','Flat grey','Vinyl wrap','#8a8d8f', { satin:true }], ['wrap_deep_blue','Deep blue','Gloss vinyl','#1d4596'], ['wrap_british_green','Racing green','Gloss vinyl','#0f4a31'], ['wrap_red','Gloss red','Gloss vinyl','#b3121b'], ['wrap_white','Gloss white','Gloss vinyl','#e9eaec'] ] },
  { id:'roof', needs:{ role:'roof' }, label:'Roof', live:true, zone:['z-amb','Pro job'], opts:[ ['roof_black','Black roof','Gloss black vinyl','#0a0a0b'] ] },
  { id:'calipers', needs:{ role:'calipers' }, label:'Calipers', live:true, any:true, zone:['z-amb','Advanced'], law:'Check whether the kit paints existing calipers or replaces brake components. Follow its exact instructions.', opts:[
    ['calipers_red','Red','Painted calipers','#c8141b'], ['calipers_yellow','Yellow','Painted calipers','#f2c21a'], ['calipers_blue','Blue','Painted calipers','#1f55c4'] ] },
  { id:'rear', needs:{ attach:'diffuser' }, label:'Rear', zone:['z-amb','Fitter'], opts:[ ['diffuser','Diffuser','Gloss black, twin tips','#222'] ] },
  { id:'spoiler', needs:{ attach:'spoiler' }, label:'Spoiler', zone:['z-amb','Fitter'], opts:[ ['spoiler','Roof spoiler','Body colour','#777'] ] },
  { id:'splitter', needs:{ attach:'splitter' }, label:'Splitter', live:true, zone:['z-amb','Fitter'], opts:[
    ['front_lip','Front lip','Slim, gloss black','#111', { blade:'lip' }], ['front_splitter','Splitter','Wide, with end plates','#111', { blade:'splitter' }] ] },
  { id:'skirts', needs:{ attach:'skirts' }, label:'Skirts', live:true, zone:['z-amb','Fitter'], opts:[ ['side_blades','Side blades','Gloss black','#111', { blade:'skirts' }] ] },
  { id:'seats', needs:{ role:'seats' }, label:'Seats', live:true, any:true, zone:['z-amb','Pro job'], opts:[
    ['seats_tan','Tan leather','Retrim','#a8763f'], ['seats_red','Red leather','Retrim','#8e1418'], ['seats_cream','Cream leather','Retrim','#d9cfbd'] ] },
  { id:'stitch', needs:{ role:'stitching' }, label:'Stitching', live:true, any:true, zone:['z-amb','Pro job'], opts:[
    ['stitch_red','Red','Contrast stitching','#d0161d'], ['stitch_blue','Blue','Contrast stitching','#2a63d8'], ['stitch_yellow','Yellow','Contrast stitching','#f0c419'] ] },
  { id:'ambient', needs:{ lights:'ambient' }, label:'Ambient', live:true, any:true, zone:['z-diy','DIY'], opts:[
    ['ambient_white','Warm white','Footwell and door LEDs','#ffe9c4'], ['ambient_blue','Ice blue','Footwell and door LEDs','#4aa8ff'], ['ambient_purple','Purple','Footwell and door LEDs','#a24dff'] ] },
  { id:'dash', needs:{ role:'dashTrim' }, label:'Dash trim', live:true, any:true, zone:['z-amb','Fitter'], opts:[
    ['dash_silver','Brushed silver','Trim wrap','#b9bdc2', { finish:'silver' }], ['dash_red','Gloss red','Trim wrap','#b3121b', { finish:'other' }] ] },
  { id:'lights', needs:{ role:'headlights' }, label:'Lights', zone:['z-amb','Advanced'], law:'Exterior lights must be road legal and correctly aimed.', opts:[ ['led_headlights','LED headlights','Smoked, white DRL','#e8f4ff'] ] },
  { id:'stance', needs:{ ride:true }, label:'Stance', zone:['z-amb','Advanced'], law:'Check vehicle compatibility, required tools and alignment requirements in the kit instructions.', opts:[ ['lowered','Lowered','Tighter arch gap','#555'] ] },
  { id:'trim', needs:{ role:'trim' }, label:'Trim', zone:['z-diy','DIY'], opts:[ ['chrome_delete','Chrome delete','Gloss black trim','#000'] ] },
  { id:'tint', needs:{ role:'glassRear' }, label:'Tint', zone:['z-amb','Fitter'], law:'UK law: front side windows must let 70% of light through and the windscreen 75%. We only tint rear glass.', opts:[ ['tint_rear','Rear tint','Rear glass only','#222'] ] },
];
// the flags of what is picked in a category ({} when nothing is, or it has none)
export function flags(id, pick) { const o = CATS.find(c => c.id === id).opts.find(o => o[0] === pick[id]); return (o && o[4]) || {}; }
// the swatch colour of what is picked in a category: the option's own, or the customer's colour. Undefined when nothing is picked
export function swatch(id, pick, custom) { if (pick[id] === 'custom') return custom[id]; const o = CATS.find(c => c.id === id).opts.find(o => o[0] === pick[id]); return o && o[3]; }
