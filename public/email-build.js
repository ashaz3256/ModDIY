// "Email me this build" (docs/BUILD_EMAILS.md): a small dialog that sends the visitor their build and parts list, so
// they can come back to it later. It builds its own dialog (styled by the studio's .guide rules), so a page only needs
// a button and one call:
//   mountEmailBuild(button, () => ({ car, mods: ['Wheels: Gloss black', ...], share: '/b?...', parts: '/build?...', costPence }))
// The server rebuilds every link from known keys on our own address; nothing here is trusted as a URL.

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STORE = 'moddiy:build-email';

export function mountEmailBuild(button, getBuild, { source = () => '' } = {}) {
  if (!button) return;
  const dlg = document.createElement('div');
  dlg.className = 'guide'; dlg.id = 'emailDlg'; dlg.hidden = true;
  dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-labelledby', 'eTitle');
  dlg.innerHTML = `<div class="card">
    <span class="mono">Come back to it later</span>
    <h3 id="eTitle">Email me this build</h3>
    <div id="eForm">
      <p>We'll send you your build and its parts list, with a link that opens it again in 3D and one that finds every part.</p>
      <h4>Your build</h4><ul id="eMods" style="margin:0;padding-left:18px"></ul>
      <form id="emailForm" novalidate>
        <label for="eEmail">Your email</label><input id="eEmail" name="email" type="email" maxlength="200" autocomplete="email" required><p class="bad" data-for="email"></p>
        <div class="hp" aria-hidden="true"><label for="eWebsite">Leave this empty</label><input id="eWebsite" name="website" tabindex="-1" autocomplete="off"></div>
        <label class="tick"><input type="checkbox" id="eUpdates" name="marketing_ok"> <span>Also email me now and then about price drops and new mods for my car. Unsubscribe any time.</span></label>
        <p class="soft" style="font-size:12.5px">We only use your email for this. See the <a href="/privacy" target="_blank">privacy notice</a>.</p>
        <p class="bad" data-for="mods"></p>
        <p class="err" id="eErr" role="alert"></p>
        <div class="row"><button class="btn" id="eSend" type="submit">Send it to me</button><button class="btn ghost" id="eClose" type="button">Close</button></div>
      </form>
    </div>
    <div id="eDone" hidden role="status"><p id="eDoneText"></p><div class="row"><button class="btn ghost" id="eDoneClose" type="button">Close</button></div></div>
  </div>`;
  document.body.append(dlg);
  const $ = (id) => dlg.querySelector('#' + id);
  let opener = null, openedAt = 0;
  const close = () => { if (dlg.hidden) return; dlg.hidden = true; opener?.focus?.(); opener = null; };
  const open = () => {
    const b = getBuild();
    if (!b || !b.mods?.length) return;
    opener = document.activeElement; openedAt = Date.now();
    $('eMods').innerHTML = b.mods.map((m) => `<li>${esc(m)}</li>`).join('');
    try { if (!$('eEmail').value) $('eEmail').value = localStorage.getItem(STORE) || ''; } catch {}
    $('eForm').hidden = false; $('eDone').hidden = true; $('eErr').textContent = '';
    dlg.querySelectorAll('.bad').forEach((p) => { p.textContent = ''; });
    dlg.hidden = false; $('eEmail').focus({ preventScroll: true });
  };
  button.addEventListener('click', open);
  $('eClose').onclick = close; $('eDoneClose').onclick = close;
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  $('emailForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = getBuild() || {};
    dlg.querySelectorAll('.bad').forEach((p) => { p.textContent = ''; });
    $('eErr').textContent = ''; $('eSend').disabled = true;
    try {
      const email = $('eEmail').value.trim();
      const body = { email, car: b.car || '', mods: b.mods || [], share: b.share || '', parts: b.parts || '', costPence: b.costPence ?? null,
        marketing_ok: $('eUpdates').checked, website: $('eWebsite').value, source: source() || '', elapsed: Date.now() - openedAt };
      const r = await fetch('/api/build-emails', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 422 && j.fields) { for (const [k, m] of Object.entries(j.fields)) { const p = dlg.querySelector(`.bad[data-for="${k}"]`); if (p) p.textContent = m; else $('eErr').textContent = m; } return; }
      if (!r.ok) throw new Error(j.error || 'Could not send. Try again.');
      try { localStorage.setItem(STORE, email); } catch {}
      $('eDoneText').textContent = j.emailed
        ? `Sent to ${email}. Check your inbox (and spam, just in case).`
        : `Saved. Your build is on its way to ${email} shortly.`;
      $('eForm').hidden = true; $('eDone').hidden = false; $('eDoneClose').focus();
    } catch (err) { $('eErr').textContent = err.message; } finally { $('eSend').disabled = false; }
  });
  return { open, close };
}
