import { canonical, clean, fold, fromExtraction } from './sources.mjs';
import { publicUrl, publicMessage, SEARCH_MESSAGES, WorkshopError } from './providers.mjs';

export const sourceDefinitions = [
  { id: 'ebay', label: 'eBay UK', includeDomains: ['ebay.co.uk'], limit: 10 },
  {
    id: 'aliexpress',
    label: 'AliExpress',
    includeDomains: ['aliexpress.com', 'aliexpress.co.uk'],
    limit: 10,
  },
  { id: 'retailers', label: 'UK specialists', limit: 16 },
];
export function sourceOf(url) {
  const host = new URL(url).hostname;
  if (/(^|\.)ebay\.(co\.uk|com)$/.test(host)) return 'ebay';
  if (/(^|\.)aliexpress\.(com|co\.uk)$/.test(host)) return 'aliexpress';
  return 'retailers';
}
export function searchWords(car, mod, hints = '') {
  const normal = car.replace(/\b([2-5])[ -]?(doors?|drs?)\b/gi, '$1-door').replace(/[,;]/g, ' ');
  const words = new Map();
  for (const word of clean([normal, mod, hints].filter(Boolean).join(' ')).split(' '))
    if (!words.has(word.toLowerCase())) words.set(word.toLowerCase(), word);
  return [...words.values()].join(' ');
}
export function synonyms(mod) {
  if (/spoiler/i.test(mod)) {
    if (/extension|lip|cap/i.test(mod)) return 'spoiler extension lip cap';
    return 'rear roof spoiler wing';
  }
  if (/mirror.*caps?/i.test(mod)) return 'wing mirror caps covers';
  if (/splitter/i.test(mod)) return 'front splitter lip';
  return '';
}
export function searchQueries(car, mod, hints = '') {
  const generation = /\b(?:mk\s?\d+|[efg]\d{2}|\d[a-z])\b/i.test(car + ' ' + hints);
  const base = car.replace(/\b([2-5]|three|four|five)[ -]?(doors?|drs?)\b/gi, '');
  const concise = generation ? base.replace(/\b(?:19|20)\d{2}\b/g, '') : base;
  const primary = searchWords(concise, mod.replace(/\brear\s+roof\s+/gi, 'roof '), hints);
  const broadCar = concise.replace(
    /\b(?:sportback|hatchback|hatch|sedan|saloon|convertible|cabriolet|coupe|estate)\b/gi,
    '',
  );
  const part = /spoiler/i.test(mod)
    ? 'spoiler'
    : /mirror.*cap/i.test(mod)
      ? 'mirror covers'
      : /splitter/i.test(mod)
        ? 'splitter lip'
        : mod;
  const variants = /spoiler/i.test(mod) ? 'spoiler extension cap' : synonyms(mod);
  return [
    ...new Set([
      primary,
      searchWords(broadCar, part + ' buy', hints),
      ...(variants ? [searchWords(concise, variants, hints)] : []),
    ]),
  ];
}
export function marketplaceSearch(id, query) {
  const url = new URL(
    id === 'ebay'
      ? 'https://www.ebay.co.uk/sch/i.html'
      : 'https://www.aliexpress.com/w/wholesale.html',
  );
  url.searchParams.set(id === 'ebay' ? '_nkw' : 'SearchText', query);
  if (id === 'ebay') url.searchParams.set('_sacat', '0');
  return url.href;
}
function ranges(text) {
  return [
    ...fold(text).matchAll(/\b((?:19|20)\d{2})\s*(?:-|to)\s*((?:19|20)\d{2}|\d{2})\b(?!-\d)/g),
  ]
    .map(([, a, b]) => [+a, +(b.length === 2 ? a.slice(0, 2) + b : b)])
    .filter(([a, b]) => b >= a);
}
const numberWords = { three: '3', five: '5' };
// Generation codes: "Mk7" style and BMW/MINI style chassis codes such as F20 or G30.
export function generationsOf(text) {
  const label = fold(text);
  return new Set([
    ...[...label.matchAll(/\bmk\s?(\d+)\b/g)].map((m) => 'mk' + m[1]),
    ...[...label.matchAll(/\b([efg]\d{2})\b/g)].map((m) => m[1]),
  ]);
}
// Door counts named in a text: "3-door", "five door", "3/5 door", "3 & 5 door".
export function doorsOf(text) {
  const label = fold(text).replace(/\b(three|five)\b(?=[ -]?(?:doors?|drs?)\b)/g, (w) => numberWords[w]);
  const doors = new Set();
  for (const m of label.matchAll(/\b([35](?:\s*[+/&,]\s*[35])*)[ -]?(?:doors?|drs?)\b/g))
    for (const n of m[1].match(/[35]/g)) doors.add(n);
  return doors;
}
export function hasBodyStyle(text) {
  return (
    doorsOf(text).size > 0 ||
    /\b(?:hatchback|hatch|sportback|saloon|sedan|estate|wagon|avant|touring|coupe|convertible|cabriolet)\b/.test(
      fold(text),
    )
  );
}
// "pre" for pre-facelift wording, "post" for facelift/LCI wording, "" when the text does not say.
export function faceliftOf(text) {
  const label = fold(text);
  if (/\b(?:pre|before)[ -]?(?:lci|facelift)\b|\bnon[ -]?(?:lci|facelift)\b/.test(label)) return 'pre';
  if (/\b(?:post[ -]?)?(?:lci|facelift(?:ed)?)\b/.test(label)) return 'post';
  return '';
}
export function conflictsWithCar(car, text) {
  const label = fold(text);
  if (!label || /\b(?:except|excluding|excludes|not|without)\b/.test(label)) return false;
  if (
    /sportback|hatchback|[35][ -]?door/i.test(car) &&
    /\b(?:sedan|saloon|cabriolet|convertible)\b/.test(label) &&
    !/sportback|hatchback|[35][ -]?door/.test(label)
  )
    return true;
  const carDoors = doorsOf(car),
    labelDoors = doorsOf(label);
  if (carDoors.size === 1 && labelDoors.size && ![...carDoors].some((n) => labelDoors.has(n)))
    return true;
  const carGens = generationsOf(car),
    labelGens = generationsOf(label);
  if (carGens.size && labelGens.size && ![...carGens].some((g) => labelGens.has(g))) return true;
  const carFace = faceliftOf(car),
    labelFace = faceliftOf(label);
  if (carFace && labelFace && carFace !== labelFace) return true;
  const family = fold(car).match(/\b(\d+)[ -]?series\b/)?.[1];
  const families = [...label.matchAll(/\b(\d+)[ -]?series\b/g)].map((m) => m[1]);
  if (family && families.length && !families.includes(family) && !/\d\s*[/,&]\s*\d/.test(label))
    return true;
  const year = [...new Set(car.match(/\b(?:19|20)\d{2}\b/g) || [])],
    windows = ranges(label);
  return (
    year.length === 1 &&
    windows.length > 0 &&
    !windows.some(([lo, hi]) => +year[0] >= lo && +year[0] <= hi)
  );
}
export function yearCovered(car, text) {
  const year = [...new Set(car.match(/\b(?:19|20)\d{2}\b/g) || [])],
    windows = ranges(text);
  return year.length === 1 && windows.some(([lo, hi]) => +year[0] >= lo && +year[0] <= hi);
}
function accessScreen(page) {
  return (
    /\/(?:splashui\/challenge|cdn-cgi|errors\/validateCaptcha|punish)/i.test(
      new URL(page.url).pathname,
    ) ||
    /^(?:checking your browser|just a moment|robot check|access denied|pardon our interruption|verify you are human|security checkpoint|attention required|sign in|login)/i.test(
      clean(page.title),
    )
  );
}
function indexPage(url) {
  const path = new URL(url).pathname,
    source = sourceOf(url);
  if (source === 'ebay') return !/^\/itm\//.test(path);
  if (source === 'aliexpress') return !/\/item\/\d+\.html/.test(path);
  return false;
}
export function relevance(page, car, mod) {
  const text = fold(page.title + ' ' + new URL(page.url).pathname).replace(/[^a-z0-9]+/g, ' ');
  const score = (input) =>
    (fold(input).match(/[a-z0-9]{2,}/g) || []).reduce((n, t) => n + Number(text.includes(t)), 0);
  return (
    3 * score(mod) + score(car) + Number(Boolean(page.partNumber)) + Number(Boolean(page.image))
  );
}
// Only messages written for users may reach the page. Anything else gets a plain fallback.
// Outside-service failures get plain words that never name the service (see PUBLIC_MESSAGES).
export const userMessage = (error, fallback = 'This source could not be searched just now. Try again shortly.') =>
  publicMessage(error, fallback, SEARCH_MESSAGES);
