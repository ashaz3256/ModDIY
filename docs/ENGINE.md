# The 3D engine, in plain English

The engine is the code that draws the car in the Build Studio (`/studio`) and changes it when someone picks a mod.
It lives in `public/engine/`. The page (`public/studio.html`) owns the buttons and the text; the engine owns
everything drawn in 3D.

The one idea to hold on to: **the engine knows nothing about any particular car.** A car is a model file plus a
manifest, a small data file that says which part of the model is the paint, the wheels, the glass and so on. Mods
work on those named parts. Adding a car means writing a manifest (`docs/ADD_A_CAR.md`), not code.

## How a car gets on screen
1. The page asks for a car from `public/models/cars.json` (each has an `id`, a model `file` and a `manifest`).
2. `loader.js` fetches the manifest, checks it, and loads the model file. If the manifest names a different wheel
   model for the car, that is fitted to the four hubs here.
3. `car.js` reads the manifest against the model and builds the car: it tidies the model, sets up materials, finds
   each named part ("role"), cuts shared pieces where a role needs only part of one (a roof out of the body), works
   out where the wheels are, and adds the lamps and any cut-to-fit splitter and skirts.
4. `engine.js` puts the car on the turntable, sized and centred, and starts drawing frames.
5. Whenever a pick changes, the page calls `apply()` and `car.js` shows the car with the current picks.

