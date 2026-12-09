# Handover

Written 8 December 2026 on `auto/polish`, which sits on top of `integration` (the four session branches merged, see
`docs/INTEGRATION.md`). Nothing here is on `main` yet. `main` deploys to production.

ModDIY lets a driver photograph their car, see it in 3D with modifications, and then find the parts and the fitting
guide. Four pieces, built by four sessions:

| Piece | Pages | Code | Docs |
|---|---|---|---|
| Site: landing, accounts, forms, owner stats | `/`, `/login`, `/profile`, `/loi`, `/request-car`, `/privacy`, `/terms`, `/stats` | `lib/site/`, `public/site.js`, `public/auth.js` | `docs/SITE.md`, `docs/status/site.md` |
| Scan: four photos to a build record | `/scan` | `lib/scan/`, `public/scan/`, `public/scan.html` | `docs/SCAN.md`, `docs/BUILD_SCHEMA.md`, `docs/status/scan.md` |
| 3D engine and studio | `/studio` (and `/garage`, AI concept images on a photo) | `public/engine/`, `public/studio.html`, `public/models/` | `docs/ENGINE.md`, `docs/ENGINE_MANIFEST.md`, `docs/status/engine.md` |
| Product finder and fitting guides | `/demo`, `/build` | `lib/finder.mjs`, `lib/guides.mjs`, `public/finder.html`, `public/views.js` | `docs/FINDER.md`, `docs/status/finder.md` |

All served by one Node server, `server.mjs` (on Vercel through its default export). How to run it: README, "Run it
locally". Every setting: `.env.example`.

## What works
"Tested" means covered by `npm test` (322 tests, no network, no keys) or `npm run test:e2e` (a real browser at phone
and desktop sizes, sign-in mocked). Neither touches the real Supabase project or any paid API.

- **Home, login, sign-up, log-out.** Tested in the browser against a mocked Supabase.
- **Scan with the demo photos** through the check screen to a saved build that opens in the studio. Tested in the
  browser. The check screen asks the user to confirm anything the scan was unsure of before it will save.
- **Scan with real photos.** The route (`POST /api/scan/analyse`) is tested with saved model answers. The real model
  call, the per-user daily limit (`SCAN_DAILY_LIMIT`, default 10) and the paint and ride-height measurements have
  not been checked on real photo sets: there are none yet (see "Needs the owner").
- **Studio**: the VW Golf Mk6, BMW M5 F90 and BMW 1 Series F20 are all listed in the car row and open from a saved
  build. Mods, paint finishes, lights, sitting inside, the hand-off to the finder: tested in the browser and by the
  build tests. A car marked `"hidden": true` in `public/models/cars.json` is left out of the studio's list and is
  not offered by the scan either.
- **Product finder** with the saved Golf example: tested. Live search needs `TAVILY_API_KEY` and a model key.
- **Request my car**: one table and one set of routes for the public form, the form on /scan and scans of unsupported
  cars (`docs/CAR_REQUESTS.md`). Tested against a mock; the SQL has not been run on a real database.
- **Accessibility**: the scan and studio controls have names, their dialogs handle focus and Escape and make the page
  behind unreachable, the studio tabs answer the arrow keys, picks and photo steps are announced, colour pickers
  say the colour, and "reduce motion" stops the camera moves and the slow orbit. What a screen-reader user gets,
  page by page, and what is still missing: `docs/SCREEN_READER.md`. Checked against Chrome's accessibility tree and
  by the e2e run, not yet by ear with a real screen reader.

## What is half done
- **Database not set up for the merged app.** `supabase/schema.sql` (and the new
  `supabase/migrations/2026-12-08-one-car-requests-table.sql`) have to be run in Supabase. Until then, on the live
  site, saving a build fails and every real scan is refused (the daily limit fails closed).
- **Scan accuracy unknown.** The eval (`npm run eval`, `docs/SCAN_EVAL.md`) is built and waiting for photo sets.
  Ride-height figures for each car (`CAR_SPECS` in `lib/scan/ride.mjs`) are estimates until then.
- **Screenshot baseline not re-confirmed after the merge.** `npm run test:studio` (392 shots, about 25 minutes with
  `--jobs=1`) was stopped for low memory three times before the merge and has not been run since
  (`docs/status/engine.md`, "Waiting for one confirming run"). The images are not in git, only their hashes.
- **Bumper variants.** The record still has `variants.frontBumper`, but no model has a bumper variant part, so the
  scan no longer offers the Golf's `gti` and `r`: every build says `standard` and the check screen has no "Front
  bumper" row. They come back by listing the variant in `BUMPERS` (`lib/scan/catalogue.mjs`) and `CARS`
  (`public/scan/confirm.js`) once a model has the part (`docs/BUILD_SCHEMA.md`, "Changes").
