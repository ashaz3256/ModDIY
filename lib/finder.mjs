import { estimate, parsePence } from '../public/costs.js';
import { fingerprint, canonical, clean, fold, hasQuote, readPage } from './sources.mjs';
import {
  discoverSource,
  sourceDefinitions,
  searchQueries,
  conflictsWithCar,
  doorsOf,
  exclude,
  faceliftOf,
  generationsOf,
  hasBodyStyle,
  marketplaceSearch,
  userMessage,
  yearCovered,
} from './discovery.mjs';
import { describeOffer, deliveryCautions, itemLabel } from './offer-details.mjs';
import { WorkshopError } from './providers.mjs';
import { affiliateRules, affiliateUrl } from './affiliate.mjs';
import { checkWheelFit, isWheelSearch, listingWheelSpec, wheelFitCard } from './wheel-fit.mjs';

const searchTTL = 8 * 60 * 1000;
const savedStaleMs = 7 * 24 * 60 * 60 * 1000;
const identity = (car, url, sku, variant) =>
  fingerprint(JSON.stringify([fold(car), canonical(url), fold(sku), fold(variant)]));
const limited = (value, n) => clean(value).slice(0, n);
const list = (value) => (Array.isArray(value) ? value : []);
const shippingRow = {
  id: 'delivery',
  group: 'delivery',
  label: 'Delivery',
  quantity: 1,
  unit: 'order',
  unitPence: null,
};

export function savedProduct(catalogue) {
  const kit = catalogue.kits[0],
    vehicle = catalogue.vehicles.find((v) => v.id === kit.selection.vehicle_id);
  const car =
    vehicle.description ||
    [vehicle.year, vehicle.name, vehicle.generation, vehicle.body].filter(Boolean).join(' ');
  const mod = kit.finishName + ' ' + kit.modName.toLowerCase();
  const id = identity(car, kit.supplier.url, kit.partNumber, kit.finishName);
  return {
    id,
    car,
    mod,
    name: kit.name,
    retailer: kit.supplier.name,
    url: kit.supplier.url,
    manufacturer: kit.brand,
    partNumber: kit.partNumber,
    variant: kit.finishName,
    method: kit.method,
    methodSummary: kit.description,
    photos: [...kit.photos].reverse(),
    checkedAt: kit.supplier.checkedOn + 'T12:00:00Z',
    saved: true,
    pricePence: kit.costs[0].unitPence,
    fit: {
      status: 'conditional',
      why: kit.fitment.match,
      question: kit.fitment.question || kit.fitment.check,
      evidence: kit.fitment.check,
    },
    equipmentCodes: kit.fitment.equipmentCodes,
    contents: kit.contents.map((i) => i.quantity + ' × ' + i.name),
    costs: kit.costs,
    guideData: kit.guide,
    evidence: kit.fitment.match + ' ' + kit.fitment.check + ' ' + kit.description,
    links: [],
    priceEvidence:
      kit.costs[0].unitPence == null ? '' : '£' + (kit.costs[0].unitPence / 100).toFixed(2),
  };
}

const extractInstructions = `Extract car-mod offers from listing pages with numbered lines. Return JSON {"products":[...],"excluded":[{"index":0,"reason":"different fitment|wrong part or finish|not a listing|insufficient evidence"}]}. Account for every page. Use only supplied evidence.
For each product return {index,manufacturer,partNumber,mpn,mpnLine,variant,kind,kindLine,fitStatus:"listed"|"conditional"|"unconfirmed",fitWhy,fitLine,question,methodLine,priceLine,priceQuote,surchargeQuote,variantPriceLine,pack,packLine,material,materialLine,contents:[{label,line}],requirements:[{label,group:"tools"|"extras",included,line}],deliveryLine,deliveryTimeLine,seller,sellerLine,sellerFeedback:{positivePercent,count,line},returnsLine,warrantyLine}. Omit absent fields. Each Line is the supplied integer line number, not a quote you rewrite. Values such as variant, pack, material and seller must occur in the cited line. Keep fitWhy under 90 characters and question under 120.
Use the original car for fitment. Unknown trim is NOT a base/standard trim. Example: a listing for A3 S-Line and a user who just said A3 is a conditional match; ask whether they have S-Line. Likewise ask about the existing spoiler if needed. Exclude explicit incompatible years, body styles and finishes. A broad spoiler request includes full spoilers, wings, extensions and lips; label their actual type. Only an explicit full/replacement-only request excludes extensions.
Price is the GBP sale price for the selected finish and pack. No from/range, coupon, finance or accessory prices. priceQuote can select a short exact GBP amount from priceLine when that line has multiple numbers; otherwise omit it. AliExpress and multi-variant prices need variantPriceLine tying finish, pack quantity and price together. Otherwise price stays unknown. mpn is the manufacturer part number, not an internal shop SKU. Requirements are physical tools/supplies, never trims or services.
Delivery must apply to the UK. Thresholds, regions, conflicting rates or checkout estimates are unknown. Seller feedback requires BOTH percentage and count explicitly in the seller line, never Google/product stars, reviews or units sold. Cite actual returns and warranty terms, not navigation headings, certifications, price guarantees or new condition. No inferred quality.`;

