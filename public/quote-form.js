// The "Get this fitted near me" form (markup: quoteForm in lib/guides-render.mjs), shared by the guides and the build plan.
// It goes to /api/quotes (docs/QUOTES.md, docs/FITTERS.md).
// opts: { url, mods: () => [{ key, label }], source: () => text, openedAt: () => ms }
const $ = (id) => document.getElementById(id);
const boxOf = (p) => p.closest('.field, fieldset')?.querySelector('input, select, textarea') || $('qOk');
export function clearErrors() {
  $('quote').querySelectorAll('.hint').forEach((p) => { p.textContent = ''; }); $('qErr').textContent = '';
  $('quote').querySelectorAll('[aria-invalid]').forEach((b) => { b.removeAttribute('aria-invalid'); b.removeAttribute('aria-describedby'); });
}
// each message goes under its box and is tied to it, and the first box that is wrong gets the keyboard
export function showErrors(fields) {
  const bad = [];
  for (const [k, text] of Object.entries(fields)) {
    const p = $('quote').querySelector(`.hint[data-for="${k}"]`); if (!p) { $('qErr').textContent = text; continue; }
    p.textContent = text; p.id = 'h_' + k; const box = boxOf(p); box.setAttribute('aria-invalid', 'true'); box.setAttribute('aria-describedby', p.id); bad.push(box);
  }
  const all = [...$('quote').querySelectorAll('input, select, textarea')]; bad.sort((a, b) => all.indexOf(a) - all.indexOf(b))[0]?.focus();
}
// the form is long and the thank-you is short, so without this the page is left showing the footer
export function showThanks() {
  $('qForm').hidden = true; $('qDone').hidden = false; $('qDone').tabIndex = -1; $('qDone').focus({ preventScroll: true }); $('quote').scrollIntoView({ block: 'center' });
}
export const sendError = (err) => (err instanceof TypeError ? 'No connection. Check your signal and try again.' : err.message);
export function wireQuoteForm({ url, mods, source, openedAt }) {
  $('quoteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = (id) => $(id).value;
    clearErrors(); $('qSend').disabled = true;
    try {
      const { authHeaders } = await import('/auth.js');
      const ok = $('qOk').checked;
      const body = { car: v('qCar'), postcode: v('qPostcode'), timing: v('qTiming'), name: v('qName'), email: v('qEmail'), phone: v('qPhone'), notes: v('qNotes'), website: v('qWebsite'), contact_ok: ok, share_ok: ok,
        mods: mods(), source: source(), elapsed: Date.now() - openedAt() };
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(await authHeaders().catch(() => ({}))) }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 422 && j.fields) { showErrors(j.fields); return; }
      if (!r.ok) throw new Error(j.error || 'Could not send. Try again.');
      const first = v('qName').trim().split(' ')[0], pc = v('qPostcode').toUpperCase().trim();
      $('qDoneText').textContent = j.matched
        ? `Thanks, ${first}. We've passed this to ${j.matched} ${j.matched === 1 ? 'shop' : 'shops'} near ${pc}. They'll get in touch with you directly. Nothing is booked until you choose.`
        : `Thanks, ${first}. We'll look for a shop near ${pc} that does this and email ${v('qEmail').trim()}. Nothing is booked until you choose.`;
      showThanks();
    } catch (err) { $('qErr').textContent = sendError(err); }
    finally { $('qSend').disabled = false; }
  });
}
