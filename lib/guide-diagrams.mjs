// Simple diagrams for the DIY install guides (public/install-guides.js steps with `fig`). Our own drawings, as inline
// SVG, so they are sharp on a phone, cost nothing to load and never show a real car or a copied photo.
// Colours follow public/site.css: ink #f2f3f5, muted #9aa0ab, accent #ffcf33, stop #ff6b5b, go #5bd68a.

const INK = '#f2f3f5', MUTED = '#9aa0ab', ACCENT = '#ffcf33', STOP = '#ff6b5b', GO = '#5bd68a', PANEL = '#1a1d23';
const text = (x, y, s, { fill = MUTED, anchor = 'start', size = 11, weight = 500 } = {}) =>
  `<text x="${x}" y="${y}" fill="${fill}" font-family="Inter, sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${s}</text>`;
const arrowHead = (id, colour) =>
  `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${colour}"/></marker>`;

export const DIAGRAMS = {
  floss: {
    title: 'Sawing a badge off with fishing line',
    caption: 'Keep the line flat against the paint and saw side to side, working down behind the badge.',
    body: `
      <rect x="20" y="40" width="280" height="110" rx="6" fill="${PANEL}" stroke="${MUTED}"/>
      ${text(30, 58, 'Boot lid')}
      <rect x="110" y="78" width="100" height="34" rx="5" fill="#2a2e36" stroke="${INK}" stroke-width="1.5"/>
      ${text(160, 100, 'BADGE', { fill: INK, anchor: 'middle', weight: 700 })}
      <path d="M40 92 C 90 96, 120 96, 160 95 S 240 93, 285 90" stroke="${ACCENT}" stroke-width="2.5" fill="none"/>
      <path d="M60 128 h50 M60 128 l8 -5 M60 128 l8 5 M110 128 l-8 -5 M110 128 l-8 5" stroke="${ACCENT}" stroke-width="2" fill="none"/>
      ${text(85, 145, 'saw side to side', { fill: ACCENT, anchor: 'middle' })}
      ${text(285, 82, 'fishing line', { fill: ACCENT, anchor: 'end' })}
      ${text(20, 26, 'Warm the badge first, then:', { fill: INK, size: 12, weight: 600 })}`,
  },
  knifeless: {
    title: 'Cutting with knifeless tape',
    caption: 'Lay the tape first, wrap over it, then pull the thread up through the film. No blade touches the paint.',
    body: `
      <defs>${arrowHead('ka', ACCENT)}</defs>
      ${text(20, 26, '1. Tape down', { fill: INK, size: 12, weight: 600 })}
      <rect x="20" y="36" width="130" height="60" fill="${PANEL}" stroke="${MUTED}"/>
      <line x1="85" y1="36" x2="85" y2="96" stroke="${ACCENT}" stroke-width="3"/>
      ${text(90, 112, 'tape on the cut line', { fill: ACCENT, anchor: 'middle' })}
      ${text(170, 26, '2. Film on, pull thread', { fill: INK, size: 12, weight: 600 })}
      <rect x="170" y="36" width="130" height="60" fill="${PANEL}" stroke="${MUTED}"/>
      <rect x="170" y="36" width="130" height="60" fill="${INK}" opacity=".18"/>
      <path d="M235 96 L235 50 L262 30" stroke="${ACCENT}" stroke-width="2.5" fill="none" marker-end="url(#ka)"/>
      ${text(235, 112, 'the thread cuts the film', { fill: ACCENT, anchor: 'middle' })}
      ${text(160, 150, 'Clean cut, nothing sharp near the paint or rubber seals.', { anchor: 'middle' })}`,
  },
  squeegee: {
    title: 'Squeegee from the middle outwards',
    caption: 'Overlapping strokes from the centre push the air and water out to the edges.',
    body: `
      <defs>${arrowHead('sa', ACCENT)}</defs>
      <rect x="40" y="30" width="240" height="120" rx="6" fill="${PANEL}" stroke="${MUTED}"/>
      <circle cx="160" cy="90" r="5" fill="${ACCENT}"/>
      ${[[-95, 0], [95, 0], [0, -48], [0, 48], [-80, -42], [80, -42], [-80, 42], [80, 42]].map(([dx, dy]) =>
        `<line x1="160" y1="90" x2="${160 + dx}" y2="${90 + dy}" stroke="${ACCENT}" stroke-width="2" marker-end="url(#sa)"/>`).join('')}
      ${text(160, 22, 'Start in the middle', { fill: INK, anchor: 'middle', size: 12, weight: 600 })}
      ${text(160, 168, 'work out to every edge', { anchor: 'middle' })}`,
  },
  stands: {
    title: 'Lifting the car safely',
    caption: 'The jack lifts, the axle stands hold. Chock the wheels that stay down, on firm, level ground.',
    body: `
      <g transform="rotate(-8 80 150) translate(0 32)"><path d="M30 70 Q 60 40 120 38 L 220 38 Q 270 40 290 70 L 290 92 L 30 92 Z" fill="${PANEL}" stroke="${INK}" stroke-width="1.5"/>
      <circle cx="80" cy="100" r="18" fill="#2a2e36" stroke="${INK}"/><circle cx="240" cy="100" r="18" fill="#2a2e36" stroke="${INK}"/></g>
      <line x1="10" y1="150" x2="310" y2="150" stroke="${MUTED}"/>
      <path d="M193 150 l9 -36 h10 l9 36 z" fill="none" stroke="${GO}" stroke-width="2"/><rect x="198" y="108" width="18" height="6" fill="${GO}"/>
      ${text(207, 168, 'axle stand', { fill: GO, anchor: 'middle' })}
      <path d="M62 150 h-18 l14 -12 z" fill="${ACCENT}"/><path d="M98 150 h18 l-14 -12 z" fill="${ACCENT}"/>
      ${text(80, 168, 'chocks', { fill: ACCENT, anchor: 'middle' })}
      <path d="M130 150 h40 v-8 h-40 z M140 142 l10 -22 l10 22" stroke="${MUTED}" fill="none" stroke-width="1.5"/>
      ${text(150, 168, 'jack', { anchor: 'middle' })}
      ${text(160, 22, 'Never get under a car held up only by a jack', { fill: STOP, anchor: 'middle', size: 12, weight: 600 })}`,
  },
  tape: {
    title: 'Tape-on parts',
    caption: 'Clean, prime, then press from the middle out. Most tapes need a day to reach full strength.',
    body: `
      ${['1. Clean with IPA', '2. Promoter, let dry', '3. Press hard'].map((s, i) =>
        `<rect x="${12 + i * 102}" y="40" width="94" height="80" rx="5" fill="${PANEL}" stroke="${i === 2 ? ACCENT : MUTED}"/>${text(59 + i * 102, 140, s, { fill: i === 2 ? ACCENT : INK, anchor: 'middle', size: 10 })}`).join('')}
      <path d="M30 80 q 15 -14 30 0 t 30 0" stroke="${MUTED}" fill="none" stroke-width="2"/>
      <rect x="124" y="74" width="70" height="10" fill="${ACCENT}" opacity=".5"/>
      <rect x="226" y="76" width="70" height="8" fill="${INK}"/><path d="M261 60 v12 M245 66 l14 8 M277 66 l-14 8" stroke="${ACCENT}" stroke-width="2"/>
      ${text(160, 24, 'Tape sticks to prep, not hope', { fill: INK, anchor: 'middle', size: 12, weight: 600 })}`,
  },
  caliperMask: {
    title: 'Masking before painting calipers',
    caption: 'Bag the disc completely and tape the bleed nipple and hose. Paint goes on the caliper body only.',
    body: `
      <circle cx="140" cy="95" r="62" fill="${INK}" opacity=".12" stroke="${GO}" stroke-width="2" stroke-dasharray="5 4"/>
      ${text(140, 99, 'disc: bagged', { fill: GO, anchor: 'middle' })}
      <path d="M190 45 q 45 50 0 100 l -22 -12 q 30 -38 0 -76 z" fill="${STOP}" opacity=".85"/>
      ${text(232, 98, 'paint here', { fill: STOP })}
      <circle cx="196" cy="52" r="5" fill="${ACCENT}"/>${text(206, 40, 'bleed nipple: taped', { fill: ACCENT })}
      <path d="M203 138 q 30 14 60 10" stroke="${ACCENT}" stroke-width="4" fill="none"/>${text(268, 156, 'hose: taped', { fill: ACCENT, anchor: 'end' })}
      ${text(160, 20, 'Keep paint off the disc and pads', { fill: INK, anchor: 'middle', size: 12, weight: 600 })}`,
  },
  star: {
    title: 'Tighten wheel bolts in a star pattern',
    caption: 'Snug each bolt in this order, then go round again to the full torque figure.',
    body: `
      <circle cx="160" cy="95" r="62" fill="${PANEL}" stroke="${INK}"/><circle cx="160" cy="95" r="14" fill="#2a2e36" stroke="${MUTED}"/>
      ${[0, 2, 4, 1, 3].map((pos, order) => { const a = -Math.PI / 2 + pos * (2 * Math.PI / 5), x = 160 + 38 * Math.cos(a), y = 95 + 38 * Math.sin(a);
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="10" fill="#2a2e36" stroke="${ACCENT}" stroke-width="1.5"/>${text(x.toFixed(1), (y + 4).toFixed(1), String(order + 1), { fill: ACCENT, anchor: 'middle', weight: 700 })}`; }).join('')}
      ${text(160, 22, 'Across, not round', { fill: INK, anchor: 'middle', size: 12, weight: 600 })}
      ${text(160, 175, 'Use a torque wrench set to your car\'s figure', { anchor: 'middle' })}`,
  },
  dashcam: {
    title: 'Where the dash cam and its cable go',
    caption: 'Behind the mirror on the passenger side, cable along the top and down the passenger A-pillar.',
    body: `
      <path d="M40 140 L70 30 L250 30 L280 140 Z" fill="${PANEL}" stroke="${INK}"/>
      <path d="M52 138 C 70 -3, 250 -3, 268 138" stroke="${MUTED}" fill="none" stroke-dasharray="4 4"/>${text(160, 128, 'wiper area', { anchor: 'middle' })}
      <rect x="144" y="34" width="26" height="12" rx="3" fill="#2a2e36" stroke="${INK}"/>${text(174, 44, 'mirror')}
      <rect x="126" y="38" width="16" height="10" rx="2" fill="${ACCENT}"/>${text(134, 62, 'camera', { fill: ACCENT, anchor: 'middle' })}
      <path d="M126 36 L70 32 L58 70 L40 140" stroke="${ACCENT}" stroke-width="2.5" fill="none"/>
      ${text(78, 96, 'A-pillar', { fill: ACCENT })}
      ${text(160, 165, 'Keep the cable behind trim and clear of airbags', { anchor: 'middle' })}
      ${text(160, 20, "From the driver's seat: passenger side is left", { fill: INK, anchor: 'middle', size: 12, weight: 600 })}`,
  },
  channel: {
    title: 'Fitting an in-channel wind deflector',
    caption: 'Front edge into the window channel first, then work the rest in towards the back.',
    body: `
      <defs>${arrowHead('ca', ACCENT)}</defs>
      <path d="M40 150 L40 70 Q 60 40 120 36 L 290 36 L 290 150" fill="${PANEL}" stroke="${INK}"/>
      <path d="M48 76 Q 66 48 122 44 L 282 44" stroke="${MUTED}" stroke-width="5" fill="none"/>
      ${text(200, 62, 'rubber channel', { anchor: 'middle' })}
      <path d="M60 66 Q 76 44 126 40 L 250 40" stroke="${ACCENT}" stroke-width="3" fill="none"/>
      <path d="M90 100 L66 72" stroke="${ACCENT}" stroke-width="2" marker-end="url(#ca)"/>${text(92, 116, '1. front edge in', { fill: ACCENT })}
      <path d="M190 100 L250 52" stroke="${ACCENT}" stroke-width="2" marker-end="url(#ca)"/>${text(200, 118, '2. work it back', { fill: ACCENT })}
      ${text(160, 22, 'Then keep the window shut for 24 hours', { fill: INK, anchor: 'middle', size: 12, weight: 600 })}`,
  },
};

// The <figure> for one diagram id, or '' if there is none.
export function diagramHtml(id) {
  const d = DIAGRAMS[id];
  if (!d) return '';
  return `<figure class="fig"><svg viewBox="0 0 320 180" role="img" aria-label="${d.title}" xmlns="http://www.w3.org/2000/svg">${d.body}</svg><figcaption>${d.caption}</figcaption></figure>`;
}
