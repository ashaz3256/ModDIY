# Add a car

This is for a car in the 3D studio, set up by hand. For the cars in `data/moddiy-cars.csv`, shown at `/cars`, see `docs/CAR_LIBRARY.md`: that is one command.

A car in the studio is two files: a 3D model (`.glb`) and a manifest (`.json`) that tells the engine which part of the
model is the paint, the wheels, the glass and so on. No code. This guide takes a new model to a working car in the
studio. The manifest format is described field by field in `docs/ENGINE_MANIFEST.md`.

You need Node 20 or newer and the repo set up (`npm install`). Commands are run from the repo folder.

## Before you start: the model
- **Licence.** Only use a model whose licence allows it (see the licence rule in `CLAUDE.md`). Write the source,
  author and licence in `THIRD_PARTY.md` and in the car's `credit`.
- **Format.** One `.glb` file. Convert other formats in Blender (File > Export > glTF 2.0, format "glTF Binary").
- **Separate parts.** The model must have the body paint, the wheels and the glass as separate pieces or separate
  materials. A fused scan (one shape, one texture) cannot be a studio car; it can only be shown as it is.
- **Size.** Under about 6 MB once compressed, and under about 400,000 triangles, or phones will struggle.

## 1. Pick an id and put the file in place
The id is `make-model-code` in lower case, for example `bmw-3-series-g20`. It is the id the scan and build records
use (`docs/BUILD_SCHEMA.md`), so it must not change later.

Copy the model to `public/models/`, with a short file name, for example `public/models/g20.glb`. When it is finished, add its fingerprint
(`sha256sum public/models/g20.glb`) to `data/our-models.json`, or the build stops: any 3D file that is not on that list is treated as a private car.

## 2. Make the file smaller
```
node scripts/compress-model.mjs public/models/g20.glb --dry     (shows the saving, writes nothing)
node scripts/compress-model.mjs public/models/g20.glb           (writes over the file)
```
It never renames, joins or removes parts, and stops if anything a manifest relies on would change.

## 3. Look at what is in the file
```
node scripts/prepare-model.mjs public/models/g20.glb            (materials, and the pieces that use them)
node scripts/prepare-model.mjs public/models/g20.glb --parts    (every piece, with its size and place)
```
The first table is usually enough: the material with the most triangles is nearly always the body.

## 4. Draft the manifest
```
node scripts/prepare-model.mjs public/models/g20.glb --draft bmw-3-series-g20 --name "BMW 3 Series" > public/models/manifests/bmw-3-series-g20.json
```
The draft is guessed from the names in the file. It works out the scale, which way the nose points, the paint, rims,
tyres, calipers, chrome and lights where they are named sensibly, how the wheels are built, and rough places for the
headlamps and the two seats. It offers only the mods it found parts for.

Open the file and read `notes` at the bottom. Each note is something the script could not decide or wants checked.
Delete each note as you deal with it.

## 5. List the car
Add an entry to `public/models/cars.json`:
```json
{ "id": "bmw-3-series-g20", "name": "BMW 3 Series", "file": "g20.glb", "live": true, "turn": 0, "hidden": true,
  "credit": "Model by <author> (<licence>), <link>", "manifest": "manifests/bmw-3-series-g20.json" }
```
Keep `"hidden": true` until the car is finished: it stays out of the studio's car list but can still be opened in
tests and through the build interface.

## 6. Check the manifest against the model
```
node scripts/prepare-model.mjs --check public/models/manifests/bmw-3-series-g20.json
```
Every line must say `ok`. `EMPTY` means a pattern finds no piece: fix the pattern or remove the entry.

## 7. Look at it in the studio
Run `npm start`, set `"hidden": false` for a moment (or open it from a test), and open `/studio`. Open the browser
console (F12): the engine prints a warning starting with `[your-car-id]` for anything in the manifest that found
nothing or cut nothing. Then check, in this order:

