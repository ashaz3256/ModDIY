// Match the two prepared demo cars from the user's description, not from their photos.
export function demoModel(name) {
  const text = String(name || '').trim();
  const bmw = /\bbmw\b|\bf20\b|\b1\s*series\b/i.test(text);
  const golf = /\bgolf\b/i.test(text);
  if (bmw === golf) return null;
  return bmw ? { file: 'bmw.glb', label: 'BMW 1 Series · F20' } : { file: 'golf.glb', label: 'VW Golf · Mk6' };
}
