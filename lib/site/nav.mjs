// The site's main menu and footer, the same on every page. Pages are static HTML, so both are copied into each page's
// <nav aria-label="Main"> and <footer class="site-footer"> by `node scripts/sync-nav.mjs` (test/nav.test.mjs fails if a page
// is out of step).
// The menu is what drivers come to do, plus their account. Everything else still works and is in the footer. To bring a page
// back into the menu, add it here and run the script. Keep it to six.
export const MAIN_NAV = [
  ['/garage', 'See a mod'],
  ['/hot', 'Hot cars'],
  ['/mot', 'MOT check'],
  ['/quote-check', 'Check a quote'],
  ['/repairs', 'Repairs'],
  ['/profile', 'Account'],
];

export const FOOTER = [
  ['Your car', [['/mot', 'MOT check'], ['/mot/ranking', 'Which cars fail most'], ['/quote-check', 'Check a garage quote'], ['/repairs', 'Repairs'], ['/warm-up', 'Warm-up timer']]],
  ['Mods', [['/garage', 'See a mod on your car'], ['/plan', 'Build plan'], ['/mod-check', 'Is my mod legal?'], ['/guides', 'DIY guides'], ['/ideas', 'Mod ideas'], ['/demo', 'Find parts'], ['/studio', '3D studio'], ['/scan', 'Scan my car']]],
  ['Community', [['/hot', 'How hot is your car?'], ['/race', 'Drag race'], ['/community', 'Builds'], ['/car-profiles', 'Car profiles'], ['/diary', 'My cars'], ['/shops', 'Fitters'], ['/request-car', 'Request my car']]],
  ['ModDIY', [['/how-it-works', 'How it works'], ['/privacy', 'Privacy'], ['/terms', 'Terms'], ['/credits', 'Credits']]],
];

// current: the menu path this page belongs to (gets aria-current="page"), or '' for none
export function navHtml(current = '') {
  return '<nav aria-label="Main">' + MAIN_NAV.map(([href, label]) =>
    `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${label}</a>`).join('') + '</nav>';
}
export function footerHtml() {
  return `<footer class="site-footer">
  <div class="in">
    <nav aria-label="All pages">${FOOTER.map(([name, links]) => `<div><b>${name}</b>${links.map(([href, label]) => `<a href="${href}">${label}</a>`).join('')}</div>`).join('')}</nav>
    <p>General guidance, not a mechanic's advice. If you are unsure, especially about brakes, ask a qualified mechanic. ModDIY is independent. It is not part of the DVSA, the DVLA or any car maker.</p>
  </div>
</footer>`;
}

// which section a page belongs to, from its file path under public/ (e.g. 'ideas/vw-golf-mk6-under-100.html'). A section that is
// not in the menu (guides, ideas) marks nothing there.
export function navCurrentFor(file) {
  const f = file.replace(/\\/g, '/');
  if (f.startsWith('ideas/')) return '/ideas';
  if (f.startsWith('guides/') || f === 'guides.html') return '/guides';
  const page = '/' + f.replace(/\.html$/, '');
  const alias = { '/finder': '/demo', '/shop': '/shops', '/my-shop': '/shops' };
  const p = alias[page] || page;
  return MAIN_NAV.some(([href]) => href === p) ? p : '';
}

export const NAV_RE = /<nav aria-label="Main">[\s\S]*?<\/nav>/;
export const FOOTER_RE = /<footer class="site-footer">[\s\S]*?<\/footer>/;
