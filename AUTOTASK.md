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
- [ ] 9. Screen-reader pass on /scan and /studio.
