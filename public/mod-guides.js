// Which of our DIY guides (public/install-guides.js) fits a mod, from its parts-finder phrase ("gloss black front lip").
// Used by the parts finder, the photo preview and the guides page to say "you picked this, here is how to fit it".
// Kept small so those pages need not load every guide. A mod with no matching guide returns null: never a near miss (a
// roof spoiler is not a boot lip spoiler). test/mod-guides.test.mjs checks every name and level against the guides.
const RULES = [
  [/\broof\b.*\bwrap\b|\bwrap\b.*\broof\b/, 'roof_wrap', 'Gloss black roof wrap', 'hard'],
  [/\bbumper\b/, null],
  [/\bfront (lip|splitter)\b|\bsplitter\b/, 'front_lip', 'Front lip or splitter', 'medium'],
  [/\bside (skirts?|blades?)\b/, 'side_blades', 'Side skirt blades', 'medium'],
  [/\b(boot|trunk) (lip )?spoiler\b|\blip spoiler\b/, 'boot_spoiler', 'Boot lip spoiler', 'easy'],
  [/\bdiffuser\b/, 'diffuser', 'Rear diffuser', 'medium'],
  [/\bmirror (caps?|covers?)\b/, 'mirror_caps', 'Mirror caps', 'easy'],
  [/\bcalipers?\b.*\bpaint\b|\bpaint\b.*\bcalipers?\b/, 'caliper_paint', 'Paint the brake calipers', 'hard'],
  [/\blowering\b|\bcoilovers?\b/, 'lowering_springs', 'Lowering springs or coilovers', 'fitter'],
  [/\bwheel spacers?\b/, 'wheel_spacers', 'Wheel spacers', 'fitter'],
  [/\bchrome delete\b/, 'chrome_delete', 'Chrome delete with vinyl', 'medium'],
  [/\brear\b.*\btint\b|\btint\b.*\brear\b/, 'rear_tint', 'Rear window tint', 'hard'],
  [/\bled headlights?\b/, 'led_headlight_units', 'LED headlight units', 'fitter'],
  [/\bheadlight bulbs?\b/, 'headlight_bulbs', 'Brighter headlight bulbs (the legal way)', 'easy'],
  [/\bambient\b/, 'ambient_lighting', 'Plug-in ambient lighting', 'easy'],
  [/\bseat covers?\b/, 'seat_covers', 'Seat covers', 'easy'],
  [/\bwind deflectors?\b/, 'wind_deflectors', 'Wind deflectors', 'easy'],
  [/\bmud ?flaps?\b/, 'mud_flaps', 'Mud flaps', 'easy'],
  [/\bdash ?cam\b/, 'dash_cam', 'Dash cam', 'easy'],
  [/\bgear knob\b/, 'gear_knob', 'Gear knob and gaiter', 'easy'],
  [/\bpanel (air )?filter\b/, 'panel_filter', 'Panel air filter', 'easy'],
  [/\bshort shift/, 'short_shifter', 'Short shifter', 'hard'],
  [/\bdebadge\b/, 'debadge', 'Remove badges (debadge)', 'easy'],
];
export const LEVEL_WORDS = { easy: 'Easy', medium: 'Medium', hard: 'Hard', fitter: 'Fitter job' };

export function guideForMod(mod) {
  const t = String(mod || '').toLowerCase();
  const hit = RULES.find(([re]) => re.test(t));
  if (!hit || !hit[1]) return null;
  return { key: hit[1], name: hit[2], level: hit[3], path: '/guides/' + hit[1].replace(/_/g, '-') };
}
export const guideHref = (guide, car = '') => guide.path + (car ? '?' + new URLSearchParams({ car: String(car).slice(0, 80) }) : '');

// The build someone is on, for this tab, so the guides page can lead with it; and their car, which the guides already
// remember between visits (the same key).
const BUILD_KEY = 'moddiy:guide-build', CAR_KEY = 'moddiy.repairs.car';
export function rememberBuild(car, mods) {
  try {
    if (car) localStorage.setItem(CAR_KEY, String(car).slice(0, 80));
    sessionStorage.setItem(BUILD_KEY, JSON.stringify({ car: String(car || '').slice(0, 80), mods: mods.map(String).slice(0, 32) }));
  } catch { /* storage blocked: the guides just ask for the car */ }
}
export function rememberedBuild() {
  try {
    const b = JSON.parse(sessionStorage.getItem(BUILD_KEY) || 'null');
    return b && Array.isArray(b.mods) ? { car: String(b.car || ''), mods: b.mods.map(String) } : null;
  } catch { return null; }
}
