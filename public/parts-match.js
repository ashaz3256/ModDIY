// Which of our own 3D parts (public/models/parts, shown on /parts) is the same kind of thing as a mod someone is shopping
// for. The 3D part is our own generic design, not the product on sale, so the link says "this kind of part".
// Returns the part's id, or null when we have nothing like it. No DOM in here, so tests can use it.
const RULES = [
  [/\broof\s*box\b/, 'roof-box'],
  [/\b(exhaust|tail\s*pipe|back\s*box)\b/, 'exhaust-tip'],
  [/\b(splitter|front\s+lip)\b/, 'front-splitter'],
  [/\b(duck\s*tail|boot\s+(lip|spoiler)|lip\s+spoiler)\b/, 'ducktail-spoiler'],
  [/\bwing\b/, 'wing-spoiler'],
];
// things with "wheel" in the name that are not a road wheel
const NOT_A_WHEEL = /\b(steering|spacers?|nuts?|bolts?|locks?|locking|bearings?|arch|arches|cover|covers|trims?|caps?|studs?|cleaner|brush)\b/;
const WHEELS = [
  [/\bmesh\b/, 'wheel-mesh'],
  [/\b(deep\s*dish|dished)\b/, 'wheel-deep-dish'],
  [/\b(multi[\s-]*spoke|10[\s-]*spoke|15[\s-]*spoke)\b/, 'wheel-multi-spoke'],
  [/\b(twin|split|double)[\s-]*(five[\s-]*)?spokes?\b/, 'wheel-split-five'],
];
export function partFor(text) {
  const t = String(text || '').toLowerCase();
  if (/\bwing\s*mirrors?\b/.test(t)) return null;
  for (const [test, id] of RULES) if (test.test(t)) return id;
  if (/\b(alloys?|wheels?|rims?)\b/.test(t) && !NOT_A_WHEEL.test(t)) { for (const [test, id] of WHEELS) if (test.test(t)) return id; return 'wheel-five-spoke'; }
  return null;
}
// the link to the viewer, or '' when there is no part like it
export const partLink = text => { const id = partFor(text); return id ? '/parts?part=' + id : ''; };
