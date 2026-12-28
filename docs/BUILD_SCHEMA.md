# Build schema (contract between the scan and the 3D engine)

A "build" is a small JSON record describing one user's car. The scan produces it from photos. The engine applies it to a
shared base model. A user's car is never a new 3D file: it is a base car plus this record.

```json
{
  "schema": 1,
  "car": "vw-golf-mk6",
  "source": "scan",
  "paint": { "hex": "#a9adb0", "finish": "metallic" },
  "wheels": { "style": "unknown", "hex": "#c9ccd1" },
  "rideOffsetMm": 0,
  "variants": { "frontBumper": "standard" },
  "tint": { "rear": false },
  "mods": [],
  "confidence": { "car": 0.0, "paint": 0.0, "wheels": 0.0, "rideOffsetMm": 0.0, "variants": 0.0 },
  "confirmedByUser": []
}
```

## Fields
- `schema`: integer version. Bump it for any breaking change.
- `car`: id of a base car. The engine session adds an `id` to each entry in `public/models/cars.json`
  (`vw-golf-mk6`, `bmw-1-series-f20`). The scan must only return ids that exist there, or `null` when
  the car is not supported.
- `source`: `"scan"` or `"studio"`.
- `paint.hex`: sRGB hex of the body colour. `paint.finish`: `"gloss" | "metallic" | "satin" | "matte"`.
- `wheels.style`: an id from the car's manifest wheel list, or `"aftermarket"`, or `"unknown"`. `wheels.hex`: wheel colour.
- `rideOffsetMm`: ride height relative to standard for that car. 0 is standard, negative is lower.
- `variants.frontBumper`: `"standard"` or a variant id from the car's manifest (for the Golf: `"gti"`, `"r"`).
- `tint.rear`: true when rear glass is visibly tinted.
- `mods`: mod keys exactly as used by `CATS` in `public/studio.html` and `MODS` in `lib/studio/preview.js`
  (for example `wrap_satin_black`, `lowered`). The scan only lists mods it can see already fitted.
- `confidence`: 0 to 1 for each field the scan filled in. Fields under 0.6 are shown to the user to confirm.
- `confirmedByUser`: names of fields the user confirmed or corrected.

## Engine interface (the scan and tests may rely on these three calls only)
- `await engine.loadCar(carId)` loads the base model and its manifest.
- `engine.applyBuild(build)` applies paint, wheels, ride height, variants, tint and mods. It must ignore fields it does
  not support for that car and return a list of what it skipped.
- `await engine.snapshot({ view, width, height })` returns a PNG data URL with a plain background. `view` is one of
  `"front34"`, `"side"`, `"rear34"`, `"wheel"`. These match the four guided photos, so a snapshot can be compared with
  the user's photo.

### How the engine reads a build (added by the engine session, see "Changes")
`engine` is what `createEngine(element)` returns from `public/engine/engine.js`.
- `applyBuild` returns a list of `{ "field": "wheels.style", "why": "plain English reason" }`, empty when everything
  was shown. `field` is the path in the build (`paint.hex`, `rideOffsetMm`, `variants.frontBumper`, `tint.rear`) or
  `mods.<key>` for one mod. A bad value (a colour that is not `#rrggbb`, a ride height that is not a number) is
  skipped and listed the same way, never guessed at.
- It throws, instead of skipping, only when the record cannot be for this car at all: it is not an object, `schema`
  is not 1, or `car` is not the id of the car that is loaded. Call `loadCar(build.car)` first.
- A build is the whole car. Anything it leaves out goes back to standard, so applying two builds in a row never mixes
  them. `confidence`, `confirmedByUser` and `source` are not read by the engine.
- `paint`, `wheels.hex`, `rideOffsetMm` and `tint.rear` describe the car as it stands, so in the studio they become
  what "Stock" means for that customer. `mods` are shown as picked options on top.
- `rideOffsetMm` is held inside the car's own limits, `ride.minMm` and `ride.maxMm` in its manifest (today: Golf -20
  to +40, 1 Series -30 to +40). The lower limit is measured on the model: it is the lowest the body
  goes before a tyre cuts into an arch. Past a limit the car is shown at the limit and `rideOffsetMm` is listed as
  skipped with the limit used and the reason. If the build also lists `lowered`, the car sits at whichever is lower,
  the offset or the car's lowered height; they do not add up. The record itself is not changed: it keeps the
  measured value.
- `wheels.style`: `"unknown"` and the car's fitted design are shown as they are. A design from the shared catalogue
  (`five-spoke`, `twin-spoke`, `multi-spoke`, `mesh`, `deep-dish`; the list is `WHEEL_DESIGNS` in
  `public/engine/wheel-designs.js`) is drawn on any car. `"aftermarket"` and anything else is listed as skipped and
  the fitted wheels are shown. `wheels.hex` colours whichever wheels are on.
- `variants.frontBumper`: only `"standard"` can be shown today. No model has `gti` or `r` bumper parts, so those are
  listed as skipped.
- `snapshot` defaults to `front34` at 1024 x 640; width and height are held between 64 and 2048. The background is
  flat `#e9ebee`, the room and floor are not drawn, and the car fills the frame. `wheel` is the front left wheel
  from the side. An unknown `view` is an error.

## Changes
- 2026-12-07 (engine session, step 6): added the section "How the engine reads a build". Nothing in the record or in
  the three calls changed; the section writes down what the implementation does where the contract was silent (the
  shape of the skipped list, when it throws, limits, and what cannot be shown yet), so the scan session can rely on it.
- 2026-12-07 (engine session, backlog 10): `wheels.style` may now also be a design from the shared wheel catalogue,
  which every car has. The scan can return the nearest catalogue design instead of `"aftermarket"` when it can tell.
- 2026-12-08 (engine, ride height): the engine's ride limit is now per car instead of -80 to +40 for all. Reason: at
  -80, and at the old "lowered" height of -40 to -45, the tyres cut through the arches of all three models. The
  record and the three calls are unchanged; only how far the engine will show an offset changed, and a clamped
  offset is still reported in the skipped list. The scan may keep sending what it measures.
- 2026-12-15 (3D parts): the shared wheel catalogue gained `deep-dish`, and each catalogue design may now have a
  modelled version (`model` in `WHEEL_DESIGNS`) that replaces the code-drawn wheel once its file has loaded. Reason:
  the owner asked for higher quality parts on the Golf. Nothing in the record changed: `wheels.style` already takes
  any id from that list, and a scan that never returns `deep-dish` is still correct.
- 2026-12-28 (car library): `bmw-m5-f90` is no longer a car id. Reason: the owner took the BMW M5 off the public site. The
  record and the three calls are unchanged. A build saved with it still opens: the studio says that the car is gone and
  shows the demo car. Its row stays in the `cars` table, because saved builds point at it.
