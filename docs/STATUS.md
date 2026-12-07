# Scan session status (branch: scan-rebuild)

Plan: docs/prompts/SCAN_SESSION.md. Contract: docs/BUILD_SCHEMA.md.

## Done
- Step 0: committed the setup files (CLAUDE.md, docs/BUILD_SCHEMA.md, docs/prompts/).
- Step 1: `/api/scan` (fal photo-to-3D) only runs with `SCAN_MODE=reconstruct`. The default is `configure`, where it
  answers 404 and points to `/api/scan/analyse`. Tests in `test/scan-mode.test.mjs`.
  Note for the owner: production on Vercel has no `SCAN_MODE` set, so once this reaches `main` the old route is off.
  The studio's old scan polling in `public/studio.html` then gets a 404; the demo flow on `/scan` does not call it.

- Step 2: `/scan` now takes four guided shots (front corner, side, rear corner, wheel) with an outline for each.
  Every photo is checked in the browser before it is kept: blur and exposure (`public/scan/photo-check.js`, pure,
  tested in `test/photo-check.test.mjs` on greyscale copies of the demo photos), and for whole-car shots a MediaPipe
  car detector (`public/scan/detect.js`) for "no car", "cut off" and "too small". Checked in Chrome at 400 px wide:
  blurred, dark, shrunk and shifted versions of the demo photos are rejected with the right reason, and good ones pass.
  The existing "Open my 3D preview" path to the studio still works (step 4 replaces it with analyse + confirm).
  `test/scan.py` now sends four photos (it needs Linux Chromium and was not run here).

- Step 3: `POST /api/scan/analyse` takes `{ photos: { front34, side, rear34, wheel }, carName? }` (JPEG data URLs)
  and returns `{ build, details }`, with `build` exactly in the BUILD_SCHEMA shape. One vision call
  (`providers.chat` with the new `photos`, `schema` and `onUsage` options) identifies the car, finish, wheels, bumper,
  tint and visible mods, with a confidence for each, and marks regions in the photos. The paint colour is measured from
  the pixels (`lib/scan/paint.mjs`: body boxes, white balance from plate and tarmac, exposure from a white plate,
  highlight, shadow and reflection rejection, one-outlier-tolerant combination over three photos). Ride height is
  measured from the tyre-to-arch gap in the side photo (`lib/scan/ride.mjs`). Tests: `test/scan-paint.test.mjs`
  (synthetic scenes with known paint under colour casts: within ΔE2000 3) and `test/scan-analyse.test.mjs` (demo
  photos, real decoder, canned model answer in `test/fixtures/scan/golf-demo-answer.json`, route validation).

## In progress
- Step 4: confirm screen and saving builds.

## Next
- Steps 5 to 7 as in docs/prompts/SCAN_SESSION.md.

## Known issues
- `npm test`: all but one pass on this machine. The failing one is
  `test/build.test.mjs` "missing and mismatched manuals ... original PDF with real page numbers". It needs the
  poppler tools (`pdfinfo` as well as `pdftotext`) that `lib/guides.mjs` runs. Git Bash on this PC has `pdftotext`
  but not `pdfinfo`. It fails the same way before any change on this branch. It is not related to the scan work and
  the test has been left alone.

## Test photos
- `../test-scans/` has a README and `answers.example.json` but no photo sets yet (`example-set/` is empty).
  Until the owner adds sets, scan work is built and tested against synthetic fixtures.

## Owner must decide or supply
- Real Golf Mk6 photo sets in `../test-scans/` (four JPEGs each plus answers.json) for the step 5 eval.
- Optional: install poppler for Windows so the PDF guide test can run here.

## Open risks to check in the step 5 eval
- The structured-output schema has not been sent to the live API (no paid calls allowed before step 5).
- Paint lightness: exposure is only corrected when a white reference (front number plate) is in a photo. Without one,
  silver can read as mid grey (the demo Golf measured L 55). Hue and neutrality are corrected from tarmac as well.
- Ride height: `CAR_SPECS['vw-golf-mk6'].stockGapMm = 60` (tyre top to arch lip on a standard car) is an estimate.
  Calibrate it from a test set of a car known to be on standard suspension.
- How exact the model's boxes are (tyre box and arch line) decides the ride height accuracy.

## Decisions made without the owner
- Step 2: the car detector (about 10 MB, about 16 s to load on first visit) is loaded from public CDNs, not
  committed. If it is not ready within 6 s of a photo, or cannot load, that photo skips only the framing check and the
  user sees a note asking them to check the framing. Blocking would make the page unusable on slow connections.
- Step 2: the demo photo set has no corner or wheel shots, so the demo uses the head-on front and rear and a wheel
  cut out of the side photo, and skips the checks (the demo side photo really is cut off at both ends).
- Step 2: photos are now kept at 1600 px on the long side (was 1024) to give the paint and ride-height analysis more
  pixels; four of them stay well under the 24 MB request limit.
- Step 3: the optional reg is not sent to the model or stored yet; only the car name is passed as a hint. Reg lookup
  is backlog item 9.
- Step 3: the scan's mods list leaves out wraps (a wrap looks like paint) and wheel colour mods (wheel colour goes in
  `wheels.hex`). `lowered` is added when the measured ride height is -30 mm or lower with confidence 0.5 or more.
- Step 3: `wheels.style` is `aftermarket` or `unknown` until the engine adds a manifest wheel list (backlog 10).
- Step 3: `confidence` also has `tint` and `mods` keys, beyond the five in the schema example, because the schema says
  every field the scan fills in gets one. The engine can ignore them.
- Step 3: when no body pixels can be measured, `paint.hex` is `null` with confidence 0, so the confirm screen must ask.
  It never falls back to the model's colour.
