// Small shared script for ModDIY pages (classic script, no dependencies).
// - shows the owner's status banner (SITE_BANNER env variable, via /api/site-status)
// - adds a footer with the legal links to any page that does not have one
// - counts a visit and exposes window.modTrack(name) for privacy-friendly event counts
// Events are counted on our own server only: no cookies, no third-party trackers, nothing sent if the
// browser says Do Not Track or Global Privacy Control.
(function () {
  var optOut = navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;
  var EVENTS = ['visit', 'build_started', 'build_saved', 'scan_started', 'scan_finished', 'letter_signed', 'car_requested', 'parts_opened', 'part_clicked', 'build_published', 'build_liked', 'price_watch_added', 'price_alert_sent', 'reg_looked_up', 'build_priced', 'build_shared', 'share_opened', 'legal_checked', 'quote_opened', 'quote_requested', 'repair_viewed', 'repair_parts_opened', 'video_made', 'video_shared', 'fitter_signed_up', 'lead_matched', 'insurance_clicked'];
  // where this visit came from: ?ref=tiktok on the link (share links made for TikTok carry it), else a TikTok or
  // Instagram page that linked here. Kept for the rest of the visit (this tab only), so a build started two pages later
  // still counts for TikTok
  var REF = '';
  try {
    REF = (new URLSearchParams(location.search).get('ref') || '').replace(/[^a-z0-9_.-]/gi, '').slice(0, 40).toLowerCase();
    if (!REF) { var from = document.referrer || ''; REF = /tiktok\./i.test(from) ? 'tiktok' : /instagram\./i.test(from) ? 'insta' : ''; }
    if (REF) sessionStorage.setItem('moddiy:ref', REF); else REF = sessionStorage.getItem('moddiy:ref') || '';
    // a friend's invite link (?ref=f-<code>, docs/REFERRALS.md): kept in this browser so it still counts when the
    // account is made later, or in the tab the confirmation email opens. auth.js credits the friend after sign-in.
    if (/^f-[a-z0-9]{8}$/.test(REF)) localStorage.setItem('moddiy:invite', REF);
  } catch (e) { /* storage blocked: count without it */ }
  // step: one part of a longer job on this page, kept in the path: modTrack('build_started', 'photo') on /garage is /garage/photo
  window.modTrack = function (name, step) {
    if (optOut || EVENTS.indexOf(name) < 0) return;
    try {
      var body = JSON.stringify({ name: name, path: location.pathname + (step ? '/' + step : ''), ref: REF });
      if (!(navigator.sendBeacon && navigator.sendBeacon('/api/events', new Blob([body], { type: 'application/json' })))) {
        fetch('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
      }
    } catch (e) { /* analytics must never break a page */ }
  };
  var path = location.pathname;
  if (path !== '/stats') window.modTrack('visit');
  // a click through to a retailer's listing (the finder marks those links data-retailer)
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[data-retailer]'); if (a) window.modTrack('part_clicked'); }, true);

  function ready(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }
  // phones: fold the main menu behind a Menu button (site.css shows it at 720px and below). Escape or a tap outside
  // closes it; the button says whether it is open, for screen readers.
  function addMenuButton() {
    var header = document.querySelector('.site-header');
    var nav = header && header.querySelector('nav[aria-label="Main"]');
    if (!nav || header.querySelector('.menu-btn')) return;
    if (!nav.id) nav.id = 'main-menu';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'menu-btn';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', nav.id);
    btn.innerHTML = '<span class="bars" aria-hidden="true"></span>Menu';
    header.insertBefore(btn, nav);
    header.classList.add('has-menu');
    function set(open) { header.classList.toggle('open', open); btn.setAttribute('aria-expanded', open ? 'true' : 'false'); }
    btn.addEventListener('click', function () { set(!header.classList.contains('open')); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && header.classList.contains('open')) { set(false); btn.focus(); } });
    document.addEventListener('click', function (e) { if (header.classList.contains('open') && !header.contains(e.target)) set(false); });
  }

  ready(function () {
    addMenuButton();
    if (!document.querySelector('footer.site-footer') && !document.querySelector('[data-no-footer]')) {
      var f = document.createElement('footer');
      f.className = 'site-footer';
      f.innerHTML = '<div class="in"><p style="margin:0">General guidance, not a mechanic’s advice. ModDIY is independent. It is not part of the DVSA, the DVLA or any car maker.</p>' +
        '<p style="margin:8px 0 0;display:flex;flex-wrap:wrap;gap:0 18px"><a href="/how-it-works">How it works</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/credits">Credits</a></p></div>';
      document.body.appendChild(f);
    }
    fetch('/api/site-status').then(function (r) { return r.ok ? r.json() : null; }).then(function (s) {
      if (!s || !s.banner || !s.banner.message) return;
      var b = document.createElement('div');
      b.className = 'site-banner' + (s.banner.level === 'warn' || s.banner.level === 'bad' ? ' ' + s.banner.level : '');
      b.setAttribute('role', 'status');
      b.textContent = s.banner.message;
      document.body.insertBefore(b, document.body.firstChild);
    }).catch(function () {});
  });
})();
