# Status: engine, hands-off run (branch `auto/engine`)

Task list: `AUTOTASK.md`. Last updated 2026-12-08. The earlier engine session's notes follow below, unchanged.

## Done
- **1. Ride height.** `rideOffsetMm` and "Lowered" move the body, the wheels and brakes stay on the ground, and each
  car is held to the lowest height at which no tyre cuts a body panel. Measured limits: Golf -20 mm, M5 -15 mm,
  1 Series -30 mm (all go up to +40). `node scripts/measure-ride.mjs` prints them.
  - Found and fixed on the way: the Golf's brake calipers dropped with the body (now in `ride.fixed`); the Golf's
    gear lever gaiter and stitching are skinned pieces and stayed put while the cabin moved (the engine now moves
    their bones); catalogue tyres had a square shoulder that cut arches sooner than real tyres (now rounded).
  - Tests: `test/engine-ride.test.mjs` (10 tests, in `npm test`, about 25 s) loads the three real models in Node
    through `test/engine-harness.mjs`. `npm test` 320 of 320. `npm run test:builds` PASS in the browser.

- **2. Camera.** Named views `front34`, `side`, `rear34`, `wheel` and `interior` (`engine.view(name)`, and a row of
  Front / Side / Rear / Wheel buttons on the page; interior is the existing "Sit inside"). The first four use the
  same angles as `snapshot()`. Every move eases in and out. Picking an option now glides to the part itself: the
  car reports where each category's part is (`car.focus`), the camera looks at the nearest one, holds, and returns
  exactly to where it was. Getting into and out of a seat is now a move, not a cut. Reduced motion: cuts, no glide.
  - Tests: `test/engine-camera.test.mjs` (15 tests, in `npm test`): on each real car every view shows the whole car
    from the right angle, no frame jumps, glides return to the millimetre, grabbing the camera stops a move cleanly.

- **3. Studio realism (no AI).** Before and after pictures: `docs/status/realism/` (left before, right after).
  Retake them with `node scripts/realism-shots.mjs <folder> --gpu`.
  - Lighting: the car is lit and reflected by a photographed studio (Poly Haven "Studio Small 09", CC0, 1.6 MB,
    `public/env/`). The drawn light panels used before still light the car for the moment the file takes to arrive,
    and stay if it never does. `server.mjs` now serves `.hdr` files.
  - Tone mapping: the "neutral" curve replaces the filmic one, which shifted strong colours (the red wrap came out
    orange-pink; it is now red). The room's lamps and exposure were rebalanced for it.
  - Paint: each finish is now layers, a base coat under a lacquer, in `TUNING.finish` (`manifest.js`): gloss is
    pigment under a mirror lacquer, metallic has metal flake that sparkles close up and fades with distance, satin
    has almost no lacquer, matte none. Wheels take the same layers. Paint, roof and rims are always given a material
    that can carry a lacquer.
  - Shadow: the car is drawn from underneath and blurred into a soft shadow that is darkest where tyres touch and
    follows the real outline (splitter, lowered body). Redrawn only when the car changes.
  - Floor: darker polished floor, so the reflection reads fainter than before.
  - Tests: `test/engine-paint.test.mjs` (8 tests), a lighting and shadow check in the smoke test, finish numbers in
    `npm run test:builds` now read from the engine.

- **4. Phone performance.** Numbers below. What changed, all in `public/engine/quality.js`, `detail.js`, `stage.js`
  and `engine.js`:
  - A **phone tier**, chosen from the screen alone (a finger for a pointer and a short side of 820 px or less):
    pixel ratio capped at 1.5 (desktop stays at 2), shadow map 1024 (2048), floor reflection 512 (1024).
    `?tier=phone` or `?tier=full` on the studio's address forces one, for testing.
  - A **frame-rate governor**: if frames average over 24 ms the pixel ratio steps down by a sixth, to no lower than 1;
    after three calm spells it steps back up.
  - **Levels of detail**, without second copies of the models: on the phone tier the cabin and the smallest parts are
    left out of the floor reflection and cast no shadow, parts under 2.5 pixels across are left out of the picture,
    and the shadow map is redrawn only while something moves. Side by side at phone size the two tiers look the same.
  - **Nothing is drawn when nothing moves** (phone tier): 60 frames a second while orbiting or during a change, 2 a
    second when still. Measured by counting frames in the page.
  - **Lazy loading**: the 1.6 MB studio lighting file is asked for after the car is on the pad, not alongside it.
  - Tests: `test/engine-quality.test.mjs` (9 tests): tiers, governor, and on each real car that only cabin and small
    parts are left out, never painted panels or wheels.