function quotePence(text) {
  const s = clean(text).replace(/(\d),(\d{3})\b/g, '$1$2');
  const amounts = [...s.matchAll(/(?:£\s*|GBP\s*)(\d+(?:\.\d{1,2})?)(?!\d|\.\d)/gi)];
  if (
    amounts.length !== 1 ||
    /from\s*(?:£|GBP)|monthly|per month|ex(?:cl(?:uding)?)?\.?\s*VAT/i.test(s)
  )
    return null;
  try {
    return parsePence(amounts[0][1]);
  } catch {
    return null;
  }
}
function verifiedPrice(page, claim) {
  if (!hasQuote(page.evidence, claim.priceQuote)) return null;
  const priceLine = page.evidence.split('\n').find((line) => hasQuote(line, claim.priceQuote));
  if (
    priceLine &&
    /(?:from\s*£|£\s*\d[\d,.]*\s*[-–]\s*£|first order|new (?:user|customer)|with coupon)/i.test(
      priceLine,
    )
  )
    return null;
  if (page.source === 'aliexpress' || (page.variantCount || 0) > 1) {
    if (
      !hasQuote(page.evidence, claim.variantPriceQuote) ||
      !hasQuote(claim.variantPriceQuote, claim.variant) ||
      !hasQuote(claim.variantPriceQuote, claim.pack) ||
      !hasQuote(claim.variantPriceQuote, claim.priceQuote)
    )
      return null;
  }
  const basic = quotePence(claim.priceQuote);
  if (basic == null) return null;
  const amounts = [
    ...(priceLine || '')
      .replace(/(\d),(\d{3})\b/g, '$1$2')
      .matchAll(/(?:£\s*|GBP\s*)(\d+(?:\.\d{1,2})?)(?!\d|\.\d)/gi),
  ];
  if (
    !amounts.some((m) => {
      try {
        return parsePence(m[1]) === basic;
      } catch {
        return false;
      }
    })
  )
    return null;
  if (claim.surchargeQuote) {
    if (
      !hasQuote(page.evidence, claim.surchargeQuote) ||
      !/\+\s*(£|GBP)/i.test(claim.surchargeQuote)
    )
      return null;
    const extra = quotePence(claim.surchargeQuote);
    return extra == null ? null : basic + extra;
  }
  // A printed option uplift cannot silently turn into the base kit price.
  const variant = fold(claim.variant);
  const uncounted = page.evidence
    .split('\n')
    .some(
      (line) => variant && fold(line).includes(variant) && line.length < 180 && /\+\s*£/.test(line),
    );
  return uncounted ? null : basic;
}
function verifiedFit(page, claim, car) {
  const tokens = fold(car).match(/[a-z][a-z0-9]+/g) || [];
  const quote = fold(claim.fitQuote);
  const namesCar = tokens.some((token) => quote.includes(token));
  const carSpecific =
    tokens.some((token) => fold(page.title).includes(token)) &&
    /\b(?:19\d{2}|20\d{2}|mk\s?\d|only|except|equipped|with|without)\b/i.test(quote);
  const supported = hasQuote(page.evidence, claim.fitQuote) && (namesCar || carSpecific);
  let status =
    supported && ['listed', 'conditional'].includes(claim.fitStatus)
      ? claim.fitStatus
      : 'unconfirmed';
  let trimQuestion = '';
  const trims = [
    [/\bs[ -]?line\b/i, 'S-Line', /\ba3\b/i],
    [/\bm[ -]?sport\b/i, 'M Sport', /bmw/i],
  ];
  for (const [pattern, label, family] of trims) {
    if (!supported || !family.test(car) || !pattern.test(claim.fitQuote)) continue;
    if (!pattern.test(car)) {
      status = 'conditional';
      trimQuestion =
        'Does your car have ' + label + ' trim? Check the listing condition before buying.';
    } else if (
      new RegExp(
        '(?:not (?:compatible|suitable)|non[ -]?|exclud(?:e|es|ing)?|except|without).{0,30}' +
          pattern.source,
        'i',
      ).test(claim.fitQuote)
    )
      status = 'incompatible';
  }
  // A listed fit must name the car's generation (or a year window covering it) and, when the car states a
  // body style, a body style. Otherwise the shopper is asked rather than told it fits.
  const evidenceText = claim.fitQuote + ' ' + page.title;
  const carGens = [...generationsOf(car)];
  if (status === 'listed' && supported) {
    const named = generationsOf(evidenceText);
    if (carGens.length && !carGens.some((g) => named.has(g)) && !yearCovered(car, claim.fitQuote)) {
      status = 'conditional';
      trimQuestion = 'Does the listing cover the ' + carGens.join('/').toUpperCase() + ' generation? Confirm with the retailer.';
    } else if (doorsOf(car).size && !hasBodyStyle(evidenceText)) {
      status = 'conditional';
      trimQuestion =
        'Does this fit the ' + [...doorsOf(car)].join('/') + '-door body? Confirm with the retailer.';
    } else if (faceliftOf(claim.fitQuote) && !faceliftOf(car)) {
      status = 'conditional';
      trimQuestion =
        'Is your car ' +
        (faceliftOf(claim.fitQuote) === 'pre' ? 'pre-facelift (pre-LCI)' : 'a facelift (LCI)') +
        '? The listing is specific to that version.';
    }
  }
  return {
    status,
    why: supported
      ? status === 'conditional'
        ? 'The listing specifies “' +
          limited(claim.fitQuote, 220) +
          '”. Confirm this configuration.'
        : limited(claim.fitWhy, 330) || clean(claim.fitQuote)
      : 'The listing does not establish fitment for this car.',
    evidence: supported ? limited(claim.fitQuote, 420) : '',
    question:
      status === 'listed'
        ? ''
        : trimQuestion ||
          limited(claim.question, 220) ||
          'Can the retailer confirm this variant against your VIN and existing part?',
  };
}
// Wheels: compare the listing's bolt pattern and centre bore with the sourced figures for the car (lib/wheel-fit.mjs).
// Returns false when the wheel cannot fit and the listing does not claim this car. A wheel that only states a matching
// bolt pattern becomes a "check" offer (never "listed": width and offset are not checked).
function applyWheelCheck(p, car, page) {
  const wheel = checkWheelFit(car, page.title + '\n' + page.evidence);
  const claimsCar = ['listed', 'conditional'].includes(p.fit.status) && p.fit.evidence;
  if (wheel.status === 'wont-fit' && !claimsCar) return false;
  p.wheelFit = wheelFitCard(wheel);
  if (wheel.status === 'wont-fit')
    p.fit = { ...p.fit, status: 'conditional', question: wheel.headline + '. Ask the seller to confirm before you buy.' };
  else if (p.fit.status === 'listed' && wheel.status === 'check')
    p.fit = { ...p.fit, status: 'conditional', question: wheel.headline + '.' };
  else if (!p.fit.evidence && ['match', 'rings'].includes(wheel.status)) {
    const line = page.evidence
      .split('\n')
      .find((l) => l.length < 400 && listingWheelSpec(l).pcds.includes(wheel.car.pcd));
    if (line)
      p.fit = {
        status: 'conditional',
        why: wheel.headline + '. Width, offset (ET) and tyre size are not checked.',
        evidence: limited(line, 420),
        question: 'Check the width, offset (ET) and tyre size suit your car with the seller.',
      };
  }
  return true;
}
function makeProduct(car, mod, page, claim) {
  const field = (v) => (hasQuote(page.evidence, v) ? limited(v, 160) : '');
  const partNumber = field(claim.partNumber) || page.partNumber;
  const variant = field(claim.variant);
  if (
    page.vatQuote &&
    (page.variantCount || 0) <= 1 &&
    claim.priceQuote &&
    hasQuote(page.evidence, claim.priceQuote)
  )
    claim.priceQuote = page.vatQuote;
  const pricePence = verifiedPrice(page, claim);
  const id = identity(car, page.url, partNumber, variant);
  const contents = list(claim.contents)
    .filter(
      (i) =>
        i?.label &&
        itemLabel(i.label) &&
        hasQuote(page.evidence, i.quote) &&
        (fold(i.label).match(/[a-z]{3,}/g) || []).some((word) => fold(i.quote).includes(word)),
    )
    .map((i) => limited(i.label, 160));
  const rows = [
    {
      id: 'kit',
      group: 'kit',
      label: 'Selected product',
      quantity: 1,
      unit: 'kit',
      unitPence: pricePence,
    },
  ];
  const seen = new Set(contents.map(fold));
  for (const item of list(claim.requirements)) {
    const label = limited(item?.label, 130);
    if (!label || seen.has(fold(label)) || item.included || !hasQuote(page.evidence, item.quote))
      continue;
    const quantity =
      Number.isInteger(item.quantity) &&
      item.quantity > 1 &&
      item.quantity < 100 &&
      new RegExp(
        '\\b' +
          item.quantity +
          '\\s*(?:x|×|' +
          label.split(/\s+/)[0].replace(/[^a-z0-9]/gi, '') +
          ')',
        'i',
      ).test(item.quote)
        ? item.quantity
        : 1;
    const price =
      hasQuote(page.evidence, item.unitPriceQuote) && hasQuote(item.unitPriceQuote, label)
        ? quotePence(item.unitPriceQuote)
        : null;
    seen.add(fold(label));
    rows.push({
      id: 'item-' + fingerprint(fold(label)).slice(0, 8),
      group: item.group === 'tools' ? 'tools' : 'extras',
      label,
      quantity,
      unit: 'item',
      unitPence: price,
    });
  }
  if (
    !(
      claim.requirementsComplete === true &&
      /no (?:additional |extra |special )?(?:tools|supplies|parts) (?:are )?(?:needed|required)|(?:everything|all (?:the )?tools) (?:is |are )?included/i.test(
        page.evidence,
      )
    )
  ) {
    rows.push({
      id: 'other-supplies',
      group: 'check',
      label: 'Other fitting supplies',
      quantity: 1,
      unit: 'check with retailer',
      unitPence: null,
    });
  }
  const delivery = { ...shippingRow };
  if (hasQuote(page.evidence, claim.deliveryQuote) && !deliveryCautions(page).length) {
    const line = clean(claim.deliveryQuote);
    if (
      !/over|orders above|from|minimum|free when|collection|postcode|depend|calculated|estimated|starting|selected (?:areas|orders)/i.test(
        line,
      ) &&
      (!page.source || /\bUK\b|United Kingdom|Royal Mail|GBP/i.test(line))
    )
      delivery.unitPence = /free (?:UK |standard )?(?:delivery|shipping)/i.test(line)
        ? 0
        : quotePence(line);
  }
  rows.push(delivery);
  const product = {
    id,
    car,
    mod,
    url: page.url,
    name: page.title,
    retailer: page.retailer,
    manufacturer: field(claim.manufacturer) || page.manufacturer,
    partNumber,
    variant,
    pricePence,
    priceEvidence:
      pricePence == null
        ? ''
        : [claim.priceQuote, claim.surchargeQuote].filter(Boolean).join(' + '),
    method:
      hasQuote(page.evidence, claim.methodQuote) &&
      /adhesi|tape|bond|clip|bolt|screw|replace|mount|attach|drill|glue|silicone|stick/i.test(
        claim.methodQuote,
      )
        ? limited(claim.methodQuote, 180)
        : '',
    methodEvidence: field(claim.methodQuote),
    fit: verifiedFit(page, claim, car),
    photos: page.image
      ? [
          {
            url: '/api/products/' + id + '/photo',
            label: 'Product photo',
            alt: page.title,
            source: page.url,
          },
        ]
      : [],
    image: page.image,
    listingCautions: [
      ...new Set(
        page.evidence
          .split('\n')
          .map(clean)
          .filter(
            (line) =>
              line.length < 245 &&
              /(?:qualified (?:professional|fitter)|professional (?:installation|fitting) (?:is |only|required|recommended)|installation by a specialist|do not remove the (?:factory |protective )?film|removal of the protective film will)/i.test(
                line,
              ),
          ),
      ),
    ].slice(0, 4),
    checkedAt: page.checkedAt,
    contents: [...new Set(contents)],
    costs: rows,
    evidence: page.evidence,
    links: page.links,
    saved: false,
  };
  return { ...product, ...describeOffer(page, claim, product) };
}

