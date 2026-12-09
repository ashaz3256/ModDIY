# Status

Each session kept its own status file. They are in `docs/status/`:

- [engine](status/engine.md)
- [scan](status/scan.md)
- [finder](status/finder.md)
- [site](status/site.md)

This `integration` branch merges all four session branches. See `docs/INTEGRATION.md`.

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

- The BMW M5 F90 and BMW 1 Series F20 are un-hidden (`AUTOTASK.md`, second list, item 7). Both were checked as
  finished first: every manifest selector finds its parts, `node test/studio-builds.mjs` shows all 8 fixture builds on
  each in a real browser, and both were looked at by eye at phone and desktop sizes. The studio's car row now lists
  three cars and the e2e run opens each one. The scan now skips any car marked `"hidden": true`, so a half-built car
  added later cannot be offered before it is listed (a test checks both).

- The GTI and R front bumper options are gone from the scan (`AUTOTASK.md`, second list, item 8): the model is no
  longer asked about the bumper, the check screen has no "Front bumper" row and never asks the user to confirm one,
  every build says `standard`, and saving any other value is refused. The reason is written in
  `docs/BUILD_SCHEMA.md` under "Changes". The studio's two concept bumper mods (`bumper_gti_style`,
  `bumper_r_style` in the mods list) are not part of the scan and were left alone; no car shows them either.

- Screen-reader pass on /scan and /studio (`AUTOTASK.md`, second list, item 9). Written up page by page in
  `docs/SCREEN_READER.md`. In short: one main landmark on each page; dialogs and overlays make the page behind
  `inert`; photo steps, picks, car changes, lights and renders are announced once through one hidden live region
  (`public/a11y.js`); colour pickers say a colour name; the ride-height and compare sliders read as words; mod buttons
  read in parts; build-sheet lines, "Use photos I already have", "Gallery" and "Use my scan" are real buttons; the
  demo note is no longer an alert. Checked by reading Chrome's accessibility tree at every stage before and after
  (`node test/e2e.mjs --aria=<folder>`), by new e2e and unit assertions, and by a browser check of the render flow
  with the paid call mocked. Screenshots before and after match except the demo note, now grey instead of red.

### In progress
- Nothing. All three items of the second list in `AUTOTASK.md` are done; it has no backlog section.

### Decisions made without the owner
- **Second task list done on `auto/polish`, not directly on `integration`.** The task said "work on the integration
  branch only". `integration` is checked out in another folder (`Documents/modDIY`), `CLAUDE.md` says to work only on
  the branch this folder is on, and `npm run test:e2e` (which the task asks for after each step) exists only on
  `auto/polish`. `auto/polish` is `integration` plus the polish commits, so merging it into `integration` brings
  this work with it. Nothing was pushed to `integration`, `dev` or `main`.
- **Both BMWs un-hidden rather than taken out of the scan.** They pass every check there is for a finished car (see
  "Done"). To undo: put `"hidden": true` back on the two entries in `public/models/cars.json` and take them out of
  `CARS` in `public/scan/confirm.js`; the scan then stops offering them on its own.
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

- **Bumper options removed by emptying two lists, not by deleting the field.** `variants.frontBumper` stays in the
  build record (the engine and the contract use it), so nothing saved breaks and a variant can come back by adding
  one line in two files. Two lines in existing tests changed: the sample build that five save tests share
  said `gti` (now `standard`), and one assertion expected the old Golf list. No test was removed, and new assertions
  check that `gti` and `r` are refused, not asked for and not shown.
  To undo: `git revert` the commit "Remove the GTI and R bumper options from the scan".

- **Screen-reader pass checked against the accessibility tree, not by ear.** No screen reader runs on this machine,
  and installing one would be a global install. The tree is what screen readers read, but they differ in how they
  speak it, so a listening pass is in "Needs the owner".
- **Lights on and Sit inside lost their pressed state.** Their words already change ("Lights on" / "Lights off"), and
  both together read as "Lights off, pressed". The look is unchanged (it never showed pressed). To undo: put the
  `aria-pressed` lines back in `public/studio.html`.
- **The fitting guide now opens with focus on its title, not on Close,** so it is read from the top. The earlier
  test only checks that focus comes back when it closes, which still holds.
- **Enter on a picked mod still opens the parts finder** (README feature). Left as it is and written down in
  `docs/SCREEN_READER.md` as a decision for the owner.

### Needs the owner
- **Listen to /scan and /studio once with a real screen reader**: NVDA (free) with Chrome on Windows, and VoiceOver
  on an iPhone. `docs/SCREEN_READER.md` lists what each should hear. About 20 minutes.
- **Decide on "Enter on a picked mod opens the finder"** (see `docs/SCREEN_READER.md`, "Still missing").
- **Run `supabase/migrations/2026-12-08-one-car-requests-table.sql`** in the Supabase SQL editor (or the whole
  `schema.sql`). It has not been run against a real Postgres: there is none on this machine, and adding PGlite (an
  in-process Postgres for tests) as a dev dependency was blocked by the session's permissions. A test checks the
  script's guards as text. Try it on a Supabase branch or a copy first, then check the counts with the queries at the
  end of the file before dropping `scan_car_requests`.
- **Reduced motion now stops the studio's slow orbit too.** The engine session had kept it on purpose; a car turning
  by itself is exactly what the setting asks to avoid, and `?motion=1` still turns all motion back on for demos.
- **No axe-core.** Adding packages is blocked in this session, so the accessibility pass used a hand-written check
  (names, target sizes, running animations, focus styles) and the e2e assertions above. The screen-reader pass
  (9 December) read Chrome's accessibility tree instead; a pass by ear is still worth doing (above).