- **"Lights on" has no bloom.** The three.js post-processing files are not in `public/vendor/three/`.
- **Two copies of the mods list.** `data/mods-catalogue.json` and `public/engine/mods.js`; a drift test keeps the shared
  fields equal. The engine should read the JSON.
- **Old photo-to-3D route** (`/api/scan`, `lib/studio/scan.js`) is still in the code, off by default, with nothing in
  the site calling it. Delete it with `test/scan-mode.test.mjs` if it is not coming back.
- **`/api/scan/car-requests`** is kept as an alias of `/api/car-requests` for one release. Remove it after.
- **Event counts from the studio and scan pages.** `window.modTrack(...)` is not called there yet, so `/stats`
  counts scans only from the `scans` table and has no `build_started` or `build_saved` events.

## What to do next, in order
1. Run `supabase/schema.sql` in the Supabase SQL editor (it is safe to run again), then check the car requests copy
   with the queries at the end of the migration file. Set `SUPABASE_SERVICE_ROLE_KEY` and `OWNER_EMAILS` in Vercel.
2. Open the Vercel preview of this branch on a phone and go through scan, studio, finder and request-car.
3. Put three or four real photo sets of the Golf in `../test-scans/` with `answers.json` and run the scan eval
   (capped: it costs money per scan). Calibrate `stockGapMm` from a car known to be standard.
4. Run `npm run test:studio -- --jobs=1` with other programs closed, and commit the refreshed `baseline.json` if it
   only differs where expected.
5. Merge `auto/polish` into `integration`, then `integration` into `main`.
6. Then: make the engine read `data/mods-catalogue.json`; add the bloom files; bumper variant models for the Golf, if they are wanted;
   listen to /scan and /studio once with NVDA and with VoiceOver on an iPhone (`docs/SCREEN_READER.md`).

Open decisions for the owner are collected in `docs/STATUS.md` under "Needs the owner" and in each
`docs/status/<session>.md`.

## How to add a car
Full guide, field by field: `docs/ADD_A_CAR.md`. In short:

1. **Model.** A `.glb` with paint, wheels and glass as separate pieces or materials, under about 6 MB and 400,000
   triangles, with a licence that allows it (only MIT, Apache 2.0 or BSD without asking the owner; see `CLAUDE.md`). Record it
   in `THIRD_PARTY.md`.
2. **Id.** `make-model-code` in lower case, for example `bmw-3-series-g20`. It never changes: saved builds use it.
3. **Files.** Put the model in `public/models/`, then:
   ```sh
   node scripts/compress-model.mjs public/models/g20.glb
   node scripts/prepare-model.mjs public/models/g20.glb --draft bmw-3-series-g20 --name "BMW 3 Series" > public/models/manifests/bmw-3-series-g20.json
   node scripts/prepare-model.mjs --check public/models/manifests/bmw-3-series-g20.json
   ```
   Work through the `notes` the draft leaves in the manifest.
4. **List it** in `public/models/cars.json` with `"hidden": true` until it is finished. The scan reads the same file
   and skips hidden cars, so it starts recognising the car when the flag comes off in step 8.
5. **Look at it** with `npm run local` and `/studio`, using the table in `docs/ADD_A_CAR.md` step 7 to fix scale,
   direction, paint, wheels, ride height and lights. Add the mods that need a cut (roof, rear tint, kit parts).
6. **Scan side.** Add the car's tyre size and standard arch gap to `CAR_SPECS` in `lib/scan/ride.mjs` (without it the
   scan cannot measure ride height on that car), and its id to the `insert into public.cars` list in
   `supabase/schema.sql` (saved builds reference that table). If its model has front bumper variant parts, add them to
   `BUMPERS` in `lib/scan/catalogue.mjs`, to `CARS` in `public/scan/confirm.js` and to `docs/BUILD_SCHEMA.md`. If it is a better stand-in for a body shape than the
   current one, change `NEAREST_CAR` in the same file.
7. **Tests.** Add at least five builds for the id to `test/fixtures/builds.json`, and the id to the list in
   `test/engine-manifest.test.mjs`. Then `npm test`, `node test/studio-baseline.mjs --update --car=g20` (look through
   the images by eye) and `node test/studio-builds.mjs --car=bmw-3-series-g20`.
8. **Finish.** Remove `"hidden": true`, run the `insert into public.cars` line in Supabase, and commit the model,
   manifest, `cars.json`, fixtures and `baseline.json` together.
