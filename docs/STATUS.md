# Status: finder-hardening

## Done
- Step 0: setup files committed.
- Step 1: `docs/FINDER.md` maps the pipeline, its endpoints, failure points and caches.
- Step 2: unit tests for every untested exported function in `lib/` (new `test/units.test.mjs`,
  `test/providers.test.mjs`, `test/guides.test.mjs`). All use fixtures or injected fakes: no network, no paid calls.

Coverage (node `--experimental-test-coverage`, lines / branches / functions, `lib/` only unless stated):

| File | Before | After step 2 | End of session |
|------|--------|--------------|----------------|
| discovery.mjs | 91.6 / 83.9 / 100 | 92.5 / 86.6 / 100 | 94.8 / 92.4 / 100 |
| finder.mjs | 93.0 / 82.3 / 96.7 | 93.0 / 82.3 / 96.7 | 93.5 / 91.4 / 93.9 |
| guides.mjs | 69.9 / 64.6 / 72.2 | 75.7 / 79.3 / 74.1 | 75.7 / 79.3 / 74.1 |
| providers.mjs | 77.2 / 86.1 / 70.8 | 86.6 / 96.1 / 79.2 | 86.6 / 96.1 / 79.2 |
| sources.mjs | 93.5 / 78.2 / 70.2 | 96.8 / 83.8 / 83.0 | 96.8 / 84.4 / 83.0 |
| store.mjs | 70.3 / 50.0 / 80.0 | 100 / 100 / 100 | 100 / 100 / 100 |
| new: affiliate, store-supabase, guide-schema, mods | n/a | n/a | 100 line coverage each |
| all files (incl. test and public) | 87.8 / 80.8 / 88.5 | 91.2 / 86.2 / 92.1 | 93.7 / 90.4 / 92.8 |

Tests: 41 at the start, 178 now (177 pass, 1 known environmental failure, below).

Still uncovered on purpose: `remoteFile` (real network, and it blocks private addresses so a local test server cannot
be used), Poppler PDF reading and scanned-page transcription in `guides.mjs` (needs `pdftoppm`, see below).
- Step 3: `test/costs.test.mjs` (seeded property tests plus named cases for quantities, unknown/free delivery, owned
  tools, required extras, bad overrides). **Bug found and fixed:** a row with a missing, fractional, zero or negative
  `quantity` made `estimate()` return `NaN` for the whole total. Such rows are now "unknown" and the total stays a safe
  integer (`public/costs.js`, regression test "a corrupt quantity can never produce a NaN total").
- Step 4: `test/fitment.test.mjs` (11 tests, run end to end through `createFinder` with a model that always claims
  "listed"). **Gaps found and fixed** (`lib/discovery.mjs`, `lib/finder.mjs`):
  - A Mk7 listing could be shown as a confirmed fit for a car typed as "Golf Mk6" (no year), because the quote named
    "golf". Generation codes (Mk numbers, BMW/MINI chassis codes like F20) that differ are now a conflict.
  - A car with a generation could be confirmed by a listing that names no generation. Now only `conditional`, with a
    question, unless a year window in the evidence covers the car.
  - Three-door cars were not protected from five-door listings (only the reverse). Door counts are now compared both
    ways, including "five door" words and "3/5 door".
  - A car stating a body style is `conditional` unless the evidence names a body style.
  - Facelift/LCI: a mismatch is rejected when the car says which it is; when the car does not say, the part is
    `conditional` with a "pre-facelift or facelift?" question.