- **5. Loading.**
  - A card over the 3D view shows how far along the model is ("Loading the 3D model · 62%", or megabytes when the
    server gives no size). It waits a quarter of a second first, so a cached model does not flash it. A screen reader
    is told the same (`role="status"`, a `progressbar` with its value).
  - While nothing is on the pad a faint wire outline of a car stands there, so the room is never empty.
  - When a model does not arrive the card says why in plain words: offline, missing from the site, the site had a
    problem, the connection dropped, too slow (30 seconds with no data), could not be opened, or no 3D graphics.
    "Try again" is offered where trying again can help. On first load the standard hand-built car is shown and the
    card says so; when changing car, the car that was showing stays. Before this, every failure silently showed the
    hand-built car and a failed change of car did nothing visible.
  - A browser with no 3D graphics, and a graphics card that drops the picture, now get a message too.
  - Code: `public/engine/loading.js` (progress, stall watch, the words), `loader.js`, `engine.js` (`onLoading`), and
    the card in `public/studio.html`.
  - Tests: `test/engine-loading.test.mjs` (6 tests); four scenarios in the smoke test (slow, missing, dropped then
    retried, failed change of car).

- **6. One source for mods.** `data/mods-catalogue.json` is now the list the engine reads. `public/engine/mods.js`
  holds no labels, notes, colours or legal text any more: it fetches the file (`GET /api/mods-catalogue`, new in
  `server.mjs`; straight from disk in Node) and adds the engine-only fields from a small map (`ENGINE`). The menu it
  builds is identical, field for field, to the hand-written one it replaces. If the data does not arrive the page
  says the studio could not start and offers a reload. Tests: five new ones in `test/mods.test.mjs`, and a
  "no menu data" case in the smoke test. `npm test` 363 of 363.

- **7. Screenshot baseline.** `npm run test:studio` was run, every difference accounted for, and the baseline
  refreshed (392 shots). A second full run afterwards printed PASS 392 shots. Details under "Screenshot baseline"
  below.
- **8. Training pictures.** `scripts/render-training-images.mjs` draws the cars with random paint colour and finish,
  wheel design and colour, ride height (within each car's limits), rear tint, lighting (brightness of the camera, the
  photographed studio and the lamps, and the studio turned round the car) and camera angle. Each picture has a JSON
  label: the build record drawn, the lighting, the camera, the car's outline in the picture, and what the engine
  reports it drew. `--seed` repeats a run. The 50-picture sample is in `training-images/` on this machine (2.8 MB,
  15 seconds with `--gpu`); git ignores that folder and nothing from it is committed. Tests:
  `test/training-images.test.mjs`.
- **9. Unit tests and the guide.** `test/engine-parts.test.mjs` (19 tests) covers the modules that had none: `anim.js`,
  `parts.js`, `lamps.js`, `capture.js`, `loader.js`. `engine.js` and `stage.js` need a real graphics context, so they
  stay covered by the browser tests (smoke and builds); that is said in `docs/ENGINE.md`, which is now up to date
  with items 1 to 8. `npm test`: 387 of 387.

- **After the list: the last two copies of the mod list are gone** (asked for by the owner, 2026-12-08).
  - The AI render (`lib/studio/preview.js`) reads its prompts from `data/mods-catalogue.json`. Same 28 keys and the
    same text as before.
  - "Find all parts" sends the catalogue's finder phrase for each pick instead of the words on the card.
  - Two files of the scan session were touched because they read the old list out of `preview.js` as text:
    `allModKeys()` in `lib/scan/catalogue.mjs` and one check in `test/scan-analyse.test.mjs`. Both now read the
    catalogue and check the same thing.
  - `npm test` 389 of 389; smoke and build tests PASS. No picture changes, so the baseline stands.

## In progress
- Nothing. Every item in `AUTOTASK.md` is ticked, and it has no backlog section.

## Next
- Nothing queued. See "Needs the owner".

## Screenshot baseline (item 7, 2026-12-08)
The first run failed on all 392 shots. No shot was missing or new, no page error was reported, and no mod looked the
same as stock. The old pictures were not on disk, so they were drawn again from the commit that made the old
baseline (`c08d550`, in a temporary copy) and each one measured against its new picture.

| Difference | Shots | Cause | Fixed or kept |
| --- | --- | --- | --- |
| Most of every picture changed (23% to 83% of pixels, typically 60%), and pictures are about 30 levels darker on average | all 392 | Item 3: photographed studio lighting, neutral tone mapping, darker floor, layered paint, the drawn shadow under the car | Kept: intended |
| "Lowered" changes about half as much of the picture as before on the three models (for example Golf side view 42,700 pixels down to 18,700) | 9 | Item 1: the drop is now held to each car's measured limit (20, 15 and 30 mm) | Kept: intended. The hand-built car is unchanged, as it should be |
| The 36 wheel-design shots showed a blue car in the old pictures and the car's own colour now | 36 | A mistake in the old test, already fixed in `0ab0ed5`: the finish shots left a blue wrap on. This is the first baseline taken with the fix | Kept: the new pictures are the right ones |
| Tint, chrome delete, black roof and satin or matte change fewer pixels than before | about 25 | The room is darker, so dark-on-dark changes pass the 12-level threshold in fewer places. Each was looked at: the change is in the same place as before | Kept, with one weak spot, below |
| Every other mod | the rest | Changes the same part of the picture as before (at least 70% overlap both ways) | Nothing to explain beyond the lighting |

