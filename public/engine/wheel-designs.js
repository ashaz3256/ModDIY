// The shared wheel catalogue: designs every car can wear. They are drawn by code (public/engine/wheels.js) to the size
// of the wheels the car came with, so there are no model files and no licences to track. No three.js in this file.
// spokes: how many. style: how each spoke is built. wide: spoke width as a share of the wheel radius.
// model: a finer version of the same design under /models/, made by tools/parts/make_parts.py. The code-drawn wheel goes
// on at once and the model takes its place when it has arrived; if it never arrives the drawn one stays.
export const WHEEL_DESIGNS = [
  { id: 'five-spoke', label: '5 spoke', note: 'Wide, open', spokes: 5, style: 'single', wide: 0.2, model: 'parts/wheel-five-spoke.glb' },
  { id: 'twin-spoke', label: 'Twin spoke', note: '5 pairs', spokes: 5, style: 'twin', wide: 0.075, model: 'parts/wheel-split-five.glb' },
  { id: 'multi-spoke', label: 'Multi spoke', note: '15 thin', spokes: 15, style: 'single', wide: 0.055, model: 'parts/wheel-multi-spoke.glb' },
  { id: 'mesh', label: 'Mesh', note: 'Cross laced', spokes: 10, style: 'cross', wide: 0.045, model: 'parts/wheel-mesh.glb' },
  { id: 'deep-dish', label: 'Deep dish', note: '6 spoke, wide lip', spokes: 6, style: 'single', wide: 0.16, model: 'parts/wheel-deep-dish.glb' },
];
// the colour a design comes in before a wheel colour is picked
export const WHEEL_COLOUR = '#c9ccd1';
