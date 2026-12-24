// The site's main menu, the same on every page. Pages are static HTML, so this list is copied into each page's
// <nav aria-label="Main"> by `node scripts/sync-nav.mjs` (test/nav.test.mjs fails if a page is out of step).
// Kept to the one journey the site is about: photo or scan your car, see mods on it, find the parts, fit them. The other pages
// (repairs, mod check, mod ideas, fitters, community, build diary) still work and are linked from the home page footer
// or from where they are useful. To bring one back into the menu, add its line here and run scripts/sync-nav.mjs.
export const MAIN_NAV = [
  ['/garage', 'Photo preview'],
  ['/scan', 'Scan my car'],
  ['/studio', '3D Studio'],
  ['/demo', 'Find parts'],
  ['/guides', 'DIY guides'],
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
