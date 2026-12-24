# Our own car models (`feature/own-car-models`)

Goal: replace the four Sketchfab models with brandless ones we made ourselves, before ModDIY charges anyone.

## Done
- 2026-12-14: TRELLIS v1 notebook and first hatch. Right shape, lumpy surface. Not good enough.
- 2026-12-15: TRELLIS.2 notebook works on the free Colab T4. The hatch it made is clearly better.
- 2026-12-15: `tools/car-models/split_parts_t2.py` turns the raw file into a studio car: `public/models/hatch-a.glb`
  (1.4 MB) with `public/models/manifests/hatch-a.json`. Checked in a real browser with the car's listing injected:
  wraps, finishes, wheel colours, the four catalogue wheels, black roof, lights and lowering (to -40 mm) all work, and
  `scripts/prepare-model.mjs --check` passes. `scripts/measure-ride.mjs` gives -55 mm as the lowest clean ride height.

## Round 2 (2026-12-15, after the owner said it is "nowhere near where it should be")
- Licence problem found and fixed in the tools: TRELLIS.2's export used nvdiffrast, which is research-only. The
  notebook no longer installs nvdiffrast or nvdiffrec; `run_t2.py` cleans the mesh with CuMesh (MIT) and writes one
  colour per vertex. NOT yet run on Colab (the free GPU allowance was used up), so it is untested there.
- `split_parts_t2.py`: reads vertex colours as well as textures; mirrors the side the picture showed onto the other
  side; finds the pillar between the door windows from the ridge it makes and draws it as black trim; only removes
  single-triangle specks (the old majority vote ate thin strips).
- Tried and dropped: keeping the model's own texture (grey detail map on the paint, colour texture on lights, trim
  and wheels, manifest `look: own`). The baked texture is too smeary; the car looked dirty.

## Parts in 3D (2026-12-15, the owner said "try it")
- `tools/parts/make_parts.py` draws ten parts with Blender run by script: five wheel designs, a wing, a ducktail, a
  front splitter, an exhaust tip and a roof box. Files and the list are in `public/models/parts/` (`parts.json`).
- `/parts` (`public/parts.html`, `public/parts-view.js`) shows them: pick a part, turn it, change a wheel's finish,
  link straight to one with `/parts?part=<id>`. The page is `noindex` and nothing links to it yet.
- Not done: the parts finder and the studio do not use these files yet. The wheels follow the studio's wheel
  convention (axle on x, outer face +x), so they can become wheel options with `file`. The ducktail and splitter
  are plain and generic: a real one is shaped to a car's boot lid or bumper.

## Golf as the showpiece (2026-12-15, the owner said "lets start with the golf")
- Done: the shared wheel designs are now modelled wheels from `public/models/parts` (plus a fifth, deep dish); the
  Golf's own wheels are silver; the front and rear roundels are blank; a "Rear wing" spoiler option bolts the wing
  on at the roof edge.
- Not done: the exhaust tip is not fitted, because the Golf model already has its own twin tips. The camera distance
  was left alone: the views are shared by every car and by the phone layout, so it needs its own careful pass.
- Kept in mind for the owner's "explore your car" idea: parts are separate files with their own ids and mounting
  points (`parts.json`), so labels and guides can hang off them later.

## Going live (2026-12-16, the owner said "put it live")
- Taken out of the branch before the merge: `public/models/hatch-a.glb` and its manifest (the file came from the
  research-only export, so it must not be served), and `tools/car-models/out-pc/` (93 MB of trial cars the owner
  judged not good enough). The trial cars are still on the branches `rc/hatch-t2-pc` and `rc/cars-batch1`.
  `tools/car-models/hatch-a.listing.json` and the scripts stay, so a hatch can be made again with the clean export.

## Lighting and camera pass (2026-12-16)
- The camera now rests 8.6 m from the car instead of 10.75 m, so the car fills more of the screen on desktop and phone.
  The category views (`VIEWS`, `CLOSE` in camera.js) are unchanged.
- On tall phone screens the overhead light boxes are put away: the wide lens showed them as a white bar across the title.
- Room light: exposure 0.75 to 0.86, back light 0.7 to 1.5, cool rim 28 to 44, sky light 0.3 to 0.5, so dark and satin
  cars stand out from the dark room. Checked on silver, red, satin black and white.

## "See it in 3D" in the parts finder (2026-12-16)
- A build's parts list shows "See this kind of part in 3D" next to a mod we have a 3D part for (wheels, wing,
  splitter or front lip, ducktail, exhaust, roof box). It opens `/parts?part=<id>` in a new tab.
  `public/parts-match.js` does the matching; a roof spoiler, wrap or tint gets no link.
- The 3D part is our own generic design, not the product on sale, which is why the link says "this kind of part".

## Tap a part to explore it (2026-12-18, the owner's pick for the standout feature)
- In the studio, a tap on the car (not a drag) opens a card for that part: what it does, what to check, one tip,
  then "Mod this part" (jumps to that mod category), the fitting guide and the Mod check page.
