// Renders the mod ideas pages (lib/ideas.mjs) to static HTML. scripts/build-ideas.mjs writes them to public/ideas/;
// test/ideas.test.mjs checks the files on disk match what this renders, so the data and the pages never drift apart.
import { navHtml } from './site/nav.mjs';
import { BUDGETS, CARS, CHECKED, MODS, SITE, SOURCES, finderUrl, pagePath, planFor, pounds, priceText, studioUrl } from './ideas.mjs';
import { ruleFor, LEVELS } from '../public/road-legal.js';
import { CAR_NOTES, CAR_SOURCES } from './ideas-car-notes.mjs';

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// JSON inside <script>: stop "</script>" and friends from closing the tag early
const ld = (data) => JSON.stringify(data).replace(/</g, '\\u003c');


const STYLE = `<style>
  .crumbs { font-size:13px; color:var(--muted); margin:0 0 10px; } .crumbs a { color:var(--muted); }
  .hero h1 { font-size:clamp(34px, 6.5vw, 60px); max-width:14em; }
  .facts { display:flex; flex-wrap:wrap; gap:8px; margin:0 0 18px; }
  .pill { font:500 11.5px "JetBrains Mono", monospace; letter-spacing:.12em; text-transform:uppercase; padding:3px 7px; border-radius:2px; border:1px solid var(--line2); color:var(--muted); white-space:nowrap; }
  .pill.diy { color:var(--go); border-color:var(--go); } .pill.pro { color:var(--accent); border-color:var(--accent); }
  .total { display:flex; flex-wrap:wrap; align-items:baseline; gap:6px 14px; margin:8px 0 18px; }
  .total strong { font:800 40px "Barlow Condensed", Inter, sans-serif; color:var(--accent); letter-spacing:.02em; }
  .mods { display:grid; grid-template-columns:repeat(auto-fill, minmax(290px, 1fr)); gap:12px; margin:0 0 26px; padding:0; list-style:none; }
  .mod { display:flex; flex-direction:column; gap:8px; }
  .mod h3 { margin:0; font-size:18px; } .mod p { margin:0; color:#d5d8dd; font-size:14.5px; }
  .mod .price { font:800 26px "Barlow Condensed", Inter, sans-serif; letter-spacing:.02em; color:var(--ink); }
  .mod .src, .mod .legal { font-size:12.5px; color:var(--muted); } .mod .src a, .mod .legal a { color:var(--muted); }
  .mod .row { display:flex; flex-wrap:wrap; gap:8px; margin-top:auto; padding-top:6px; }
  .mod .btn { font-size:15px; padding:10px 14px; min-height:44px; }
  .others { display:flex; flex-wrap:wrap; gap:8px; margin:0 0 26px; }
  .others a { display:inline-flex; align-items:center; min-height:44px; border:1px solid var(--line2); border-radius:3px; padding:10px 12px; color:var(--ink); text-decoration:none; font:600 14px Inter, sans-serif; }
  .others a[aria-current=page] { border-color:var(--accent); color:var(--accent); }
  .grid { width:100%; border-collapse:collapse; margin:0 0 26px; }
  .grid th, .grid td { text-align:left; padding:10px 8px; border-bottom:1px solid var(--line); }
  .grid td a { color:var(--accent); } .grid th { font-weight:600; }
  @media (max-width:560px) { .grid td a { display:inline-block; padding:4px 0; } }
  .srcs { font-size:13px; color:var(--muted); } .srcs a { color:var(--muted); }
  .pill.check { color:var(--ink); border-color:var(--ink); }
  .spec { font:600 15px "JetBrains Mono", monospace; color:var(--ink); }
</style>`;

