# Status

Each session kept its own status file. They are in `docs/status/`:

- [engine](status/engine.md)
- [scan](status/scan.md)
- [finder](status/finder.md)
- [site](status/site.md)

This `integration` branch merges all four session branches. See `docs/INTEGRATION.md`.

## Any car (integration, 2026-12-09)
Done:
- `public/car.js`: the hand-built car has five body shapes (hatchback, saloon, estate, coupe, SUV; van/MPV/pickup/
  convertible map onto them) and scales to a car's length, width and height. It can take the customer's paint and rim colours.
- `public/car-shapes.js`: guesses shape and size from any typed name (table of common UK cars, no network call).
  Unknown names get an average hatchback, and the studio says so.
- Studio: "Show my car" box, `?generic=auto&car=<name>` (or a shape), a shape picker, the label "Similar shape · not
  your exact car", and "Try these mods on your own photos", which hands the car and picks to /garage.
- /scan: the quick preview and the confirm screen never dead-end. A car with no exact model opens the stand-in with the
  scan's colours and parts. No build is saved for those (builds need a car from the catalogue). BUILD_SCHEMA unchanged.
- Copy on /, /scan and /request-car says "any car", with exact 3D only for the Golf Mk6.
Decisions made without the owner:
- Photos are not handed from /scan to /garage: the scan page never stores full photos (number plates), so people add
  them again in the garage.
Next: exact models for the most-requested cars (needs commercial-use models; costs money, owner decides).

## Reg lookup, sharing and build cost (`feat/reg-share-cost`, 2026-12-09)
Done:
- Number plate lookup in the studio ("Look up my number plate") and on /scan (`public/reg-box.js`). The DVLA gives make,
  colour and year but no model, so the customer picks the model from a short list per make (`public/car-models.js`) or
  types it. The studio then opens the stand-in in the DVLA colour (`?paint=`). Off until `REG_LOOKUP=dvla` and
  `REG_LOOKUP_KEY` are set; `REG_LOOKUP=mock` works for demos (AB12 CDE, MD18 BMW).
- Build cost (`public/build-cost.js`): the finder's build page shows "£640 to get this look", the cheapest offer per mod
  (delivered price when known, leaving out listings the supplier says do not fit), and says which mods still need a
  price. The total is kept in the browser for a week, and the studio's build sheet shows it for the same car and mods.
- Share my build (`public/share.js`): a 1080x1350 picture (Instagram feed, TikTok photo posts) with the car, mods and
  total, shared through the phone's share sheet or saved; and a link `/b?shared=1&...` that carries the whole build in
  its query string (nothing stored, never a number plate). Anyone can open it without an account; the server gives it
  its own preview title and text.
- Funnel events: `reg_looked_up`, `build_priced`, `build_shared`, `share_opened` (on /stats).
Needs the owner:
- Run `supabase/migrations/2026-12-09-share-cost-events.sql` (or the whole `schema.sql`), or the four new events are
  refused by the database.
- Apply for a DVLA VES key (free): https://register-for-ves.driver-vehicle-licensing.api.gov.uk/ , then set
  `REG_LOOKUP=dvla` and `REG_LOOKUP_KEY` in Vercel.
Decisions made without the owner:
- The studio shows a price only once the finder has priced that exact build; there are no guessed "typical" prices.

## Polish branch (`auto/polish`)
Task list: `AUTOTASK.md`.

### Done
- `npm run test:e2e`: one Playwright smoke run at phone and desktop sizes (home, sign up and log in against a mock,
  demo scan through to saving the build, studio with one mod and the finder link, both "request my car" forms,
  privacy). Needs Chromium (`npx playwright install chromium`, or `BROWSER_EXECUTABLE`). Fixed on the way: saving a
  build crashed with a 500 when the database insert returned no row (now a 502 that says so).
- Removed what the merge left dead: the studio's polling of the old photo-to-3D route (`/studio?scan=`), the
  `markScan` helper it used, its status pill, and three copies of the Bearer-token regex in `server.mjs`.