| What you see | What to change |
| --- | --- |
| The car is tiny, huge, or not on the floor | `frame.scale`: length of the model times scale should be the car's real length in metres |
| The nose points backwards (headlamp glow at the tail with "Lights on") | flip the sign of `frame.forward` |
| A stray shape far from the car, or the car is not centred | add the piece to `cleanup.remove` |
| The whole car is white or flat grey | the model has no usable materials: use `"look": "restyle"` with a `palette` (copy the Golf's manifest) |
| A wrap colours too much or too little | `roles.paint`: add or remove materials. Use `not` to leave pieces out |
| Wheels do not turn when the wheel colour changes, or the wrong thing turns | `wheels`: check the four `hubs`, or `merged.spin` |
| "Lowered" moves the wheels too, or leaves the brakes behind | `ride.fixed` must list everything that stays with the wheels: tyres, rims, discs, calipers |
| A tyre pokes through an arch when lowered, or `test/engine-ride.test.mjs` fails for the new car | Run `node scripts/measure-ride.mjs <car id>` and put the number it prints in `ride.minMm`; `ride.loweredMm` must not be below it |
| Headlamp glow is off the lamps | `lights.headlamps` (metres: x is half the gap between the lamps, y is up, z is forward) |
| "Sit inside" puts you in the wrong place | `cameras.driver` and `cameras.backSeat` (`eye` is where you sit, `look` is what you look at) |

## 8. Add the mods that need a cut
The draft cannot do these, because they need part of a piece, not a whole piece:
- **Black roof** (`roof`): add `roles.roof` as a cut of the paint above the windows. The 1 Series manifest
  (`bmw-1-series-f20.json`) shows one that works on most cars: the paint that faces upwards, above a height.
- **Rear tint** (`tint`): add `roles.glassRear` as a cut of the glass behind the front seats.
- **Splitter and skirts**: set `attach.splitter` and `attach.skirts` to `"generated"` and add `tuning.blades.from`
  (the body pieces whose outline they follow). Or, if the model has its own kit parts, make them a role and use
  `"kind": "own"`.
- **Spoiler**: only if the model has one as its own piece (`"kind": "own"`).
- **Seats, stitching, dash trim**: add the roles if the interior has them as separate materials.

Each time you add a role, add its category to `mods.outside` or `mods.inside`. The table in the `mods` section of
`docs/ENGINE_MANIFEST.md` says which role each category needs; the engine refuses a manifest that offers a mod
without its part, and tells you which.

## 9. Test it
```
npm test                                         (manifest checks run for every car in cars.json)
node test/studio-baseline.mjs --update --car=g20 (photographs every mod on the new car and saves them as its baseline)
node test/studio-builds.mjs --car=bmw-3-series-g20
```
- The baseline run lists any mod that "looks the same as stock in every view". That is a mod that does nothing on
  this car: fix its role or take it out of `mods`.
- Look through `test/studio-baseline/images/g20/` once by eye. This is the real acceptance test.
- For the build test, add at least five builds for the new id to `test/fixtures/builds.json` (copy another car's and
  change what differs). `npm test` fails until the car has them. `test/engine-manifest.test.mjs` also lists the
  car ids it expects in its first test: add the new id there.

## 10. Finish
- Remove `"hidden": true` from `cars.json` when the car is ready to be seen.
- Add the model to `THIRD_PARTY.md`.
- Tell the scan session the new id, so the scan can return it (`docs/BUILD_SCHEMA.md`).
- Commit the model, the manifest, `cars.json`, the fixtures and `baseline.json` together.

## What a manifest cannot do yet
- Bumper variants and other swappable body parts (no car has the part models).
- More than one wheel design chosen while the page is open (one design is fitted when the car loads).
- If a car needs something the format cannot say, do not add code for that car: extend the format in
  `docs/ENGINE_MANIFEST.md` first and write the reason under its "Changes".

## Last step

Email everyone who asked for this car: /request-car promises it. The addresses are in the
`car_requests` table in Supabase (look it up by make and model).