export function exclude(stat, reason, count = 1) {
  stat.exclusions[reason] = (stat.exclusions[reason] || 0) + count;
}
function listingKey(address) {
  const url = new URL(canonical(address));
  url.pathname = url.pathname.replace(/\/+$/, '') || '/';
  return url.href;
}
function select(hits, stat, car, mod, seen, limit) {
  const unique = new Map();
  for (const hit of hits) {
    const raw = publicUrl(hit.url);
    if (!raw) continue;
    const url = canonical(raw);
    const key = listingKey(url);
    if (unique.has(key)) continue;
    unique.set(key, { url, title: clean(hit.title).slice(0, 260) });
  }
  stat.candidates += unique.size;
  const options = [];
  for (const hit of unique.values()) {
    const key = listingKey(hit.url);
    if (seen.has(key)) {
      exclude(stat, 'duplicate listing');
      continue;
    }
    seen.add(key);
    const host = new URL(hit.url).hostname;
    if (
      sourceOf(hit.url) !== stat.id ||
      /(^|\.)(tavily\.com|youtube\.com|youtu\.be|facebook\.com|instagram\.com|reddit\.com|pinterest\.com|tiktok\.com|wikipedia\.org|amazon\.(co\.uk|com)|alibaba\.com|etsy\.com)$/.test(
        host,
      ) ||
      (stat.id === 'retailers' && /(?:^|\.)ebay\./.test(host))
    ) {
      exclude(stat, 'outside source');
      continue;
    }
    if (
      indexPage(hit.url) ||
      new URL(hit.url).pathname === '/' ||
      /\.(pdf|jpe?g|png|webp)$/i.test(new URL(hit.url).pathname)
    ) {
      exclude(stat, 'search or non-product page');
      continue;
    }
    if (conflictsWithCar(car, hit.title)) {
      exclude(stat, 'different model or year');
      continue;
    }
    const part = /spoiler/i.test(mod)
      ? /spoiler|\bwings?\b/i
      : /mirror.*caps?/i.test(mod)
        ? /mirror|cap|cover/i
        : /splitter/i.test(mod)
          ? /splitter|lip/i
          : null;
    if (
      part &&
      hit.title &&
      !part.test(hit.title + ' ' + new URL(hit.url).pathname) &&
      !/\/collections\/|\/product-category\//.test(hit.url)
    ) {
      exclude(stat, 'different part or non-product page');
      continue;
    }
    options.push(hit);
  }
  options.sort((a, b) => relevance(b, car, mod) - relevance(a, car, mod));
  // Marketplace sellers share a domain. Keep their separate listings in the shortlist.
  const hosts = new Map(),
    picked = [];
  for (const c of options) {
    const host = new URL(c.url).hostname;
    if (picked.length >= limit || (stat.id === 'retailers' && (hosts.get(host) || 0) >= 4)) {
      exclude(stat, 'candidate limit');
      continue;
    }
    hosts.set(host, (hosts.get(host) || 0) + 1);
    picked.push(c);
  }
  return picked;
}
async function readCandidates(providers, loadPage, candidates, stat) {
  const pages = [],
    failed = [];
  const settled = await Promise.allSettled(candidates.map((c) => loadPage(c.url)));
  for (const [i, r] of settled.entries()) {
    if (
      r.status === 'rejected' ||
      !r.value ||
      typeof r.value.url !== 'string' ||
      typeof r.value.evidence !== 'string' ||
      accessScreen(r.value) ||
      (r.value.evidence.length < 90 && r.value.listingEligible !== false)
    )
      failed.push(candidates[i]);
    else pages.push(r.value);
  }
  const unresolved = new Map(failed.map((c) => [listingKey(c.url), c]));
  if (failed.length) {
    try {
      for (const raw of await providers.extract(failed.map((c) => c.url))) {
        const url = publicUrl(raw.url),
          match = url && unresolved.get(listingKey(url));
        if (!match) continue;
        const page = fromExtraction(raw, match.title);
        if (page && !accessScreen(page)) {
          pages.push(page);
          unresolved.delete(listingKey(url));
        }
      }
    } catch (error) {
      stat.message = userMessage(error, 'Some pages could not be read.');
    }
  }
  if (unresolved.size) exclude(stat, 'page blocked or unreadable', unresolved.size);
  return pages;
}
export async function discoverSource(
  providers,
  loadPage,
  definition,
  car,
  mod,
  query,
  recent = [],
) {
  const queries = [].concat(query).map((q) => q + (definition.id === 'retailers' ? ' UK' : ''));
  const stat = {
    id: definition.id,
    label: definition.label,
    query: queries[0],
    queries,
    candidates: 0,
    checked: 0,
    usable: 0,
    exclusions: {},
    status: 'ok',
    searchUrl: definition.id === 'retailers' ? null : marketplaceSearch(definition.id, queries[0]),
  };
  const seen = new Set();
  let hits = [];
  const searches = await Promise.allSettled(
    queries.map((q) =>
      providers.search(q, 20, {
        depth: 'advanced',
        includeDomains: definition.includeDomains,
        excludeDomains: definition.excludeDomains,
      }),
    ),
  );
  for (const result of searches) {
    if (result.status === 'fulfilled') hits.push(...result.value);
    else stat.message = userMessage(result.reason);
  }
  if (searches.some((r) => r.status === 'rejected'))
    stat.status = searches.every((r) => r.status === 'rejected') ? 'unavailable' : 'partial';
  const known = recent.filter((x) => sourceOf(x.url) === definition.id);
  const candidates = select([...known, ...hits], stat, car, mod, seen, definition.limit);
  const pages = await readCandidates(providers, loadPage, candidates, stat);
  const children = pages
    .filter((p) => p.listingEligible === false)
    .flatMap((p) => p.productLinks || []);
  if (children.length)
    pages.push(
      ...(await readCandidates(
        providers,
        loadPage,
        select(children, stat, car, mod, seen, 6),
        stat,
      )),
    );
  const selected = new Map();
  for (const page of pages) {
    if (page.listingEligible === false) {
      exclude(stat, 'collection page');
      continue;
    }
    if (sourceOf(page.url) !== definition.id || indexPage(page.url)) {
      exclude(stat, 'search or non-product page');
      continue;
    }
    if (conflictsWithCar(car, page.title)) {
      exclude(stat, 'different model or year');
      continue;
    }
    if (
      stat.id === 'retailers' &&
      !/\.uk$/i.test(new URL(page.url).hostname) &&
      !/£|\bGBP\b|UK delivery|United Kingdom/i.test(page.evidence)
    ) {
      exclude(stat, 'UK availability unconfirmed');
      continue;
    }
    const url = listingKey(page.url);
    if (selected.has(url)) {
      exclude(stat, 'duplicate listing');
      continue;
    }
    selected.set(url, { ...page, source: definition.id });
  }
  stat.checked = selected.size;
  return {
    pages: [...selected.values()].sort((a, b) => relevance(b, car, mod) - relevance(a, car, mod)),
    stat,
  };
}