Weak spot, not fixed: on the black M5, rear tint now changes only 16 to 208 pixels depending on the view (721 to
1,905 before) and the black roof cannot be told from the black paint in the side view (it could barely before: 84
pixels). Both still pass the test's own rule (a mod must show in at least one view). A lighter cabin or a brighter
room would bring the tint back; that is a lighting decision for item 3's numbers, so it is listed under "Needs the
owner" rather than changed here.

Two things about the test itself:
- 24 cabin shots of the M5 come out 0 or 1 pixel different from run to run. With the pictures on disk the test
  allows 30 pixels, so it passes; on a fresh clone with no pictures those shots can only be compared by hash and may
  fail until `--update` is run once.
- The old baseline's hashes did not all reproduce here even from its own commit: 23 shots apart from the wheel ones
  (18 of the hand-built car from the front, 5 of the M5). My reading: the old baseline was made on another machine,
  and software rendering is not bit-for-bit the same across processors. So this baseline belongs to this machine;
  on another one, run `--update` at this commit first and compare from there.
- A full run takes about 12 minutes here with the default four jobs.

## Phone performance (item 4, 2026-12-08)
Measured with `node scripts/measure-phone.mjs`: a 412 x 915 screen at 2.625 device pixels per CSS pixel, touch,
processor slowed four times, frames drawn on this PC's graphics card. **No real phone was used.** Frame time here is
the work the page and driver do per frame; a phone's graphics chip adds the cost of filling pixels, which the "pixels
drawn" column stands in for. Car seen from outside, three-quarter view.

| Car | | Frame time | Frames a second | Draw calls | Triangles drawn | Megapixels drawn a frame | Graphics memory (counted) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| VW Golf | before | 19.2 ms | 52 | 777 | 1,275,000 | 6.1 | 75 MB |
| | after | 12.5 ms | 80 | 385 | 790,000 | 0.8 | 41 MB |
| BMW M5 | before | 29.4 ms | 34 | 559 | 769,000 | 6.1 | 109 MB |
| | after | 21.1 ms | 47 | 325 | 488,000 | 0.8 | 75 MB |
| BMW 1 Series | before | 8.6 ms | 116 | 166 | 213,000 | 6.1 | 70 MB |
| | after | 9.0 ms | 111 | 126 | 144,000 | 1.1 | 42 MB |

- "Megapixels drawn" is the screen plus the reflection plus (before only) the shadow map, every frame. Before, the
  screen was drawn at pixel ratio 2; after, the cap is 1.5 and the governor took the Golf and M5 to 1.25 under the
  slowed processor.
- "Graphics memory" is a count of geometry, textures and drawing surfaces, not a reading from the graphics card. The
  M5's 41 MB of textures is now the largest part and is unchanged.
- JavaScript memory (heap, after a collection): 24 to 39 MB before and after; no real change.
- Standing still, the phone tier now draws 2 frames a second instead of 60.
- **Time for the car to arrive at 10 Mbit/s** (`node scripts/measure-phone-load.mjs`, model file fully in, middle of
  three): Golf 7.6 s to 6.4 s, M5 9.0 s to 7.7 s, 1 Series 5.2 s to 4.0 s. This 1.2 s is what the lighting file
  added in item 3 and deferring it takes away again; compared with before item 3 it is level.
- **Seen but not changed (outside the engine):** the first 2.5 s on that connection go on three.js (1.3 MB) and the
  page's fonts (about 1.2 MB of `.ttf`). Serving the fonts as `.woff2` would be the next largest gain for phones.
- **Not done:** second, simpler copies of the models (the M5 still draws 260,000 triangles), and smaller textures
  for phones. Both change files in `public/models/` and need the screenshot baseline for each, so they are left as
  a next step rather than rushed.

## Decisions made without the owner
- **"Lowered" is now a smaller drop: 20 mm on the Golf, 15 mm on the M5, 30 mm on the 1 Series** (it was 45, 40 and
  45). Why: at the old heights the tyres cut through the front arches of all three models by 5 to 25 mm; these models
  already sit low, with a tight arch gap. The task says arches must not clip, and limiting the drop is the change
  that is easiest to undo. To undo for one car: lower `ride.minMm` and `ride.loweredMm` in its manifest
  (`test/engine-ride.test.mjs` will then fail and say by how many millimetres the tyre cuts in). A deeper drop
  without clipping needs models with more arch room, or wheels that tuck inwards as the car drops, which this
  engine cannot do for cars whose four wheels are one piece.
