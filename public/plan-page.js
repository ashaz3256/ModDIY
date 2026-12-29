// The live parts of "Your build plan" (/plan, lib/build-plan-page.mjs): save it on this device, share the link, print it,
// tick off tools, and send the shop jobs to local fitters. The plan itself is plain HTML and works without any of this.
import { wireQuoteForm } from '/quote-form.js';

const $ = (id) => document.getElementById(id);
const PLANS = 'moddiy:plans', TOOLS = 'moddiy:tools', CAR = 'moddiy.repairs.car', XP = 'moddiy.guides.xp', KEEP = 12;
const store = { get(k, or) { try { return JSON.parse(localStorage.getItem(k)) ?? or; } catch { return or; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }, text: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, put: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const data = (() => { try { return JSON.parse($('pdata').textContent); } catch { return null; } })();
const say = (t) => { $('say').textContent = t; };
// only our own plan addresses are ever opened from storage
const plans = () => { const l = store.get(PLANS, []); return Array.isArray(l) ? l.filter((p) => p && /^\/plan\?/.test(p.url) && Array.isArray(p.mods)) : []; };

function drawSaved() {
  const list = plans().filter((p) => p.url !== data?.url); $('savedBox').hidden = !list.length;
  $('savedList').replaceChildren(...list.map((p) => {
    const li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), s = document.createElement('span'), x = document.createElement('button');
    a.href = p.url; b.textContent = p.car || 'No car named'; s.textContent = p.mods.join(', '); a.append(b, s);
    x.type = 'button'; x.className = 'link'; x.textContent = 'Delete'; x.setAttribute('aria-label', 'Delete the plan for ' + b.textContent + ': ' + s.textContent);
    x.onclick = () => { store.set(PLANS, plans().filter((q) => q.url !== p.url)); drawSaved(); (document.querySelector('#savedList button') || $('content')).focus(); };
    li.append(a, x); return li;
  }));
}
drawSaved();

if (data) {
  window.modTrack?.('build_started', 'opened');                       // a plan with mods in it, not the empty page
  const isSaved = () => plans().some((p) => p.url === data.url), full = location.origin + data.url;
  const drawSave = () => { $('save').textContent = isSaved() ? 'Saved' : 'Save this plan'; $('save').setAttribute('aria-pressed', String(isSaved())); };
  drawSave();
  $('save').onclick = () => {
    if (isSaved()) { store.set(PLANS, plans().filter((p) => p.url !== data.url)); drawSave(); say('Taken out of your saved plans.'); return; }
    const ok = store.set(PLANS, [{ url: data.url, car: data.car, mods: data.mods, at: Date.now() }, ...plans().filter((p) => p.car !== data.car || p.mods.join() !== data.mods.join())].slice(0, KEEP)); drawSave(); drawSaved();
    say(ok ? 'Saved on this phone or computer. Find it again at moddiy.co.uk/plan.' : 'This browser won’t let us save it. Use the share link to keep it.');
    if (ok) window.modTrack?.('build_saved');
  };
  $('share').onclick = async () => {
    const title = 'Build plan' + (data.car ? ': ' + data.car : '');
    try {
      if (navigator.share) { await navigator.share({ title, url: full }); window.modTrack?.('build_shared'); return; }
      await navigator.clipboard.writeText(full); say('Link copied. It shows the car and the mods, not your photo.'); window.modTrack?.('build_shared');
    } catch (e) { if (e?.name !== 'AbortError') say('Copy this link: ' + full); }
  };
  $('print').onclick = () => window.print();
  // the full MOT and law lines are folded away on screen; paper gets them all
  let opened = [];
  addEventListener('beforeprint', () => { opened = [...document.querySelectorAll('.step details:not([open])')]; opened.forEach((d) => { d.open = true; }); });
  addEventListener('afterprint', () => { opened.forEach((d) => { d.open = false; }); opened = []; });

  // the car and experience are remembered for the guides and repairs pages, and used here if the link had none. Only when
  // somebody presses Update: the plan on show may be a friend's
  const params = new URLSearchParams(location.search);
  if (!data.car && !$('car').value) $('car').value = store.text(CAR).slice(0, 60);
  $('setup').addEventListener('submit', () => { store.put(CAR, $('car').value.trim()); store.put(XP, $('xp').value); });
  if (!params.has('xp') && ['some', 'lots'].includes(store.text(XP))) $('xp').value = store.text(XP), $('setup').querySelector('button').textContent = 'Update for your experience';

  const at = Date.now(); let opener = null;
  const have = new Set(store.get(TOOLS, []));
  document.querySelectorAll('[data-tool]').forEach((t) => { t.checked = have.has(t.dataset.tool); t.onchange = () => { t.checked ? have.add(t.dataset.tool) : have.delete(t.dataset.tool); store.set(TOOLS, [...have]); }; });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-parts]')) window.modTrack?.('parts_opened');
    const fit = e.target.closest('[data-fit], #fitBtn'); if (!fit) return;
    e.preventDefault(); const job = fit.dataset.fit && document.querySelector(`[data-job="${CSS.escape(fit.dataset.fit)}"]`); if (job) job.checked = true;
    if ($('quote').hidden) { window.modTrack?.('quote_opened'); }
    $('quote').hidden = false; $('qForm').hidden = false; $('qDone').hidden = true; opener = fit; if (!$('qCar').value) $('qCar').value = data.car || $('car').value;
    $('quote').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); (document.querySelector('[data-job]') || $('qCar')).focus({ preventScroll: true });
  });
  if ($('quoteForm')) {
    $('qClose').onclick = () => { $('quote').hidden = true; opener?.focus(); };
    wireQuoteForm({ url: '/api/quotes', source: () => 'plan', openedAt: () => at, mods: () => [...document.querySelectorAll('[data-job]:checked')].map((j) => ({ key: j.dataset.job, label: 'Fit: ' + j.dataset.name })) });
  }
}
