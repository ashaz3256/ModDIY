// Resale guidance per mod (public/resale.json): a short, sourced note saying whether a mod tends to add to, keep or
// reduce what the car is worth. General guidance only, never a valuation. Used by the studio and the community feed.
let data = null;
export async function loadResale() {
  data ||= fetch('/resale.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return data;
}
export const EFFECT_LABELS = { adds: 'Can add value', neutral: 'Little effect on value', reduces: 'Can reduce value', depends: 'Depends how it is done' };
// note for an option key in a category: { effect, label, why, sources: [{ name, url }] } or null
export function resaleNote(r, category, key) {
  if (!r) return null;
  const n = (key && r.mods?.[key]) || r.cats?.[category];
  if (!n) return null;
  return { effect: n.effect, label: EFFECT_LABELS[n.effect] || n.effect, why: n.why, sources: (n.sources || []).map((s) => r.sources?.[s]).filter(Boolean) };
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// a small block of HTML for a note
export function resaleHtml(note) {
  if (!note) return '';
  const src = note.sources.length ? ' <span class="resale-src">Source: ' + note.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join(', ') + '</span>' : ' <span class="resale-src">Our general guidance, not from a survey.</span>';
  return `<p class="resale resale-${esc(note.effect)}"><b>Resale: ${esc(note.label)}.</b> ${esc(note.why)}${src}</p>`;
}