function head({ title, description, path, jsonLd }) {
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#08090b">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:site_name" content="ModDIY">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(title.replace(/ \| ModDIY$/, ''))}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SITE}/assets/moddiy-launch.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/pitlane.png" type="image/png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@800&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/site.css">
${STYLE}
<script src="/site.js" defer></script>
<script type="application/ld+json">${ld(jsonLd)}</script>
</head>
<body>
<a class="skip-link" href="#content">Skip to content</a>
<header class="site-header">
  <a class="brand" href="/" aria-label="ModDIY home">Mod<span>DIY</span></a>
  ${navHtml('/ideas')}
</header>
<main id="content" class="page" tabindex="-1">
`;
}

const FOOT = `
<p class="notice"><strong>Read before you buy or fit anything.</strong> Prices are starting prices from the guides linked on each card, read in ${CHECKED}. Your car, your area and the parts you choose change the real price, so check live prices before you buy. MOT and insurance notes are guidance from the linked UK rules, not legal advice. ModDIY is not affiliated with any car maker.</p>
</main>
</body>
</html>
`;

function finderPhrase(catalogue, key) {
  for (const c of catalogue.categories) for (const o of c.options) if (o.key === key) return o.finderPhrase;
  throw new Error('No mod ' + key + ' in data/mods-catalogue.json');
}

function legalLine(m) {
  const r = ruleFor(m.cat, m.key);
  if (!r) return '';
  const bits = [LEVELS[r.level].label];
  if (r.insurer === 'yes') bits.push('tell your insurer');
  if (r.dvla) bits.push('tell DVLA');
  const src = r.sources[0];
  const law = r.law.replace(/\.$/, '') === bits[0] ? '' : esc(r.law) + ' ';
  return `<p class="legal">${esc(bits.join(' · '))}. ${law}<a href="${esc(src.url)}" rel="noopener" target="_blank">${esc(src.name)}</a></p>`;
}

function modCard(m, car, catalogue) {
  const s = m.price && SOURCES[m.price.source];
  const price = m.price
    ? `<span class="price">${esc(priceText(m))}</span><p class="src">${esc(m.price.note)} Source: <a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.name)}</a>, read ${CHECKED}.</p>`
    : `<span class="price">Live prices</span><p class="src">No price guide we trust for this one, so see what shops are charging today.</p>`;
  const who = m.who === 'diy' ? '<span class="pill diy">DIY</span>' : '<span class="pill pro">Fitted by a pro</span>';
  return `<li class="card mod">
  <div class="facts">${who}</div>
  <h3>${esc(m.title)}</h3>
  <p>${esc(m.why)}</p>
  ${price}
  ${legalLine(m)}
  <div class="row"><a class="btn" href="${esc(finderUrl(car, finderPhrase(catalogue, m.key)))}">Parts for my ${esc(car.short)}</a></div>
</li>`;
}

// Links to a note's sources, as "Source: <a>, read December 2026."
function sourceLine(keys) {
  const links = keys.map((k) => CAR_SOURCES[k]).map((s) => `<a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.name)}</a>`);
  return `<p class="src">${links.length > 1 ? 'Sources' : 'Source'}: ${links.join('; ')}, read ${CHECKED}.</p>`;
}

// "Know your Golf Mk6": wheel fitment and known faults for this car (lib/ideas-car-notes.mjs).
function carNotes(car) {
  const c = CAR_NOTES[car.slug];
  const w = c.wheels;
  const wheels = `<li class="card mod">
  <div class="facts"><span class="pill">Wheels</span></div>
  <h3>Wheels that fit a ${esc(car.short)}</h3>
  <p class="spec">${esc(w.pcd)} · ${esc(w.bore)} centre bore · ${esc(w.thread)}</p>
  <p>Bolt pattern (PCD) ${esc(w.pcd)}, centre bore ${esc(w.bore)}, ${esc(w.thread)}. ${esc(w.extra)}</p>
  ${sourceLine(w.sources)}
  <div class="row"><a class="btn" href="${esc(finderUrl(car, w.pcd + ' alloy wheels'))}">${esc(w.pcd)} wheels for my ${esc(car.short)}</a></div>
</li>`;
  const notes = c.notes.map((n) => `<li class="card mod">
  <div class="facts"><span class="pill check">Check first</span></div>
  <h3>${esc(n.title)}</h3>
  <p>${esc(n.text)}</p>
  ${sourceLine(n.sources)}
