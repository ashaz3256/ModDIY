import { guideForMod, guideHref, LEVEL_WORDS } from './mod-guides.js';
import { compareGroups, sourceNames } from './comparison.js';
import { partLink } from './parts-match.js';
export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const icon = (n) => `<i class="ph ph-${n}" aria-hidden="true"></i>`;
export const money = (n) =>
  n == null
    ? 'Price to confirm'
    : new Intl.NumberFormat('en-GB', {
        style: 'currency',
        currency: 'GBP',
      }).format(n / 100);
const stamp = (v, saved) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(saved ? {} : { hour: '2-digit', minute: '2-digit' }),
    timeZone: 'Europe/London',
  }).format(new Date(v));
const link = (url, label, cls = 'text-link', sponsored = false) =>
  `<a class="${cls}" data-retailer target="_blank" rel="${sponsored ? 'sponsored ' : ''}noopener noreferrer" href="${esc(url)}">${esc(label)} ${icon('arrow-up-right')}</a>`;
// Listing links use the tagged address only when the server supplied one (optional affiliate setting).
const listingLink = (p, label, cls) => link(p.outboundUrl || p.url, label, cls, Boolean(p.affiliate));
const affiliateNote = (p) =>
  p.affiliate ? '<p class="small affiliate-note">Affiliate link: ModDIY may earn a commission if you buy, at no extra cost to you.</p>' : '';
