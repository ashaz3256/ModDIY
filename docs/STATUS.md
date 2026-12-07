# Scan session status (branch: scan-rebuild)

Plan: docs/prompts/SCAN_SESSION.md. Contract: docs/BUILD_SCHEMA.md.

## Done
- Step 0: committed the setup files (CLAUDE.md, docs/BUILD_SCHEMA.md, docs/prompts/).
- Step 1: `/api/scan` (fal photo-to-3D) only runs with `SCAN_MODE=reconstruct`. The default is `configure`, where it
  answers 404 and points to `/api/scan/analyse`. Tests in `test/scan-mode.test.mjs`.
  Note for the owner: production on Vercel has no `SCAN_MODE` set, so once this reaches `main` the old route is off.
  The studio's old scan polling in `public/studio.html` then gets a 404; the demo flow on `/scan` does not call it.

## In progress
- Step 2: guided four-shot capture on /scan with in-browser photo checks.

## Next
- Steps 3 to 7 as in docs/prompts/SCAN_SESSION.md.

## Known issues
- `npm test`: 40 of 41 pass on this machine. The failing one is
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