function failedLane(definition, query, error) {
  const queries = [].concat(query);
  return {
    pages: [],
    stat: {
      id: definition.id,
      label: definition.label,
      query: queries[0],
      queries,
      candidates: 0,
      checked: 0,
      usable: 0,
      exclusions: {},
      status: 'unavailable',
      message: userMessage(error),
      searchUrl: definition.id === 'retailers' ? null : marketplaceSearch(definition.id, queries[0]),
    },
  };
}

export function productCard(p, affiliate) {
  const { evidence, links, guideData, image, costs, equipmentCodes, ...card } = p;
  const outboundUrl = affiliate?.size ? affiliateUrl(affiliate, p.url) : null;
  return {
    ...card,
    sourceManual: links?.[0]?.url || null,
    ...(outboundUrl ? { outboundUrl, affiliate: true } : {}),
  };
}
export function costSheet(product, owned = [], overrides = {}, guideItems = []) {
  const own = new Set(list(owned).slice(0, 45));
  const prices = {};
  const knownLabels = new Set(product.costs.map((row) => fold(row.label)));
  const sourced = guideItems.filter((row) => !knownLabels.has(fold(row.label)));
  const base = [
    ...product.costs.filter((r) => !['check', 'delivery'].includes(r.group)),
    ...sourced,
    ...product.costs.filter((r) => ['check', 'delivery'].includes(r.group)),
  ];
  const items = base.map((item) => {
    const isOwned = ['tools', 'extras'].includes(item.group) && own.has(item.id);
    if (isOwned) prices[item.id] = 0;
    else if (
      Number.isSafeInteger(overrides?.[item.id]) &&
      overrides[item.id] >= 0 &&
      overrides[item.id] <= 99999999
    )
      prices[item.id] = overrides[item.id];
    return { ...item, owned: isOwned };
  });
  const result = estimate(items, prices);
  return {
    rows: result.rows,
    contents: product.contents,
    knownTotal: result.knownTotal,
    unknown: result.unknown.map((r) => r.label),
    complete: result.unknown.length === 0,
    checkedAt: product.checkedAt,
  };
}