- **A build's `rideOffsetMm` is held to the same per-car limits** (was -80 to +40 for every car). A scan that measures
  -40 on a Golf is shown at -20 and the skipped list says so. Recorded under "Changes" in `docs/BUILD_SCHEMA.md`.
  The scan session may want to know: its `lowered` threshold is -30 mm, lower than two of the cars can now show.
- **A tyre may graze a panel by up to 2 mm** in the test, because the measurement works in centimetre squares.
- **The three "already lowered" build fixtures now use -10 mm, not -30**, so they still mean "a little lower, nothing
  skipped" on every car. Expected heights in `test/fixtures/builds.json` were updated to the new limits.
- **The screenshot baseline was not refreshed in this step.** Lowered shots and catalogue wheel shots have changed on
  purpose (smaller drop, rounder tyres). Item 7 runs the baseline and accounts for every difference.
- **Camera: the named views look at the car's left side**, because that is the side `snapshot()` and the guided
  photos use, so the view on screen and the snapshot match. The usual orbit starts on the right side. To undo:
  change `turn` handling in `viewPose` in `public/engine/camera.js`.
- **Camera: "interior" has no button of its own**; "Sit inside" is that view. Four new buttons sit in a row above it.
- **Camera: the glide to a part now starts gently** (ease in and out; it used to start at full speed), because it
  travels further than before.
- **Status for this branch is kept in this file**, not in `docs/STATUS.md`, which is an index shared with the other
  branches and would conflict on merge.
- Playwright's Chromium was downloaded into `.playwright-browsers/` inside this folder (gitignored), as before.

- **Studio lighting file is CC0 (public domain), which is not on the "MIT, Apache 2.0 or BSD" list.** The task says to
  use a studio HDR and check its licence; CC0 asks for less than any of the three (no credit, no conditions), so it
  was used and recorded in `THIRD_PARTY.md`. To undo: delete `public/env/` and the engine falls back to drawn panels.
- **The finish numbers changed** (for example metallic 0.7/0.3 became 0.75/0.36 with flake), so saved builds look a
  little different. `test/fixtures/builds.json` was updated to the new numbers; nothing in `docs/BUILD_SCHEMA.md`
  changed, it only names the finishes.
- **Honest limits of item 3:** the floor is darker than before and metallic paint seen very close on the M5 is
  flatter than the old look. Both are one-line changes in `stage.js` (`ENV`, the lamps, the floor colour) and
  `TUNING.finish` if the owner prefers the earlier balance.
- **The browser tests can use the graphics card** (`STUDIO_GPU=1`): software rendering on this machine draws about
  two frames a second. The screenshot baseline still uses software rendering so its pictures stay comparable.

- **No built-in copy of the mod list for when the catalogue cannot be fetched** (`docs/MODS_CATALOGUE.md` suggested
  one). A second copy is exactly what item 6 removes, so instead the page says it could not start. To undo: have
  `readCatalogue` in `public/engine/mods.js` fall back to a bundled copy.
## Needs the owner
- **Rear tint on a black car is hard to see under the new lighting** (see "Screenshot baseline"). Decide whether
  to lighten the cabin or brighten the room; both change every picture.
- **The screenshot baseline was made on this Linux machine.** If the tests are to run on the Windows PC, run
  `node test/studio-baseline.mjs --update` there once at this commit and commit the result.
- Nothing new from item 1. If a 15 to 30 mm drop is too subtle for the demo, say so: the options are above.

---

# Status: engine session (branch `engine-rebuild`)

Plan: `docs/prompts/ENGINE_SESSION.md`. Last updated 2026-12-07.
- **A real mid-range phone for item 4.** The numbers are from a desktop pretending (slowed processor, phone-sized
  screen). Open the studio on a phone and tell us if orbiting the M5 is smooth; `?tier=full` shows the old behaviour.

## Done
- Step 0: committed the setup files (`CLAUDE.md`, `docs/`).
- Step 1: screenshot baseline. `node test/studio-baseline.mjs` (`npm run test:studio`) photographs the 3D canvas for
  the Golf, M5, F20 and the hand-built fallback car: stock, every mod each car supports, lights on, one custom
  colour and the prepared-photo path, from three fixed angles (interior mods from the two seats). 332 shots, about
  12 minutes, compared hash for hash with `test/studio-baseline/baseline.json`. How to run it is in the README.
- Step 2: `docs/ENGINE_MANIFEST.md`, the per-car manifest format. `THIRD_PARTY.md` started.

