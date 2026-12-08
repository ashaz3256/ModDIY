# Engine tasks (branch auto/engine)
Tick an item when it is finished, tested, committed and pushed. Work top to bottom.

- [x] 1. Ride height: `rideOffsetMm` and the `lowered` mod move the body while wheels stay on the ground and arches
      do not clip. Tests for each car.
- [ ] 2. Camera: named views (front34, side, rear34, wheel, interior) with smooth moves, and the camera glides to the
      part that was just changed, then returns.
- [ ] 3. Studio realism, no AI: environment lighting from a studio HDR (check its licence), physically based car paint
      per finish, soft contact shadows, subtle floor reflection, correct tone mapping. Before and after screenshots.
- [ ] 4. Phone performance: measure frame rate and memory at a mid-range phone profile, cap pixel ratio, add levels of
      detail, lazy-load what is off screen. Numbers before and after in docs/status/engine.md.
- [ ] 5. Loading: progress indicator, clear message when a model fails to load, no blank canvas.
- [ ] 6. One source for mods: make `data/mods-catalogue.json` the list the engine reads (see docs/INTEGRATION.md,
      decision 2), keeping engine-only fields in the manifest or a small engine map. All tests stay green.
- [ ] 7. Run `npm run test:studio` (the screenshot baseline). Explain or fix every difference, then refresh the baseline.
- [ ] 8. `scripts/render-training-images.mjs`: render a car with random paint, wheels, ride height, lighting and camera
      angle, saving each image with a JSON label. 50 images as a sample, not committed.
- [ ] 9. Unit tests for every engine module that lacks them; finish docs/ENGINE.md.
