# Polish tasks (branch auto/polish)
Tick an item when it is finished, tested, committed and pushed. Work top to bottom.

- [x] 1. End-to-end smoke test with Playwright on the merged app, phone and desktop sizes: home, sign up and log in
      against a mock, scan with demo photos, studio, add a mod, finder link, request-car, privacy. One script,
      `npm run test:e2e`. Fix every failure you find, smallest change first.
- [x] 2. Remove what the merge made dead: old scan polling in the studio, unused routes, duplicate helpers. Prove
      with tests and the smoke run that nothing broke.
- [x] 3. "Request my car" exists twice (docs/INTEGRATION.md, decision 1). Write docs/CAR_REQUESTS.md proposing one
      table and one set of routes that serves both the public form and automatic logging from scans. Then build it,
      with a SQL migration that is safe to run on a database that already has both tables, and tests.
- [x] 4. `.env.example` listing every environment variable the app reads, with one line on each and no values.
      README section "Run it locally" that works from a fresh clone.
- [x] 5. Accessibility and reduced-motion pass on /scan and /studio controls.
- [x] 6. docs/HANDOVER.md: what works, what is half done, what to do next, and how to add a car.

## Second list (8 December 2026)
Done on `auto/polish` (see `docs/STATUS.md`, "Decisions made without the owner", for why not directly on
`integration`). `npm test` and `npm run test:e2e` were run after each item, before its commit and push.

- [x] 7. Unhide the BMW 1 Series and M5 if they are finished, or stop the scan offering cars that do not work.
- [x] 8. Remove the GTI and R bumper options from the scan (no model has them).
- [x] 9. Screen-reader pass on /scan and /studio.

### Summary of the second list
**7. The BMWs are un-hidden.** Before un-hiding, I checked that both are finished: every manifest selector finds its
parts, all 8 fixture builds each show correctly in a real browser (`node test/studio-builds.mjs --car=...`), and both
look right at phone and desktop sizes. The studio now lists three cars, and the e2e run opens each one. As a guard for
the future, the scan now skips any car marked `"hidden": true`, so a half-built car can never be offered (tested).
Commit `048f495`.

**8. The GTI and R bumper options are gone from the scan.** No model has those parts. The model is no longer asked
about the bumper, the check screen has no "Front bumper" row and never asks for one to be confirmed, every build says
`standard`, and `POST /api/builds` refuses `gti` or `r`. `variants.frontBumper` stays in the record, so nothing saved
breaks, and a variant can come back by adding one line in `lib/scan/catalogue.mjs` and one in
`public/scan/confirm.js`. The reason is written in `docs/BUILD_SCHEMA.md` under "Changes". Commit `23b3c86`.

**9. Screen-reader pass.** Full write-up: `docs/SCREEN_READER.md`. Both pages now have one main landmark. Dialogs and
overlays make the page behind unreachable. Photo steps, mod picks, car changes, lights and renders are each
announced once. Colour pickers say a colour name, the sliders read as words, mod buttons read in parts, and the
controls that only worked with a mouse or were unreachable (build-sheet lines, "Use photos I already have", "Gallery",
"Use my scan") are real buttons. The changes were checked against Chrome's accessibility tree at every stage, before
and after (`node test/e2e.mjs --aria=<folder>`), by new e2e and unit assertions, and by a browser check of the render
flow with the paid call mocked. **Not checked by ear:** no screen reader runs on this machine, so a 20-minute pass with
NVDA and VoiceOver is listed for the owner in `docs/STATUS.md`.

**Tests.** `npm test` (322 pass, 0 fail; 317 before) and `npm run test:e2e` (passes on phone and desktop) were run
after each item, before its commit. No test was deleted or weakened. Two lines in existing scan tests changed with
item 8: a shared sample build said `gti`, and one assertion expected the old Golf bumper list.

**Branch.** All on `auto/polish`, pushed after each item, not on `integration` directly. `integration` is checked out
in the main folder, `CLAUDE.md` says to work only on the branch this folder is on, and `npm run test:e2e` exists
only here. `auto/polish` is `integration` plus the polish commits, so merging it into `integration` brings all of
this. Nothing was pushed to `integration`, `dev` or `main`.

**For the owner** (also in `docs/STATUS.md`, "Needs the owner"): listen to both pages with a screen reader once;
decide whether Enter on a picked mod should keep opening the parts finder; merge `auto/polish` into `integration`
when happy.
