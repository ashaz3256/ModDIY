// The mod menu: categories and options. Keys are the same as /api/preview and the `mods` list in docs/BUILD_SCHEMA.md;
// zones describe fitting complexity. Each option is [key, label, note, swatch colour].
export const CATS = [
  { id:'front', label:'Front', zone:['z-amb','Fitter'], opts:[
    ['bumper_gti_style','Hot-hatch bumper','Honeycomb grille, red line','#c0392b'],
    ['bumper_r_style','Performance bumper','Big black intakes, splitter','#111'] ] },
  { id:'wheels', label:'Wheels', any:true, zone:['z-amb','Fitter'], opts:[
    ['wheels_gloss_black','Gloss black','Same wheels, new colour','#0b0b0b'], ['wheels_bronze','Bronze','Same wheels, new colour','#8c6a3c'], ['wheels_silver','Silver','Same wheels, new colour','#c9ccd1'] ] },
  { id:'wrap', label:'Wrap', any:true, zone:['z-amb','Pro job'], opts:[
    ['wrap_satin_black','Satin black','Vinyl wrap','#1b1b1b'], ['wrap_nardo_grey','Flat grey','Vinyl wrap','#8a8d8f'], ['wrap_deep_blue','Deep blue','Gloss vinyl','#1d4596'], ['wrap_british_green','Racing green','Gloss vinyl','#0f4a31'], ['wrap_red','Gloss red','Gloss vinyl','#b3121b'], ['wrap_white','Gloss white','Gloss vinyl','#e9eaec'] ] },
  { id:'roof', label:'Roof', live:true, zone:['z-amb','Pro job'], opts:[ ['roof_black','Black roof','Gloss black vinyl','#0a0a0b'] ] },
  { id:'calipers', label:'Calipers', live:true, any:true, zone:['z-amb','Advanced'], law:'Check whether the kit paints existing calipers or replaces brake components. Follow its exact instructions.', opts:[
    ['calipers_red','Red','Painted calipers','#c8141b'], ['calipers_yellow','Yellow','Painted calipers','#f2c21a'], ['calipers_blue','Blue','Painted calipers','#1f55c4'] ] },
  { id:'rear', label:'Rear', zone:['z-amb','Fitter'], opts:[ ['diffuser','Diffuser','Gloss black, twin tips','#222'] ] },
  { id:'spoiler', label:'Spoiler', zone:['z-amb','Fitter'], opts:[ ['spoiler','Roof spoiler','Body colour','#777'] ] },
  { id:'splitter', label:'Splitter', live:true, zone:['z-amb','Fitter'], opts:[
    ['front_lip','Front lip','Slim, gloss black','#111'], ['front_splitter','Splitter','Wide, with end plates','#111'] ] },
  { id:'skirts', label:'Skirts', live:true, zone:['z-amb','Fitter'], opts:[ ['side_blades','Side blades','Gloss black','#111'] ] },
  { id:'seats', label:'Seats', live:true, any:true, zone:['z-amb','Pro job'], opts:[
    ['seats_tan','Tan leather','Retrim','#a8763f'], ['seats_red','Red leather','Retrim','#8e1418'], ['seats_cream','Cream leather','Retrim','#d9cfbd'] ] },
  { id:'stitch', label:'Stitching', live:true, any:true, zone:['z-amb','Pro job'], opts:[
    ['stitch_red','Red','Contrast stitching','#d0161d'], ['stitch_blue','Blue','Contrast stitching','#2a63d8'], ['stitch_yellow','Yellow','Contrast stitching','#f0c419'] ] },
  { id:'ambient', label:'Ambient', live:true, any:true, zone:['z-diy','DIY'], opts:[
    ['ambient_white','Warm white','Footwell and door LEDs','#ffe9c4'], ['ambient_blue','Ice blue','Footwell and door LEDs','#4aa8ff'], ['ambient_purple','Purple','Footwell and door LEDs','#a24dff'] ] },
  { id:'dash', label:'Dash trim', live:true, any:true, zone:['z-amb','Fitter'], opts:[
    ['dash_silver','Brushed silver','Trim wrap','#b9bdc2'], ['dash_red','Gloss red','Trim wrap','#b3121b'] ] },
  { id:'lights', label:'Lights', zone:['z-amb','Advanced'], law:'Exterior lights must be road legal and correctly aimed.', opts:[ ['led_headlights','LED headlights','Smoked, white DRL','#e8f4ff'] ] },
  { id:'stance', label:'Stance', zone:['z-amb','Advanced'], law:'Check vehicle compatibility, required tools and alignment requirements in the kit instructions.', opts:[ ['lowered','Lowered','Tighter arch gap','#555'] ] },
  { id:'trim', label:'Trim', zone:['z-diy','DIY'], opts:[ ['chrome_delete','Chrome delete','Gloss black trim','#000'] ] },
  { id:'tint', label:'Tint', zone:['z-amb','Fitter'], law:'UK law: front side windows must let 70% of light through and the windscreen 75%. We only tint rear glass.', opts:[ ['tint_rear','Rear tint','Rear glass only','#222'] ] },
];
// wraps with a satin finish (no clearcoat, rougher). The rest are gloss
export const SATIN = ['wrap_satin_black', 'wrap_nardo_grey'];
// the swatch colour of what is picked in a category: the option's own, or the customer's colour. Undefined when nothing is picked
export function swatch(id, pick, custom) { if (pick[id] === 'custom') return custom[id]; const o = CATS.find(c => c.id === id).opts.find(o => o[0] === pick[id]); return o && o[3]; }
