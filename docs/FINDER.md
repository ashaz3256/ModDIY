# Finder pipeline

How a search turns "car + modification" into priced, fitment-checked offers and a fitting guide.
Code: `lib/finder.mjs`, `lib/discovery.mjs`, `lib/sources.mjs`, `lib/offer-details.mjs`, `lib/guides.mjs`,
`lib/providers.mjs`, `lib/store.mjs`, `public/costs.js`. HTTP entry points are in `server.mjs`.

Design rule that runs through every stage: the language model only *points at* evidence (line numbers and quotes).
Node verifies every quote against the page text before a fact, price or fitment claim is shown. A claim that cannot be
verified is dropped or shown as "unconfirmed", never guessed.

## Stages

| # | Stage | Function | Input | Output |
|---|-------|----------|-------|--------|
| 0 | Request | `POST /api/search` (`server.mjs`) | `{car, mod}` JSON, max 32 kB | whitespace heartbeats every 5 s, then JSON result |
| 1 | Validate and cache lookup | `search()` in `createFinder` | car, mod (each 1–180 chars) | cached result (8 min if priced, 20 s if not) or the shared in-flight promise |
| 2 | Query building | `searchQueries`, `searchWords`, `synonyms` | car, mod, optional model hints | up to 3 query strings |
| 2a | Generation hints | `providers.refineQuery` | car without a generation code | extra search words (discovery only, never used for fitment) |
| 3 | Discovery (3 lanes in parallel: eBay, AliExpress, UK specialists) | `discoverSource` | queries, lane definition, previously matched URLs | candidate pages plus a diagnostics `stat` per lane |
| 3a | Web search | `providers.search` (Tavily, 20 hits per query) | query | `{url,title}` hits |
| 3b | Candidate filter | `select` | hits | shortlist (limit 10 / 10 / 16) |
| 3c | Page reading | `readCandidates` -> `readPage` -> `parsePage` | candidate URLs | pages with `evidence` text, title, price schema, images, manual links |
| 3d | Fallback reading | `providers.extract` + `fromExtraction` | pages that were blocked or too short | markdown-derived pages |
| 3e | Collection expansion | `discoverSource` (children) | collection pages with product links | up to 6 more product pages per lane |
| 3f | Page filter | end of `discoverSource` | pages | listing pages only: right host, not a duplicate, UK-available, not a conflicting model or year |
| 4 | Interleave | `find` | per-lane pages | one list, lanes alternating so one lane cannot starve another |
| 5 | Extraction (one page per model call) | `extractListings` | numbered evidence lines (<= 3800 chars) | model claims: part number, price line, fit line, contents, delivery line and so on |
| 5a | Claim to product | `makeProduct` | page, claim | verified product: price, fit, contents, cost rows, delivery |
| 5b | Price check | `verifiedPrice`, `quotePence` | claim quotes | integer pence or `null` |
| 5c | Fit check | `verifiedFit`, `conflictsWithCar` | fit quote, car | `listed`, `conditional`, `unconfirmed`, or `incompatible` (rejected) |
| 5d | Offer details | `describeOffer` | page, claim, product | seller, feedback, pack, kind, delivered price, `kitKey` |
| 5e | Reject or keep | `extractListings` | product | rejected as different fitment, wrong part or finish, no fit evidence, or duplicate; kept products are written to the store |
| 6 | Rank | `find` | products | priced first, then listed-fit first, then cheapest; different brands and types first |
| 7 | Remember sources | `find` | product URLs | last 36 URLs stored 24 h under `search-sources-v2` for the next search |
| 8 | Respond | `find` | everything | `{products, checked, sources, notice?}` |

After a search the browser works with one product at a time:

| Endpoint | Function | Notes |
|----------|----------|-------|
| `GET /api/products/:id` | `finder.product` | reads the product record from the store; 404 if the cache was lost |
| `POST /api/costs` | `costSheet` -> `estimate` | integer pence; owned tools and user price overrides applied here |
| `POST /api/fitment` | `finder.checkFit` | equipment-code shortcut, otherwise one model call that must quote the evidence |
| `POST /api/guide` | `guides.open` | finds, reads and verifies a fitting manual (see below) |
| `POST /api/help` | `answerInstall` | step help; falls back to the saved source text when the model is down |

### Guide resolution (`lib/guides.mjs`)

