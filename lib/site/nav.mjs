// The site's main menu, the same on every page. Pages are static HTML, so this list is copied into each page's
// <nav aria-label="Main"> by `node scripts/sync-nav.mjs` (test/nav.test.mjs fails if a page is out of step).
// Kept to six: what people come to do, plus their account. The other pages (guides, mod ideas, community, build diary,
// fitters, scan) still work and are linked from the home page footer. To bring one back, add it here and run the script.
export const MAIN_NAV = [
  ['/quote-check', 'Check a quote'],
  ['/repairs', 'Repairs'],
  ['/mod-check', 'Mod check'],
  ['/demo', 'Find parts'],
  ['/studio', '3D Studio'],
  ['/profile', 'Account'],
];

// current: the menu path this page belongs to (gets aria-current="page"), or '' for none
export function navHtml(current = '') {
  return '<nav aria-label="Main">' + MAIN_NAV.map(([href, label]) =>
    `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${label}</a>`).join('') + '</nav>';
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
