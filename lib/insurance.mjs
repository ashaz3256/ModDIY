// "Get an insurance quote that covers your mods": the insurers and comparison sites ModDIY links to from the MOT and
// legal check, and how each link can earn a commission. See docs/INSURANCE.md.
//
// Every link works without any setting: it is then a plain link and earns nothing. A link becomes an affiliate link
// only when the owner has been approved by that programme and set their ID in the deployment's settings:
//
//   AWIN_PUBLISHER_ID   Awin publisher ID (the same one the parts links use)
//   AWIN_PROGRAMMES     comma list of approved Awin advertisers; add "gocompare" and/or "moneysupermarket"
//   INSURANCE_LINKS     JSON object of { "<insurer id>": "https://your-tracking-link" } for direct partner deals
//                       (Adrian Flux, Keith Michaels and Greenlight run their own partner schemes, not a network).
//                       It wins over the Awin link for any id it sets.
//
// No ID, tag or tracking link lives in this repository. Anything malformed is dropped, so a bad setting can only
// turn a link back into a plain one, never break it or send people somewhere else.

import { publicUrl } from './providers.mjs';

// kind: 'compare' = a comparison site (many insurers, asks about modifications); 'specialist' = a broker for
// modified cars. awin: the Awin advertiser ID, for programmes on Awin.
export const INSURERS = [
  { id: 'gocompare', name: 'GoCompare', kind: 'compare', awin: '117439', url: 'https://www.gocompare.com/car-insurance/', note: 'Compares many insurers. List every mod when it asks.' },
  { id: 'moneysupermarket', name: 'MoneySuperMarket', kind: 'compare', awin: '12049', url: 'https://www.moneysupermarket.com/car-insurance/modified-cars/', note: 'Compares many insurers. List every mod when it asks.' },
  { id: 'adrianflux', name: 'Adrian Flux', kind: 'specialist', url: 'https://www.adrianflux.co.uk/', note: 'Specialist broker for modified and performance cars.' },
  { id: 'keithmichaels', name: 'Keith Michaels', kind: 'specialist', url: 'https://www.keithmichaels.co.uk/modified-car-insurance/', note: 'Specialist broker for modified cars.' },
  { id: 'greenlight', name: 'Greenlight', kind: 'specialist', url: 'https://www.greenlightinsurance.co.uk/', note: 'Specialist broker for modified cars.' },
];

const digits = (value, min, max) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return new RegExp(`^\\d{${min},${max}}$`).test(text) ? text : null;
};
const httpsOnly = (url) => {
  const out = typeof url === 'string' && url.length <= 600 ? publicUrl(url) : null;
  return out && new URL(out).protocol === 'https:' ? out : null;
};

function directLinks(text) {
  const links = new Map();
  if (!text) return links;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return links;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return links;
  for (const [id, value] of Object.entries(data)) {
    const url = httpsOnly(value);
    if (url && INSURERS.some((i) => i.id === id)) links.set(id, url);
  }
  return links;
}

// The list for the page: [{ id, name, kind, note, url, sponsored }]. sponsored says the link may earn a commission,
// so the page can say so and mark it rel="sponsored".
export function insuranceOptions(env = process.env) {
  const publisher = digits(env.AWIN_PUBLISHER_ID, 3, 12);
  const approved = new Set(String(env.AWIN_PROGRAMMES || '').toLowerCase().split(/[\s,]+/).filter(Boolean));
  const direct = directLinks(env.INSURANCE_LINKS);
  return INSURERS.map(({ id, name, kind, note, url, awin }) => {
    let out = direct.get(id) || null;
    if (!out && publisher && awin && approved.has(id))
      out = httpsOnly(`https://www.awin1.com/cread.php?awinmid=${awin}&awinaffid=${publisher}&ued=${encodeURIComponent(url)}`);
    return { id, name, kind, note, url: out || url, sponsored: !!out };
  });
}
