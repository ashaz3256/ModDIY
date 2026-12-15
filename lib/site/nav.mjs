// The site's main menu, the same on every page. Pages are static HTML, so this list is copied into each page's
// <nav aria-label="Main"> by `node scripts/sync-nav.mjs` (test/nav.test.mjs fails if a page is out of step).
// Request my car, Letter of intent and For fitters live in the footer of the home page and most pages.
export const MAIN_NAV = [
  ['/guides', 'DIY guides'],
  ['/ideas', 'Mod ideas'],
  ['/mod-check', 'Mod check'],
  ['/repairs', 'Repairs'],
  ['/studio', '3D Studio'],
  ['/demo', 'Find parts'],
  ['/community', 'Community'],
  ['/diary', 'Build diary'],
  ['/shops', 'Fitters near me'],
  ['/scan', 'Scan my car'],
  ['/profile', 'Account'],
];

// current: the menu path this page belongs to (gets aria-current="page"), or '' for none
export function navHtml(current = '') {
  return '<nav aria-label="Main">' + MAIN_NAV.map(([href, label]) =>
    `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${label}</a>`).join('') + '</nav>';
}

// which menu entry a page belongs to, from its file path under public/ (e.g. 'ideas/vw-golf-mk6-under-100.html')
export function navCurrentFor(file) {
  const f = file.replace(/\\/g, '/');
  if (f.startsWith('ideas/')) return '/ideas';
  if (f.startsWith('guides/')) return '/guides';
  const page = '/' + f.replace(/\.html$/, '');
  const alias = { '/finder': '/demo', '/shop': '/shops', '/my-shop': '/shops' };
  const p = alias[page] || page;
  return MAIN_NAV.some(([href]) => href === p) ? p : '';
}

export const NAV_RE = /<nav aria-label="Main">[\s\S]*?<\/nav>/;