export function searchShell(car, mod, mods = null) {
  return `<header class="page-heading finder-heading"><p class="eyebrow">MODDIY / PARTS FINDER</p><h1>Your build. <span>Real parts.</span></h1><p class="finder-intro">Add your modifications once. Find matching parts for the whole build.</p></header>
    <form id="search-form" class="search-form" data-build="${Boolean(mods)}" data-mods="${esc(JSON.stringify(mods || []))}">
      <label><span>Your car</span><span class="input-shell">${icon('car-profile')}<input name="car" id="car" required maxlength="180" value="${esc(car)}" placeholder="e.g. 2016 VW Golf GTI, five-door"></span></label>
      <label><span>Your modifications</span><span class="input-shell">${icon('wrench')}${mods ? `<textarea name="mod" id="mod" aria-label="Modifications" required rows="${Math.min(5, Math.max(2, mods.length))}" maxlength="6000">${mods.map((m) => esc(m.mod)).join('\n')}</textarea>` : `<input name="mod" id="mod" aria-label="Modification" required maxlength="6000" value="${esc(mod)}" placeholder="Black spoiler, mirror caps, alloy wheels">`}</span><small>${mods ? 'Enter searches all mods · Shift+Enter adds a line' : 'Separate parts with commas, then press Enter'}</small></label>
      <button class="btn primary find-btn" type="submit">${icon('magnifying-glass')}Find all parts</button>
    </form><div id="results" aria-live="polite"></div>`;
}
export function stateBox(
  title,
  text,
  action = '',
  button = 'Try again',
  symbol = 'magnifying-glass',
) {
  return `<section class="state-box"><div class="state-icon">${icon(symbol)}</div><div><h2>${esc(title)}</h2><p>${esc(text)}</p>${action ? `<button class="btn secondary" data-action="${action}">${esc(button)} ${icon('arrow-right')}</button>` : ''}</div></section>`;
}
export function loading(text, detail = '') {
  return `<div class="load-row" role="status"><span class="spinner" aria-hidden="true"></span><div><strong>${esc(text)}</strong>${detail ? `<p>${esc(detail)}</p>` : ''}</div></div>`;
}
export function resultsView(products, kind, checked, notice, sources = [], view = {}) {
  const { source = 'all', sort = 'relevance', limit = 8, idPrefix = '', compact = false } = view;
  const groups = compareGroups(products, source, sort),
    visible = groups.slice(0, limit);
  const fallbacks = sources.filter(
    (s) => s.searchUrl && !s.usable && (source === 'all' || source === s.id),
  );
  const direct = fallbacks.length
    ? `<aside class="marketplace-fallback"><h3>Keep looking on marketplaces</h3><p>These links open a search. The listings there have not been verified by ModDIY.</p><div class="marketplace-links">${fallbacks.map((s) => `<div>${link(s.searchUrl, 'Search on ' + s.label, 'btn secondary')}<small>${s.status === 'unavailable' ? 'Search is temporarily unavailable.' : s.exclusions?.['page blocked or unreadable'] ? 'Listing pages could not be read.' : 'No listings could be verified for this selection.'}</small></div>`).join('')}</div></aside>`
    : '';
  const diagnostics = sources.length
    ? `<details class="search-coverage"><summary>Search coverage ${icon('caret-down')}</summary><ul>${sources
        .map(
          (s) =>
            `<li><strong>${esc(s.label)}</strong><span>${s.candidates} candidates · ${s.usable} usable offers</span><small>${
              Object.entries(s.exclusions || {})
                .map(([reason, n]) => esc(reason) + ' (' + n + ')')
                .join(' · ') || 'No candidates excluded.'
            }${s.message ? ' ' + esc(s.message) : ''}</small></li>`,
        )
        .join('')}</ul></details>`
    : '';
  const interrupted = sources.some((s) => s.status !== 'ok' && s.message);
  const empty = !products.length
    ? stateBox(
        interrupted
          ? 'Search temporarily limited'
          : 'No matching products',
        interrupted
          ? 'Some supplier checks could not finish. Use the marketplace searches below or try again shortly.'
          : checked
          ? 'We checked ' +
              checked +
              ' listing pages and couldn’t establish a match for this car and modification.'
          : 'No suitable product pages could be verified for this selection.',
        'focus-mod',
        'Edit modification',
      )
    : '';
  const controls =
    kind === 'live' && products.length
      ? `<div class="comparison-controls"><label>Source<select id="${idPrefix}result-source" aria-label="Source"><option value="all">All sources</option>${Object.entries(
          sourceNames,
        )
          .map(
            ([id, name]) =>
              `<option value="${id}" ${source === id ? 'selected' : ''}>${name} (${products.filter((p) => (p.source || 'retailers') === id).length})</option>`,
          )
          .join(
            '',
          )}</select></label><label>Sort by<select id="${idPrefix}result-sort" aria-label="Sort by"><option value="relevance">Recommended mix</option><option value="delivered" ${sort === 'delivered' ? 'selected' : ''}>Lowest delivered price</option></select></label><p>Delivered price includes the kit and known UK postage. Unknown delivery sorts after confirmed totals.</p></div>`
      : '';
  return `${compact ? '' : `<div class="results-heading"><h2>${kind === 'example' ? 'Saved Golf example' : 'Search results'}</h2><span>${groups.length} kit${groups.length === 1 ? '' : 's'} · ${groups.reduce((n, g) => n + g.offers.length, 0)} seller offer${products.length === 1 ? '' : 's'}${checked ? ' · ' + checked + ' pages checked' : ''}</span></div>`}
    ${notice ? `<p class="small" role="status">${esc(notice)}</p>` : ''}${controls}${empty}
    ${products.length && !groups.length ? '<p class="filter-empty">No verified offers from this source. Try its direct search below or choose All sources.</p>' : ''}
    <div id="${idPrefix}product-list" class="product-list">${visible
      .map(
        (g) =>
          `<section class="kit-group">${productView(g.offers[0], compact)}${
            g.offers.length > 1
              ? `<details class="compare-sellers"><summary>Compare sellers (${g.offers.length}) ${icon('caret-down')}</summary><p class="comparison-note">Same manufacturer part, finish and pack. Each seller keeps its own listing and installation guide.</p>${g.offers
                  .slice(1)
                  .map((p) => productView(p, compact))
                  .join('')}</details>`
              : ''
          }</section>`,
      )
      .join('')}</div>
    ${groups.length > limit ? `<div class="show-more"><span>Showing ${visible.length} of ${groups.length} kits</span><button class="btn secondary" data-action="show-more">Show more ${icon('plus')}</button></div>` : ''}${direct}${diagnostics}`;
}
// total: public/build-cost.js buildTotal(groups), the cheapest offer for each mod added up
function buildCostView(total, done) {
  if (!total || total.totalPence == null) return '';
  const of = total.priced.length + total.missing.length;
  const note = !done ? 'So far, while the search runs.' : total.priced.length < of ? `Cheapest offer for ${total.priced.length} of ${of} modifications. The rest still need a price.` : 'The cheapest offer we found for every modification.';
  return `<section class="build-total" aria-label="Build cost"><p class="eyebrow">YOUR BUILD COST</p><h2><strong>${esc(money(total.totalPence))}</strong> to get this look</h2><p class="small">${esc(note)}${total.postageUnknown ? ' Some listings did not show postage, so delivery may be extra.' : ''}</p>
    <ul class="build-total-lines">${total.priced.map((r) => `<li><span>${esc(r.mod)}</span><span>${esc(money(r.pence))}${r.delivered ? ' delivered' : ''}${r.seller ? ' · ' + esc(r.seller) : ''}</span></li>`).join('')}</ul></section>`;
}
// how to fit it: our DIY guide for this mod with the car filled in, or a fitter when we have no guide
function guideRow(mod, car) {
  const g = guideForMod(mod);
  return g
    ? `<p class="mod-guide"><a href="${esc(guideHref(g, car))}">${icon('book-open')}How to fit it: ${esc(g.name)}</a><span>${esc(LEVEL_WORDS[g.level])}</span></p>`
    : '<p class="mod-guide none">We don’t have a DIY guide for this one yet. <a href="/shops">Find a fitter</a></p>';
}
export function buildResultsView(groups, views, total = null, car = '') {
  const completed = groups.filter((g) => ['ready', 'error'].includes(g.status)).length;
  const summary = `<div class="build-overview"><div><p class="eyebrow">YOUR PARTS LIST</p><h2>${groups.length} ${groups.length === 1 ? 'modification' : 'modifications'}. One build.</h2></div><span class="build-count">${completed === groups.length ? 'Search complete' : completed + ' of ' + groups.length + ' checked'}</span></div><progress class="build-progress" max="${groups.length}" value="${completed}" aria-label="Modifications checked"></progress>
    <nav class="build-jumps" aria-label="Jump to modification">${groups.map((g, i) => `<a href="#build-mod-${i}" data-action="jump-mod" data-index="${i}">${i + 1}. ${esc(g.mod)}</a>`).join('')}</nav>${buildCostView(total, completed === groups.length)}`;
  return (
    summary +
    groups
      .map((g, i) => {
        let body;
        if (g.status === 'error')
          body = stateBox(
            'Couldn’t search this modification',
            g.error,
            'retry-mod',
            'Retry this mod',
          );
        else if (g.status !== 'ready')
          body = loading(
            g.status === 'loading' ? 'Finding matching parts…' : 'Included in this search',
            g.status === 'loading'
              ? 'Results will appear here as they arrive.'
              : 'Starts automatically when a search slot is free.',
          );
        else
          body = resultsView(g.products, 'live', g.checked, g.notice, g.sources, {
            source: 'all',
            sort: 'relevance',
            limit: 3,
            ...views[i],
            idPrefix: 'mod-' + i + '-',
            compact: true,
          });
        return `<section class="build-mod" id="build-mod-${i}" data-mod-index="${i}" aria-labelledby="build-mod-title-${i}"><header class="build-mod-heading"><span class="mod-number">${i + 1}</span><h2 id="build-mod-title-${i}">${esc(g.mod)}</h2><span class="mod-status">${g.status === 'ready' ? g.products.length + ' offers' : g.status === 'error' ? 'Retry available' : g.status === 'loading' ? 'Searching' : 'Queued'}</span>${partLink(g.mod) ? `<a class="see-3d" href="${partLink(g.mod)}" target="_blank" rel="noopener" >${icon('arrows-out')}See this kind of part in 3D</a>` : ''}</header>${guideRow(g.mod, car)}${body}</section>`;
      })
      .join('')
  );
}
export function gallery(p, index = 0) {
  const selected = p.photos[index];
  if (!selected) return '';
  return `<div class="gallery"><button class="photo-main ${selected.url.includes('mirror-caps.webp') ? 'studio' : ''}" data-action="zoom" aria-label="Enlarge product photo">
    <img src="${esc(selected.url)}" alt="${esc(selected.alt || p.name)}" ${index ? '' : 'fetchpriority="high"'}><span class="zoom-icon">${icon('arrows-out')}</span></button>
    ${p.photos.length > 1 ? `<div class="thumbnails">${p.photos.map((ph, i) => `<button type="button" class="thumb" data-action="gallery" data-index="${i}" aria-pressed="${i === index}" aria-label="${esc(ph.label)}"><img src="${esc(ph.url)}" alt=""></button>`).join('')}</div>` : ''}</div>`;
}
// Wheel check from lib/wheel-fit.mjs: bolt pattern and centre bore against the sourced figures for the car.
const wheelIcons = { match: 'check-circle', rings: 'check-circle', check: 'info', 'unknown-car': 'info', 'wont-fit': 'warning-circle' };
export function wheelFitView(w) {
  if (!w) return '';
  return `<div class="wheel-fit wheel-${esc(w.status)}" role="note"><p class="wheel-fit-head">${icon(wheelIcons[w.status] || 'info')}<strong>${esc(w.headline)}</strong></p><ul>${w.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${
    w.sources.length ? `<p class="small wheel-fit-source">Car figures from ${w.sources.map((s) => link(s.url, s.name.replace(/^Wheel-Size\.com: /, 'Wheel-Size.com, '))).join(' and ')}</p>` : ''
  }</div>`;
}
function fitBlock(p) {
  const f = p.fit;
  return `<div class="fit-detail"><div class="car-line">${icon('car-profile')}<strong>${esc(p.car)}</strong></div><p>${esc(f.why)}</p>
    ${f.status === 'incompatible' ? `<strong class="check-note">Supplier excludes this configuration</strong>` : ''}
    ${
      f.question
        ? `<div class="fit-question"><span>${esc(f.question)}</span><button class="inline" data-action="fit-toggle" aria-expanded="false">Check fitment ${icon('caret-down')}</button></div>
    <form class="fit-form" hidden><label>Your fitment detail<input name="answer" class="input" required maxlength="500" placeholder="Enter the detail from your car"></label><button class="btn secondary">Check answer</button><p class="form-status" role="status"></p></form>`
        : ''
    }</div>`;
}
export function productView(p, compact = false) {
  const spoiler = /spoiler/i.test(p.mod || '');
  const typeLabel = !spoiler
    ? p.kind
    : /\b(?:extension|lip|cap)\b/i.test(p.kind || '')
      ? 'Spoiler extension / lip / cap'
      : /\b(?:full|replacement)\b/i.test(p.kind || '')
        ? 'Full / replacement spoiler'
        : 'Spoiler type to confirm';
  const info = [typeLabel, p.variant, p.partNumber && 'Part ' + p.partNumber].filter(Boolean);
  const live = !p.saved;
  const reputation = p.sellerFeedback
    ? `${p.sellerFeedback.positivePercent}% positive · ${p.sellerFeedback.count.toLocaleString('en-GB')} seller feedback ratings`
    : 'Seller feedback percentage and count not available';
  const postage =
    p.deliveryPence == null
      ? 'Delivery to confirm'
      : p.deliveryPence === 0
        ? 'Free UK delivery'
        : money(p.deliveryPence) + ' UK delivery';
  return `<article class="product ${compact ? 'compact-product' : ''}" data-product="${esc(p.id)}"><div class="product-main ${p.photos.length ? '' : 'no-photo'}">${gallery(p)}
    <div class="product-info"><div class="retailer">${icon('bag')}${esc(p.seller || p.retailer)}${p.source ? `<span class="source-tag">${esc(sourceNames[p.source])}</span>` : ''}</div><div class="name-price"><h3>${esc(p.name)}</h3><strong class="price">${esc(money(p.pricePence))}</strong></div>
    ${info.length ? `<p class="part-meta">${info.map(esc).join(' <b>·</b> ')}</p>` : ''}
    ${typeLabel === 'Spoiler type to confirm' ? '<p class="small">Confirm whether this replaces the original spoiler or fits over it.</p>' : ''}
    ${live ? `<div class="offer-cost"><span>${esc(p.pack || 'Pack contents to confirm')} · ${esc(postage)}</span><strong>${p.deliveredPence == null ? 'Delivered total unknown' : esc(money(p.deliveredPence)) + ' delivered'}</strong>${p.deliveryNote && p.deliveryPence == null ? `<small>Listing postage · ${esc(p.deliveryNote)}</small>` : ''}${p.deliveryTime ? `<small>${esc(p.deliveryTime)}</small>` : ''}</div>` : ''}
    ${compact && p.wheelFit ? wheelFitView(p.wheelFit) : ''}${compact ? `<p class="fit-preview ${p.fit.status !== 'listed' ? 'needs-check' : ''}">${icon(p.fit.status === 'listed' ? 'check-circle' : 'info')} ${esc(p.fit.status === 'listed' ? 'Listed for your car · confirm variant' : p.fit.question || 'Fitment needs confirming')}</p><details class="offer-info"><summary>Fitment &amp; kit details ${icon('caret-down')}</summary>` : ''}
    ${p.wheelFit && !compact ? wheelFitView(p.wheelFit) : ''}<div class="fit-slot">${fitBlock(p)}</div>
    ${p.method ? `<div class="method">${icon('wrench')}<span>${esc(p.methodSummary || p.method)}</span></div>` : ''}
    ${live ? `<dl class="offer-reasons"><div><dt>Why choose it</dt><dd>${esc(p.whyChoose || 'Check the exact product with the seller.')}</dd></div><div><dt>Trade-off</dt><dd>${esc(p.tradeOff || 'Delivery and kit details need confirming.')}</dd></div></dl>${p.sellerFeedback ? `<p class="seller-feedback">${esc(reputation)}</p>` : ''}<details class="seller-terms"><summary>Seller reputation &amp; terms ${icon('caret-down')}</summary>${p.sellerFeedback ? '' : `<p>${esc(reputation)}</p>`}<small>Seller feedback describes the seller’s service, not the quality of this product.</small><p>${esc(p.returns || 'Returns terms not stated.')}</p><p>${esc(p.warranty || 'Warranty not stated.')}</p></details>` : ''}
    ${compact ? '</details>' : ''}
    <div class="actions">${listingLink(p, live ? 'View listing' : 'View at retailer', 'btn secondary')}<button class="btn primary" data-action="install">${icon('book-open')}Installation guide</button>${live && p.pricePence != null ? `<button class="btn secondary" type="button" data-action="watch">${icon('tag')}Alert me if it drops</button>` : ''}</div><p class="small watch-status" role="status" aria-live="polite"></p>${affiliateNote(p)}</div></div>
    <button class="cost-toggle" data-action="costs" aria-expanded="false">${icon('receipt')}Cost details ${icon('plus')}</button><div class="cost-slot" hidden></div></article>`;
}
export { fitBlock };