- Step 3: the 3D code is out of `studio.html` (1,233 lines down to 539) and in ES modules under `public/engine/`:
  `engine.js` (the room, the car on show, the frame loop), `stage.js`, `camera.js`, `lamps.js`, `parts.js`,
  `loader.js`, `wheels.js`, `capture.js`, `anim.js`, `state.js`, `mods.js`, and the three car functions in `cars/`.
  All 332 baseline shots are identical. New `test/studio-smoke.mjs` clicks through tabs, options, seats, lights,
  the showcase reel and the scan path with animation on, since the baseline runs with animation off.
  `scripts/prepare-model.mjs` (lists a model's materials and pieces) was started early because step 4 needs it.

- Step 4: one manifest-driven loader. `public/models/manifests/` holds a manifest each for the Golf, M5 and F20;
  `public/engine/car.js` builds any car from its model and manifest and `public/engine/manifest.js` checks the
  manifest and reads its selectors. The three hand-written car functions (`engine/cars/*.js`) are deleted. Each
  `cars.json` entry has the `id` from `BUILD_SCHEMA.md` and a `manifest` path; the Golf's replacement wheel moved
  from `cars.json` into its manifest. `docs/ENGINE_MANIFEST.md` was brought in line with the real format (reasons
  under its "Changes"). New unit tests: `test/engine-manifest.test.mjs`.
  Screenshot result, new loader against the step 1 baseline: 326 of 332 shots the same. The differences, all
  intended:
  - Golf and M5 "prepared" shots (6): the customer's paint and wheel colours from /scan now show. Before, the Golf
    took the colours and lost them on the first redraw, and the M5 never took them (the old code looked for
    material names that are mesh names in that file), so both showed stock colours.
  - M5 "Side skirts" is gone (3 shots removed, 329 left): the M5's carbon kit mesh holds a front lip and a rear
    diffuser and no skirts, so the option switched on an empty part. This was the "looks the same as stock" finding.

- Step 5: every mod works on a named part of the manifest, never on a named car. Each category in `CATS`
  (`public/engine/mods.js`) now says what it needs (a role, an attached part, a lowered ride height or a lamp), and a
  manifest that offers a mod without that part is refused at load with a message naming what is missing. What makes
  one option differ from another (satin wrap, dash finish, which splitter blade) is a flag on the option, so
  `engine/car.js` contains no option names and no car names. `studio.html` lost its hard-coded list of model files
  (the /scan path checks the file against `cars.json`). The fallback car's gloss red and gloss white wraps now
  work. Screenshots: 329 pass; only the fallback car's six red and white wrap shots changed, as intended. Smoke
  test passes.

- Step 6: the three calls from `BUILD_SCHEMA.md` are on the engine: `loadCar(carId)`, `applyBuild(build)` and
  `snapshot({ view, width, height })`. `public/engine/build.js` reads a build record against a manifest and lists
  everything the car cannot show with a reason; `public/engine/snapshot.js` takes the four guided-photo views on a
  plain background. A build's paint, wheel colour, ride height and tint become that customer's "Stock". The /scan
  "prepared" colours now go through the same code. Tests: six builds per car in `test/fixtures/builds.json`, read
  without a browser by `test/engine-build.test.mjs` (in `npm test`) and shown on the real models by
  `node test/studio-builds.mjs` (`npm run test:builds`, about a minute). How the engine reads a build is written at
  the bottom of `BUILD_SCHEMA.md`.

- Step 7: performance. `scripts/compress-model.mjs` (glTF Transform, MIT) repacks a model without touching its
  shapes or names; `scripts/measure-load.mjs` reports what each car downloads and how long it takes to appear.
  Numbers are under "Performance" below.

- Step 8: `scripts/prepare-model.mjs` now also drafts a manifest from a model (`--draft <id>`) and checks a manifest
  against its model (`--check`), and `docs/ADD_A_CAR.md` is the step-by-step guide. Tried on the three models we
  have: each draft gets the scale, the nose direction, the wheel layout and the headlamp places right (within 20 cm
  of the hand-set ones), loads in the studio, and takes paint, wheel colour, calipers and lowering with no hand
  edits. The Golf's draft comes up white, because that model has no usable materials of its own and needs the
  "restyle" look; the guide says what to do. Roof, tint, splitter and skirts need a cut and are left as notes in the
  draft. Tests: `test/prepare-model.test.mjs`. The script's size readings were wrong for packed models; fixed.
- All eight numbered steps are done. The backlog is next.

- Backlog 9: the M5 and F20 run through the manifest path only. The old per-car functions went in step 4, once the
  screenshots proved parity; a search of `public/engine/` and `studio.html` finds no car, make or model name. What
  differs between cars is data in their manifests (`tuning` holds the per-car finish numbers).
- Backlog 10: wheel system. A shared catalogue of four wheel designs (5 spoke, twin spoke, multi spoke, mesh) in
  `public/engine/wheel-designs.js`, drawn by our own code (`public/engine/wheels.js`) to the size and place of the
  wheels each car came with, so every car, including future ones, gets them with no model files and no licences.
  They turn, stay on the floor when the body is lowered, and take the wheel colours and "Any colour". The Wheels
  tab shows the designs after the colours. A build record can name one in `wheels.style`. Tests per car: every
  design goes on, differs from every other, sits on the floor, takes a colour and comes off again
  (`test/studio-builds.mjs`); 36 new baseline shots (4 designs, 3 cars, 3 views).

- Backlog 11: paint system. One set of four finishes (gloss, metallic, satin, matte: `FINISHES` in
  `public/engine/mods.js`, numbers under `finish` in `TUNING`) used three ways: the paint a car arrives with
  (`paint.finish` in a build record), any wrap or "Any colour" (a Finish row appears in the Wrap tab once a colour
  is picked), and wheel colours (the same row in the Wheels tab). With no finish chosen a wrap looks as it did
  before. Tests: the numbers per finish on each car, four finishes give four different pictures, a finish with no
  colour changes nothing; 27 new baseline shots (3 finishes, 3 cars, 3 views).

## Waiting for one confirming run (backlog 11)
The full screenshot comparison for backlog 11 has now been stopped by the system for low memory three times on
2026-12-07 (once before any result, once after finishing, once part way). What is known:
- Smoke test: PASS. Build test on all three cars: PASS. Unit tests: 63 of 64 (the usual PDF one).
- The one completed comparison failed only on the 36 catalogue wheel shots, each by about 41,000 pixels. That was a
  mistake in the test, not the engine: the new finish shots left a blue matte wrap on, and the wheel shots that
  follow were taken on a blue car. The test now clears the picks first (`test/studio-baseline.mjs`).
- Not yet seen: a comparison with that fix in. The earlier output was cut to its last lines, so it is not proven
  that no other shot failed, though none was listed.
To confirm, with other programs closed: `node test/studio-baseline.mjs --jobs=1` (slower, about 25 minutes, but uses
half the memory of `--jobs=2`). It should print PASS 392 shots.

## In progress
- Nothing can run until the confirming run above is done.
- Backlog items 12 to 15 and 17 all need the browser tests and wait for the run above.

## Performance (step 7, 2026-12-07)
| Car | File | Before | After | Before, compressed in transit | After, compressed in transit |
| --- | --- | --- | --- | --- | --- |
| BMW M5 | `m5.glb` | 8,895 KB | 5,748 KB | 6,785 KB | 4,530 KB |
| BMW 1 Series | `bmw.glb` | 3,528 KB | 1,367 KB | 1,945 KB | 1,165 KB |
| VW Golf | `golf.glb` + `golf-wheel.glb` | 3,797 KB | unchanged | 2,513 KB | unchanged |

"Compressed in transit" is the gzip size; the live host (Vercel) sends model files compressed, so this is close to
what a phone downloads. At 10 Mbit/s that is about 5.4 s down to 3.6 s for the M5 and 1.6 s down to 0.9 s for the
1 Series (arithmetic from the sizes, not measured on a phone).
- **What was done.** M5: 762,790 corners stored, 426,222 after joining exact duplicates; same 259,936 triangles.
  All 90 M5 screenshots passed the comparison; a later run that lists near-matches showed they had moved by about 15 pixels each out of 400,000 (under the limit of 30), so the M5 baseline was refreshed after backlog item 10. 1 Series: it was not compressed at all; now packed with meshopt and its
  PNG textures stored as lossless WebP. Its 86 screenshots moved by about 125 pixels each out of 400,000 (single
  pixels on panel edges, looked at and not visible), so its baseline was refreshed.
- **What was tried and dropped.** Meshopt's extra filters made the 1 Series 230 KB smaller but shifted paint
  reflections in every shot (about 1,700 pixels), so they are off for models that did not arrive packed that way.
  The Golf is already packed and comes out 4% bigger if repacked, so the script leaves it alone.
- **Time to appear** on this PC (headless Chromium, software rendering, local server, middle of three runs): Golf
  870 ms before and 892 after, M5 1,023 and 996, 1 Series 886 and 872. No real change: with no network in the way,
  opening the file is a small part of the second it takes. The gain is the download.
- **Loading on demand** was already the case and is now measured: the studio fetches only the model of the car on
  show (see the "files fetched" column of `node scripts/measure-load.mjs`). The M5's file is not touched until the M5
  is chosen. The Draco decoder is never fetched, since no model uses it.
- **Where the rest of the M5's size is.** 426,000 corners for 260,000 triangles is still heavy: the model has many
  hard edges and texture seams. Going further means simplifying shapes, which changes how the car looks; that
  belongs with the phone work in backlog item 14 (lower-detail versions for small screens).

## Baseline confirmed after step 4
The screenshot baseline was regenerated in full on 2026-12-07 with the step 4 code (329 shots) and compared twice
more: PASS both times. The smoke test passes too.
- One thing is different from before step 4: the M5's two three-quarter views are not bit-for-bit the same from run
  to run. In the second comparison 42 M5 shots had a different hash, and in every one of them no pixel moved by more
  than the per-pixel threshold (12 out of 255), so nothing a person could see. The Golf, the F20 and the fallback car
  were bit-identical. Cause not tracked down (each M5 run takes nine minutes under software rendering); the likely
  one is the order parts are drawn in, which depends on the order the model's textures finish loading.
- The test now prints which shots passed on tolerance and by how many pixels, so drift would show up.
- Consequence: on a fresh clone without the images on disk, M5 three-quarter shots can fail on hash alone. Regenerate
  the images first (see "Baseline images are not committed" below).

## Next
- Then the backlog, items 9 to 17.

## Found while building the baseline (existing behaviour, not changed yet)
The baseline records what the studio does today, including these. Each is left alone until the step named, so that
the "no behaviour change" steps can be checked against an honest baseline.
- "Lights on" has no bloom halo. `studio.html` loads `three/addons/postprocessing/*` on first use, but those files are
  not in `public/vendor/three/`, so the request fails and the error is swallowed. Not done in steps 3 to 5; planned with
  the loading work (backlog item 15): add the four files and their shaders from three.js (MIT). The `lights_on` shots will change.
- Fallback car (`public/car.js`): `wrap_red` and `wrap_white` changed nothing. Fixed in step 5 (two entries added to
  its paint table). The fallback car itself is still hand-written code; backlog item 9 decides its future.
- M5: "Side skirts" looked the same as stock. Fixed in step 4 (the model has no skirts; the option is removed).
- The showcase reel (`/studio?showcase=1`) holds the page for minutes at its second "reveal" under software
  rendering. Same before and after step 4. The smoke test now opens the reel last so it cannot block other checks.
- The M5 and F20 are `hidden` in `cars.json`, so the M5 cannot be reached from any page today (the F20 only through
  `/scan`). The test un-hides them for itself.

## Known test state on this machine
- `npm test`: 47 of 48 pass. The one failure was there before this branch changed anything:
  `test/build.test.mjs:217` ("missing and mismatched manuals allow an exact link or original PDF with real page
  numbers") returns 422 on the PDF upload. It needs Poppler's `pdftoppm`, which is not installed on this Windows
  machine (`pdftotext` is present through Git for Windows, `pdftoppm` is not). The test is unchanged.
- The Python browser tests (`test/*.py`) were not run: Python Playwright is not installed here and installing it
  would be a global install.

## Decisions made without the owner
- **Baseline images are not committed, only their hashes.** 332 PNGs are about 117 MB, and each honest refresh of the
  baseline (the paint work in backlog item 11 will change nearly every shot) would add that much again to a public
  repo's history, which cannot be taken back. The images are saved in `test/studio-baseline/images/` (gitignored)
  and `baseline.json` holds a SHA-256 per shot. With the images on disk a failing shot gets a pixel count and a diff
  picture; on a fresh clone it can only pass or fail until the images are regenerated (check out the commit that
  last changed `baseline.json`, run `--update`). To undo: delete the `images/` line from `.gitignore` and commit them.
- **Screenshot test is Node, not Python.** The task said to use the `test/*.py` scripts as a guide. Python Playwright
  is not installed and the new rule forbids global installs, so the test uses the `playwright` npm package as a dev
  dependency, with Chromium downloaded into `.playwright-browsers/` inside this folder (gitignored). It follows the
  Python scripts' shape: own server on 127.0.0.1, `/api/config` stubbed, outside requests blocked.
- **A small test hook was added to `studio.html`** (`window.__test`, only on 127.0.0.1, next to the existing
  `__reveal` and `__intro` hooks): set picks, set the camera, draw one frame. Without it the camera drifts with the
  slow orbit and no two screenshots match. The render loop was given a name (`loop`) so the hook can step it; the
  page behaves the same.
- **Software rendering (SwiftShader) for the screenshots**, so the baseline does not depend on the graphics card.
  Slower (about 2 to 5 seconds a shot) but the same on every run.
- **Paid endpoints are blocked in the test** (`/api/preview`, `/api/scan`, `/api/search` are aborted), so a mistake
  cannot spend money.
- **Dead code dropped in step 3:** the unused `MODEL_URL` constant in `studio.html`.
- **4x4builder could not be read.** The repository named in the task is gone from GitHub; the one copy found has no
  licence, so by the licence rule it was not read. The manifest design leans on the three existing car functions
  and the three.js example (MIT) instead.
- **Step 4: the two "prepared" colour bugs were fixed, not reproduced.** The task said to reproduce the old car
  functions and to explain or fix differences. Showing the customer's own colours is what that path is for, so the
  manifest loader applies them on every car. To undo: remove the "colours the customer gave" lines in
  `public/engine/car.js`.
- **Step 4: M5 "Side skirts" option removed**, because the model has no skirt part to show. To undo: put `skirts`
  back in `mods.outside` in `public/models/manifests/bmw-m5-f90.json`.
- **Step 4: per-car finish numbers kept as `tuning` in each manifest** (the Golf's wrap is slightly rougher, the
  F20's tint keeps the glass colour, and so on) so the pictures stayed the same. Step 5 or the paint work in backlog
  item 11 can make them one set of numbers; that will change pictures and is the owner's taste to judge.
- **The baseline refresh was not restarted** after the system stopped it for low memory, until the owner said to run it.
- **Step 6: ride height and "lowered" do not add up.** A build may give `rideOffsetMm` and also list the `lowered`
  mod. The car sits at the lower of the two, because a scan that sees a lowered car is likely to report both. To
  undo: change the `want` line in `apply()` in `public/engine/car.js` to add them.
- **Step 6: ride height is held between -80 and +40 mm** (`RIDE` in `public/engine/build.js`), a guess at where
  wheels start to cut through arches on these models. Backlog item 12 (stance) should measure it per car.
- **Step 6: paint finish numbers are first guesses** (`finish` in `TUNING`, `public/engine/manifest.js`): gloss,
  metallic, satin and matte each set metalness, roughness and clearcoat. Backlog item 11 (paint) refines them.
- **Step 6: wheel designs and bumper variants in a build are reported as skipped**, not shown: there is one wheel
  design per car and no bumper models. Backlog item 10 covers wheels.
- **Step 6: snapshots have no floor or shadow**, only the car on flat `#e9ebee`, so the car can be cut out or compared
  with a photo easily. To undo: stop hiding the room in `public/engine/snapshot.js`.
- **Step 7: the original, larger model files are not kept in the folder**, only in git history (commit `4623180`
  and earlier). To get one back: `git show 4623180:public/models/m5.glb > m5-original.glb`.
- **Step 7: the 1 Series baseline was refreshed** for the edge-pixel changes described under "Performance".
- **Backlog 9: the hand-built fallback car (`public/car.js`) stays.** It is not the M5 or F20 and it is what the
  studio shows when no model file can be loaded, which backlog item 15 (offline fallback) needs. It is the one
  place mods are still written as code for one car.
- **Backlog 10: catalogue wheels are generated, not downloaded.** No wheel models with a usable licence are in the
  repo apart from the Golf's, and generated ones fit any car. They are simple shapes (tapered, bevelled spokes); if
  the owner wants real wheel models, add them as files in a manifest's `wheels.options` and extend the catalogue.
  To undo: empty `WHEEL_DESIGNS`.
- **Backlog 10: a wheel design is part of the car, not a mod.** It is chosen in the Wheels tab but is not in the
  build sheet, the mod count or the "Find parts" list, because the keys there are shared with the server's part
  finder and AI render (`lib/studio/preview.js`), which have no entries for wheel designs. Adding them is a change
  for the session that owns that file.
- **Backlog 10: wheel finish.** Colours exist (gloss black, bronze, silver, any colour); separate finish choices
  (matte, machined face) were left for the paint work in item 11, which sets up the finish presets.
- **Backlog 11: a finish is not in the build sheet or the AI render request.** Like wheel designs, the list sent to
  the part finder and the AI render is keyed by mod, and those keys live in `lib/studio/preview.js`. A satin blue
  wrap is sent as the blue wrap. To carry the finish through, that file needs a way to take it.
- **Backlog 11: finish numbers are the owner's taste.** They are in one place (`finish` in `TUNING`,
  `public/engine/manifest.js`); a manifest can override them per car under `tuning.finish`.
- **Backlog 11: metallic is shine only.** There is no flake texture: it is a more mirror-like, slightly rougher
  paint under lacquer. Real flake needs a normal map, which would be a new asset.
- `.claude/settings.json` appeared in the folder during the session. It was not created by this work and is left
  uncommitted.

## Needs the owner
- **Bumper variants.** `BUILD_SCHEMA.md` names Golf front bumper variants `gti` and `r`, but no model has alternative
  bumper parts (only the hand-built fallback car draws them). The engine will accept the field and report it as
  skipped until bumper models exist. Needs: bumper part models with a usable licence, or a decision to drop them.
- **Demo car models** are CC BY 4.0 demo stand-ins (README already says to replace them before a public launch).
- **Poppler on this PC**, if the one failing PDF test should pass here.
