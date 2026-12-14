# Integration branch

`integration` merges the four session branches on top of `main`: `engine-rebuild`, `scan-rebuild`,
`finder-hardening` and `site-polish`. Merged on 8 December 2026.

## State
- `npm test`: 309 of 309 pass on Linux with Node 22 and poppler installed.
- The server starts and these respond: `/`, `/studio`, `/scan`, `/garage`, `/request-car`, `/privacy`, `/api/config`,
  `/api/car-requests/top`, `/api/scan/car-requests/counts`, `/api/site-status`.
- Not checked: anything in a browser, the 332-shot studio baseline (`npm run test:studio`), any paid API call, and
  anything against the real Supabase project.

## Decisions made while merging
1. **Two "request my car" features.** The scan and site sessions each built one on the same table name and route.
   Both are kept:
   - Site (public form, email, no login): `public.car_requests`, `top_car_requests()`, `POST /api/car-requests`,
     `GET /api/car-requests/top`, page `/request-car`.
   - Scan (signed-in, logged automatically when a scan finds an unsupported car): renamed to
     `public.scan_car_requests`, `scan_car_request_counts()`, `POST /api/scan/car-requests`,
     `GET /api/scan/car-requests/counts`.
   Follow-up: done on `auto/polish`, which folds them into one table and one set of routes (docs/CAR_REQUESTS.md).
2. **Mods drift test.** The finder's catalogue test read `CATS` from `studio.html`. The engine moved it to
   `public/engine/mods.js` and added engine-only fields (`needs`, `finish`, option flags). The test now compares the
   fields both sides share. Follow-up: make `data/mods-catalogue.json` the one source the engine reads.
   **Done 2026-12-08 on `auto/engine`:** `public/engine/mods.js` builds its menu from that file (served to the
   browser at `GET /api/mods-catalogue`); engine-only fields are a small map in the same module. See
   `docs/MODS_CATALOGUE.md`.
3. **Route order in `server.mjs`.** Site routes first, then the studio routes, then the scan session's routes.
4. **Scan events.** `scan_started` and `scan_finished` are now recorded on `POST /api/scan/analyse`, since the old
   `/api/scan` route is off by default.
5. **`vercel.json`.** `includeFiles` is the union of both branches' lists.
6. **Status files.** Each session's `docs/STATUS.md` is kept as `docs/status/<session>.md`.
7. **`docs/BUILD_SCHEMA.md`.** The engine and scan version is kept; the other branches had the original.

## What the owner must do before this can work for real
1. Run the whole of `supabase/schema.sql` in the Supabase SQL editor. The file says each block is safe to run again.
2. Set the server secrets the site session needs (see `docs/status/site.md`): `SUPABASE_SERVICE_ROLE_KEY` and
   `OWNER_EMAILS`, in Vercel and locally. Never in a page or in git.
3. Put real photo sets and `answers.json` in `test-scans/` and run the scan eval.
4. Decide on the Golf `gti` and `r` bumper variants: the scan can report them, no model has the parts.
5. Open the Vercel preview for this branch on a phone and click through scan, studio, finder and request-car.

Do not merge this into `main` until step 5 looks right: `main` is production.
