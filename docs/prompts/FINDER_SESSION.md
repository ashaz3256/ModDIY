# Finder session (branch: finder-hardening)

Goal: make the parts finder, costs and fitting guides reliable and well tested. This is the part of ModDIY that
already works on live data, so protect it and make it better.

Read first: CLAUDE.md, README.md (the "Products, costs and manuals" section), lib/finder.mjs, lib/discovery.mjs,
lib/sources.mjs, lib/offer-details.mjs, lib/guides.mjs, lib/fit-help.mjs, lib/builds.mjs, lib/store.mjs, test/.

Do not edit public/studio.html, public/car.js, public/scan.html or lib/studio/: other sessions own those.
No paid API calls: use and extend the saved fixtures in test/.

0. Commit the setup files already in this folder (CLAUDE.md, docs/, .claude/settings.json).
1. Map the finder pipeline in docs/FINDER.md: each stage, its inputs and outputs, and where it can fail.
2. Coverage: find every function in lib/ with no test and add unit tests, using fixtures. Report coverage before and
   after in docs/STATUS.md.
3. Costs: property-style tests for the pence arithmetic (quantities, delivery known and unknown, owned tools,
   required extras). Fix any bug you find and add a regression test for it.
4. Fitment safety: tests that a part is never shown as fitting unless the evidence names the right model, generation
   and body style. Add cases for near-misses (Golf Mk6 vs Mk7, three-door vs five-door, facelift).
5. Failure handling: timeouts, empty results, a provider being down, malformed pages. Each must give the user a clear
   message and never a blank page. Add tests.
6. Caching: the cache is in /tmp and lost on cold starts. Design and build a Supabase-backed cache behind an interface,
   keeping the /tmp one as a fallback, with tests against a mock.
7. Affiliate-ready links: add an optional per-retailer link template (env-configured, off by default) so outbound
   listing links can carry a tag later. No real affiliate ids in the repo.
8. Fitting guides: validate public/guides.json against a schema, check every step has a source, and add a test that
   fails on a broken guide.

## Backlog
9. Speed: measure a full search end to end on fixtures, find the slowest stages, and parallelise or trim them.
10. Mods catalogue as data: one JSON source of truth for mod keys, labels, zones and legal notes that the studio, the
    preview prompts and the finder can all read. Propose it in docs/MODS_CATALOGUE.md and build the loader and tests,
    without editing studio.html (note the change needed for the engine session).
11. Search quality: build an offline eval from saved pages that scores precision of fitment and price extraction.
12. Docs: a plain-English docs/ARCHITECTURE.md for the whole server side.
