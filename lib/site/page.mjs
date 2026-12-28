// The frame shared by the pages our own code writes (car pages, guides, mod ideas): head, menu, footer, and the light look
// from public/light.css. body is the inside of <main>. path: the page's address. menu: the menu link to mark.
import { footerHtml, navHtml } from './nav.mjs';

export const SITE = 'https://moddiy.co.uk';
export const SHARE_IMAGE = SITE + '/assets/moddiy-share.png';
export const FONT = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700;800&display=swap" rel="stylesheet">';
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const ld = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

export function lightPage({ title, description, path, menu = '', type = 'article', style = '', jsonLd = null, body, end = '' }) {
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#ffffff">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:site_name" content="ModDIY">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title.replace(/ \| ModDIY$/, ''))}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SHARE_IMAGE}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/pitlane.png" type="image/png">
${FONT}
<link rel="stylesheet" href="/site.css">
<link rel="stylesheet" href="/light.css">
${style}
<script src="/site.js" defer></script>
${jsonLd ? `<script type="application/ld+json">${ld(jsonLd)}</script>\n` : ''}</head>
<body class="light">
<a class="skip-link" href="#content">Skip to content</a>
<header class="site-header">
  <a class="brand" href="/" aria-label="ModDIY home">Mod<span>DIY</span></a>
  ${navHtml(menu)}
</header>
<main id="content" class="page" tabindex="-1">
${body}
</main>
${footerHtml()}
${end}</body>
</html>
`;
}
