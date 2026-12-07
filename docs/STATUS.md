# Status: engine session (branch `engine-rebuild`)

Plan: `docs/prompts/ENGINE_SESSION.md`. Last updated 2026-12-07.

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

## In progress
- Nothing. Step 5 is next. **Read "Baseline needs one confirming run" below first.**

## Baseline needs one confirming run
The last full refresh of the screenshot baseline (`node test/studio-baseline.mjs --update`) was stopped by the
system for low memory when it was almost finished, and it was not started again. Where that leaves things:
- The comparison run before it finished properly and gave the result above (326 the same, 6 explained).
- `baseline.json` now holds the hashes of the pictures the stopped run did write (319 of 329). Of those, 69 have a
  different hash from the step 1 baseline while having passed the comparison, so they differ by 30 pixels or fewer
  out of 400,000: every F20 side view, most M5 side and rear views, one Golf shot. Not yet tracked down; the likely
  cause is that parts are drawn in a different order (the new loader shares one material copy per role where the
  old code made one per mesh), which can flip a few edge pixels. How many pixels exactly was not measured.
- 10 shots were not re-photographed: the 3 M5 "lights on" shots and `golf/prepared__rear34` and the 3 M5
  "prepared" shots (these 4 hold hashes from the earlier, completed partial update). The M5 "lights on" hashes are
  still the step 1 ones and may be a few pixels out.
- `m5/stock__front34`, the first shot taken of that car, came out with a different hash in two runs of the same
  code. Within tolerance, but the baseline was hash-identical run to run before step 4, so this needs a look.
- To do when memory allows: close other programs, run `node test/studio-baseline.mjs --update --jobs=2`, then
  `node test/studio-baseline.mjs --jobs=2` twice and check for PASS both times. The smoke test
  (`node test/studio-smoke.mjs`) passed on the new loader before the M5 skirts option was removed and has not been
  run since; that last change was checked with a direct load of all three cars (no errors or warnings).

## Next
- Step 5: mods in `CATS` operate on manifest roles.
- Step 6: `loadCar`, `applyBuild`, `snapshot` with tests.
- Step 7: performance (model sizes, load time, glTF Transform compression, on-demand loading).
- Step 8: `scripts/prepare-model.mjs` and `docs/ADD_A_CAR.md`.
- Then the backlog, items 9 to 17.

## Found while building the baseline (existing behaviour, not changed yet)
The baseline records what the studio does today, including these. Each is left alone until the step named, so that
the "no behaviour change" steps can be checked against an honest baseline.
- "Lights on" has no bloom halo. `studio.html` loads `three/addons/postprocessing/*` on first use, but those files are
  not in `public/vendor/three/`, so the request fails and the error is swallowed. Fix when the lighting code moves
  (step 3 or 5): add the four files and their shaders from three.js (MIT). The `lights_on` shots will change.
- Fallback car (`public/car.js`): `wrap_red` and `wrap_white` change nothing, because its paint table has no entry
  for them. Goes away in step 5, when wraps work on the paint role.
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
- **The baseline refresh was not restarted** after the system stopped it for low memory; see above.
- `.claude/settings.json` appeared in the folder during the session. It was not created by this work and is left
  uncommitted.

## Needs the owner
- **Bumper variants.** `BUILD_SCHEMA.md` names Golf front bumper variants `gti` and `r`, but no model has alternative
  bumper parts (only the hand-built fallback car draws them). The engine will accept the field and report it as
  skipped until bumper models exist. Needs: bumper part models with a usable licence, or a decision to drop them.
- **Demo car models** are CC BY 4.0 demo stand-ins (README already says to replace them before a public launch).
- **Poppler on this PC**, if the one failing PDF test should pass here.