export function createFinder(
  catalogue,
  providers,
  store,
  {
    loadPage = readPage,
    now = Date.now,
    searchBudgetMs = 240000,
    extractionConcurrency = 3,
    affiliate = affiliateRules(),
    savedFreshMs = 0, // the server passes hours; 0 = only use saved results when live search finds nothing
  } = {},
) {
  const saved = savedProduct(catalogue),
    cache = new Map(),
    pending = new Map();
  async function product(id) {
    const record = id === saved.id ? saved : await store.get('product', id);
    if (!record)
      throw new WorkshopError(404, 'This product record is unavailable. Run the search again.');
    return record;
  }
  async function extractListings(car, mod, pages, stats) {
    const packet = pages.map((p, index) => {
      const all = p.evidence.split('\n').map(clean).filter(Boolean);
      const short = all.filter((s) => s.length < 650);
      const facts = short.filter((s) =>
        /£|GBP|20\d{2}|199\d|fit|adhes|tape|clips?|replace|gloss|finish|inclu|delivery|postage|shipping|returns?|warranty|feedback|positive|seller|ABS|carbon|piece|pair|pack|MPN|part number/i.test(
          s,
        ),
      );
      // Reserve room for postage and seller facts even on navigation-heavy pages.
      const policy = facts.filter((s) =>
        /feedback|positive|seller|delivery|postage|shipping|returns?|warranty/i.test(s),
      );
      const carWords = fold(car).match(/[a-z0-9]{2,}/g) || [];
      const fitLines = short
        .filter((s) => carWords.filter((w) => fold(s).includes(w)).length >= 2)
        .sort(
          (a, b) =>
            Number(/\bfit|\bcompatib|\bonly|\bexcept/i.test(b)) -
            Number(/\bfit|\bcompatib|\bonly|\bexcept/i.test(a)),
        );
      let characters = 0;
      const lines = [
        ...new Set([
          ...short.slice(0, 6),
          ...fitLines.slice(0, 5),
          ...policy.slice(0, 5),
          ...facts,
          ...short,
        ]),
      ]
        .filter((s) => {
          if (characters + s.length + 1 > 3800) return false;
          characters += s.length + 1;
          return true;
        })
        .map((s, i) => [i + 1, s]);
      return { index, url: p.url, title: p.title, source: p.source, lines };
    });
    const input = { car, mod, pages: packet },
      options = {
        json: true,
        tokens: 1000,
        maxRetryWaitMs: 2000,
        fallbackModel: process.env.GROQ_FINDER_FALLBACK_MODEL || 'openai/gpt-oss-120b',
      };
    let data = await providers.chat(extractInstructions, input, options);
    if (!Array.isArray(data?.products) && !Array.isArray(data))
      data = await providers.chat(
        extractInstructions + ' The top-level products array is required. An empty array is valid.',
        input,
        options,
      );
    const claims = Array.isArray(data) ? data : data?.products;
    if (!Array.isArray(claims))
      throw new WorkshopError(
        503,
        'Groq returned an incomplete product list. Retry the search.',
        'format',
        'Groq',
      );
    const accepted = new Set(),
      rejected = new Map(),
      products = [];
    for (const claim of claims) {
      if (!Number.isInteger(claim?.index) || !pages[claim.index] || accepted.has(claim.index))
        continue;
      const page = pages[claim.index];
      const sourceLine = (n) =>
        Number.isInteger(n) ? packet[claim.index].lines[n - 1]?.[1] : undefined;
      for (const field of [
        'mpn',
        'kind',
        'fit',
        'method',
        'variantPrice',
        'pack',
        'material',
        'delivery',
        'deliveryTime',
        'seller',
        'returns',
        'warranty',
      ]) {
        const line = sourceLine(claim[field + 'Line']);
        if (line) claim[field + 'Quote'] = line;
      }
      const priceLine = sourceLine(claim.priceLine);
      if (priceLine && !hasQuote(priceLine, claim.priceQuote)) claim.priceQuote = priceLine;
      for (const item of [
        ...list(claim.contents),
        ...list(claim.requirements),
        claim.sellerFeedback,
      ].filter(Boolean)) {
        const line = sourceLine(item.line);
        if (line) item.quote = line;
      }
      if (hasQuote(page.evidence, claim.fitQuote) && conflictsWithCar(car, claim.fitQuote)) {
        rejected.set(claim.index, 'different fitment');
        continue;
      }
      const p = makeProduct(car, mod, page, claim);
      if (p.fit.status === 'incompatible') {
        rejected.set(claim.index, 'different fitment');
        continue;
      }
      if (isWheelSearch(mod) && !applyWheelCheck(p, car, page)) {
        rejected.set(claim.index, 'different fitment');
        continue;
      }
      const wantsFull = /\b(?:full|replacement)\b.*\bspoiler\b/i.test(mod);
      const wrongFinish =
        (/\bgloss\b/i.test(mod) && /\b(?:matte?|satin)\b/i.test(p.variant)) ||
        (/gloss[ -]?black/i.test(mod) &&
          !/carbon/i.test(mod) &&
          /carbon/i.test(page.title) &&
          !/gloss[ -]?black/i.test(page.title));
      const typeText = p.kind + ' ' + p.name.split(p.partNumber || '\0').join('');
      if (wrongFinish || (wantsFull && /\b(?:extension|lip|cap)\b/i.test(typeText))) {
        rejected.set(claim.index, 'wrong part or finish');
        continue;
      }
      if (!p.name || !p.fit.evidence) {
        rejected.set(claim.index, 'insufficient fitment evidence');
        continue;
      }
      if (products.some((item) => item.id === p.id)) {
        rejected.set(claim.index, 'duplicate listing');
        continue;
      }
      accepted.add(claim.index);
      await store.put('product', p.id, p);
      stats.get(page.source).usable++;
      products.push(productCard(p, affiliate));
    }
    for (const [i, page] of pages.entries()) {
      if (accepted.has(i)) continue;
      const decision = list(data?.excluded).find((d) => d.index === i)?.reason;
      const reason = [
        'different fitment',
        'wrong part or finish',
        'not a listing',
        'insufficient evidence',
      ].includes(decision)
        ? decision
        : 'insufficient listing evidence';
      exclude(stats.get(page.source), rejected.get(i) || reason);
    }
    return products;
  }
  async function find(car, mod, key) {
    let hints = '';
    // Generation hints broaden discovery only. Fitment is still checked against the original car.
    if (!/\b(?:mk\s?\d+|[efg]\d{2}|[a-z]?\d{1,2}[a-z])\b/i.test(car) && providers.refineQuery) {
      try {
        hints = limited(await providers.refineQuery(car, mod, []), 140);
      } catch {}
    }
    const query = searchQueries(car, mod, hints);
    const recent = await store.get('search-sources-v2', key);
    const lastSources = recent && now() - recent.time < 24 * 60 * 60 * 1000 ? recent.links : [];
    const started = now(),
      deadline = started + searchBudgetMs;
    // One lane failing in an unexpected way must not take the others down with it.
    const discovery = await Promise.all(
      sourceDefinitions.map((definition) =>
        discoverSource(providers, loadPage, definition, car, mod, query, lastSources).catch(
          (error) => failedLane(definition, query, error),
        ),
      ),
    );
    const sources = discovery.map((r) => r.stat),
      stats = new Map(sources.map((s) => [s.id, s]));
    // Interleave sources so an extraction failure cannot starve a marketplace at the end.
    const pages = [],
      max = Math.max(...discovery.map((r) => r.pages.length));
    for (let i = 0; i < max; i++)
      for (const lane of discovery) if (lane.pages[i]) pages.push(lane.pages[i]);
    const matched = new Map();
    const discovered = now();
    // This connection limits expected output to 1,000 tokens. One listing per call
    // retains comparison facts without rejecting a larger multi-product response.
    // Calls run a few at a time (extractionConcurrency); each page's outcome is stored by index and applied in
    // page order afterwards, so the result is the same as one-by-one extraction, only sooner.
    const outcomes = new Array(pages.length);
    let next = 0,
      halted = false;
    async function worker() {
      for (;;) {
        const i = next++;
        if (i >= pages.length) return;
        if (halted) outcomes[i] = { halted: true };
        else if (now() > deadline) outcomes[i] = { late: true };
        else
          try {
            outcomes[i] = { products: await extractListings(car, mod, [pages[i]], stats) };
          } catch (error) {
            outcomes[i] = { error };
            // Both configured extraction models failed: stop starting calls that will fail the same way.
            if (['quota', 'configuration', 'access'].includes(error.code)) halted = true;
          }
      }
    }
    await Promise.all(
      Array.from({ length: Math.max(1, Math.min(extractionConcurrency, pages.length)) }, worker),
    );
    let haltError = outcomes.find((o) => o?.error && ['quota', 'configuration', 'access'].includes(o.error.code))?.error;
    for (const [i, outcome] of outcomes.entries()) {
      const stat = stats.get(pages[i].source);
      if (outcome.products) for (const p of outcome.products) matched.set(p.id, p);
      else if (outcome.late) {
        // Out of time: keep what was matched and say plainly that the rest was not checked.
        exclude(stat, 'not checked: search time limit');
        if (stat.status === 'ok') stat.status = 'partial';
        stat.message = 'The search reached its time limit, so some listings were not checked.';
      } else {
        const error = outcome.error || haltError;
        exclude(stat, 'extraction unavailable');
        stat.status = 'partial';
        stat.message = userMessage(error, 'Product details could not be read just now. Try again shortly.');
      }
    }
    const timing = { discoveryMs: discovered - started, extractionMs: now() - discovered };
    const ranked = [...matched.values()].sort(
      (a, b) =>
        (a.pricePence == null) - (b.pricePence == null) ||
        (a.fit.status !== 'listed') - (b.fit.status !== 'listed') ||
        (a.pricePence ?? 0) - (b.pricePence ?? 0),
    );
    // Put different brands/types first while retaining every additional design and seller.
    const first = [],
      rest = [],
      families = new Set();
    for (const p of ranked) {
      const family = [p.source, fold(p.manufacturer || p.seller), fold(p.kind)].join('|');
      (families.has(family) ? rest : first).push(p);
      families.add(family);
    }
    const products = [...first, ...rest];
    const links = [
      ...new Map(
        [...lastSources, ...products.map((p) => ({ url: p.url, title: p.name }))].map((link) => [
          canonical(link.url).replace(/\/$/, ''),
          link,
        ]),
      ).values(),
    ].slice(-36);
    if (links.length) await store.put('search-sources-v2', key, { time: now(), links });
    const interrupted = sources.filter((s) => s.status !== 'ok');
    const messages = [...new Set(interrupted.map((s) => s.message))];
    const notice = interrupted.length
      ? messages.length === 1 && interrupted.length === sources.length
        ? messages[0]
        : interrupted.map((s) => s.label + ' — ' + s.message).join(' ')
      : products.length
        ? ''
        : 'No verified listings were found for this car and modification. Try different wording, or open the direct marketplace searches below.';
    return {
      products,
      checked: sources.reduce((n, s) => n + s.checked, 0),
      sources,
      timing: { ...timing, totalMs: now() - started },
      ...(notice ? { notice } : {}),
    };
  }
  // charge: called just before a live search, which costs money. A saved answer is free, so it does not count
  async function search(car, mod, charge) {
    if (!clean(car) || !clean(mod) || car.length > 180 || mod.length > 180)
      throw new WorkshopError(400, 'Enter your car and modification, up to 180 characters each.');
    const key = JSON.stringify([fold(car), fold(mod)]),
      cached = cache.get(key);
    if (cached && now() < cached.expires) return cached.value;
    if (!pending.has(key)) {
      pending.set(
        key,
        withSaved(clean(car), clean(mod), fingerprint(key), charge)
          .then((value) => {
            if (cache.size >= 96) cache.delete(cache.keys().next().value);
            const priced = value.products.some(
              (p) => p.pricePence != null && p.fit.status !== 'unconfirmed',
            );
            cache.set(key, {
              expires: now() + (priced ? searchTTL : 20000),
              value,
            });
            return value;
          })
          .finally(() => pending.delete(key)),
      );
    }
    return pending.get(key);
  }
  // Each live search costs paid search credits, so results with listings are kept in the shared store
  // (Supabase when configured): reused for savedFreshMs, and shown as a last resort for savedStaleMs
  // when live search fails (for example when the search plan has run out).
  async function withSaved(car, mod, id, charge) {
    const record = await store.get('search-v1', id).catch(() => null);
    const old = record?.value?.products?.length && Number.isFinite(record.time) ? record : null;
    if (old && now() - old.time < savedFreshMs) return { ...old.value, savedAt: old.time };
    await charge?.();
    const value = await find(car, mod, id);
    if (value.products.length) {
      await store.put('search-v1', id, { time: now(), value }).catch(() => {});
      return value;
    }
    // Only when live search itself failed: an empty answer from a working search means the old listings are gone.
    if (old && now() - old.time < savedStaleMs && value.sources.every((s) => s.status !== 'ok')) {
      const day = new Date(old.time).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: 'Europe/London',
      });
      return {
        ...old.value,
        savedAt: old.time,
        notice:
          'Live search is busy right now, so these are listings we found on ' +
          day +
          '. Prices and stock may have changed: check on the seller’s page.',
      };
    }
    return value;
  }
  async function checkFit(p, answer) {
    if (!clean(answer) || answer.length > 500)
      throw new WorkshopError(400, 'Enter the missing fitment detail.');
    if (p.equipmentCodes) {
      const supplied = answer
        .trim()
        .toUpperCase()
        .split(/[^A-Z0-9]+/)
        .filter((c) => Object.hasOwn(p.equipmentCodes, c));
      if (new Set(supplied).size === 1) {
        const code = supplied[0],
          matches = p.equipmentCodes[code];
        return {
          ...p.fit,
          status: matches ? 'listed' : 'incompatible',
          why: matches
            ? 'Your stated ' + code + ' equipment code matches the supplier’s condition.'
            : 'The supplier excludes equipment code ' + code + '.',
          question: '',
        };
      }
    }
    const r = await providers.chat(
      'Evaluate one fitment answer against the retailer evidence only. Return JSON {status:"listed"|"incompatible"|"conditional",why,quote,question}. Only resolve if both the supplied answer and an exact source quote support it. Otherwise ask the one remaining specific question.',
      {
        car: p.car,
        variant: p.variant,
        partNumber: p.partNumber,
        question: p.fit.question,
        answer,
        source: p.evidence.slice(0, 6800),
      },
      { json: true, tokens: 650 },
    );
    if (
      !hasQuote(p.evidence, r.quote) ||
      !['listed', 'incompatible', 'conditional'].includes(r.status)
    )
      return p.fit;
    return {
      status: r.status,
      why: limited(r.why, 320),
      evidence: limited(r.quote, 400),
      question: r.status === 'conditional' ? limited(r.question, 220) : '',
    };
  }
  return { search, product, checkFit, saved, card: (p) => productCard(p, affiliate) };
}
