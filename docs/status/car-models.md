# Our own car models (`feature/own-car-models`)

Goal: replace the four Sketchfab models with brandless ones we made ourselves, before ModDIY charges anyone.

## Done
- 2026-12-14: TRELLIS v1 notebook and first hatch. Right shape, lumpy surface. Not good enough.
- 2026-12-15: TRELLIS.2 notebook works on the free Colab T4. The hatch it made is clearly better.
- 2026-12-15: `tools/car-models/split_parts_t2.py` turns the raw file into a studio car: `public/models/hatch-a.glb`
  (1.4 MB) with `public/models/manifests/hatch-a.json`. Checked in a real browser with the car's listing injected:
  wraps, finishes, wheel colours, the four catalogue wheels, black roof, lights and lowering (to -40 mm) all work, and
  `scripts/prepare-model.mjs --check` passes. `scripts/measure-ride.mjs` gives -55 mm as the lowest clean ride height.

## In progress
- Nothing running. Waiting for the owner to judge the hatch in the studio.

## Next
1. List `hatch-a` in `cars.json` (entry and build fixtures are ready in `tools/car-models/hatch-a.listing.json`).
2. Make the other body shapes the same way (one Colab session each: 55 minutes to build, 9 minutes per car).
3. Take the four Sketchfab models out and update the credits.

## Known flaws of hatch-a
- No interior. The manifest offers cabin lights only so the seat cameras exist; sitting inside shows an empty shell.
- Glass is opaque (nothing behind it to show), so there is no tint mod.
- All side glass on one flank is one pane: the pillars between the doors were lost.
- Rear quarter panels still ripple under gloss paint. The arch gaps are see-through (no arch liner).
- 14 pieces only. `test/engine-quality.test.mjs` wants at least 20 parts per car, and `test/engine-ride.test.mjs`
  wants more body pieces than wheel pieces. Splitting trim and glass into their separate islands would do it.

## Decisions made without the owner
- hatch-a is NOT in `cars.json`. Listing it failed six tests, and three of them are about more than this model:
  `test/model-credit.test.mjs` requires every car to be a Sketchfab CC BY model "Modified by ModDIY", and the scan
  tests (`scan-analyse`, `scan-confirm`, `scan-coverage`) put every listed car in the list the scan may answer with
  and need `CAR_SPECS` for it. A brandless hatch in that list would let a scan call a real car "hatch-a". Those tests
  were left as they are; the car stays unlisted, which is the choice that is easiest to undo.
- Glass roughness 0.16 and no metalness: mirror glass showed a studio strip light as stripes across the side window.
- Ride: `minMm` -40 and `loweredMm` -30, inside the measured -55.

## Needs the owner
- Say whether the hatch is good enough to go on with the other shapes.
- Decide how a scan should treat our own models (offer "hatch-a" as the nearest shape, or never return it). That
  changes `docs/BUILD_SCHEMA.md`, so it is not done yet.
- Each further car needs the owner's Chrome with Colab open (the Hugging Face token lives there).
