# Status: finder-hardening

## Done
- Step 0: setup files committed.
- Step 1: `docs/FINDER.md` maps the pipeline, its endpoints, failure points and caches.
- Step 2: unit tests for every untested exported function in `lib/` (new `test/units.test.mjs`,
  `test/providers.test.mjs`, `test/guides.test.mjs`). All use fixtures or injected fakes: no network, no paid calls.

Coverage (node `--experimental-test-coverage`, lines / branches / functions, `lib/` only unless stated):

| File | Before | After |
|------|--------|-------|
| discovery.mjs | 91.6 / 83.9 / 100 | 92.5 / 86.6 / 100 |
| finder.mjs | 93.0 / 82.3 / 96.7 | 93.0 / 82.3 / 96.7 (changes in later steps) |
| guides.mjs | 69.9 / 64.6 / 72.2 | 75.7 / 79.3 / 74.1 |
| providers.mjs | 77.2 / 86.1 / 70.8 | 86.6 / 96.1 / 79.2 |
| sources.mjs | 93.5 / 78.2 / 70.2 | 96.8 / 83.8 / 83.0 |
| store.mjs | 70.3 / 50.0 / 80.0 | 100 / 100 / 100 |
| fit-help.mjs | 96.5 / 55.2 / 100 | 96.5 / 75.8 / 100 |
| all files (incl. test and public) | 87.8 / 80.8 / 88.5 | 91.2 / 86.2 / 92.1 |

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

## In progress
- Steps 5 onward.

## Known failing test (not caused by this branch)
- `test/build.test.mjs` test 11 "missing and mismatched manuals allow an exact link or original PDF with real page
  numbers" fails at the PDF upload on this Windows machine (HTTP 422 "The PDF could not be read"). `pdftotext` exists
  (MSYS) but `pdftoppm` does not, and the PDF tools are Linux-only per CLAUDE.md. It was failing before any change.
  Not weakened or deleted.

## Needs the owner
- Nothing yet.

## Decisions made without the owner
- Committed tests with the one environmental failure above rather than blocking every commit on it.
