import { clean, fold, hasQuote, fingerprint } from './sources.mjs';
import { sourceOf } from './discovery.mjs';

const fact = (page, text, quote) =>
  hasQuote(page.evidence, quote) && hasQuote(quote, text) ? clean(text) : '';
export const itemLabel = (label) =>
  !/^(?:condition|quantity|in the box|shipping|delivery|returns?|warranty|specifications?|features?|finish|colou?r|material|fitment|fits|description|product description|part number|sku|key features|installation notes?|package (?:includes|contents)|complete set contains|what.?s included|contents?)\s*[:.]?$/i.test(
    clean(label),
  );
export function deliveryCautions(page) {
  return page.evidence
    .split('\n')
    .map(clean)
    .filter(
      (s) =>
        s.length < 650 &&
        /\b(?:ships?|shipping|shipped|delivery|deliveries|postage|islands|highlands|remote|surcharges?)\b/i.test(s) &&
        /(?:over|above|under|less than|minimum|from)\s*£|orders? (?:less|under|over|above)|postcode|calculated at checkout|\bexclu(?:des?|ding|sions?)\b|surcharge|(?:islands|highlands|remote).*£/i.test(
          s,
        ),
    );
}
function packCount(text) {
  const s = fold(text);
  if (/\b(?:one|single)\b/.test(s)) return 1;
  if (/\bpair\b/.test(s)) return 2;
  if (/\b(?:complete|full) set\b/.test(s)) return 1;
  return (
    Number(
      s.match(/\b(\d+)\s*(?:x\b|×|pcs?\b|pieces?\b|spoilers?\b|caps?\b|items?\b|units?\b)/)?.[1],
    ) || null
  );
}
function feedback(page, claim) {
  const r = claim.sellerFeedback;
  if (
    !r ||
    !hasQuote(page.evidence, r.quote) ||
    !/seller|positive feedback/i.test(r.quote) ||
    /product reviews|items sold|units sold/i.test(r.quote)
  )
    return null;
  const normalized = r.quote.replace(/(\d),(\d)/g, '$1$2');
  const percent = Number(normalized.match(/(\d+(?:\.\d+)?)\s*%\s*(?:positive|feedback)/i)?.[1]);
  const count = Number(r.count);
  if (
    !Number.isFinite(percent) ||
    percent < 0 ||
    percent > 100 ||
    percent !== Number(r.positivePercent) ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !new RegExp('(?:^|[^\\d.])' + count + '(?:[^\\d.%]|$)').test(normalized)
  )
    return null;
  return { positivePercent: percent, count, evidence: clean(r.quote) };
}
export function describeOffer(page, claim, p) {
  const source = page.source || sourceOf(page.url);
  const quantity = hasQuote(page.evidence, claim.packQuote)
    ? clean(claim.packQuote).match(/\b(\d+)\s*[×x]\s*([^.!\n]{3,90})/i)
    : null;
  const pack = quantity
    ? quantity[1] + ' × ' + quantity[2]
    : fact(page, claim.pack, claim.packQuote);
  const packUnits = packCount(pack);
  const kind = fact(page, claim.kind, claim.kindQuote);
  const materialClaim =
    /plast|fibre|fiber|carbon|\bABS\b|polyureth|polyprop|alumin|steel|resin|metal|nylon|polycarbonate|acrylic|rubber|silicone/i.test(
      claim.material || '',
    )
      ? fact(page, claim.material, claim.materialQuote)
      : '';
  const material =
    materialClaim ||
    page.description?.match(
      /\b(?:ABS(?: plastic)?|PP plastic|polypropylene|polyurethane|carbon fi(?:bre|ber)|fibreglass|aluminium|stainless steel)\b/i,
    )?.[0] ||
    '';
  const makerPartNumber = page.makerPartNumber || fact(page, claim.mpn, claim.mpnQuote);
  const delivery = p.costs.find((r) => r.group === 'delivery')?.unitPence ?? null;
  const seller =
    source === 'retailers'
      ? p.retailer
      : fact(page, claim.seller, claim.sellerQuote) || 'Seller not stated';
  const returns =
    hasQuote(page.evidence, claim.returnsQuote) &&
    /return|refund|restock/i.test(claim.returnsQuote) &&
    !/^(?:deliveries\s*&\s*)?returns(?: policy)?$/i.test(clean(claim.returnsQuote))
      ? clean(claim.returnsQuote).slice(0, 230)
      : '';
  const warranty =
    hasQuote(page.evidence, claim.warrantyQuote) &&
    /warrant|guarantee/i.test(claim.warrantyQuote) &&
    !/price match/i.test(claim.warrantyQuote)
      ? clean(claim.warrantyQuote).slice(0, 230)
      : '';
  const deliveryTime =
    hasQuote(page.evidence, claim.deliveryTimeQuote) &&
    /\b(?:days?|weeks?|hours?|dispatch|next day)\b/i.test(claim.deliveryTimeQuote) &&
    clean(claim.deliveryTimeQuote).length <= 250
      ? clean(claim.deliveryTimeQuote).slice(0, 150)
      : '';
  const shippingQuote =
    hasQuote(page.evidence, claim.deliveryQuote) &&
    /\b(?:ship(?:ping|ped)?|delivery|postage)\b/i.test(claim.deliveryQuote) &&
    /£|GBP|free|checkout|postcode|days?|weeks?/i.test(claim.deliveryQuote) &&
    clean(claim.deliveryQuote).length <= 250 &&
    !/^UK listed delivery/i.test(claim.deliveryQuote)
      ? clean(claim.deliveryQuote)
      : '';
  const deliveryNote = [...new Set([shippingQuote, ...deliveryCautions(page).slice(0, 2)])]
    .filter(Boolean)
    .join(' ')
    .slice(0, 500);
  let choose = 'The listing names ' + (p.partNumber || 'this product') + ' for ' + p.car + '.';
  if (p.pricePence != null && delivery != null)
    choose =
      '£' + ((p.pricePence + delivery) / 100).toFixed(2) + ' delivered with stated UK postage.';
  else if (material) choose = 'The listing specifies ' + material + '.';
  else if (p.method) choose = p.method;
  else if (p.contents.length) choose = 'Included — ' + p.contents.slice(0, 3).join(', ') + '.';
  else if (p.links.length) choose = 'The listing links a fitting manual.';
  else if (p.pricePence != null)
    choose =
      'Kit price £' +
      (p.pricePence / 100).toFixed(2) +
      '. Check delivery and any fitting supplies.';
  if (!p.fit.evidence && !material && !p.method && !p.contents.length && !p.links.length)
    choose = 'A listed option to check with the seller.';
  let tradeOff = 'Fitting instructions need confirming for this kit.';
  if (p.pricePence == null)
    tradeOff = 'Confirm the price for this finish and pack before comparing cost.';
  else if (p.fit.status !== 'listed')
    tradeOff = p.fit.question || 'The exact fitment needs confirming.';
  else if (delivery == null)
    tradeOff = 'Delivery is unpriced, so the delivered cost is still unknown.';
  else if (/extension|lip|cap/i.test(kind))
    tradeOff = 'Check the required original spoiler before choosing this add-on.';
  else if (p.links.length)
    tradeOff = returns || 'Returns terms are not stated in the captured listing.';
  const knownIdentity =
    makerPartNumber &&
    p.manufacturer &&
    !/unbranded|generic|unknown/i.test(p.manufacturer) &&
    p.variant &&
    packUnits;
  return {
    source,
    seller,
    kind: kind || 'Part type to confirm',
    material,
    pack: packUnits ? pack : 'Pack contents to confirm',
    packUnits,
    makerPartNumber,
    sellerFeedback: feedback(page, claim),
    returns,
    warranty,
    deliveryTime,
    deliveryNote,
    deliveryPence: delivery,
    deliveredPence: p.pricePence != null && delivery != null ? p.pricePence + delivery : null,
    whyChoose: choose,
    tradeOff,
    kitKey: knownIdentity
      ? fingerprint(
          JSON.stringify([
            fold(p.car),
            fold(p.manufacturer),
            fold(makerPartNumber),
            fold(p.variant).replace(/-/g, ' '),
            packUnits,
          ]),
        )
      : p.id,
    comparisonEvidence: {
      kind: clean(claim.kindQuote),
      material: clean(claim.materialQuote),
      pack: clean(claim.packQuote),
    },
  };
}
