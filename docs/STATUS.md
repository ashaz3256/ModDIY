# Status: engine session (branch `engine-rebuild`)

Plan: `docs/prompts/ENGINE_SESSION.md`. Last updated 2026-12-07.

## Done
- Step 0: committed the setup files (`CLAUDE.md`, `docs/`).

## In progress
- Step 1: baseline screenshot tests for `/studio` (every car in `cars.json`, stock and each supported mod, three angles).

## Next
- Step 2: `docs/ENGINE_MANIFEST.md` (per-car manifest format).
- Step 3: move the 3D code from `studio.html` into ES modules under `public/engine/`.
- Step 4: manifests for the Golf, M5 and F20; one manifest-driven loader; `id` on each `cars.json` entry.
- Step 5: mods in `CATS` operate on manifest roles.
- Step 6: `loadCar`, `applyBuild`, `snapshot` with tests.
- Step 7: performance (model sizes, load time, glTF Transform compression, on-demand loading).
- Step 8: `scripts/prepare-model.mjs` and `docs/ADD_A_CAR.md`.

## Known test state on this machine
- `npm test`: 40 of 41 pass. The one failure was there before this branch changed anything:
  `test/build.test.mjs:217` ("missing and mismatched manuals allow an exact link or original PDF with real page
  numbers") returns 422 on the PDF upload. It needs Poppler's `pdftoppm`, which is not installed on this Windows
  machine (`pdftotext` is present through Git for Windows, `pdftoppm` is not). The test is unchanged.

## For the owner to decide or supply
- Nothing yet.
