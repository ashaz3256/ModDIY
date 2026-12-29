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

- Step 4: after four photos, "Check my car" runs the analysis and opens a confirm screen. Any field under 0.6 confidence
  (or a missing paint colour or car) is marked "Please check" and must be confirmed ("Looks right") or corrected
  before "Save my build" is enabled; `confirmedByUser` records those fields. Logic is in `public/scan/confirm.js`
  (tested in `test/scan-confirm.test.mjs`). Saving goes to `POST /api/builds`; loading is `GET /api/builds/<id>` and
  `GET /api/builds` (`lib/scan/builds.mjs`, strict `validateBuild`, Supabase REST with the user's token so row-level
  security applies, memory store when Supabase is not configured). New `cars` and `builds` tables in
  `supabase/schema.sql`. Tests in `test/scan-builds.test.mjs`. Checked in Chrome: demo → confirm → check two fields →
  save → studio opens with the saved colours, and the build loads back from the server.
  The browser tests use a result worked out in advance (`test/fixtures/golf/golf-build.json`, made by `node scripts/demo-build.mjs`),
  so they never make a paid call. (The "demo with our car" button was taken off /scan on 2026-12-29: the owner wants no pictures of their car on the site.)
- Ride height method changed during step 4: lightness edges instead of body-colour matching (the same silver read
  L 56 in shade and L 80 in light on the demo car), tyre top snapped up to a clear edge only when an arch edge
  remains above it, and arch search limited to 0.3 of the tyre height.

