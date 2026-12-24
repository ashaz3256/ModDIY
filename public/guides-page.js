// The live parts of the DIY guide pages (lib/guides-render.mjs writes the HTML): your car and experience, the notes
// for your car, tick-off steps that remember where you got to, part links for your car, the AI helper and
// "Get this fitted near me". Works on the hub (/guides) and on each guide (/guides/<slug>).
import { guideForMod, rememberedBuild, LEVEL_WORDS } from '/mod-guides.js';
import { guideByKey, guidePath, advise, partUrl, leadKey } from '/install-guides.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CAR_KEY = 'moddiy.repairs.car', XP_KEY = 'moddiy.guides.xp';
const CALL = { diy: 'Do it yourself', maybe: 'You could, with care', fitter: 'Use a fitter' };
const readJson = (id) => { try { return JSON.parse($(id)?.textContent || 'null'); } catch { return null; } };
const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

// shared: car and experience, kept between pages
const carInput = $('car'), xpSelect = $('xp');
if (carInput) carInput.value = (params.get('car') || store.get(CAR_KEY)).slice(0, 80);
if (xpSelect && ['none', 'some', 'lots'].includes(params.get('xp') || store.get(XP_KEY))) xpSelect.value = params.get('xp') || store.get(XP_KEY);
const car = () => (carInput?.value || '').trim();

// ---------------- hub ----------------
const hub = readJson('hubdata');
if (hub) {
  // old links were /guides?g=<key>
  const old = params.get('g');
  if (old && hub.keys[old]) location.replace(hub.keys[old] + (car() ? '?' + new URLSearchParams({ car: car() }) : ''));
  const relink = () => document.querySelectorAll('a[data-guide]').forEach((a) => { a.href = hub.keys[a.dataset.guide] + (car() ? '?' + new URLSearchParams({ car: car() }) : ''); });
  carInput?.addEventListener('change', () => { store.set(CAR_KEY, car()); relink(); });
  xpSelect?.addEventListener('change', () => store.set(XP_KEY, xpSelect.value));
  relink();
  // "You picked these": the mods from the build they came from, each with its guide (public/mod-guides.js)
  const build = rememberedBuild(), mine = [];
  for (const m of build?.mods || []) { const g = guideForMod(m); if (g && !mine.some((x) => x.key === g.key)) mine.push(g); }
  const first = document.querySelector('.grp');
  if (mine.length && first) {
    const box = document.createElement('section');
    box.className = 'card'; box.id = 'forBuild'; box.style.margin = '18px 0'; box.setAttribute('aria-labelledby', 'forBuildHead');
    box.innerHTML = '<h2 id="forBuildHead" style="margin:0 0 8px">For the mods you picked</h2><ul style="margin:0;padding-left:1.15em">'
      + mine.map((g) => `<li style="margin:4px 0"><a data-guide="${esc(g.key)}" href="${esc(g.path)}" style="display:inline-flex;align-items:center;min-height:44px;font-weight:600">${esc(g.name)}</a> · ${esc(LEVEL_WORDS[g.level])}</li>`).join('') + '</ul>';
    first.before(box);
    relink();
  }
  // difficulty filter: ?level=easy, remembered in the address so it can be shared
  const chips = [...document.querySelectorAll('.fchip')];
  function filter(level) {
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.level === level)));
    document.querySelectorAll('.cards li').forEach((li) => { li.hidden = level !== 'all' && li.dataset.level !== level; });
    document.querySelectorAll('.grp').forEach((g) => { g.hidden = ![...g.querySelectorAll('.cards li')].some((li) => !li.hidden); });
    const n = document.querySelectorAll('.cards li:not([hidden])').length;
    $('filterNote').textContent = level === 'all' ? '' : `${n} ${n === 1 ? 'guide' : 'guides'} shown.`;
    const p = new URLSearchParams(location.search); level === 'all' ? p.delete('level') : p.set('level', level);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }
  chips.forEach((c) => c.addEventListener('click', () => filter(c.dataset.level)));
  if (chips.some((c) => c.dataset.level === params.get('level'))) filter(params.get('level'));
}