- Step 5: `test/failures.test.mjs` (18 tests: search provider down for all or one lane, empty results, malformed pages
  and model answers, extraction quota, time limit, expired product records, HTTP error shapes, heartbeat then failure).
  **Fixed along the way** (`lib/finder.mjs`, `lib/discovery.mjs`):
  - A reader returning a malformed page object (null, `{}`, wrong types) threw out of a whole lane and failed the search
    with a 500. Such pages are now treated as unreadable and one lane failing no longer fails the others.
  - Raw internal error text (for example a `TypeError` message) could reach the notice shown to the user. Only
    `WorkshopError` messages are user-visible now; anything else gets a plain fallback.
  - An empty result had no explanation. It now carries a notice ("No verified listings were found ... try different
    wording or the direct marketplace searches").
  - No overall time limit on the one-page-at-a-time extraction loop (a slow model could run past the 300 s function
    limit and lose everything). New `searchBudgetMs` option (default 240 s): matched products are returned and the
    notice says the rest was not checked.
- Step 6: Supabase-backed cache. `lib/store-supabase.mjs` (remote store, layered store with a circuit breaker,
  environment switch), `supabase/finder-cache.sql`, `server.mjs` now builds its store with `createConfiguredStore`.
  12 tests in `test/store-supabase.test.mjs` run against an in-memory mock of the REST API. Off by default; the `/tmp`
  store remains the fallback and the only store when the two variables are absent.
- Step 7: affiliate-ready links. `lib/affiliate.mjs` reads `AFFILIATE_LINKS` (JSON, env only, off when unset). Per
  retailer host or lane (`ebay`, `aliexpress`) it takes either a URL template (`{url}`, `{rawUrl}`, `{tag}`, `{host}`)
  or a query parameter to add. The product's real `url` and id never change; a separate `outboundUrl` plus
  `affiliate: true` is added to product cards (search results and `/api/products/:id`). `public/views.js` uses it for
  "View listing", "Open product page" and "Contact the retailer", adds `rel="sponsored"` and a visible disclosure.
  Bad settings or unsafe results (non-https, private address) fall back to the plain link. 9 tests in
  `test/affiliate.test.mjs`; one asserts no affiliate id or network name is in the source. No real ids anywhere.
- Step 8: guide validation. `lib/guide-schema.mjs` checks `public/guides.json` (steps need a named public https source,
  kit price must look like a real quoted price, no empty or blank steps) and the saved kit guide in
  `data/catalogue.json` (every step has a page with a matching source note, steps are in order with unique ids,
  diagram files exist, diagram keys resolve, alt text present, help topics complete). 15 tests in
  `test/guides-data.test.mjs` pass on the real files and fail on each kind of break, so a broken guide fails `npm test`.
  Both real files were already valid; nothing in them was changed.
- Backlog 9, speed. Every search result now carries `timing {discoveryMs, extractionMs, totalMs}`. Measured on
  fixtures with scaled live latencies (16 listings, 30 ms model call): one-by-one, extraction was ~84% of the search
  (724 of 860 ms). The cause is that `find()` made one model call per page strictly in sequence, so latency grew with
  the page count (up to ~36 pages, one model call of seconds each, in production). Extraction now runs
  `extractionConcurrency` calls at a time (default 3). Outcomes are applied in page order, so results are identical to
  one-by-one (tested, including when later calls finish first). A quota, access or configuration error stops new
  calls; at most the calls already in flight are wasted. Measured: 4 at a time took about 40 to 55% of the one-by-one
  time. Discovery was already parallel across the three lanes, the queries and the page reads, so it was left alone.
  Wall-clock timings are printed by `test/speed.test.mjs` but not asserted, because they are unreliable on a busy
  machine; the tests assert the concurrency limit and result equality instead.
- Backlog 10, mods catalogue as data: `data/mods-catalogue.json` (generated from the existing `studio.html` and
  `preview.js` lists, 36 options in 18 categories), `lib/mods.mjs` (loader, validator, readers in each existing
  shape), `docs/MODS_CATALOGUE.md` (proposal and the exact change the engine session needs), `test/mods.test.mjs`
  (8 tests, including drift tests that fail if `studio.html` `CATS` or `preview.js` `MODS` stop matching the JSON).
  `studio.html` and `lib/studio/` were only read, not edited.
- Backlog 11, search quality eval: `npm run eval` and `docs/EVAL.md`. 29 saved listing pages (`test/eval/pages`) with
  model answers that are sometimes deliberately wrong, and hand-decided truth; the real finder pipeline scores fit and
  price precision and recall and delivery accuracy offline. Now: 100% precision, 100% recall, 0 unsafe results.
  Run against the original code (`fcd99d5`) the same corpus gave 78.3% fit precision and 5 wrong "listed" results,
  so the eval does catch regressions. It runs inside `npm test`. Live-model recall cannot be measured offline.
- Backlog 12: `docs/ARCHITECTURE.md`, a plain-English map of the whole server side.

## In progress
- Nothing. All steps and the backlog are done.

## Next (suggested)
- Move search synonyms (`synonyms`, `searchQueries`) into the mods catalogue so the finder reads one list.
- Have the engine session switch `studio.html` and `lib/studio/preview.js` to the catalogue (`docs/MODS_CATALOGUE.md`).
- Run a capped live check of extraction recall and add real saved pages to the eval corpus (needs the owner's go-ahead
  because it costs money).
- Decide whether to raise `extractionConcurrency` once the real provider limits are known.
- Not run here: the Python Playwright browser tests (`test/*.py`). `public/views.js` changed (affiliate links and
  disclosure), so run `python test/mobile.py` and `python test/multi.py` where Playwright is installed before merging.

## Known failing test (not caused by this branch)
- `test/build.test.mjs` test 11 "missing and mismatched manuals allow an exact link or original PDF with real page
  numbers" fails at the PDF upload on this Windows machine (HTTP 422 "The PDF could not be read"). `pdftotext` exists
  (MSYS) but `pdftoppm` does not, and the PDF tools are Linux-only per CLAUDE.md. It was failing before any change.
  Not weakened or deleted.

## Needs the owner
- Affiliate links: once you join a programme (eBay Partner Network, AliExpress, Awin and so on), set `AFFILIATE_LINKS`
  in Vercel. Example shape is documented at the top of `lib/affiliate.mjs`. The programme terms may require a
  disclosure wording or a privacy-policy update; the page currently says "ModDIY may earn a commission if you buy, at
  no extra cost to you." Check that against the programme's rules.
- To turn on the Supabase cache in production: run `supabase/finder-cache.sql` in the Supabase SQL Editor, then add
  `SUPABASE_SERVICE_ROLE_KEY` (Project Settings, API, `service_role`) to the Vercel project as a server-only variable.
  `SUPABASE_URL` is already set. Until then the cache behaves as before. This was not tested against a real Supabase
  project (no keys here); it is tested against a mock of the REST API.

## Decisions made without the owner
- The Supabase cache is opt-in by presence of the service key, and uses a new table in a new SQL file rather than
  editing `supabase/schema.sql`, so it is easy to remove.
- Default `extractionConcurrency` is 3, a cautious figure because the Groq free tier rate-limits (429) quickly. With
  Claude as the model it can go higher; change the default in `lib/finder.mjs` once the real limits are known.
- The mods drift tests read `public/studio.html` and `lib/studio/preview.js` as text. If another session edits those
  lists, `npm test` will fail until the JSON is updated too. That is deliberate (it is the point of one source of
  truth) but may surprise them on merge. Delete the two drift tests once the engine session reads the JSON.
- Committed tests with the one environmental failure above rather than blocking every commit on it.
