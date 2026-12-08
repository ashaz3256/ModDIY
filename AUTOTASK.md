# Scan tasks (branch auto/scan)
Tick an item when it is finished, tested, committed and pushed. Work top to bottom.
Real photo sets are outside the repo. Look for a `test-scans` folder in the parent folders of this worktree and in
/home/arij/Documents. Never commit them. If none exist, say so under "Needs the owner" and do the items that do not
need them.

- [x] 1. Run `node scripts/scan-eval.mjs --dry` and fix anything that stops it running on this machine.
- [ ] 2. (Blocked 2026-12-08: no test-scans folder found; see docs/status/scan-auto.md.) If real photo sets and answers.json exist: one live eval, at most 40 paid calls. Record accuracy per field,
      time and cost in docs/SCAN_EVAL.md.
- [ ] 3. (Blocked: needs item 2.) Take the weakest field from that eval and improve it. Re-run using cached responses where possible. Repeat
      for the next weakest field. Stop when a change does not improve the score.
- [x] 4. Factory wheels: replace placeholder labels in the Golf Mk6 manifest wheel list with real factory wheel names
      and sizes, each with a source link. Mark any you could not confirm.
- [x] 5. Browser test of the whole handoff with Playwright: /scan with the demo photos, confirm screen, saved build,
      studio opens with that build applied. Phone and desktop sizes. Fix what breaks.
- [x] 6. Shape-fit experiment, measurement only: render the base Golf from the four guided views, compare its outline
      with the photo outlines, and report the overlap. Then try scaling ride height, wheel size and track to improve
      it. Write results to docs/SHAPE_FIT.md. Do not ship anything from this.
- [ ] 7. Privacy check: confirm number plates and faces are blurred before anything is stored, with a test.