- Step 5: `node scripts/scan-eval.mjs` runs every set in `../test-scans/` against `answers.json` and writes
  `docs/SCAN_EVAL.md`: per-field accuracy (paint and wheel colour within a ΔE2000 tolerance, ride height within
  15 mm), mean errors, how many wrong answers the confirm screen would have flagged, and time and estimated cost per
  scan. Live mode makes at most 40 model calls per run (hard cap, cannot be raised); `--dry` uses only cached answers
  (`.scan-eval-cache/`, git-ignored because it is derived from real photos). Tests in `test/scan-eval.test.mjs` use a
  temporary set made from the demo photos and a fake model. The first run (dry) found no photo sets.
  Not yet run live: there are no photo sets, and running it costs money (the owner's call, with a key in `.env`).

- Step 6, privacy:
  - The server keeps no photos. `/api/scan/analyse` reads them, measures, and returns a build; nothing is written.
  - People (and so faces) are pixelated in the browser before a photo is kept on the page or uploaded (MediaPipe now
    also returns `person` boxes; `public/scan/privacy.js`, `pickPeople` in `photo-check.js`).
  - The one picture kept after a scan, the studio thumbnail in sessionStorage, is cropped to the car (dropping the
    street and houses around it), and plates found by the model (`regions.plates`) are filled with the plate colour.
    The full photos are cleared from the page after saving.
  - The model is told never to write plate characters or describe people or places, and any plate-like text in its
    free-text fields is replaced with `[plate]` (`scrubText`).
  - The `scans` table holds only id, car name, photo count and status. Builds hold no photos.
- Step 6, limits: scans need a login when accounts are on (as before), and each user gets `SCAN_DAILY_LIMIT` scans a
  day (default 10). The count is in Supabase (`scan_usage` table, changed only by the `use_scan()` function, called
  with the user's token), not in memory. Over the limit returns 429 before any model call. If the count can't be
  checked, the scan is refused (503) rather than run unmetered. Tests in `test/scan-privacy.test.mjs`.

- Backlog 8, car coverage: the scan can return any car id in `cars.json` (Golf Mk6, BMW M5 F90, BMW 1 Series F20),
  each with ride-height figures (`CAR_SPECS` in `lib/scan/ride.mjs`; the BMW stock gaps are estimates). The model also
  reports a body shape. An unsupported car gets `details.support` with a plain "not supported yet" message and the
  nearest base shape (`NEAREST_CAR` in `lib/scan/catalogue.mjs`). The confirm screen shows it with a "Use the …"
  button. Unsupported scans are logged to the new `car_requests` table (`lib/scan/requests.mjs`), and a failed log
  never fails the scan. Tests in `test/scan-coverage.test.mjs`. Checked in Chrome with a modified demo result.

- Step 7, integration (2026-12-07, after the engine branch finished its step 6):
  - `engine-rebuild` merged into this branch (commit 4545690). The code merged cleanly; the doc conflicts were
    resolved by keeping both sides (details in the merge commit). The engine's status file is `docs/ENGINE_STATUS.md`.
  - Saving on /scan opens `/studio?prepared=1&build=<id>`. A small hook in `studio.html` calls
    `public/scan/studio-match.js`, which reads the build (this tab's hand-off, else `GET /api/builds/<id>`), loads its
    car if another is on show (`engine.loadCar`) and applies it (`engine.applyBuild`).
  - Match check: just before the scan page drops the photos, it keeps a signature of each whole-car photo: the car's
    outline as a 48 x 32 grid of cells (from MediaPipe's DeepLab v3 segmenter, in the browser), its width-to-height
    ratio and one body colour. No photo pixels. The studio makes the same signatures from `engine.snapshot` and compares
    them (`public/scan/match.js`): outline overlap (the mirror image counts, since a customer may stand on either side),
    ratio, and colour (CIEDE2000 with lightness counted half). A poor match shows a plain note under the lead text.
  - Measured in `docs/SCAN_MATCH.md` (`scripts/match-eval.mjs`, synthetic photos, no test sets yet): the right car
    passes 9 of 9; a taller SUV-like body is flagged on all three base cars; red photos against a silver build are
    flagged. **It cannot tell the Golf, M5 and F20 apart by outline** (0 of 18): they are too alike at this resolution.
  - Tests: `test/scan-match.test.mjs` (in `npm test`) and `test/studio-match.mjs` (Chrome, end to end through the real
    studio page: pass, wrong paint, wrong shape, a build for another car; run with `BROWSER_EXECUTABLE`). The engine's
    `test/studio-builds.mjs` and `test/studio-smoke.mjs` still pass with the hook in place.
  - Also from the merge: the colour maths moved to `public/scan/colour.js` (the browser needs it; `lib/scan/colour.mjs`
    re-exports it). `vercel.json` now ships the car manifests and the engine's wheel designs with the server, which the
    scan reads. Builds accept the engine's shared wheel designs (`five-spoke`, `twin-spoke`, `multi-spoke`, `mesh`) on
    any car, and the model names the closest one for aftermarket wheels (BUILD_SCHEMA "Changes", engine backlog 10).

- Backlog 9, reg lookup: an optional number plate box on /scan fills in the make, year and starting paint colour.
  It is behind an interface in `lib/scan/reg.mjs` (`lookup(reg)`), with a mock (`REG_LOOKUP=mock`) and a UK DVLA
  Vehicle Enquiry Service adapter (`REG_LOOKUP=dvla` plus `REG_LOOKUP_KEY`). The box is hidden unless a lookup is
  switched on (`GET /api/scan/reg`). Looking up needs a login. The plate is sent only to the lookup service, and is
  never stored, logged or echoed back. Tests in `test/scan-reg.test.mjs`.

- Backlog 10, wheel matching: the model is given the identified car's factory wheel list and names one of its ids,
  which becomes `wheels.style`. Otherwise the style is "aftermarket" if the model says so, or "unknown". The list is
  read from the car's engine manifest (`wheels.options: [{ id, label }]`, as on `engine-rebuild`), or from a
  `wheelOptions` list in `cars.json` if one is there (both cleaned in `wheelOptions()`). Saved builds
  accept only that car's ids, the confirm screen lists them, and changing the car drops a factory wheel id. The
  wheel colour is sampled from the spoke pixels (65th to 85th percentile of brightness over the wheel face). Tests
  in `test/scan-wheels.test.mjs`.

- Backlog 11, photo checks: two new browser checks. Angle uses the car box shape: a side shot narrower than 1.45
  wide-to-tall was taken from the corner, and a corner shot wider than 2.4 was taken from the side (demo boxes
  measured in Chrome: corners 1.04 and 1.17, sides 1.72 and 2.2). Car in shadow flags a mean brightness inside the
  car box under 40 when the photo as a whole is fine. `node scripts/photo-check-eval.mjs` measures false rejects on
  every photo in the test sets plus the demo photos, and the catch rate on blurred, dark and washed-out copies,
  written to `docs/PHOTO_CHECKS.md`. Today, demo photos only: 0 of 3 rejected, all degraded copies caught. Framing,
  angle and shadow need the browser detector and are not in that measurement.

- Backlog 12, robustness: `node scripts/robustness-eval.mjs` makes night, wet, dirty and partly hidden versions of
  the photos (`lib/scan/variations.mjs`) and reports paint, wheel colour, ride height and photo checks for each in
  `docs/SCAN_ROBUSTNESS.md`. It costs nothing: the clean photos' model answer is reused, so it tests our pixel steps,
  not the model. It found two confidently wrong cases, both fixed. At night the paint was 24 ΔE off at 0.86
  confidence: white balance now reports light it couldn't fully correct, which lowers paint confidence (0.31, so the
  user is asked). Something in front of the car in one photo: wrong paint now comes with 0.07 confidence. Dirt is
  fine (2.5 ΔE). Left open: wet paint reads 7.6 ΔE off at 0.62 (just above the threshold), and an obstacle in every
  photo relies on the model marking panels away from it. Tests in `test/scan-robustness.test.mjs`.

- Backlog 13, "Request my car": a form on /scan (the "Car not listed? Request it" link, and a "Request my car" button
  on the not-supported notice, filled in from the scan) saves make, model, generation, year and body shape to
  `car_requests` (`POST /api/car-requests`, needs a login with accounts on). `GET /api/car-requests/counts` returns
  demand per model, counting each person once, via `car_request_counts()`. Without Supabase both use an in-memory
  store for local work. Scans of unsupported cars are logged to the same table (source "scan"). Tests in
  `test/scan-requests.test.mjs`. Checked in Chrome.
  The owner can also see demand in the Supabase SQL editor: `select * from car_request_counts();`.

- Backlog 14: every scan module now has direct tests. `test/scan-modules.test.mjs` covers the helpers that were
  only reached indirectly: colour space round trips, pixel sampling, catalogue helpers, the limit setting, input caps,
  outlines and the detector-unavailable path. The suite has 119 tests: 118 pass, plus the known PDF one.
  `docs/SCAN.md` explains the pipeline in plain English: capture, checks, the one model call, pixel measurements,
  confirm, save, privacy, requests, the measuring scripts, settings and files.

- Backlog 15, cost: `node scripts/cost-report.mjs` writes `docs/SCAN_COST.md`, the cost per scan by step. Estimated
  about $0.064 a scan on Claude Opus 5.5 for four phone photos at 1600 px: photos 64%, instructions 11%, answer 12%,
  thinking 13%. Everything else is free (phone) or a few hundred ms of server CPU. The figures are estimates (no live
  calls) and the report shows real usage once the eval has run live. Two ways to cut it:
  (1) `SCAN_MODEL_PX=1024` sends smaller photos to the model only, while measurements still use the full photos:
  about $0.040 (38% less). Built, off by default.
  (2) A cheaper model through the existing `ANTHROPIC_MODEL`: Sonnet 5.5 about $0.032, Haiku 5.5 about $0.002.
  Both stack, and both need an eval run on real photos before switching. Prices checked against the Claude API
  reference ($4/$20, $2/$10, $0.10/$0.50 per million tokens).
- Fixed while doing 15: photos are now decoded before the model call, so an unreadable photo fails before any paid
  call (it used to fail after).

- Engine manifests (2026-12-07): the scan now reads each car's wheel list from its manifest, the place
  `BUILD_SCHEMA.md` names, as the engine branch has put it. On this branch no manifests exist yet, so nothing changes
  until the branches merge. Checked against the engine branch's real files: the Golf gets `stock` and
  `golf-5-spoke`, and the M5 and F20 get `stock`. Test with a fixture manifest in `test/scan-wheels.test.mjs`; the
  "today no car has a list" check now compares each car with its own manifest, so it stays right after the merge.

## Next
- All numbered steps (0 to 7) and the backlog (8 to 15) are done. What is left needs the owner (below).

## Known issues
- Commit faa59d4 (backlog 8) went in with one failing test: the ride test used the M5 as its example of an
  unsupported car, and the M5 is now supported. Fixed in the next commit by using a car that is still unsupported
  (same check). Commits are now gated on the test log, not on a piped grep.
- `npm test`: all but one pass on this machine. The failing one is
  `test/build.test.mjs` "missing and mismatched manuals ... original PDF with real page numbers". It needs the
  poppler tools (`pdfinfo` as well as `pdftotext`) that `lib/guides.mjs` runs. Git Bash on this PC has `pdftotext`
  but not `pdfinfo`. It fails the same way before any change on this branch. It is not related to the scan work and
  the test has been left alone.

## Test photos
- `../test-scans/` has a README and `answers.example.json` but no photo sets yet (`example-set/` is empty).
  Until the owner adds sets, scan work is built and tested against synthetic fixtures.

## Needs the owner
- Most urgent, before this branch reaches production: run the new parts of `supabase/schema.sql` in the Supabase SQL
  editor. That is the `cars` and `builds` tables, the two new scan statuses (`alter table` lines in the comment), the
  `scan_usage` table and `use_scan()` function, and the `car_requests` table and `car_request_counts()` function.
  Until then, saving a build fails, and every scan is refused with 503 because the daily limit fails closed.
  Optionally set `SCAN_DAILY_LIMIT` in Vercel (default 10).
- Factory wheel lists: the scan now reads the engine manifests' lists. Those are the engine's labels ("As modelled", "5 spoke"), not real factory
  wheel names, so the model can rarely match them from a photo. Real names and short descriptions in the manifests
  would make matching useful.
- Bumper variants disagree between the two branches. `BUILD_SCHEMA.md` names `gti` and `r` for the Golf and the scan
  can return them, but the engine's Golf manifest lists only `standard` (no alternative bumper models yet). A scanned
  Golf with an R bumper saves as `r`, and `applyBuild` lists it as skipped until the engine has that model.
  Decide whether the scan should keep reporting them (left as is: easier to undo).
- Merging into `main`: this branch now contains `engine-rebuild` (up to its commit e593e48). Merging this branch alone
  brings both. If the engine branch moves on, merge it again here first; its `docs/STATUS.md` will conflict with this
  one each time (both sessions write that path), so keep this file and copy the engine's into `docs/ENGINE_STATUS.md`.
- Step 7 match limits are set from synthetic photos. Once `../test-scans` has sets, run `node scripts/match-eval.mjs`
  (free, needs Chrome) and loosen the limits in `public/scan/match.js` if the right car is flagged.
- Reg lookup: to switch it on, apply for a free DVLA Vehicle Enquiry Service API key
  (developer-portal.driver-vehicle-licensing.api.gov.uk), then set `REG_LOOKUP=dvla` and `REG_LOOKUP_KEY` in Vercel.
  DVLA gives make, colour, year and fuel only, not the model. A paid service would be needed for the model.
- Decide on the two cost levers in `docs/SCAN_COST.md` after the live eval (smaller photos for the model, cheaper model).
- Photo sets in `../test-scans/` plus `answers.json`, then a live eval run: `node scripts/scan-eval.mjs` with
  `ANTHROPIC_API_KEY` (or `GROQ_API_KEY`) set. At most 40 calls; about $0.06 a scan on Claude Opus 5.5, estimated from
  about 10k input and 1k output tokens (to be confirmed by the run).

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
- Step 7: the match check uses MediaPipe's DeepLab v3 segmenter (Apache 2.0, about 3 MB from the CDN) for the photo
  outline, because the detector only gives a box. Only a signature (outline grid, ratio, one colour) is kept from the
  photos, never pixels, and only in this browser tab's sessionStorage. If the segmenter can't load, no signatures are
  kept and the studio shows the build without a verdict rather than guessing.
- Step 7: the demo ("Try the demo") does not run the match: its photos are close-ups from other angles than the guided
  shots and would always be flagged.
- Step 7: shape is flagged only when 2 of the 3 views are off, and colour on the middle view, so one badly outlined
  photo does not flag a good build. A view where the car runs off the photo's edge is not judged on shape.
- Step 7: the merge brought the engine's whole branch into this one rather than copying three functions: the build
  calls need the engine's loader, manifests and studio changes. Easy to undo (`git revert -m 1 4545690`).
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
- Step 4: the old "Open my 3D preview" button (typed car name + chosen colours, Talha's demo flow) is kept as a
  secondary "Quick preview" button next to the new "Check my car", so that flow and `test/scan.py` still work. Remove
  it once the scan is trusted.
- Step 4: after saving, the studio is opened through its existing prepared-preview hand-off (sessionStorage
  `moddiy:prepared` with car file, paint and wheel colours), plus `?build=<id>` and sessionStorage `moddiy:build` for
  step 7. `public/studio.html` was not changed.
- Step 4: `vercel.json` now also bundles `public/models/cars.json`, which the scan reads on the server.
- Step 6: the daily limit fails closed (503 when Supabase can't count), because each scan costs money. Easy to flip in
  `lib/scan/limit.mjs` if the owner prefers scans to keep working when the count is down.
- Step 6: plates are filled with the plate colour rather than blurred, so a kept thumbnail looks natural and no
  characters can be recovered. Plates in the four photos sent for analysis are not hidden, because the model needs a
  white reference for the paint colour. Those photos are never stored.
- Step 6: the daily limit counts a scan only once the request is well formed, so a bad upload doesn't use up a scan.
- Backlog 8: nearest shape for unsupported cars. Hatchbacks, SUVs, MPVs, vans and anything unknown go to the Golf;
  saloons, estates, coupés, convertibles and pickups go to the M5 (the only long-bodied base model). Change
  `NEAREST_CAR` when more base models arrive.
- Backlog 8: the per-model demand counts (`car_request_counts()`) are readable by any signed-in user. They show only
  make, model and counts, never who asked, so the app can later show "N people want this car".
- Backlog 10: no factory wheel ids were made up. BUILD_SCHEMA says `wheels.style` is an id from the car's manifest
  wheel list, which the engine owns, so ids the engine doesn't know would break `applyBuild`. Matching works as soon
  as a list is added.
- Backlog 11: the angle limits are set with a wide margin round the four demo boxes, so they only catch clearly wrong
  angles. Tighten them once the test sets give real numbers (`minSideAspect` and `maxCornerAspect` in
  `public/scan/photo-check.js`).
- Backlog 15: `SCAN_MODEL_PX` is off by default, so behaviour doesn't change until the eval shows the smaller photos
  keep accuracy. Switching it on is one setting.
