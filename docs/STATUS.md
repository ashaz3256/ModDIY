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

## In progress
- Step 3: POST /api/scan/analyse returning a build record.

## Next
- Steps 4 to 7 as in docs/prompts/SCAN_SESSION.md.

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

## Decisions made without the owner
- Step 2: the car detector (about 10 MB, about 16 s to load on first visit) is loaded from public CDNs, not
  committed. If it is not ready within 6 s of a photo, or cannot load, that photo skips only the framing check and the
  user sees a note asking them to check the framing. Blocking would make the page unusable on slow connections.
- Step 2: the demo photo set has no corner or wheel shots, so the demo uses the head-on front and rear and a wheel
  cut out of the side photo, and skips the checks (the demo side photo really is cut off at both ends).
- Step 2: photos are now kept at 1600 px on the long side (was 1024) to give the paint and ride-height analysis more
  pixels; four of them stay well under the 24 MB request limit.
