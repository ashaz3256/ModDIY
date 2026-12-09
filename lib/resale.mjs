// Resale guidance (public/resale.json) checks, shared by the tests. The page reads the file itself (public/resale.js).
import { readFileSync } from 'node:fs';

export const EFFECTS = ['adds', 'neutral', 'reduces', 'depends'];
export const readResale = () => JSON.parse(readFileSync(new URL('../public/resale.json', import.meta.url), 'utf8'));

// Problems with the guidance against the mods catalogue: every category needs a note, every note an allowed effect,
// a sentence of reasoning and only listed sources; a percentage or pound figure must come from a cited source.
export function checkResale(resale, catalogue) {
  const problems = [];
  const notes = [...Object.entries(resale.cats || {}).map(([k, n]) => ['cats.' + k, n]), ...Object.entries(resale.mods || {}).map(([k, n]) => ['mods.' + k, n])];
  for (const c of catalogue.categories) if (!resale.cats?.[c.id]) problems.push('no resale note for category ' + c.id);
  const keys = new Set(catalogue.categories.flatMap((c) => c.options.map((o) => o.key)));
  for (const k of Object.keys(resale.mods || {})) if (!keys.has(k)) problems.push('mods.' + k + ' is not a catalogue option');
  for (const [where, n] of notes) {
    if (!EFFECTS.includes(n.effect)) problems.push(where + ': effect must be one of ' + EFFECTS.join(', '));
    if (typeof n.why !== 'string' || n.why.trim().length < 40) problems.push(where + ': needs a sentence saying why');
    for (const s of n.sources || []) if (!resale.sources?.[s]) problems.push(where + ': unknown source ' + s);
    if (/[£%]/.test(n.why || '') && !(n.sources || []).length) problems.push(where + ': a figure needs a source');
  }
  for (const [k, s] of Object.entries(resale.sources || {})) if (!/^https:\/\//.test(s.url || '') || !s.name) problems.push('source ' + k + ' needs a name and https url');
  return problems;
}