</li>`);
  return `<h2>Know your ${esc(car.short)} before you mod it</h2>
<p class="lede">What fits a ${esc(car.short)} and what to check first, so your money goes on mods and not on fixing a known fault later.</p>
<ul class="mods">
${[wheels, ...notes].join('\n')}
</ul>`;
}

const list = (mods, car, catalogue) => `<ul class="mods">\n${mods.map((m) => modCard(m, car, catalogue)).join('\n')}\n</ul>`;

export function pageTitle(car, budget) {
  return `Best mods for a ${car.short} under ${pounds(budget)} (UK) | ModDIY`;
}

export function renderPage(car, budget, catalogue) {
  const { plan, total, alsoFits, later, live } = planFor(budget);
  const path = pagePath(car, budget);
  const title = pageTitle(car, budget);
  const names = plan.map((m) => m.title.toLowerCase()).join(', ');
  const description = `Mod ideas for a ${car.name} (${car.years}) on a ${pounds(budget)} budget: ${names}. ${CAR_NOTES[car.slug].wheels.pcd} wheel fitment, known faults to check first, sourced UK prices and MOT notes.`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Mod ideas', item: SITE + '/ideas' },
        { '@type': 'ListItem', position: 2, name: `${car.short} under ${pounds(budget)}`, item: SITE + path },
      ] },
      { '@type': 'ItemList', name: `Mods for a ${car.short} under ${pounds(budget)}`, itemListElement: plan.map((m, i) => ({ '@type': 'ListItem', position: i + 1, name: m.title })) },
    ],
  };
  const others = BUDGETS.map((b) => `<a href="${pagePath(car, b)}"${b === budget ? ' aria-current="page"' : ''}>Under ${pounds(b)}</a>`).join('');
  const cars = CARS.filter((c) => c.slug !== car.slug).map((c) => `<a href="${pagePath(c, budget)}">${esc(c.short)}</a>`).join('');
  const studioNote = car.exact3d
    ? `ModDIY has an exact 3D ${esc(car.short)}, so you can try every mod on this page on your own car first.`
    : `Try these mods on a 3D car shaped like a ${esc(car.short)} first, or on a photo of your own car.`;
  return head({ title, description, path, jsonLd }) + `<p class="crumbs"><a href="/ideas">Mod ideas</a> / ${esc(car.short)}</p>
<section class="hero">
  <span class="mono">${esc(car.name)} · ${esc(car.years)}</span>
  <h1>Best mods for a ${esc(car.short)} <span>under ${pounds(budget)}</span></h1>
  <p class="lede">The mods that change how a ${esc(car.short)} looks the most for the money, with a real UK price for each one, what the MOT and your insurer care about, and live prices for parts that fit your car.</p>
  <div class="others" aria-label="Other budgets">${others}</div>
</section>

<h2>A build that fits ${pounds(budget)}</h2>
<div class="total"><strong>${pounds(total)}</strong><span>starting prices added up for the ${plan.length} mods below</span></div>
${list(plan, car, catalogue)}
${alsoFits.length ? `<h2>Also under ${pounds(budget)} on their own</h2>
<p class="lede">Each of these fits your budget by itself. Swap one in for part of the build above.</p>
${list(alsoFits, car, catalogue)}` : ''}
${live.length ? `<h2>Cheap DIY extras</h2>
<p class="lede">Small bolt-on and stick-on parts. Prices change by the week, so these go straight to today's prices for a ${esc(car.short)}.</p>
${list(live, car, catalogue)}` : ''}
${later.length ? `<h2>Worth saving for</h2>
${list(later, car, catalogue)}` : ''}
${carNotes(car)}
<h2>Before you buy</h2>
<div class="card">
  <p><strong>Check your body style.</strong> The ${esc(car.short)} came as ${esc(car.bodies)}. Tint kits, side skirts and spoilers are made for one body, so pick parts for yours.</p>
  <p><strong>Tell your insurer.</strong> Undeclared mods are a common reason for refused claims. Declare every mod, even cheap ones.</p>
  <p>${studioNote}</p>
  <div class="row"><a class="btn" href="${esc(studioUrl(car))}">Try it in 3D</a><a class="btn ghost" href="${esc(finderUrl(car, ''))}">Find parts for my ${esc(car.short)}</a></div>
