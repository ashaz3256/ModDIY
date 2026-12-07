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
