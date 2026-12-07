// The shared wheel catalogue: designs every car can wear. They are drawn by code (public/engine/wheels.js) to the size
// of the wheels the car came with, so there are no model files and no licences to track. No three.js in this file.
// spokes: how many. style: how each spoke is built. wide: spoke width as a share of the wheel radius.
export const WHEEL_DESIGNS = [
  { id: 'five-spoke', label: '5 spoke', note: 'Wide, open', spokes: 5, style: 'single', wide: 0.2 },
  { id: 'twin-spoke', label: 'Twin spoke', note: '5 pairs', spokes: 5, style: 'twin', wide: 0.075 },
  { id: 'multi-spoke', label: 'Multi spoke', note: '15 thin', spokes: 15, style: 'single', wide: 0.055 },
  { id: 'mesh', label: 'Mesh', note: 'Cross laced', spokes: 10, style: 'cross', wide: 0.045 },
];
// the colour a design comes in before a wheel colour is picked
export const WHEEL_COLOUR = '#c9ccd1';
