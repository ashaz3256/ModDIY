# Scan auto session status (branch: auto/scan)

Task list: AUTOTASK.md.

## Done
- Item 1: `node scripts/scan-eval.mjs --dry` runs on this machine (Linux, Node 22). Nothing stopped it. One fix: the
  default sets folder was always `../test-scans`, which is wrong from a worktree (`modDIY-auto/scan`). It now uses the
  nearest `test-scans` folder in any parent folder (`findSetsDir`, tested), and still falls back to `../test-scans`.
  The "EnvHttpProxyAgent is experimental" warning from undici is harmless and left alone.

## In progress

## Next

## Decisions made without the owner

## Needs the owner
- No real photo sets anywhere: there is no `test-scans` folder in the parents of this worktree or in
  /home/arij/Documents. Items 2 and 3 (live eval and improving the weakest field) need them. Put sets and
  `answers.json` in a `test-scans` folder next to the repo (see the scan README) and a model key in the environment.
