# Third-party code, models and tools

What this project takes from other projects, and what was only read. Add a row before using anything new
(see the licence rule in CLAUDE.md).

## Used

| What | Source | Licence | What was taken |
| --- | --- | --- | --- |
| three.js | https://github.com/mrdoob/three.js | MIT | The library and loaders in `public/vendor/three/` (already in the repo before the engine rebuild). |
| Playwright | https://github.com/microsoft/playwright | Apache 2.0 | Dev dependency only, to drive Chromium in `test/studio-baseline.mjs`. Nothing is shipped to users. |
| Car models | Sketchfab, see the `credit` of each car in `public/models/cars.json` | CC BY 4.0 | `golf.glb`, `golf-wheel.glb`, `m5.glb`, `bmw.glb`, recoloured. Demo only; README says to replace them before a public launch. |

## Read for ideas only (no code copied)

| What | Source | Licence | Notes |
| --- | --- | --- | --- |
| three.js car materials example | `examples/webgl_materials_car.html` in three.js | MIT | How parts are found by name and share a few materials. See `docs/ENGINE_MANIFEST.md`. |

## Looked at and not used

| What | Source | Why not |
| --- | --- | --- |
| 4x4builder | https://github.com/theshanergy/4x4builder | Not reachable on GitHub on 2026-12-07. The only copy found (`torchesburn/4x4builder`) has no licence file, so its code was not read or used; only its file list was looked at. |
