// The picker: search and filters over the list the server wrote into the page. No 3D is loaded here.
import { matches, requestLink } from '/car-library.js';
import { guessShape, SHAPE_LABELS } from '/car-shapes.js';
const $ = (id) => document.getElementById(id), items = [...document.querySelectorAll('#cars li')];

function find() {
  const want = { text: $('q').value, make: $('make').value, type: $('type').value }; let n = 0;
  for (const li of items) { const ok = matches(li.dataset, want); li.hidden = !ok; if (ok) n++; }
  $('count').textContent = n + (n === 1 ? ' car' : ' cars'); $('none').hidden = n > 0; if (n) return;
  const typed = $('q').value.trim(), filtered = !!typed && items.some((li) => matches(li.dataset, { text: typed })), name = typed || [$('make').value].filter(Boolean).join(' ');
  $('noneHead').textContent = filtered ? 'No match with those filters' : typed ? 'We don’t have “' + typed.slice(0, 60) + '” yet' : 'No cars match those filters';
  const shape = SHAPE_LABELS[guessShape(name).shape].toLowerCase();
  $('noneText').textContent = filtered ? 'We do have that car. Set Make and Type back to All to see it.' : typed ? 'You can try paint colours on the closest body shape we have, ' + (shape === 'suv' ? 'an SUV' : /^[aeiou]/.test(shape) ? 'an ' + shape : 'a ' + shape) + '. It is an approximation, not your exact car.' : 'Try another make or type.';
  $('noneShape').hidden = $('noneAsk').hidden = !typed || filtered; $('noneShape').href = '/cars/shape?car=' + encodeURIComponent(typed.slice(0, 60)); $('noneAsk').href = requestLink(typed);
}
if ($('q')) {
  for (const id of ['q', 'make', 'type']) $(id).addEventListener('input', find);
  const asked = new URLSearchParams(location.search).get('q'); if (asked) $('q').value = asked.slice(0, 60);
  if ($('q').value || $('make').value || $('type').value) find();
}

// ---------- the site owner's switches, at /cars#owner ----------
async function owner() {
  const { authHeaders } = await import('/auth.js'), headers = { ...(await authHeaders().catch(() => ({}))), 'Content-Type': 'application/json' }, r = await fetch('/api/cars?all=1', { headers });
  $('owner').hidden = false; if (!r.ok) { $('ownerSays').textContent = 'Log in with the site owner’s account to see this.'; return; }
  const say = (t) => { $('ownerSays').textContent = t; };
  $('switches').replaceChildren(...(await r.json()).cars.map((c) => {
    const li = document.createElement('li'), name = document.createElement('span'), b = document.createElement('button'); name.textContent = c.name; b.type = 'button'; b.className = 'btn ghost'; li.append(name, b);
    const show = () => { li.className = c.off ? 'off' : ''; b.textContent = c.off ? 'Put it back' : 'Take it down'; b.setAttribute('aria-label', b.textContent + ': ' + c.name); }; show();
    b.onclick = async () => { b.disabled = true; const s = await fetch(`/api/cars/${c.slug}/enabled`, { method: 'POST', headers, body: JSON.stringify({ enabled: c.off }) }).catch(() => null), j = s ? await s.json().catch(() => ({})) : {}; b.disabled = false; if (!s || !s.ok) return say(j.error || 'That did not work. Try again.'); c.off = !c.off; show(); say(c.name + (c.off ? ' is off the site. Nobody can open it.' : ' is back on the site.')); };
    return li;
  }));
}
if (location.hash === '#owner') owner(); addEventListener('hashchange', () => { if (location.hash === '#owner') owner(); });
