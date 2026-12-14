// Small shared script for ModDIY pages (classic script, no dependencies).
// - shows the owner's status banner (SITE_BANNER env variable, via /api/site-status)
// - adds a footer with the legal links to any page that does not have one
// - counts a visit and exposes window.modTrack(name) for privacy-friendly event counts
// Events are counted on our own server only: no cookies, no third-party trackers, nothing sent if the
// browser says Do Not Track or Global Privacy Control.
(function () {
  var optOut = navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;
  var EVENTS = ['visit', 'build_started', 'build_saved', 'scan_started', 'scan_finished', 'letter_signed', 'car_requested', 'parts_opened', 'part_clicked', 'build_published', 'build_liked', 'price_watch_added', 'price_alert_sent', 'reg_looked_up', 'build_priced', 'build_shared', 'share_opened', 'legal_checked', 'quote_opened', 'quote_requested', 'repair_viewed', 'repair_parts_opened', 'fitter_signed_up', 'lead_matched'];
  window.modTrack = function (name) {
    if (optOut || EVENTS.indexOf(name) < 0) return;
    try {
      var body = JSON.stringify({ name: name, path: location.pathname, ref: new URLSearchParams(location.search).get('ref') || '' });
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
  ready(function () {
    if (!document.querySelector('footer.site-footer') && !document.querySelector('[data-no-footer]')) {
      var f = document.createElement('footer');
      f.className = 'site-footer';
      f.innerHTML = '<div class="in"><p>ModDIY is an early demo. Fitting guides are guidance, not a substitute for the kit’s own instructions. AI images are concept images. Not affiliated with or endorsed by Volkswagen, BMW or any car maker.</p>' +
        '<nav aria-label="Legal and help"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/credits">Credits</a><a href="/request-car">Request my car</a><a href="/loi">Letter of intent</a></nav></div>';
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
