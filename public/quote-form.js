// The "Get this fitted near me" form (markup: quoteForm in lib/guides-render.mjs), shared by the guides and the build plan.
// It goes to /api/quotes (docs/QUOTES.md, docs/FITTERS.md).
// opts: { url, mods: () => [{ key, label }], source: () => text, openedAt: () => ms }
const $ = (id) => document.getElementById(id);
export function wireQuoteForm({ url, mods, source, openedAt }) {
  $('quoteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = $('quoteForm'), v = (id) => $(id).value, hints = () => $('quote').querySelectorAll('.hint');
    hints().forEach((p) => { p.textContent = ''; });
    $('qErr').textContent = ''; $('qSend').disabled = true;
    try {
      const { authHeaders } = await import('/auth.js');
      const ok = $('qOk').checked;
      const body = { car: v('qCar'), postcode: v('qPostcode'), timing: v('qTiming'), name: v('qName'), email: v('qEmail'), phone: v('qPhone'), notes: v('qNotes'), website: v('qWebsite'), contact_ok: ok, share_ok: ok,
        mods: mods(), source: source(), elapsed: Date.now() - openedAt() };
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(await authHeaders().catch(() => ({}))) }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 422 && j.fields) {
        for (const [k, m] of Object.entries(j.fields)) { const p = $('quote').querySelector(`.hint[data-for="${k}"]`); if (p) p.textContent = m; else $('qErr').textContent = m; }
        const first = [...hints()].find((p) => p.textContent); if (first) (first.closest('.field, fieldset')?.querySelector('input, select, textarea') || $('qOk')).focus();
        return;
      }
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