## The modules
| File | What it does | Needs a browser |
| --- | --- | --- |
| `engine.js` | The front door. Makes the room, shows a car, runs the frame loop, and offers `loadCar`, `applyBuild`, `snapshot` and `setWheel`. | yes |
| `car.js` | Builds one car from model and manifest, and applies every mod to it by role. | yes |
| `manifest.js` | Checks a manifest and says what is wrong in plain words; turns its selectors into tests; holds the default finish numbers (`TUNING`). | no |
| `mods.js` | The mod menu (`CATS`), read from `data/mods-catalogue.json` (the browser gets it from `GET /api/mods-catalogue`), plus the engine-only map `ENGINE`: what part each category needs, which take a paint finish, option flags. Also the four paint finishes. Everything that imports it waits until the file is in. | no |
| `build.js` | Reads a build record (`docs/BUILD_SCHEMA.md`) for a car: what to show and what that car cannot show, with reasons. | no |
| `wheel-designs.js` | The shared wheel catalogue: the list of designs every car can wear. | no |
| `wheels.js` | Draws a catalogue wheel to a given size, and fits a wheel model file to a car's hubs. | yes |
| `snapshot.js` | Takes a plain-background picture of the car from one of the four guided-photo angles. | yes |
| `loader.js` | Opens a manifest and its model. | yes |
| `loading.js` | A load as the customer sees it: progress from several parts, giving up on a stalled download, and each kind of failure as a reason and a sentence. Numbers and errors in, numbers and words out. | no |
| `quality.js` | Device tiers (what a phone draws and what a desktop draws) and the frame-rate governor that lowers the pixel ratio when frames run slow. Numbers in, numbers out. | no |
| `detail.js` | Levels of detail: which parts of a car are cabin, small, or too small to see from here, and drawing with them left out. | yes |
| `stage.js` | The room: renderer, floor, wall, lights, reflections, camera and orbit controls. | yes |
| `camera.js` | Camera moves: the fly-in, the swing to a category, the named views, the glide to a changed part and back, and getting in and out of the seats. | yes |
| `pad.js` | Puts a model on the turntable: centred, on the floor, 4.2 m long. | yes |
| `lamps.js` | "Lights on": dims the room, fades the headlights up, adds the glow. | yes |
| `parts.js` | Shared building blocks: the colour wipe, the cut-to-fit blades, the lamp kit. | yes |
| `capture.js` | The picture sent to the AI render, and where the camera is relative to the car. | yes |
| `anim.js` | Timed animations. With reduced motion they jump to the end. | yes |
| `state.js` | What is picked right now: `pick` (option per category), `custom` (the customer's own colours), `finish` (finish per category). | no |

"Needs a browser" means the file uses three.js, which the page loads from `public/vendor/`. Most of these still
have unit tests in Node: `test/engine-harness.mjs` points Node at the same copy of three.js, loads the real model
files and builds the real cars, with nothing drawn. Only `engine.js` and `stage.js` need a real graphics context;
they are tested through the page, in a browser.

## Words used in the code
- **Role**: a named set of parts in a manifest, for example `paint`, `rims`, `glassRear`. Mods only ever touch roles.
- **Selector**: how a manifest picks pieces of the model: by material name, piece name, parent name, or any node
  above it. Patterns are regular expressions.
- **Cut**: taking some triangles of a piece for a role (`where`): the roof out of the body, the rear glass out of
  all the glass.
- **Car space**: the engine's own measurements for a car: metres, nose towards +z, the car's left towards +x, up
  +y. `frame` in the manifest says how the model's own axes and units map to this.
- **Stock**: what the car looks like with no mods. For a customer's car this is their own paint, wheel colour, ride
  height and tint, set from their build record with `car.base()`.
- **Pick**: the option chosen in a category, by its key (`wrap_satin_black`), or `custom` for the customer's own
  colour, or nothing.
- **Tuning**: the numbers behind each finish (how glossy a wrap is). One set for all cars in `manifest.js`; a
  manifest may override single numbers.

## How a mod is applied
Every category in `CATS` says what it needs: a role, an attached part, a lowered ride height or a lamp. A manifest
that offers a category without that part is refused when it loads, so a mod can never be shown and do nothing.
`apply()` in `car.js` then does the same thing on every car:
- **Colour mods** (wrap, wheels, calipers, seats, stitching, dash, trim) set the colour and finish of the role's
  materials, and put the stock colour, texture and finish back when unpicked.
- **Roof** recolours the roof cut, or follows the paint when unpicked.
- **Tint** darkens the rear glass role.
- **Lights** make the lamp roles glow, as the manifest's `lights.glow` says.
- **Splitter, skirts, spoiler, diffuser** show a part: one the model has (`"own"`) or blades cut to the car's
  outline (`"generated"`).
- **Stance** moves everything except the wheels and brakes down, so the wheels stay on the floor. How far is held to
  the car's measured limit (`ride.minMm` in its manifest), so a tyre never cuts into an arch.
- **Wheel design** hides the car's own wheels and shows a catalogue wheel drawn at the same place and size.
Changes are eased: paint wipes from nose to tail, wheels turn once, the body settles.

## The camera
Every camera move goes from one pose to another: where the camera looks, where it is round that point, and its lens.
Moves ease in and out, and any move stops where it is the moment someone takes hold of the camera.
- **Named views**: `engine.view(name)` with `front34`, `side`, `rear34`, `wheel` or `interior`; `engine.views()` lists
  the ones the car on show has. The first four are the same angles `snapshot()` photographs from, so what is on
  screen matches the guided photos. `interior` is the driver's seat. The page has a button for each.
- **Glide to the changed part**: picking an option calls `moves.glideTo(category, openTab, car)`. The car says where
  that category's part is (`car.focus(id)`: a box per wheel, per skirt, for the roof, the spoiler and so on), the
  camera goes to look at the nearest one from the side it is already on, holds, and returns exactly to where it was.
  A second pick during a glide still returns to the first place.
- **Seats**: the camera travels into the seat and back out, and the controls are off until it arrives.
- With reduced motion, views and seats are cuts and a pick does not move the camera.

## The three calls other code relies on
These are the contract with the photo scan (`docs/BUILD_SCHEMA.md`):
- `await engine.loadCar(carId)` puts a car from `cars.json` on the turntable.
- `engine.applyBuild(build)` shows a build record on it and returns a list of anything it could not show, each with
  a reason.
- `await engine.snapshot({ view, width, height })` returns a PNG of the car on a plain background from `front34`,
  `side`, `rear34` or `wheel`.

## Tests, and what each one protects
| Test | Run with | Protects |
| --- | --- | --- |
| `test/engine-manifest.test.mjs` | `npm test` | Manifests are valid, selectors and cuts behave, every offered mod has its part. |
| `test/engine-build.test.mjs` | `npm test` | Build records are read correctly for each car; the wheel catalogue. |
| `test/engine-paint.test.mjs` | `npm test` | The four finishes as layers (base coat, lacquer, flake) on paint, roof and wheels of each real car; everything comes off again exactly; the flake sits under a smooth lacquer. |
| `test/engine-loading.test.mjs` | `npm test` | Progress never runs backwards and says "unknown" rather than guess; a quiet download is given up on; every failure gets a reason and a plain sentence. |
| `test/engine-quality.test.mjs` | `npm test` | A phone gets the phone tier and a desktop does not; the governor steps down and back; on each real car only cabin and small parts are left out of the reflection. |
| `test/engine-camera.test.mjs` | `npm test` | Camera moves on the real models: each named view shows the whole car from the right angle, moves are eased with no jump, a glide returns exactly to where it began, seats, reduced motion. |
| `test/engine-ride.test.mjs` | `npm test` | Ride height on the real models (loaded in Node by `test/engine-harness.mjs`): the body moves, the wheels stay on the ground, no tyre cuts an arch, limits hold. |
| `test/engine-parts.test.mjs` | `npm test` | The small modules: animations (timing, reduced motion), the paint shader's hooks into three.js, the colour wipe, cut-to-fit blades, the lamp kit, "Lights on", the AI render's crop and view angle, and the loader's progress and failures. |
| `test/mods.test.mjs` | `npm test` | The mod menu is built from `data/mods-catalogue.json` and nothing else; the engine map names only what the catalogue has; the server hands out the same file. |
| `test/training-images.test.mjs` | `npm test` | What `scripts/render-training-images.mjs` chooses to draw: repeatable from a seed, and always a build record the car can show. |
| `test/prepare-model.test.mjs` | `npm test` | The manifest drafting and checking script. |
| `test/studio-builds.mjs` | `npm run test:builds` | `loadCar`, `applyBuild`, `snapshot`, wheel designs and paint finishes on the real models. |
| `test/studio-baseline.mjs` | `npm run test:studio` | Every mod on every car still looks the same, picture by picture. |
| `test/studio-smoke.mjs` | `node test/studio-smoke.mjs` | The page still works with animation on: tabs, options, seats, lights, named views, the lighting and the shadow, loading (slow, missing, dropped, a failed change of car, no menu data), the reel. |

The browser tests use software rendering, so they give the same result on any machine, and they block every paid
endpoint. They need Playwright's Chromium (see the README). Software rendering is slow where the processor has to
do all the drawing (minutes to tens of minutes). `STUDIO_GPU=1` in front of `test/studio-builds.mjs` or
`test/studio-smoke.mjs` uses the machine's graphics card instead: a minute or two, with a few pixels of tolerance in
place of exact matches. The screenshot baseline is always software, because its pictures are compared exactly.

When a picture changes on purpose, refresh the baseline for that car (`node test/studio-baseline.mjs --update
--car=golf`) and say why in the commit. When it changes and you did not mean it to, that is the bug.

## Where to change things
| To do this | Change this |
| --- | --- |
| Add a car | A model, a manifest and a line in `cars.json`. Follow `docs/ADD_A_CAR.md`. |
| Fix which part a mod colours on one car | That car's manifest: the role's selectors. |
| Add an option to a category (a new wrap colour) | `data/mods-catalogue.json` (`docs/MODS_CATALOGUE.md`). The engine, the finder and the tests read it. If the option differs from its neighbours in how it is drawn, add its flag to `ENGINE.flags` in `mods.js`. The AI render's prompt and the finder's search words for the option are in the same entry (`preview`, `finderPhrase`). |
| Change how glossy, dark or rough a finish is | `TUNING` in `manifest.js`, or `tuning` in one manifest for one car. |
| Add a wheel design | `WHEEL_DESIGNS` in `wheel-designs.js`; a new spoke style is drawn in `wheels.js`. |
| Add a new kind of mod | A category in `data/mods-catalogue.json`, what it needs in `ENGINE.needs` in `mods.js`, its handling in `apply()` in `car.js`, the check in `manifest.js` if it needs a new kind of part, and the table in `docs/ENGINE_MANIFEST.md`. |
| Something the manifest format cannot say | Extend the format in `docs/ENGINE_MANIFEST.md` first, with the reason under "Changes". Never add code for one car. |

## The room's light, paint and shadow
- **Light.** `stage.js` loads a photographed studio (`public/env/`, see `THIRD_PARTY.md`) as the scene's environment:
  it gives the reflections and the soft fill. Six lamps add shape. `ENV` at the top of `stage.js` holds its
  brightness. Until the file arrives, and if it fails, drawn panels stand in. `engine.envReady` settles either way.
- **Tone mapping** is three.js's neutral curve, so a colour asked for is the colour shown.
- **Paint.** `TUNING.finish` in `manifest.js` gives each finish a base coat (`metalness`, `roughness`, `flake`) and a
  lacquer (`clearcoat`, `clearcoatRoughness`). `wipeKit` in `parts.js` is the paint shader: the colour wipe plus the
  flake, which tilts the base coat's normal per 1 mm cell and fades once a flake is smaller than a pixel.
- **Shadow.** `contactShadow` in `stage.js` draws the car from below as height, blurs it, and lays it on the floor.
  `car.onShape` tells it when to redraw.

## Loading and failing
`loadModel` and `loadFile` (`loader.js`) report progress and fail with a `LoadError` (`loading.js`): a `reason` and a
sentence for the customer. The engine passes both to the page through `createEngine(view, { onLoading })` as
`{ state: 'loading', share, bytes }`, `{ state: 'ready' }` or `{ state: 'failed', reason, message, retry }`. A failed
load leaves whatever was on the pad; with nothing on the pad a wire stand-in is shown while loading. The page decides
what to say and whether to show the hand-built car (`showLoading` in `studio.html`).

## Pictures for training the scan
`node scripts/render-training-images.mjs [folder] --count=50 --gpu` draws the cars with random paint, finish, wheels,
ride height, tint, lighting and camera angle, and saves each picture with a JSON label: the build record that was
drawn, the lighting, the camera, and where the car is in the picture. `--seed` repeats a run. The pictures go to
`training-images/`, which git ignores; do not commit them.

## Phones
`engine.js` picks a tier from the screen (`quality.js`) and hands it to `stage.js`. On the phone tier the engine also
leaves parts out of the reflection and shadow (`detail.js`), skips frames in which nothing moved, and lets the governor
lower the pixel ratio. `scripts/measure-phone.mjs` and `scripts/measure-phone-load.mjs` give the numbers;
`?tier=full` or `?tier=phone` on the studio's address forces a tier.

## Known limits
- The hand-built fallback car (`public/car.js`), shown when no model can be loaded, is still code for one car.
- "Lights on" has no bloom halo: the three.js files it needs are not in `public/vendor/`.
- Wheel designs and finishes are not in the build sheet or the AI render request.
- Bumper variants in a build record cannot be shown: no car has the parts.
- `engine.js` and `stage.js` have no unit tests of their own: they need a real graphics context, so the browser tests
  cover them.
- The current list of open items and decisions is `docs/status/engine.md`.
