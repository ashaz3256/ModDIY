// Optional affiliate tagging for outbound retailer links. OFF unless AFFILIATE_LINKS is set in the environment.
// No affiliate id, tag or programme URL lives in this repository: it all comes from the deployment's settings.
//
// AFFILIATE_LINKS is a JSON object. Each key is a retailer host (without "www.") or a lane id ("ebay",
// "aliexpress"). A host key wins over a lane key. Each value is one of:
//   "https://network.example/click?id=ABC&to={url}"                 a template (string)
//   { "template": "https://network.example/click?id={tag}&to={url}", "tag": "ABC" }
//   { "param": "tag", "value": "abc-21" }                          add one query parameter to the listing URL
// Template placeholders: {url} the listing URL percent-encoded, {rawUrl} the listing URL as it is, {tag}, {host}.
//
// The listing's real URL is never changed. The tagged link is a separate field (`outboundUrl`) so product identity,
// caching and fitment checks are unaffected, and the page can disclose it and mark it rel="sponsored".

import { publicUrl } from './providers.mjs';
import { sourceOf } from './discovery.mjs';

const hostOf = (url) => new URL(url).hostname.replace(/^www\./, '').toLowerCase();

function usable(rule) {
  if (typeof rule === 'string') return { template: rule };
  if (!rule || typeof rule !== 'object') return null;
  if (typeof rule.template === 'string')
    return { template: rule.template, tag: typeof rule.tag === 'string' ? rule.tag : '' };
  if (typeof rule.param === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(rule.param) && typeof rule.value === 'string' && rule.value)
    return { param: rule.param, value: rule.value };
  return null;
}

// Returns a Map of lowercase key to rule. Anything malformed is dropped, so a bad setting can only switch links off.
export function parseAffiliateConfig(text) {
  const rules = new Map();
  if (!text) return rules;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return rules;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return rules;
  for (const [key, value] of Object.entries(data)) {
    const rule = usable(value);
    if (rule && /^[a-z0-9.-]{2,80}$/i.test(key)) rules.set(key.replace(/^www\./i, '').toLowerCase(), rule);
  }
  return rules;
}

export function affiliateUrl(rules, listingUrl) {
  if (!rules?.size) return null;
  const listing = publicUrl(listingUrl);
  if (!listing) return null;
  const host = hostOf(listing);
  // Exact host, then parent domains (shop.example.co.uk -> example.co.uk), then the lane id.
  const parts = host.split('.');
  const candidates = [];
  for (let i = 0; i < parts.length - 1; i++) candidates.push(parts.slice(i).join('.'));
  candidates.push(sourceOf(listing));
  const rule = candidates.map((c) => rules.get(c)).find(Boolean);
  if (!rule) return null;
  let out;
  if (rule.param) {
    const u = new URL(listing);
    u.searchParams.set(rule.param, rule.value);
    out = u.href;
  } else {
    out = rule.template
      .replaceAll('{url}', encodeURIComponent(listing))
      .replaceAll('{rawUrl}', listing)
      .replaceAll('{tag}', encodeURIComponent(rule.tag || ''))
      .replaceAll('{host}', host);
  }
  // The result must be a public https link and must still lead to the retailer: a template cannot silently
  // produce something unusable.
  const final = publicUrl(out);
  return final && new URL(final).protocol === 'https:' ? final : null;
}

export function affiliateRules(env = process.env) {
  return parseAffiliateConfig(env.AFFILIATE_LINKS);
}
