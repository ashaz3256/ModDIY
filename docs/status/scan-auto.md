# Scan auto session status (branch: auto/scan)

Task list: AUTOTASK.md.

## Done
- Item 1: `node scripts/scan-eval.mjs --dry` runs on this machine (Linux, Node 22). Nothing stopped it. One fix: the
  default sets folder was always `../test-scans`, which is wrong from a worktree (`modDIY-auto/scan`). It now uses the
  nearest `test-scans` folder in any parent folder (`findSetsDir`, tested), and still falls back to `../test-scans`.
  The "EnvHttpProxyAgent is experimental" warning from undici is harmless and left alone.

- Item 4: the Golf Mk6 manifest's wheel list now holds 13 factory wheels (Steel 15, Cleveland, Croft, Porto, Seattle,
  Denver, Monza, Detroit, Talladega, Watkins Glen, Serron, Charleston Shadow, Mallory), each with size and source
  links (VW UK Golf VI brochure, VW Ireland previous-models page, VW UK press kits, a wheel dealer catalogue).
  `confirmed` is `true`, `"partial"` (name and size found, spoke design not) or `false`. The two modelled wheels are
  relabelled "(not identified)". The scan offers these names; the studio skips a factory wheel it has no model of
  and now says so, instead of saying it is a model file. Test added.

- Item 5: `node test/scan-handoff.mjs` clicks through /scan with the demo photos, the confirm screen ("Looks right" on
  each flagged field), Save, and the studio, at phone (390 x 844) and desktop (1280 x 800) size. It checks the saved
  build on the server, and that the studio shows the Golf with the build's paint, wheel colour, tint and ride height.
  It fails if a paid route is called. Both sizes pass. Two things were broken and are fixed: the studio's "Drag to
  spin" hint sat behind the new top nav on desktop, and the demo's "Demo photos of our own car" line was shown in
  red as an error. Not in `npm test` because it needs a browser (it uses Playwright's Chromium, else Chrome).

- Item 6: `node scripts/shape-fit.mjs` writes `docs/SHAPE_FIT.md`. On the only photos here (the demo Golf), the
  base Golf's outline overlaps the photos by 0.776 on average. Ride height, wheel size and track together gain
  +0.005 (at the edge of what the 48 x 32 grid resolves), and the best ride height (+40 mm) is the wrong way from the
  car's real -10 mm: the fit follows the close, high camera and cropped photos, not the car. Nothing shipped.
  Run again on real guided sets.

- Item 7: privacy check. Faces: people are pixelated in the browser when a photo is added, before it goes into a slot,
  is uploaded or kept. Plates: the server keeps no photos (the scan response carries none; tested), and the one kept
  picture (the studio thumbnail in sessionStorage) has plates filled from the scan's plate boxes. Found and fixed: the
  quick preview ("Open my 3D preview") kept the first photo as a thumbnail with nothing hidden, because without a
  scan no plate is known. Now any kept thumbnail with no known plate box is pixelated all over (40 columns: a plate
  is under 7 blocks wide). Tests: `coarsen` on a synthetic plate, a check of scan.html that every stored photo comes
  from `keptThumbnail` and people are hidden before a photo is kept, and the browser hand-off test measures the
  quick-preview thumbnail (mean step 5.8 against 47.8 for the photo as it was).
  Not covered: photos are uploaded to the model provider for the scan with plates still on them (the model is what
  finds the plates). Faces are only hidden where the browser's person detector finds a person.
- Owner, 2026-12-08: the demo car has GTD Nogaro alloys. Added `nogaro` to the Golf Mk6 wheel list (Golf Mk7 GTD
  18 in, 7.5Jx18 ET49, 5 twin spokes; it fits the Mk6). The demo build (`node scripts/demo-build.mjs`, no paid call)
  now names `nogaro` instead of "aftermarket", and its confirm screen lists the Golf's wheels (the list in the saved
  demo was empty). A manifest wheel with no model can name a shared design in `looksLike`; the engine draws that design
  in its place and still lists the wheel as skipped. Nogaro looks like `twin-spoke`, so the studio now shows twin-spoke
  wheels on the demo car instead of the 5-spoke model. Tested in `test/engine-build.test.mjs` and the browser hand-off.

## In progress

## Next

## Decisions made without the owner
- Item 4: the default wheel stays `golf-5-spoke` (the only separate wheel model) even though its factory name is
  not known. Changing the default would change what every Golf build shows. Easy to change in the manifest.

- Item 7: a scan that finds no plate on the front photo also gets the all-over pixelated thumbnail, even if the car
  has no front plate. Safer than keeping a plate the model missed; one line in `keptThumbnail` to undo.
- Nogaro: the sources for the size are forum and seller posts, not a VW document, and the shared twin-spoke design
  is only a stand-in (its spoke shape is not the Nogaro's). The Golf's default wheel is unchanged; only builds that
  name `nogaro`, such as the demo, get it. Remove `looksLike` from the manifest to go back to the fitted wheels.

## Needs the owner
- No real photo sets anywhere: there is no `test-scans` folder in the parents of this worktree or in
  /home/arij/Documents. Items 2 and 3 (live eval and improving the weakest field) need them. Put sets and
  `answers.json` in a `test-scans` folder next to the repo (see the scan README) and a model key in the environment.
