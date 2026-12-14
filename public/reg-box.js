// Number plate lookup box, shared by the studio and the scan page. Shown only when the server has a lookup switched on
// (GET /api/scan/reg). The DVLA gives make, colour and year but not the model, so the customer picks the model here.
// Privacy: the plate goes to our server and on to the DVLA only; it is cleared from the page once the answer is back.
import { modelsFor, carTitle } from '/car-models.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function regLookupAvailable() {
  try { return !!(await (await fetch('/api/scan/reg')).json()).available; } catch { return false; }
}

// el: an empty element to fill. headers(): auth headers for the POST. onCar({ name, make, model, year, colour, colourHex }).
// classes: { input, button, chip, note } so each page keeps its own look.
export function mountRegBox(el, { headers = async () => ({}), onCar, classes = {} }) {
  el.innerHTML = `<form class="reg-form" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <input class="${classes.input || ''}" name="reg" maxlength="10" placeholder="Number plate, e.g. AB12 CDE" aria-label="Your number plate" autocomplete="off" autocapitalize="characters" style="text-transform:uppercase;flex:1;min-width:0;max-width:220px">
      <button class="${classes.button || ''}" type="submit" style="flex:none;width:auto">Look up</button></form>
    <p class="${classes.note || ''}" role="status" data-out>Fills in the make, year and colour. Your plate is not saved.</p>
    <div data-models hidden style="display:flex;gap:6px;flex-wrap:wrap"></div>`;
  const form = el.querySelector('form'), out = el.querySelector('[data-out]'), box = el.querySelector('[data-models]');
  const done = (v, model) => {
    box.hidden = true; box.innerHTML = '';
    out.textContent = carTitle(v, model) + (v.colour ? ' · ' + v.colour : '');
    onCar({ ...v, model, name: carTitle(v, model) });
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const reg = form.reg.value.trim(); if (!reg) { form.reg.focus(); return; }
    const button = form.querySelector('button'); button.disabled = true; out.textContent = 'Looking up…';
    try {
      const r = await fetch('/api/scan/reg', { method: 'POST', headers: { 'content-type': 'application/json', ...(await headers()) }, body: JSON.stringify({ reg }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Lookup failed. Type your car instead.');
      const v = j.vehicle;
      form.reg.value = '';                                   // the plate is not kept on the page
      window.modTrack?.('reg_looked_up');
      out.textContent = `${[v.year, v.colour, v.make].filter(Boolean).join(' ')}. Which model is it?`;
      const models = modelsFor(v.make);
      box.innerHTML = models.map((m) => `<button type="button" class="${classes.chip || ''}" data-model="${esc(m)}">${esc(m)}</button>`).join('') +
        `<form data-other style="display:flex;gap:6px"><input class="${classes.input || ''}" name="model" maxlength="40" placeholder="${models.length ? 'Other model' : 'Model, e.g. Fiesta ST'}" aria-label="Model" autocomplete="off"><button class="${classes.chip || ''}" type="submit">OK</button></form>`;
      box.hidden = false;
      box.querySelectorAll('[data-model]').forEach((b) => { b.onclick = () => done(v, b.dataset.model); });
      const other = box.querySelector('[data-other]');
      other.onsubmit = (ev) => { ev.preventDefault(); const m = other.model.value.trim(); if (m) done(v, m); else other.model.focus(); };
      (box.querySelector('[data-model]') || other.model).focus();
    } catch (err) { out.textContent = err.message; }
    finally { button.disabled = false; }
  };
}