- `partOf` in `public/engine/car.js` names the part: by the manifest's roles where it has them, by wheel position,
  and by where on the body the point is for plain bodywork. The words are in `public/car-parts.js` (20 parts).
- The Golf is right nearly everywhere. The two BMWs have fewer named roles, so their headlights and some glass edges
  read as the panel next to them. Giving them `glassFront` and headlight roles in their manifests fixes that.
- The scan already opens a matched car in the studio, so scan, then tap a part, then mod it works end to end for the
  cars we have a model of. A stand-in body shape has no parts to tap yet.
- Not built: a true 3D copy of the scanned car (needs a GPU server), and per-car faults (the notes are general).

## In progress
- Waiting for the free Colab GPU allowance to come back, then: build the notebook again without the NVIDIA
  libraries, export the hatch at 600,000 triangles (was 200,000), run `split_parts_t2.py` on it.

## Honest limit
- TRELLIS.2 at its 512 setting on a free T4 gives a car that reads well from a few metres and poorly close up:
  soft dents under gloss paint, lumpy spokes, no crisp panel gaps. Clean-up cannot add detail that is not there.
  Routes to better: the 1024 setting (needs a 24 GB GPU, not free), Hi3DGen (MIT, sharper geometry, 12 to 16 GB,
  not tried yet), or a hand-built model.

## Next
1. List `hatch-a` in `cars.json` (entry and build fixtures are ready in `tools/car-models/hatch-a.listing.json`).
2. Make the other body shapes the same way (one Colab session each: 55 minutes to build, 9 minutes per car).
3. Take the four Sketchfab models out and update the credits.

## Known flaws of hatch-a
- No interior. The manifest offers cabin lights only so the seat cameras exist; sitting inside shows an empty shell.
- Glass is opaque (nothing behind it to show), so there is no tint mod.
- The pillar between the door windows is a flat black strip, not modelled.
- Rear quarter panels still ripple under gloss paint. The arch gaps are see-through (no arch liner).
- 14 pieces only. `test/engine-quality.test.mjs` wants at least 20 parts per car, and `test/engine-ride.test.mjs`
  wants more body pieces than wheel pieces. Splitting trim and glass into their separate islands would do it.

## Decisions made without the owner
- hatch-a is NOT in `cars.json`. Listing it failed six tests, and three of them are about more than this model:
  `test/model-credit.test.mjs` requires every car to be a Sketchfab CC BY model "Modified by ModDIY", and the scan
  tests (`scan-analyse`, `scan-confirm`, `scan-coverage`) put every listed car in the list the scan may answer with
  and need `CAR_SPECS` for it. A brandless hatch in that list would let a scan call a real car "hatch-a". Those tests
  were left as they are; the car stays unlisted, which is the choice that is easiest to undo.
- Glass roughness 0.16 and no metalness: mirror glass showed a studio strip light as stripes across the side window.
- Ride: `minMm` -40 and `loweredMm` -30, inside the measured -55.

## Needs the owner
- hatch-a.glb in this branch was exported with the research-only library. Do not put it live; it is replaced by the
  next Colab run.
- Say whether the hatch is good enough to go on with the other shapes.
- Decide how a scan should treat our own models (offer "hatch-a" as the nearest shape, or never return it). That
  changes `docs/BUILD_SCHEMA.md`, so it is not done yet.
- Each further car needs the owner's Chrome with Colab open (the Hugging Face token lives there).

## Real cars, batch 1 (2026-12-18, the owner picked "Download the ten real cars")
From the CC BY shortlist, downloaded through the owner's signed-in Sketchfab in Chrome. Each licence file says CC BY
4.0, commercial use allowed; credits are in cars.json `sources`, /credits and THIRD_PARTY.md.
- Added: Ford Fiesta Mk7 (`fiesta.glb`), Audi A3 Saloon 8Y (`audi-a3.glb`, own wheel hubs, turned round on the pad),
  Honda Civic Type R EK9 (`honda-civic.glb`, tyre textures cut to 1024 px, body sliced by height with
  `tools/car-models/split-by-height.mjs`; tight arches, so it only lowers 5 mm).
- Engine fixes found on the way: merged wheels may have one tyre piece per wheel (the Fiesta); hub wheels are measured
  with precise boxes (the Civic's turned wheel pieces made catalogue wheels 1.4x too big).
- Not added, and why:
  - Polo 2016: its page says it was exported from a GTA San Andreas mod (a game rip).
  - BMW M140i: the same model we already use as the 1 Series.
  - Fiat 500 Abarth: its number plate reads "Assetto Corsa", so it is taken from that game.
  - Mini Cooper S and BMW 335i E92: uploader accounts and part names look like game rips too; not risked.
  - Seat Leon Cupra R: the paint is baked into a shared texture, so wraps cannot work, and the file is tilted.
  - Ford Focus ST Mk3: every material is plain white (no colours at all); it needs a full recolour like the Golf's.
- The same rule as the first four models applies: fine for a free demo, replace before charging.
