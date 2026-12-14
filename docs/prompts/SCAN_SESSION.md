# Scan session (branch: scan-rebuild)

Goal: turn four photos of a real car into a build record (docs/BUILD_SCHEMA.md) that configures a shared base model.
We are replacing full photo-to-3D reconstruction, which gives lumpy models that mods cannot be applied to.

Read first: CLAUDE.md, docs/BUILD_SCHEMA.md, lib/studio/scan.js, public/scan.html, lib/providers.mjs, server.mjs,
supabase/schema.sql.

Test photos live outside the repo in ../test-scans/ (see its README). Never commit them. If that folder has no photo
sets yet, build everything against synthetic fixtures and say so in docs/STATUS.md.

Plan each step before coding. Commit and push after each step. Update docs/STATUS.md. Golf Mk6 only for now.

0. Commit the setup files that are already in this folder (CLAUDE.md, docs/).
1. Keep the existing fal route working but put it behind an env flag (SCAN_MODE=reconstruct). The new default is
   SCAN_MODE=configure.
2. Guided capture on /scan: four shots with an on-screen outline for each: front three-quarter, side, rear
   three-quarter, wheel close-up. Check each photo in the browser before upload and reject with a clear reason if it is
   blurry, too dark, or the car is cropped or too small. Works on a phone.
3. Analysis endpoint POST /api/scan/analyse. Input: the four photos and an optional reg or car name. Output: a build
   record exactly as in BUILD_SCHEMA.md. Use the existing model providers in lib/providers.mjs with structured output.
   - car: identify make, model, generation, body style; map to a car id or null.
   - paint.hex: do NOT take the model's guess. Find the body pixels, sample them, correct for white balance and
     lighting, and return the colour. Write this as a pure function with unit tests.
   - wheels, rideOffsetMm (from the tyre-to-arch gap in the side photo relative to wheel diameter), variants, tint.
   - confidence for every field.
4. Confirm screen: show the result, and for any field under 0.6 confidence ask the user to confirm or correct it.
   Save the build (cars and builds tables in supabase/schema.sql, with save and load routes, tests included).
5. Eval: scripts/scan-eval.mjs runs every photo set in ../test-scans/ against answers.json and prints, per field:
   accuracy, plus time and estimated cost per scan. Paid calls allowed here only, capped at 40 per run, with a
   --dry flag that uses cached responses. Write results to docs/SCAN_EVAL.md.
6. Privacy: blur or drop number plates, faces and backgrounds that are not needed before storing anything; store as
   little as possible; scans stay behind login with a per-user daily limit kept in Supabase, not in memory.
7. Integration (only after the engine branch has loadCar, applyBuild and snapshot): open the studio with the saved
   build applied, then compare engine.snapshot views with the user's photos (outline overlap and colour difference)
   and flag a poor match.

Do not edit public/studio.html or public/car.js beyond the smallest hook needed: the engine session owns those.

## Backlog (after step 7, in order)
8. Car identification coverage: extend beyond the Golf to every car id in cars.json, and return a clear
   "not supported yet" result with the nearest body shape for anything else. Log unsupported requests to a table.
9. Reg lookup: optional reg input that fills make, colour and year from a lookup service behind an interface, with a
   mock for tests. Record in STATUS.md which service needs an account or key.
10. Wheel matching: classify the wheel close-up against the car's manifest wheel list, with "aftermarket" fallback and
    a colour sample from the wheel pixels.
11. Photo quality: improve the in-browser checks (blur, exposure, car size, angle) and measure false rejects on the
    test sets.
12. Robustness: night photos, wet cars, dirty cars, partly hidden cars. Add synthetic variations of the test photos
    and report accuracy on each.
13. "Request my car" flow for unsupported cars, saved to Supabase, with a count per model so the owner can see demand.
14. Unit tests for every scan module, and docs/SCAN.md explaining the pipeline in plain English.
15. Cost report: cost per scan by step, and two concrete ways to cut it.
