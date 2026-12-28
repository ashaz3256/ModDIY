// "How hot is your car?" (/hot, docs/HOT.md): one competition a month, shared by the page and lib/community.mjs. An entry
// belongs to the month it was sent in. The first one takes everything up to the end of January 2027.
const FIRST = Date.UTC(2027, 0, 1), MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOf = (start) => {
  const d = new Date(start), end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  return { id: d.toISOString().slice(0, 7), name: MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(), from: start === FIRST ? null : new Date(start).toISOString(), to: new Date(end).toISOString() };
};
export function contestAt(now = Date.now()) {
  const d = new Date(now);
  return monthOf(Math.max(FIRST, Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
}
export function contestBefore(c) {
  const [y, m] = c.id.split('-').map(Number), start = Date.UTC(y, m - 2, 1);
  return start < FIRST ? null : monthOf(start);
}
export const daysLeft = (c, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(c.to) - now) / 86400000));

// A real photo, an AI picture of a real car, or a 3D build. Real cars are only ever up against real cars, and 3D builds stay in
// the /community feed.
export const KINDS = { real: 'Real car', ai: 'AI picture', '3d': '3D build' };
export const BOARDS = { real: ['real'], dream: ['ai'] };
export const kindOf = (picks) => (Object.hasOwn(KINDS, picks?.contest?.kind || '') ? picks.contest.kind : '3d');

// Pairs to vote on: each car once, never your own, never one you have already seen. An odd one out waits for the next visit.
export function pairs(entries, seen = new Set(), random = Math.random) {
  const list = entries.filter((e) => !e.mine && !e.liked && !seen.has(e.id));
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const out = []; for (let i = 0; i + 1 < list.length; i += 2) out.push([list[i], list[i + 1]]);
  return out;
}
