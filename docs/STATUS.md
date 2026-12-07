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

## In progress
- Step 4: manifests for the Golf, M5 and F20; one manifest-driven loader; `id` on each `cars.json` entry.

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
- M5: "Side skirts" (`side_blades`) looks the same as stock from all three angles. To be looked at in step 4, when
  the M5's carbon kit cut is written into its manifest.
- The M5 and F20 are `hidden` in `cars.json`, so the M5 cannot be reached from any page today (the F20 only through
  `/scan`). The test un-hides them for itself.

## Known test state on this machine
- `npm test`: 40 of 41 pass. The one failure was there before this branch changed anything:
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
- `.claude/settings.json` appeared in the folder during the session. It was not created by this work and is left
  uncommitted.

## Needs the owner
- **Bumper variants.** `BUILD_SCHEMA.md` names Golf front bumper variants `gti` and `r`, but no model has alternative
  bumper parts (only the hand-built fallback car draws them). The engine will accept the field and report it as
  skipped until bumper models exist. Needs: bumper part models with a usable licence, or a decision to drop them.
- **Demo car models** are CC BY 4.0 demo stand-ins (README already says to replace them before a public launch).
- **Poppler on this PC**, if the one failing PDF test should pass here.