</div>

<h2>${pounds(budget)} mod ideas for other cars</h2>
<div class="others">${cars}</div>
` + FOOT;
}

export function renderHub() {
  const path = '/ideas';
  const title = 'Car mod ideas by car and budget (UK) | ModDIY';
  const description = 'Best mods for popular UK cars at £100, £300, £500 and £1,000: Golf, Fiesta, Corsa, Polo, Focus, Leon, 1 Series, A3 and MINI. Sourced prices and MOT notes.';
  const jsonLd = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Car mod ideas by car and budget', url: SITE + path };
  const rows = CARS.map((c) => `<tr><th scope="row">${esc(c.name)} <span class="mono">${esc(c.years)}</span></th>${BUDGETS.map((b) => `<td><a href="${pagePath(c, b)}">Under ${pounds(b)}</a></td>`).join('')}</tr>`).join('\n');
  const used = Object.values(SOURCES).map((s) => `<li><a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.name)}</a></li>`).join('');
  return head({ title, description, path, jsonLd }) + `<section class="hero">
  <span class="mono">Mod ideas</span>
  <h1>What can I do to my car <span>for my budget?</span></h1>
  <p class="lede">Pick your car and how much you want to spend. Each page lists the mods that change the look the most for the money, with a real UK price for each one and what the MOT and your insurer care about.</p>
</section>
<table class="grid">
<thead><tr><th scope="col">Car</th>${BUDGETS.map((b) => `<th scope="col">${pounds(b)}</th>`).join('')}</tr></thead>
<tbody>
${rows}
</tbody>
</table>
<p class="lede">Car not here? The <a href="/demo">parts finder</a> and <a href="/studio">3D studio</a> work with any car, and you can <a href="/request-car">ask us to add yours</a>.</p>
<h2>Where the prices come from</h2>
<p class="lede">Every £ figure on these pages is a starting price from one of these UK guides and shops, read in ${CHECKED}. Mods we have no trusted guide for show live prices instead.</p>
<ul class="srcs">${used}</ul>
<h2>Where the car notes come from</h2>
<p class="lede">Wheel fitment and the faults worth checking on each car come from these guides, read in ${CHECKED}.</p>
<ul class="srcs">${Object.values(CAR_SOURCES).map((s) => `<li><a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.name)}</a></li>`).join('')}</ul>
` + FOOT;
}

// The block of sitemap entries for these pages, between markers so the build script can replace it in place.
export const SITEMAP_START = '  <!-- ideas pages: written by scripts/build-ideas.mjs -->';
export const SITEMAP_END = '  <!-- end ideas pages -->';
export function sitemapBlock(lastmod) {
  const urls = ['/ideas', ...CARS.flatMap((c) => BUDGETS.map((b) => pagePath(c, b)))];
  return [SITEMAP_START, ...urls.map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${lastmod}</lastmod></url>`), SITEMAP_END].join('\n');
}
export function withSitemap(xml, lastmod) {
  const block = sitemapBlock(lastmod);
  const a = xml.indexOf(SITEMAP_START), b = xml.indexOf(SITEMAP_END);
  if (a >= 0 && b > a) return xml.slice(0, a) + block + xml.slice(b + SITEMAP_END.length);
  return xml.replace('</urlset>', block + '\n</urlset>');
}

// Every file this renders: { 'index.html': ..., 'vw-golf-mk6-under-300.html': ... }
export function renderAll(catalogue) {
  const files = { 'index.html': renderHub() };
  for (const c of CARS) for (const b of BUDGETS) files[pagePath(c, b).slice('/ideas/'.length) + '.html'] = renderPage(c, b, catalogue);
  return files;
}

export { MODS };