// how-to videos load from YouTube only when tapped
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-video]');
  if (!b || !/^[\w-]{11}$/.test(b.dataset.video)) return;
  const f = document.createElement('iframe');
  f.src = 'https://www.youtube-nocookie.com/embed/' + b.dataset.video + '?autoplay=1&rel=0';
  f.title = b.getAttribute('aria-label') || 'Video';
  f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  b.replaceWith(f);
});

// ---------------- one guide ----------------
const data = readJson('gdata');
const guide = data && guideByKey(data.key);
if (guide) {
  const knownCar = () => { const t = car().toLowerCase(); return t ? data.cars.find((c) => [c.name, c.short, c.finder].some((n) => t.includes(n.toLowerCase()))) || null : null; };
  const finderCar = () => knownCar()?.finder || car();

  function renderVerdict() {
    const v = advise(guide, xpSelect.value);
    $('verdict').className = 'verdict ' + v.call;
    $('vCall').textContent = CALL[v.call];
    $('vWhy').textContent = v.why;
    const btn = $('fitBtn'); if (btn) btn.className = v.call === 'fitter' || guide.level === 'fitter' || guide.safety ? 'btn' : 'btn ghost';
  }

  function renderCar() {
    document.querySelectorAll('[data-part]').forEach((a) => { a.href = partUrl(data.parts[+a.dataset.part], finderCar()); });
    if ($('studioBtn')) $('studioBtn').href = '/studio' + (car() ? '?' + new URLSearchParams({ car: car() }) : '');
    const c = knownCar(), box = $('carBox');
    if (!c) {
      box.hidden = !car();
      box.innerHTML = car() ? `<span class="mono">Your car</span><p>We don't hold notes for this car yet, so follow the instructions that come with your part. Part links now search for parts that fit a ${esc(car())}.</p>` : '';
      return;
    }
    const src = (list) => `<span class="src">(${list.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join('; ')})</span>`;
    const hits = c.notes.filter((n) => n.hit), rest = c.notes.filter((n) => !n.hit);
    const li = (n) => `<li><strong>${esc(n.title)}.</strong> ${esc(n.text)} ${src(n.src)}</li>`;
    box.hidden = false;
    box.innerHTML = `<span class="mono">On a ${esc(c.short)} (${esc(c.years)})</span>
      ${c.wheels ? `<p class="spec">${esc(c.wheels.line)}</p><p>Anything that goes between the hub and the wheel must match these. ${src(c.wheels.src)}</p>` : ''}
      ${c.body ? `<p>Came as: ${esc(c.body)}. Kits differ between body styles, so buy one for yours.</p>` : ''}
      ${hits.length ? `<ul>${hits.map(li).join('')}</ul>` : ''}
      ${rest.length ? `<details><summary>${hits.length ? 'Other' : ''} things worth knowing about the ${esc(c.short)}</summary><ul>${rest.map(li).join('')}</ul></details>` : ''}
      <p class="src">Part links now search for parts that fit a ${esc(c.short)}.</p>`;
  }

  // tick-off steps, remembered per guide on this device
  const TICK_KEY = 'moddiy.guides.done.' + guide.key;
  const ticks = [...document.querySelectorAll('[data-tick]')];
  function progress() {
    const done = ticks.filter((t) => t.checked).length;
    ticks.forEach((t) => t.closest('li').classList.toggle('done', t.checked));
    if ($('pText')) $('pText').textContent = done === ticks.length && done ? 'All done. Nice work.' : `${done} of ${ticks.length} done`;
    if ($('pBar')) $('pBar').style.width = (ticks.length ? (100 * done) / ticks.length : 0) + '%';
    store.set(TICK_KEY, JSON.stringify(ticks.filter((t) => t.checked).map((t) => +t.dataset.tick)));
  }
  try { for (const i of JSON.parse(store.get(TICK_KEY) || '[]')) if (ticks[i]) ticks[i].checked = true; } catch {}
  ticks.forEach((t) => t.addEventListener('change', progress));
  $('pReset')?.addEventListener('click', () => { ticks.forEach((t) => { t.checked = false; }); progress(); });
  progress();

  // parts clicks count towards the parts funnel
  document.addEventListener('click', (e) => { if (e.target.closest('[data-parts]')) window.modTrack?.('parts_opened'); });

  // AI helper
  document.querySelectorAll('[data-ask]').forEach((b) => b.addEventListener('click', () => {
    $('askStep').value = b.dataset.ask;
    $('ask').scrollIntoView({ behavior: CALM ? 'auto' : 'smooth', block: 'start' });
    $('askQ').focus({ preventScroll: true });
  }));
  $('askForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('askQ').value.trim(), a = $('askA');
    if (q.length < 3) { a.hidden = false; a.textContent = 'Type your question first.'; return; }
    $('askBtn').disabled = true; a.hidden = false; a.textContent = 'Thinking…';
    try {
      const step = $('askStep').value === '' ? null : +$('askStep').value;
      const r = await fetch('/api/guide-help', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ guide: guide.key, step, question: q, car: car(), experience: xpSelect.value }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'The helper is not available right now. Try again in a minute.');
      a.textContent = j.answer + (j.mode === 'guide' ? '\n\n(The AI helper is offline, so this is from the guide itself.)' : '');
    } catch (err) { a.textContent = err.message; }
    finally { $('askBtn').disabled = false; }
  });

  xpSelect.addEventListener('change', () => { store.set(XP_KEY, xpSelect.value); renderVerdict(); });
  let typing = 0;
  carInput.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { store.set(CAR_KEY, car()); renderCar(); }, 350); });
  renderVerdict(); renderCar();

  // "Get this fitted near me": the shared /api/quotes route (docs/QUOTES.md, docs/FITTERS.md)
  let openedAt = 0;
  $('fitBtn').addEventListener('click', () => {
    openedAt = Date.now();
    $('quote').hidden = false; $('qForm').hidden = false; $('qDone').hidden = true;
    $('qTitle').textContent = 'Get this fitted near me: ' + guide.name;
    if (!$('qCar').value) $('qCar').value = car();
    window.modTrack?.('quote_opened');
    $('quote').scrollIntoView({ behavior: CALM ? 'auto' : 'smooth', block: 'start' });
    ($('qCar').value ? $('qPostcode') : $('qCar')).focus({ preventScroll: true });
  });
  $('qClose').addEventListener('click', () => { $('quote').hidden = true; $('fitBtn').focus(); });
  $('quoteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = $('quoteForm'), v = (id) => $(id).value;
    f.querySelectorAll('.hint').forEach((p) => { p.textContent = ''; });
    $('qErr').textContent = ''; $('qSend').disabled = true;
    try {
      const { authHeaders } = await import('/auth.js');
      const ok = $('qOk').checked;
      const body = { car: v('qCar'), postcode: v('qPostcode'), timing: v('qTiming'), name: v('qName'), email: v('qEmail'), phone: v('qPhone'), notes: v('qNotes'), website: v('qWebsite'), contact_ok: ok, share_ok: ok,
        mods: [{ key: leadKey(guide), label: 'Fit: ' + guide.name }], source: 'guides' + (params.get('ref') ? '.' + params.get('ref') : ''), elapsed: Date.now() - openedAt };
      const r = await fetch('/api/quotes', { method: 'POST', headers: { 'content-type': 'application/json', ...(await authHeaders().catch(() => ({}))) }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 422 && j.fields) { for (const [k, m] of Object.entries(j.fields)) { const p = f.querySelector(`.hint[data-for="${k}"]`); if (p) p.textContent = m; else $('qErr').textContent = m; } return; }
      if (!r.ok) throw new Error(j.error || 'Could not send. Try again.');
      const first = v('qName').trim().split(' ')[0], pc = v('qPostcode').toUpperCase().trim();
      $('qDoneText').textContent = j.matched
        ? `Thanks, ${first}. We've passed this to ${j.matched} ${j.matched === 1 ? 'shop' : 'shops'} near ${pc}. They'll get in touch with you directly. Nothing is booked until you choose.`
        : `Thanks, ${first}. We'll look for a shop near ${pc} that does this and email ${v('qEmail').trim()}. Nothing is booked until you choose.`;
      $('qForm').hidden = true; $('qDone').hidden = false;
    } catch (err) { $('qErr').textContent = err.message; }
    finally { $('qSend').disabled = false; }
  });
}

export { guidePath };
