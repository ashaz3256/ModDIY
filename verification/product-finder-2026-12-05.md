# Product finder verification — 5 December 2026

Fresh live query: **2018 Audi A3 8V Sportback 5-door**, **gloss black rear roof spoiler**. This uses Tavily and Groq, outside the saved Golf, Fiesta and BMW demos. The running app was exercised through its public `/api/search` route in Chromium. Previously discovered URLs, where present, were fetched again; no saved-demo products or search snippets supplied prices.

| Source | Unique candidates | Listing pages read | Usable offers | Exclusions |
|---|---:|---:|---:|---|
| eBay UK | 18 | 0 | 0 | search or non-product page: 7; different part or non-product page: 5; page blocked or unreadable: 5; different model or year: 1 |
| AliExpress | 24 | 0 | 0 | search or non-product page: 16; different part or non-product page: 4; different model or year: 2; page blocked or unreadable: 2 |
| UK specialists | 59 | 16 | 11 | different part or non-product page: 15; outside source: 11; candidate limit: 11; different model or year: 5; different fitment: 2; insufficient fitment evidence: 2; search or non-product page: 1; wrong part or finish: 1 |

The final response contained 11 seller offers. Eight kit groups are initially visible when that many exist, with Show more for additional groups. Source counts include unique discovery candidates and any followed collection links, before fitment and evidence filtering. Blocked or empty marketplaces have direct query-filled search links and are never product cards.

## Two listing checks

1. [Carbon Factory](https://www.carbonfactory.co.uk/products/gloss-black-roof-spoiler-for-audi-a3-8v-s3-hatchback-13-20): **£60.00**, gloss black roof spoiler, SKU **A38V-SP-2-GB-A**. The page has one GBP product offer and states gloss black is the standard orderable finish; alternative matte finishes need an availability/price enquiry. It lists Audi A3/S3 hatchbacks 2013–2020. Confirm pack contents before purchase. The source advertises free mainland delivery but adds £20 for Northern Ireland, the Scottish Highlands and remote locations, so the app keeps the delivered total unknown. It states a six-month warranty and asks customers to contact it within 14 days for an eligible return.
2. [Risper Styling](https://www.risperstyling.com/products/audi-a3-8v-2014-2020-hatch-rear-spoiler-cap-in-gloss-black): **£49.95**, gloss black spoiler cap, part **AU-A3-SPLRCAP**. The description names A3 S-Line/S3 and PP plastic. Supplied 3M tape is for mock positioning; stronger automotive adhesive is recommended for fitting. The quantity/pack wording needs checking. The source states a minimum one-year warranty. Delivery text conflicts: one paragraph says £9.95 below £120, another says free UK/Ireland delivery. The app keeps delivery unknown and exposes the terms. Confirm trim, adhesive and checkout postage before purchase.

Neither check found a supported seller positive-feedback percentage together with a seller feedback count. No seller or product rating is invented. A Google star score is not converted into a positive-feedback percentage.

## Bottlenecks and validation

- Removed the former five-candidate, three-page extraction and four-result caps, and the early stop after one priced match. All readable shortlisted pages reach extraction.
- Each source runs concise, broader and synonym searches concurrently. Specialist-domain exclusion lists reduced recall in the live tests, so source routing and irrelevant-domain filtering now happen locally. Direct product links found in supplier collections are followed.
- Deduplicate tracking and trailing-slash aliases while retaining marketplace variant IDs. Only a matching brand, manufacturer part number, finish and known pack form a Compare sellers group. Unidentified lookalikes remain separate.
- Extract one listing at a time within the response budget. Fitment lines are prioritised and referenced by line number so copied or rewritten quotes cannot silently lose matches. Short provider-specified throttling delays are retried. Product extraction can use the available Groq `openai/gpt-oss-120b` model through the same key when the primary model reaches its quota. The fitting-guide and help flows retain their existing model selection.
- Price and fitment need actual source evidence. AliExpress finish, pack and price must be tied together. Conditional, conflicting and regional delivery terms leave delivery unknown. A sentence-ending full stop no longer prevents a valid delivery charge being parsed.
- `npm test`: 27 regression tests passed. `python test/mobile.py`: saved journey, viewer routes, source filtering, delivered-cost sorting, Show more, seller comparison, exact-offer guide binding, missing prices, unsupported searches, PDF uploads and photo help passed at 320, 390 and 1440 pixels. The live result page was also checked at all three widths with no browser errors or horizontal overflow.

## Running it

Run `npm ci` then `npm start` from the project directory. Open `/demo` for the saved example, or `/build?car=2018+Audi+A3+8V+Sportback+5-door&mod=gloss+black+rear+roof+spoiler` for the live selection. The existing three-field viewer handoff and per-product installation route are unchanged. See [README](../README.md) for exact viewer integration. New live searches can take several minutes under provider limits; priced responses are cached for eight minutes, including usable partial responses.

The Cloud preview is private to its owner. Confirm current stock, selected finish, pack, trim/body compatibility, warranty conditions and postcode delivery before a real purchase. An installation guide that has not been matched to the exact kit remains explicitly unverified.
