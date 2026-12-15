// "Get a quote that covers your mods": the insurer links shown under the MOT and legal check (studio, /mod-check).
// The list comes from /api/insurance (lib/insurance.mjs), which turns a link into an affiliate link only when the
// owner has set that programme's ID. Links marked sponsored get rel="sponsored" and a plain-English note.
// A click counts as insurance_clicked (public/site.js). Nothing about the build or the car is sent to the insurer.

let cached = null;

export function loadInsurance(fetchImpl = globalThis.fetch) {
  if (!cached)
    cached = fetchImpl('/api/insurance')
      .then((r) => (r.ok ? r.json() : { options: [] }))
      .then((d) => (Array.isArray(d?.options) ? d.options : []))
      .catch(() => []);
  return cached;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https:\/\//i.test(String(u || '')) ? u : null);

// declare: how many mods insurers want to hear about (0 when unknown); where: how the page names them.
export function insuranceHtml(options, { declare = 0, where = 'in this build' } = {}) {
  const list = (options || []).filter((o) => o && safeUrl(o.url) && o.name);
  if (!list.length) return '';
  const link = (o) =>
    `<li><a href="${esc(o.url)}" target="_blank" rel="${o.sponsored ? 'sponsored ' : ''}noopener" data-insurer="${esc(o.id)}">${esc(o.name)}</a> <span class="soft">${esc(o.note)}</span></li>`;
  const compare = list.filter((o) => o.kind === 'compare'),
    specialist = list.filter((o) => o.kind !== 'compare');
  const lead = declare
    ? `${declare} mod${declare > 1 ? 's' : ''} ${where} ${declare > 1 ? 'are' : 'is'} worth telling your insurer about. An insurer who knows can cover ${declare > 1 ? 'them' : 'it'}; one who doesn't can refuse a claim.`
    : 'Undeclared mods are a common reason for refused claims. Get a quote that lists every mod.';
  return `<div class="ins-quotes" data-insurance>
    <h4>Insurance that covers your mods</h4>
    <p>${esc(lead)}</p>
    ${compare.length ? `<p class="soft">Compare many insurers:</p><ul>${compare.map(link).join('')}</ul>` : ''}
    ${specialist.length ? `<p class="soft">Or a specialist broker for modified cars:</p><ul>${specialist.map(link).join('')}</ul>` : ''}
    <p class="soft disc">ModDIY doesn't sell insurance or see your quote, and these aren't recommendations. Check what each policy covers.${list.some((o) => o.sponsored) ? ' Some of these links may pay ModDIY a commission if you buy; it doesn\'t change your price.' : ''}</p>
  </div>`;
}

// Counts a click on any insurer link inside root (once per page is enough wiring).
export function trackInsuranceClicks(root) {
  if (!root || root.dataset.insTracked) return;
  root.dataset.insTracked = '1';
  root.addEventListener('click', (e) => {
    if (e.target.closest?.('a[data-insurer]')) window.modTrack?.('insurance_clicked');
  });
}

// Appends the box to el once the list has loaded. Safe to call each time a dialog opens.
export async function showInsurance(el, opts) {
  if (!el) return;
  trackInsuranceClicks(el);
  const html = insuranceHtml(await loadInsurance(), opts);
  el.querySelector('[data-insurance]')?.remove();
  if (html) el.insertAdjacentHTML('beforeend', html);
}
