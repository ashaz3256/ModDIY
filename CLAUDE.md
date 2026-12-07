# ModDIY

Read README.md first for what the app does and how to run it.

## Rules for every session
- Work only on the branch this folder is already on. Never push to `main` or `dev`: `main` deploys to production.
  Push only your own branch (`git push -u origin <branch>`), after each completed step.
- No paid API calls in tests or evals unless a task says so and gives a cap. Use saved fixtures.
- Never commit API keys, `.env` files, or anything from `../test-scans/` (real photos of people's cars and number plates;
  this repo is public).
- Before using code, models or datasets from another repo, read its LICENSE. Only MIT, Apache 2.0 or BSD without asking.
  Never copy from a repo with no licence, a non-commercial licence, or AGPL. Record anything used in THIRD_PARTY.md
  with source, licence and what was taken. Prefer reading for ideas and writing our own.
- `docs/BUILD_SCHEMA.md` is the shared contract between the 3D engine and the scan. Do not change it without writing
  the reason at the bottom of that file under "Changes".
- Commit after each completed step with a clear message. If a step fails twice, stop, and write what you tried and
  what blocked you in `docs/STATUS.md`.
- Run `npm test` before every commit. Do not delete or weaken an existing test to make it pass.
- Keep `docs/STATUS.md` up to date: done, in progress, next, and anything the owner must decide or supply.
- Windows machine: use forward slashes in code paths, and do not rely on Linux-only tools (the PDF tools in the README
  are not available here).

## Hands-off running (the owner is away)
- Do not stop to ask questions. When something is unclear, choose the option that is easiest to undo, write the
  decision and why in docs/STATUS.md under "Decisions made without the owner", and carry on.
- Never wait for approval between steps. Plan, build, test, commit, push your branch, go to the next step.
- When your numbered steps are done, continue with the "Backlog" section at the bottom of your task file, top to bottom.
- Things that still need the owner go in docs/STATUS.md under "Needs the owner" (keys, photos, licences, anything that
  costs money). Skip that item and move to the next.
- Stay inside this repo folder and ../test-scans (read only). Do not install global software, change system settings,
  or touch other folders on this PC.
- If the same step fails three times, record it and move on to the next step that does not depend on it.
