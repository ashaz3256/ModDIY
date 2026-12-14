// Ready-made affiliate rules for the programmes ModDIY joins, so the owner only has to paste their own IDs.
// Nothing here earns anything on its own: each programme switches on only when the owner's ID is set in the
// deployment's settings, and an Awin advertiser only when it is also listed in AWIN_PROGRAMMES (Awin approves
// each advertiser separately, and tagging links for one that has not approved you earns nothing).
//
//   EBAY_CAMPAIGN_ID    eBay Partner Network campaign ID (10 digits)          -> every ebay.co.uk/itm/ link
//   AWIN_PUBLISHER_ID   Awin publisher ID (digits)                            -> the advertisers below
//   AWIN_PROGRAMMES     comma list of approved advertisers, e.g. "aliexpress,eurocarparts"
//
// AFFILIATE_LINKS (see affiliate.mjs) still works and wins for any key it sets.

// Awin advertiser IDs and the finder key each one covers (a lane id or a retailer host without "www.").
export const AWIN_ADVERTISERS = {
  aliexpress: { mid: '7035', key: 'aliexpress' },
  eurocarparts: { mid: '3997', key: 'eurocarparts.com' },
  demontweeks: { mid: '6538', key: 'demon-tweeks.com' },
};

const EBAY_UK_ROTATION = '710-53481-19255-0';
const digits = (value, min, max) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return new RegExp(`^\\d{${min},${max}}$`).test(text) ? text : null;
};

// Returns an AFFILIATE_LINKS-shaped object (empty when nothing is set), for parseAffiliateConfig to check.
export function programmeConfig(env = process.env) {
  const config = {};
  const campaign = digits(env.EBAY_CAMPAIGN_ID, 6, 12);
  if (campaign)
    config.ebay = {
      params: { mkevt: '1', mkcid: '1', mkrid: EBAY_UK_ROTATION, campid: campaign, toolid: '10001', customid: 'moddiy' },
    };
  const publisher = digits(env.AWIN_PUBLISHER_ID, 3, 12);
  if (publisher) {
    const joined = String(env.AWIN_PROGRAMMES || '')
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((name) => Object.hasOwn(AWIN_ADVERTISERS, name));
    for (const name of new Set(joined)) {
      const { mid, key } = AWIN_ADVERTISERS[name];
      config[key] = {
        template: `https://www.awin1.com/cread.php?awinmid=${mid}&awinaffid={tag}&ued={url}`,
        tag: publisher,
      };
    }
  }
  return config;
}
