# Engine session (branch: engine-rebuild)

Goal: one data-driven 3D engine, so adding a car means writing a manifest, not code.

Read first: CLAUDE.md, docs/BUILD_SCHEMA.md, public/studio.html, public/car.js, public/models/cars.json.
Today each car has its own hand-written function in studio.html (`modelCar`, `simpleCar`, `f20Car`) and scanned cars
go through `useScan`, which gets none of the mod logic.

Plan each step before coding. Commit and push after each step. Update docs/STATUS.md.

0. Commit the setup files that are already in this folder (CLAUDE.md, docs/).
1. Baseline. Write screenshot tests that load /studio for each car in cars.json: stock, and with each mod it supports,
   from three fixed angles. Save the images as the baseline. Use the existing test/*.py scripts as a guide.
   This is the safety net for everything after.
2. Write docs/ENGINE_MANIFEST.md: a per-car manifest format that maps mesh and material names to roles (paint, glass,
   each wheel, calipers, lights, front and rear bumper, roof, trim, interior), plus wheel positions, attachment points
   for splitter, skirts, spoiler and diffuser, standard ride height, wheel options and bumper variants.
   Before designing it, read how https://github.com/theshanergy/4x4builder and the three.js car materials example
   structure vehicles and parts. Take ideas only; check each LICENSE; write our own code.
3. Move the 3D code out of studio.html into ES modules under public/engine/ with no behaviour change. Run step 1 tests.
4. Write manifests for the Golf, M5 and F20 that reproduce what modelCar, simpleCar and f20Car do. Add an `id` to each
   entry in cars.json as BUILD_SCHEMA.md says. Replace the three functions with one manifest-driven loader.
   Run step 1 tests; differences must be explained or fixed.
5. Make every mod in CATS operate on manifest roles, never on a named car.
6. Implement the three calls in BUILD_SCHEMA.md: loadCar, applyBuild, snapshot. Add tests for applyBuild with at least
   five different builds per car.
7. Performance. Report model file sizes and load time. Compress with glTF Transform (MIT) and load models on demand.
   m5.glb is 9 MB. Record before and after in docs/STATUS.md.
8. Prove it scales: add scripts/prepare-model.mjs that lists a GLB's meshes and materials and drafts a manifest, so a
   new car needs only a model file, a reviewed manifest, and no engine changes. Document the steps in docs/ADD_A_CAR.md.

Do not touch lib/studio/scan.js or public/scan.html: the scan session owns those.

## Backlog (after step 8, in order)
9. Second and third cars through the new path only: write reviewed manifests so the M5 and F20 pass every test with
   no car-specific code left anywhere. Delete the old per-car functions once the tests prove parity.
10. Wheel system: a small catalogue of wheel models shared across cars, fitted from manifest wheel positions and sizes,
    with colour and finish options. Tests for each car.
11. Paint system: gloss, metallic, satin and matte as proper material presets with correct clearcoat, flake and
    roughness, so `paint.finish` in the build looks right under the studio lights.
12. Ride height and stance from `rideOffsetMm`, with wheels staying on the ground and arches not clipping.
13. Camera: named views (front34, side, rear34, wheel, interior) with smooth transitions, and the camera gliding to
    the part that was just changed.
14. Mobile performance: measure frame rate and memory on a mid-range phone profile, add levels of detail, cap pixel
    ratio, and lazy-load anything not on screen. Report numbers before and after.
15. Loading: progress indicator, graceful failure when a model will not load, and an offline-safe fallback.
16. Unit tests for every engine module, and a docs/ENGINE.md that explains the architecture in plain English.
17. Tidy public/studio.html so it only wires the UI to the engine. Target under 400 lines.
