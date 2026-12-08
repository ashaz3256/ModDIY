// On-screen outlines for the four guided shots. Simple hatchback shapes drawn for ModDIY (not traced from any photo).
// Each is SVG markup in a 100 x 75 box, shown centred over the viewfinder.
const wheel = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.55).toFixed(1)}"/>`;

export const STEPS = [
  {
    id: 'front34',
    name: 'Front corner',
    tip: 'Stand off a front corner so the front and one side both show. Fit the whole car inside the outline.',
    angle: 40,
    svg:
      '<path d="M8 50 L10 41 L22 36 L34 25 L62 23 L78 30 L92 34 L94 46 L92 53 L74 55 L30 57 L12 55 Z"/>' +
      '<path d="M36 27 L60 25.5 L70 31 L32 33 Z"/><path d="M10 44 L30 47 L30 53"/>' +
      wheel(22, 55, 7.5) + wheel(80, 52, 6),
  },
  {
    id: 'side',
    name: 'Side',
    tip: 'Stand square to the side, level with the middle of the car. Turn your phone sideways. Keep both wheels in view.',
    angle: 270,
    svg:
      '<path d="M5 48 L6 41 L18 36 L32 25 L66 23 L86 32 L95 35 L96 47 L93 51 L5 51 Z"/>' +
      '<path d="M35 27 L50 26 L50 34 L28 34 Z"/><path d="M53 26 L65 25.5 L77 33 L53 34 Z"/>' +
      wheel(21, 51, 8) + wheel(79, 51, 8),
  },
  {
    id: 'rear34',
    name: 'Rear corner',
    tip: 'Stand off a rear corner so the back and one side both show. Fit the whole car inside the outline.',
    angle: 220,
    svg:
      '<path d="M92 50 L90 41 L78 36 L70 25 L38 23 L22 30 L8 34 L6 46 L8 53 L26 55 L70 57 L88 55 Z"/>' +
      '<path d="M68 27 L44 25.5 L36 31 L72 33 Z"/><path d="M90 44 L72 46 L72 52"/>' +
      wheel(78, 55, 7.5) + wheel(20, 52, 6),
  },
  {
    id: 'wheel',
    name: 'Wheel',
    tip: 'Crouch level with one wheel, about a metre away. Fill the circle with the wheel and keep the arch in view.',
    angle: 60,
    svg: '<path d="M18 46 A32 32 0 0 1 82 46"/>' + wheel(50, 46, 24) + '<circle cx="50" cy="46" r="3"/>',
  },
];

export function outline(step) {
  return `<svg viewBox="0 0 100 75" preserveAspectRatio="xMidYMid meet" aria-hidden="true">` +
    `<g fill="none" stroke="#ffcf33" stroke-width="0.8" stroke-dasharray="2.2 1.4" stroke-linejoin="round">${step.svg}</g></svg>`;
}
