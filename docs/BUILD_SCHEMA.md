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
  (`vw-golf-mk6`, `bmw-m5-f90`, `bmw-1-series-f20`). The scan must only return ids that exist there, or `null` when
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

## Changes
(none yet)