- One "request my car": the public form, the form on /scan and scans of unsupported cars all write to
  `public.car_requests`; one set of routes (`POST /api/car-requests`, `GET /api/car-requests/top`,
  `GET /api/car-requests/counts`). Design in `docs/CAR_REQUESTS.md`, migration in
  `supabase/migrations/2026-12-08-one-car-requests-table.sql` (also folded into `schema.sql`).

- `.env.example` lists all 36 variables the app reads, one note each, no values; a test fails when code reads one
  that is not listed, and checks the server starts from an unedited copy. README "Run it locally" (checked from a
  fresh clone: `npm ci`, copy `.env.example`, `npm run local`, every page answers, `npm test` passes). New script
  `npm run local` loads `.env` (Node 22.9+). Fixed on the way: an empty `ANTHROPIC_EFFORT` was sent to the API as ''.

- Accessibility and reduced motion on /scan and /studio. Scan: the check and request panels are dialogs that take
  focus, give it back when they close, and close on Escape; focus stays put when the check list redraws; each "Looks
  right" button names its item; the ride-height slider is a 32px target; the spinner and photo zoom calm down with
  reduced motion. Studio: no slow orbit with reduced motion; the category tabs use arrow keys (one tab stop); the mod
  count is announced; the render images have alt text; the guide gives focus back when it closes; the "Any colour"
  chip shows a focus ring. The e2e run checks names, dialog focus, Escape, the tabs and the orbit.

- `docs/HANDOVER.md`: what works, what is half done, what to do next, and how to add a car.

### In progress
- Nothing. All six items in `AUTOTASK.md` are done; it has no backlog section.

### Decisions made without the owner
- **Old `/api/scan` route kept.** Nothing in the site calls it any more (the scan page uses `/api/scan/analyse`), but it
  is switched off by default (`SCAN_MODE=reconstruct` turns it on) and has its own tests, which the rules say not to
  delete. Deleting `lib/studio/scan.js`, its `studioApi` entry in `server.mjs` and `test/scan-mode.test.mjs` is the
  next step if the owner does not want photo-to-3D back.
- **E2E clicks the studio's mod chip through the DOM.** Headless Chromium renders the car with software WebGL, which
  starves animation frames, so Playwright's "stable" check and frame-based polling time out. The test waits for the
  car (`window.__test.ready`, local only), then clicks the chip's own `onclick`, and polls every 250 ms.
- **Car requests keep the site's table name** (`car_requests`), because the public insert policy, account deletion and
  the owner's stats already use it. The scan's table is copied in and left in place, not dropped; the drop is written
  at the end of the migration, commented out.
- **`/api/scan/car-requests` kept as an alias** for one release, so a page cached before the deploy still works.
- **Scan requests need a 2-letter make**, the same as the public form and the shared table's check (one scan test now
  uses `MG` instead of `A`, and a new assertion checks `A` is refused).
- **Scan and signed-in counts now count one row per person per car**, not one per request (docs/CAR_REQUESTS.md).
  Two existing scan tests were updated to the new table name, URL and row (with `car_key`); every assertion they made
  is still made.

### Needs the owner
- **Run `supabase/migrations/2026-12-08-one-car-requests-table.sql`** in the Supabase SQL editor (or the whole
  `schema.sql`). It has not been run against a real Postgres: there is none on this machine, and adding PGlite (an
  in-process Postgres for tests) as a dev dependency was blocked by the session's permissions. A test checks the
  script's guards as text. Try it on a Supabase branch or a copy first, then check the counts with the queries at the
  end of the file before dropping `scan_car_requests`.
- **Reduced motion now stops the studio's slow orbit too.** The engine session had kept it on purpose; a car turning
  by itself is exactly what the setting asks to avoid, and `?motion=1` still turns all motion back on for demos.
- **No axe-core.** Adding packages is blocked in this session, so the accessibility pass used a hand-written check
  (names, target sizes, running animations, focus styles) and the e2e assertions above. An axe or screen-reader pass
  by a person is still worth doing.
