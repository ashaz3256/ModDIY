// Credit line for a 3D model, as CC BY 4.0 asks: title, author, source link, licence link, and what we changed.
// The data lives in /models/cars.json (`sources`, `changes`); `credit` there is the plain-text fallback.
// creditParts() is pure (tested in node); renderCredit() builds the links with DOM calls, never innerHTML.

const SAFE = /^https:\/\//;

export function creditParts(car) {
  if (!car) return [];
  const sources = Array.isArray(car.sources) ? car.sources : [];
  if (!sources.length) return car.credit ? [{ text: car.credit }] : [];
  const out = [{ text: '3D model: ' }];
  sources.forEach((s, i) => {
    if (i) out.push({ text: '; ' + (s.part ? s.part + ' from ' : '') });
    out.push({ text: s.title, href: s.url });
    out.push({ text: ' by ' });
    out.push({ text: s.author, href: s.authorUrl });
    out.push({ text: ' on Sketchfab, ' });
    out.push({ text: s.licence, href: s.licenceUrl });
  });
  out.push({ text: '. ' + (car.changes || '') });
  return out.map(p => (p.href && !SAFE.test(p.href) ? { text: p.text } : p));
}

export function renderCredit(el, car) {
  el.replaceChildren();
  const parts = creditParts(car);
  el.hidden = !parts.length;
  if (!parts.length) return;
  const full = document.createElement('span');
  full.className = 'credit-full';
  for (const p of parts) {
    if (!p.href) { full.append(p.text); continue; }
    const a = document.createElement('a');
    a.href = p.href; a.textContent = p.text; a.target = '_blank'; a.rel = 'noopener';
    full.append(a);
  }
  const all = document.createElement('a');
  all.href = '/credits'; all.className = 'credit-all'; all.textContent = '3D model credits and licences';
  el.append(full, ' ', all);
}