1. Saved product: built from `data/catalogue.json`, no network.
2. Otherwise: try the manual links found on the product page (max 3), then the product page itself if it mentions
   instructions, then a Tavily search for manufacturer + part number (max 4 hits). A user-supplied link or PDF upload
   skips this.
3. `readDocument` fetches a PDF (Poppler `pdftotext`, `pdftoppm` for scanned pages, vision model for transcripts) or an
   HTML page.
4. `prepare` insists the document names the part number (or is linked from the exact product), asks the model for a
   structured step list with page and line ranges, and rebuilds each step from the original lines. Steps must be in
   order, readable and cited, or the whole guide is refused as "missing".

### Wheel fitment check (`lib/wheel-fit.mjs`)

For road-wheel searches, each accepted offer is compared with the car's sourced bolt pattern and centre bore before it
is shown. A wrong bolt pattern is removed as "different fitment". See `docs/FITMENT_CHECK.md`.

## Where each stage can fail, and what the user sees

| Failure | Where | Result today |
|---------|-------|--------------|
| Empty or over-long car or mod | `search` | 400 "Enter your car and modification, up to 180 characters each." |
| Tavily key missing, quota or HTTP error | `providers.search` | lane status becomes `partial` or `unavailable`; message in `notice`; other lanes continue |
| Query model fails | `refineQuery` | ignored; search carries on without hints |
| Page 4xx/5xx, timeout (12 s), too large (3.5 MB), not HTML | `remoteFile`, `readPage` | candidate goes to fallback extraction; if that fails counted as "page blocked or unreadable" |
| Captcha, login or access screens | `accessScreen` | treated as unreadable |
| Extraction (Groq/Claude) quota, access or configuration error | `find` loop | remaining pages in the lane marked "extraction unavailable", loop stops, lane `partial` with the provider message |
| Extraction other error (format, incomplete, 413) | `find` loop | that one page is excluded, loop continues |
| Model returns no `products` array | `extractListings` | one retry, then a 503 "incomplete product list" for that page only |
| Model invents a price, quote or fit | `verifiedPrice`, `verifiedFit`, `hasQuote` | price `null`, fit `unconfirmed`; never shown as fact |
| Zero products | `find` | empty `products` with per-lane exclusion counts; client shows direct marketplace links |
| Cache lost (cold start) | `finder.product` | 404 "This product record is unavailable. Run the search again." |
| Manual not found or does not name the kit | `guides.open` | `{available:false, check:"..."}` with the exact next step, plus link and upload form |
| Poppler missing | `poppler` | 422 "The PDF reader is unavailable ..." (HTML manuals still work) |
| Guide model failure | `prepare` | provider error is thrown only if nothing else matched; otherwise "missing" with the last reason |
| Anything else unexpected | `server.mjs` catch | 500 JSON "The workshop could not complete this request. Try again." (never a blank page) |

## Caches

| Name | Where | Lifetime | Purpose |
|------|-------|----------|---------|
| search result | memory (`Map`, 96 entries) | 8 min priced / 20 s unpriced | repeat searches |
| in-flight | memory | until settled | two identical searches share one run |
| `product` records | store (memory 220 + `/tmp/pitlane-cache`) | until the container is recycled | product ids shown to the browser must resolve later |
| `search-sources-v2` | store | 24 h by time stamp | re-read known listing URLs next search |
| `guide`, `guide-index-v4`, `booklet` | store | 24 h index | matched guides and uploads |

The store is `lib/store.mjs` (memory plus files in `PITLANE_CACHE_DIR`, `/tmp/pitlane-cache` on Vercel).

**Supabase cache (optional).** `lib/store-supabase.mjs` layers a Supabase table (`public.finder_cache`, created by
`supabase/finder-cache.sql`) behind the same `get`/`put` interface. It switches on only when both `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` are set in the server environment; otherwise nothing changes.

- Reads check local memory/files first, then Supabase, and copy a Supabase hit back into the local store.
- Writes go to the local store first, then to Supabase on a best-effort basis. A Supabase error never reaches the
  user. After three failures in a row Supabase is skipped for one minute.
- Records carry an expiry (product and guide 7 days, listing URLs and guide index 2 days).
- PDF booklets and values over 900 kB stay local only.
- The table has row-level security on and no policies: only the server's service-role key can touch it. That key
  must never be given to a browser or put in `public/`.