export function costsView(p, sheet, prefs) {
  const rows = sheet.rows
    .map(
      (
        r,
      ) => `<li><div><strong>${esc(r.label)}</strong><small>${r.quantity} × ${esc(r.unit)}${r.url ? ' · ' + link(r.url, r.supplier || 'Source') : ''}</small></div>
    ${['tools', 'extras'].includes(r.group) ? `<label class="own"><input type="checkbox" data-owned="${esc(r.id)}" ${r.owned ? 'checked' : ''}>Already own</label>` : ''}
    <span class="line-price">${r.owned ? 'Owned · £0.00' : r.amount == null ? (r.group === 'delivery' ? 'At checkout' : 'To confirm') : money(r.amount)}</span></li>`,
    )
    .join('');
  return `<div class="cost-content"><div class="cost-columns"><div><h4>In the box</h4>${sheet.contents.length ? `<ul class="included">${sheet.contents.map((c) => `<li>${icon('check')}${esc(c)}</li>`).join('')}</ul>` : '<p class="muted">Confirm the box contents with the retailer.</p>'}
    <h4>Retailer evidence</h4>${p.priceEvidence ? `<p class="listed-price">Listed price · ${esc(p.priceEvidence)}</p>` : ''}<p class="evidence">${esc(p.fit.evidence || p.fit.why)}</p>${listingLink(p, 'Open product page')}${affiliateNote(p)}
    <p class="checked">Checked ${esc(stamp(sheet.checkedAt, p.saved))}</p></div>
    <div><h4>Shopping breakdown</h4><ul class="cost-lines">${rows}</ul>
    <div class="total"><span>${sheet.complete ? 'Estimated total' : 'Known subtotal'}</span><strong data-total>${sheet.knownTotal == null ? 'Pending' : money(sheet.knownTotal)}</strong></div>
    ${sheet.unknown.length ? `<p class="small">Still to price — ${sheet.unknown.map(esc).join(', ')}.</p>` : ''}
    <details class="price-details"><summary>Enter your prices ${icon('caret-down')}</summary><form class="prices-form"><p class="small">Enter a unit price in pounds. Leave a field blank to use the listed price.</p>
    ${sheet.rows.map((r) => `<label>${esc(r.label)}<input class="input" name="${esc(r.id)}" aria-label="${esc(r.label)} unit price" inputmode="decimal" maxlength="9" placeholder="${r.unitPence == null ? '—' : (r.unitPence / 100).toFixed(2)}" value="${Number.isInteger(prefs.prices[r.id]) ? (prefs.prices[r.id] / 100).toFixed(2) : ''}"></label>`).join('')}
    <button class="btn secondary">Update estimate</button><p class="form-status" role="status"></p></form></details></div></div></div>`;
}
export function guideHeader(p) {
  return `<nav class="back-nav"><button data-action="back-results">${icon('arrow-left')}Back to products</button></nav><div class="page-heading install-heading"><h1>Installation guide<span>.</span></h1></div>
    <section class="kit-strip">${p.photos.length ? `<img src="${esc(p.photos[0].url)}" alt="">` : ''}<div><p class="retailer">${esc(p.retailer)}</p><h2>${esc(p.name)}</h2>
    <p class="part-meta">${[p.car, p.variant, p.partNumber && 'Part ' + p.partNumber].filter(Boolean).map(esc).join(' · ')}</p></div></section><div id="install-body" aria-live="polite"></div>`;
}
export function manualForm(check, p) {
  return `<section class="manual-panel"><div class="section-icon">${icon('book-open')}</div><h2>Find the matching manual</h2><p>${esc(check)}</p>
    <div class="manual-sources">${listingLink(p, 'Contact the retailer')}${p.sourceManual ? link(p.sourceManual, 'Manual linked by retailer') : ''}</div>
    <form id="manual-form"><label for="manual-url">Manufacturer’s guide or product page</label><div class="manual-row"><input class="input" id="manual-url" type="url" required placeholder="https://…"><button class="btn secondary">Check link ${icon('arrow-right')}</button></div></form>
    <div class="file-row"><label class="file-button">${icon('upload-simple')}Upload a PDF booklet<input id="booklet" type="file" accept="application/pdf,.pdf"></label><small>PDF up to 12 MB</small></div>
    <p class="form-status" id="manual-status" role="status"></p><button data-action="retry-guide" class="inline">Retry guide lookup ${icon('arrow-clockwise')}</button></section>`;
}
export function stepView(p, g, index, showHelp, history) {
  const s = g.steps[index],
    total = g.steps.length,
    diagram = g.diagrams?.[s.diagram];
  const action = s.body.replace(/^\s*\d+[.)]\s*/, '');
  const verbatim =
    s.title.length > 42 && action.toLowerCase().startsWith(s.title.trim().toLowerCase());
  const listing = (g.listingCautions || []).map((c) => c.replace(/^\s*->\s*/, ''));
  const specialist =
    index === 0 ? listing.find((c) => /qualified|professional|specialist/i.test(c)) : '';
  const notes = (s.cautions || []).filter((c) => !c.startsWith(s.body));
  const count = g.cautions.length + listing.length;
  return `<section class="step-panel"><div class="step-progress"><div><span>Step <strong>${index + 1}</strong> of ${total}</span><span class="progress-caption">Fitting guide</span></div><div class="bars" role="progressbar" aria-label="Installation progress" aria-valuenow="${index + 1}" aria-valuemin="0" aria-valuemax="${total}">${g.steps.map((_, i) => `<i class="${i === index ? 'active' : i < index ? 'done' : ''}"></i>`).join('')}</div></div>
    <div class="step-copy"><h2 tabindex="-1" id="step-title" class="${verbatim ? 'source-action' : ''}">${esc(verbatim ? action : s.title)}</h2>${verbatim ? '' : `<p class="instruction">${esc(s.body)}</p>`}
    ${s.detail ? `<p class="step-check">${icon('crosshair')}<span>${esc(s.detail)}</span></p>` : ''}
    ${[specialist, ...notes]
      .filter(Boolean)
      .map((c) => `<p class="step-caution">${icon('warning-circle')}<span>${esc(c)}</span></p>`)
      .join('')}
    ${count ? `<details class="cautions" ${index === 0 && count <= 2 ? 'open' : ''}><summary>${icon('warning-circle')}Fitting cautions (${count}) ${icon('caret-down')}</summary><ul>${g.cautions.map((c) => `<li>${esc(c)}</li>`).join('')}${listing.map((c) => `<li>${esc(c)} ${link(p.url, 'Product page')}</li>`).join('')}</ul></details>` : ''}
    <p class="guide-disclaimer">This guide is guidance only. Follow the instructions that come with your kit, and use a qualified fitter if unsure. Tell your insurer about modifications.</p>
    <div class="source-row">${diagram ? `<button class="diagram-button" data-action="diagram"><img src="${esc(diagram.image)}" alt="">View diagram ${icon('arrows-out')}</button>` : ''}<div><small>${esc(s.reference)}</small>${link(s.sourceUrl || g.url, 'Original fitting guide')}</div></div>
    <div class="step-nav"><button class="btn secondary" data-action="prev">${icon('arrow-left')}Back</button><button class="btn primary" data-action="next">${index === total - 1 ? 'Finish guide' : 'Next'} ${icon('arrow-right')}</button></div></div>
    <div class="help-section"><button data-action="help" class="help-toggle" aria-expanded="${showHelp}">${icon('chat-circle-dots')}I’m stuck ${icon(showHelp ? 'minus' : 'plus')}</button>
    ${showHelp ? helpView(s, history) : ''}</div></section>`;
}
export function helpView(s, history) {
  return `<div class="help-content"><div class="thread" aria-live="polite">${history
    .filter((t) => t.stepId === s.id)
    .map(
      (t) =>
        `<div class="exchange"><strong>${esc(t.question)}</strong><small>${t.mode === 'groq' ? 'AI · step help' : 'Saved source'}</small>${t.notice ? `<p class="small">${esc(t.notice)}</p>` : ''}<p>${esc(t.answer)}</p></div>`,
    )
    .join('')}</div>
    <form id="help-form"><label for="question">What are you seeing on this step?</label><textarea class="input" id="question" required maxlength="1200" rows="3" placeholder="Describe the part or marking you can see…"></textarea>
    <div class="help-actions"><label class="file-button">${icon('camera-plus')}Attach photo<input id="help-photo" type="file" accept="image/jpeg,image/png,image/webp"></label><button class="btn primary" id="ask-button">Ask about this step ${icon('arrow-right')}</button></div>
    <div id="attachment"></div><p class="small">Your question and any attached photo are sent to the AI provider this site uses (Groq or Anthropic) with this guide section.</p><p class="form-status" role="status" id="help-status"></p></form></div>`;
}
export function completeView(g) {
  return `<section class="manual-panel"><div class="section-icon">${icon('flag-checkered')}</div><h2>Guide complete.</h2><p>${esc(g.finalCheck || 'You’ve reached the end of the manufacturer’s fitting steps.')}</p><div class="actions"><button class="btn primary" data-action="back-results">Back to products</button><button class="btn secondary" data-action="restart-guide">Review steps</button></div></section>`;
}
export function imageDialog(title, url, alt, source) {
  return `<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2><button class="icon-btn" aria-label="Close" data-action="close">${icon('x')}</button></div><img class="full-image" src="${esc(url)}" alt="${esc(alt)}"><div class="dialog-foot">${link(source, 'Original source')}</div>`;
}
