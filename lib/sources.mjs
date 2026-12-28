import { load } from 'cheerio';
import { createHash } from 'node:crypto';
import { publicUrl, remoteFile, WorkshopError } from './providers.mjs';

export const clean = (value) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
export const fingerprint = (value) => createHash('sha256').update(value).digest('hex').slice(0, 32);
export const fold = (value) =>
  clean(value)
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[‐‑‒–—]/g, '-')
    .replace(/[’‘]/g, "'");
export const hasQuote = (source, quote) =>
  clean(quote).length >= 3 && fold(source).includes(fold(quote));
export function canonical(address) {
  const url = new URL(address);
  url.hash = '';
  if (/(^|\.)ebay\.(co\.uk|com)$/.test(url.hostname)) {
    const id = url.pathname.match(/\/itm\/(?:[^/]+\/)?(\d+)(?:\/|$)/)?.[1];
    if (id) {
      url.pathname = '/itm/' + id;
      for (const key of [...url.searchParams.keys()])
        if (key !== 'var') url.searchParams.delete(key);
    }
  }
  if (
    /(^|\.)aliexpress\.(com|co\.uk)$/.test(url.hostname) &&
    /\/item\/\d+\.html/.test(url.pathname)
  )
    for (const key of [...url.searchParams.keys()])
      if (!['sku_id', 'skuId'].includes(key)) url.searchParams.delete(key);
  for (const key of [...url.searchParams.keys()])
    if (/^(utm_|gclid$|fbclid$|srsltid$)/i.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  return url.href;
}

function uniqueLines(text) {
  return [...new Set(text.split(/\n+/).map(clean).filter(Boolean))].join('\n');
}
function schemaNodes(value) {
  if (Array.isArray(value)) return value.flatMap(schemaNodes);
  if (!value || typeof value !== 'object') return [];
  return [value, ...schemaNodes(value['@graph']), ...schemaNodes(value.mainEntity)];
}
function visible($, node) {
  const copy = node.clone();
  copy
    .find(
      'script,style,svg,iframe,noscript,nav,footer,header,.related,.related-products,[class*="recommend"],.product-box,.product-grid,.upsells,.cart-dropdown',
    )
    .remove();
  copy.find('br').replaceWith('\n');
  copy.find('p,div,li,tr,h1,h2,h3,h4,section,option,dt,dd').append('\n');
  return uniqueLines(copy.text());
}
function discoverLinks($, context, url) {
  const entries = [];
  context.find('a[href]').each((_, el) => {
    const a = $(el);
    if (
      a.parents('nav,footer,header,.related,.related-products,.upsells,[class*="recommend"]').length
    )
      return;
    const href = publicUrl(a.attr('href'), url);
    if (
      !href ||
      !/(?:\.pdf(?:[?#]|$)|install|manual|instructions|fitting.guide|anleitung|download.guide)/i.test(
        (a.text() || '') + ' ' + href,
      )
    )
      return;
    if (/\b(youtube|youtu\.be|vimeo|facebook)\b/i.test(new URL(href).hostname)) return;
    if (canonical(href) === canonical(url) || entries.some((e) => e.url === href)) return;
    entries.push({
      url: href,
      label: clean(a.text() || a.attr('title') || 'Fitting instructions').slice(0, 180),
    });
  });
  return entries.slice(0, 8);
}
function pounds(value) {
  return typeof value === 'number' || typeof value === 'string' ? String(value) : '';
}
export function inclusivePrice(text) {
  const lines = text.split('\n').map(clean);
  const quotes = [
    ...new Set(
      lines.flatMap((line) => {
        const match = line.match(
          /^£\s*[\d,]+(?:\.\d{2})?\s*\(?\s*(?:inc(?:luding)?[.\s]*VAT|VAT included)\s*\)?$/i,
        );
        return match ? [match[0]] : [];
      }),
    ),
  ];
  return quotes.length === 1 ? quotes[0] : '';
}
// A page from another site is only read when it is a sensible size: ordinary product pages and guides are far below these.
export const PAGE_LIMITS = { bytes: 2 * 1024 * 1024, nodes: 20000, children: 2000, depth: 100 };
export function loadPage(html) {
  const tooMuch = () => { throw new WorkshopError(422, 'This page is too complex to read. Upload the booklet instead.'); };
  if (html.length > PAGE_LIMITS.bytes) tooMuch();
  const $ = load(html), todo = [[$.root()[0], 0]];
  for (let seen = 0; todo.length; ) {
    const [node, depth] = todo.pop(), kids = node.children || [];
    if (++seen > PAGE_LIMITS.nodes || kids.length > PAGE_LIMITS.children || depth > PAGE_LIMITS.depth) tooMuch();
    for (const kid of kids) todo.push([kid, depth + 1]);
  }
  return $;
}
export function parsePage(html, url) {
  const $ = loadPage(html);
  const nodes = [];
  $('script[type="application/ld+json"]').each((_, tag) => {
    try {
      nodes.push(...schemaNodes(JSON.parse($(tag).text())));
    } catch {}
  });
  const title = clean(
    $('h1').first().text() || $('meta[property="og:title"]').attr('content') || $('title').text(),
  );
  const products = nodes.filter((x) =>
    [].concat(x['@type']).some((t) => /^(Product|ProductGroup)$/i.test(t)),
  );
  const primary = products.find(
    (x) =>
      fold(x.name) === fold(title) || (publicUrl(x.url) && canonical(x.url) === canonical(url)),
  );
  const path = new URL(url).pathname;
  const collection =
    !primary &&
    (products.length > 1 ||
      nodes.some((n) => [].concat(n['@type']).includes('CollectionPage')) ||
      (/\/(?:collections|product-category)(?:\/|$)/i.test(path) && !/\/products?\//i.test(path)));
  const listingEligible = !collection;
  const product = primary || (listingEligible ? products[0] : null) || {};
  const decoded = (value) => (typeof value === 'string' ? clean(load(value).text()) : '');
  const brand = decoded(product.brand?.name || product.brand || product.manufacturer?.name);
  const org = nodes.find((n) => [].concat(n['@type']).includes('Organization') && clean(n.name));
  const siteName = clean($('meta[property="og:site_name"]').attr('content'));
  const titleParts = clean($('title').text()).split(/\s[–|]\s/);
  const retailerSuffix = titleParts.length > 1 ? titleParts.at(-1) : '';
  const retailer =
    decoded(org?.name) ||
    (siteName && fold(siteName) !== fold(title) && fold(siteName) !== fold(product.name)
      ? siteName
      : '') ||
    (retailerSuffix.length <= 55 && !fold(title).includes(fold(retailerSuffix))
      ? retailerSuffix
      : '') ||
    new URL(url).hostname.replace(/^www\./, '');
  const sku = clean(String(product.mpn || product.sku || ''));
  const makerPartNumber = clean(String(product.mpn || ''));
  const offers = [].concat(product.offers || []).slice(0, 200);
  const priced = offers.filter((o) => o.priceCurrency === 'GBP' && o.price != null);
  const imageChoices = [].concat(
    $('meta[property="og:image:secure_url"]').attr('content') || [],
    product.image || [],
    $('.woocommerce-product-gallery img, [itemprop=image], .product-gallery img')
      .first()
      .attr('src') || [],
    $('meta[property="og:image"]').attr('content') || [],
  );
  const image =
    imageChoices
      .map((v) => publicUrl(typeof v === 'string' ? v : v?.url, url))
      .find((src) => src && !/\b(?:logo|placeholder|favicon)\b/i.test(new URL(src).pathname)) ||
    null;
  const root = $('main').first().length ? $('main').first() : $('body');
  const productLinks = new Map();
  if (collection) {
    function remember(href, label) {
      const link = publicUrl(href, url);
      if (!link || !clean(label) || new URL(link).hostname !== new URL(url).hostname) return;
      const key = canonical(link);
      if (key !== canonical(url) && !productLinks.has(key) && productLinks.size < 60)
        productLinks.set(key, { url: key, title: clean(label).slice(0, 200) });
    }
    for (const n of nodes.filter((n) => [].concat(n['@type']).includes('ItemList'))) {
      for (const el of [].concat(n.itemListElement || [])) {
        if (!el || typeof el !== 'object') continue;
        const item = el.item || el;
        remember(
          typeof item === 'string' ? item : item.url || item['@id'] || el.url,
          item.name || el.name,
        );
      }
    }
    root.find('a[href]').each((_, el) => {
      const a = $(el),
        href = a.attr('href');
      if (a.parents('nav,header,footer,aside').length) return;
      if (
        /\/products?\/[^/?#]+/i.test(href) ||
        a.closest('.product-thumb,.product-card,.product-item,.product-layout,li.product').length
      )
        remember(href, a.find('img').first().attr('alt') || a.text());
    });
  }
  const desc = product.description ? uniqueLines(load(String(product.description)).text()) : '';
  const focused = [
    '.woocommerce-product-details__short-description',
    '#tab-description',
    '#tab-specification',
    '[itemprop=description]',
    '.product__description',
    '.product-description',
    '.product_description',
    '.product-info',
    '.summary',
    '.x-item-description-child',
    '.x-item-condition-text',
    '.x-sellercard-atf',
    '.x-shipping-minview',
    '.x-returns-minview',
    '.ux-labels-values',
  ]
    .map((s) => visible($, root.find(s).first()))
    .filter(Boolean);
  const variants = root
    .find('select')
    .map((_, e) => visible($, $(e)))
    .get()
    .filter(
      (s) => s.length < 1600 && /£|colour|black|finish|carbon|variant|gloss|satin|matte/i.test(s),
    );
  const text = visible($, root);
  const vatQuote = inclusivePrice(text);
  const lines = text.split('\n');
  const relevant = lines.filter(
    (l) =>
      /[£]|(?:fit(?:s|ment|ting)?|compatib|replac|adhesive|clip.on|spoiler|mirror|gloss|matte|requires?|included|exclud|finish|model|part (?:no|number)|sku|protect|drill|body.style|years?|19\d\d|20\d\d|seller|feedback|positive|returns?|warranty|guarantee|pieces?|quantity|pack|shipping|delivery|material)/i.test(
        l,
      ) && !/credit|paypal|klarna|monthly installment|basket total/i.test(l),
  );
  const offerLines = priced.map(
    (o) => 'Product offer £' + pounds(o.price) + (o.name ? ' ' + o.name : ''),
  );
  const sellers = [
    ...new Set(offers.map((o) => decoded(o.seller?.name || o.offeredBy?.name)).filter(Boolean)),
  ];
  const policies = offers
    .flatMap((o) => [].concat(o.hasMerchantReturnPolicy || []))
    .flatMap((p) => {
      if (!['GB', 'UK', 'United Kingdom'].includes(p.applicableCountry)) return [];
      return [
        p.merchantReturnDays ? 'UK returns within ' + p.merchantReturnDays + ' days' : '',
        /MerchantReturnNotPermitted$/.test(p.returnPolicyCategory || '')
          ? 'Returns not permitted'
          : '',
      ].filter(Boolean);
    });
  const shipping = priced
    .flatMap((o) => [].concat(o.shippingDetails || []))
    .filter(
      (s) =>
        s.shippingDestination?.addressCountry === 'GB' &&
        s.shippingRate?.currency === 'GBP' &&
        s.shippingRate?.value != null &&
        !s.shippingConditions &&
        !s.eligibleTransactionVolume,
    );
  const evidence = uniqueLines(
    [
      title,
      clean(product.name),
      brand ? 'Manufacturer ' + brand : '',
      sku ? 'Part number ' + sku : '',
      makerPartNumber ? 'Manufacturer part number ' + makerPartNumber : '',
      ...sellers.map((s) => 'Seller ' + s),
      ...policies,
      product.color ? 'Colour ' + clean(product.color) : '',
      ...(vatQuote ? [vatQuote] : offerLines),
      ...shipping.map((s) => 'UK listed delivery £' + s.shippingRate.value),
      ...variants,
      desc.slice(0, 4500),
      ...focused.map((s) => s.slice(0, 3500)),
      ...relevant,
      text,
    ].join('\n'),
  ).slice(0, 28000);
  return {
    url: canonical(url),
    title: clean(product.name) || title,
    listingEligible,
    productLinks: [...productLinks.values()],
    retailer,
    manufacturer: brand,
    partNumber: sku,
    makerPartNumber,
    variantCount: priced.length,
    image,
    description: desc,
    evidence,
    links: discoverLinks($, root, url),
    pageText: text,
    vatQuote,
    checkedAt: new Date().toISOString(),
  };
}
export async function readPage(url) {
  const file = await remoteFile(url);
  if (
    !/html|xhtml/i.test(file.type) &&
    !/<(?:html|!doctype html|head)\b/i.test(file.buffer.toString('utf8', 0, 900))
  )
    throw new Error('Not a supplier page');
  return parsePage(file.buffer.toString('utf8'), file.url);
}
export function fromExtraction(result, title) {
  const url = publicUrl(result.url);
  if (!url || typeof result.raw_content !== 'string' || result.raw_content.length < 140)
    return null;
  const raw = result.raw_content;
  const headline = raw.match(/^#\s+(.+?)\s*$/m)?.[1];
  const sourceTitle = headline || (hasQuote(raw, title) ? title : '');
  if (!sourceTitle) return null;
  const links = [...raw.matchAll(/\[([^\]]{0,120})\]\((https?:\/\/[^\s)]+)\)/g)]
    .filter(
      (m) => /manual|instruction|\.pdf|fitting guide/i.test(m[1] + ' ' + m[2]) && publicUrl(m[2]),
    )
    .map((m) => ({ label: m[1], url: m[2] }));
  const lines = raw.split('\n').map(clean).filter(Boolean);
  const picked = lines.filter(
    (l) =>
      /£|fitment|compatib|includes|adhesive|20\d\d|gloss black|sku|part number|seller|feedback|returns|warranty|shipping|delivery|pieces|quantity/i.test(
        l,
      ) && l.length < 4200,
  );
  const productWords = fold(sourceTitle).match(/[a-z0-9]{4,}/g) || [];
  const productImage = [...raw.matchAll(/!\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)].find(
    (m) =>
      publicUrl(m[2]) &&
      !/logo|icon|avatar|badge/i.test(m[1]) &&
      productWords.filter((w) => fold(m[1]).includes(w)).length >= 2,
  );
  return {
    url: canonical(url),
    title: clean(sourceTitle),
    retailer: new URL(url).hostname.replace(/^www\./, ''),
    manufacturer: '',
    partNumber: '',
    image: productImage?.[2] || null,
    evidence: uniqueLines([headline || '', ...picked, raw].join('\n')).slice(0, 18000),
    pageText: raw,
    vatQuote: inclusivePrice(raw),
    links: links.slice(0, 6),
    checkedAt: new Date().toISOString(),
  };
}
