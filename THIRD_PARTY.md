# Third-party code, models and tools

What this project takes from other projects, and what was only read. Add a row before using anything new
(see the licence rule in CLAUDE.md).

## Used

| What | Source | Licence | What was taken |
| --- | --- | --- | --- |
| three.js | https://github.com/mrdoob/three.js | MIT | The library and loaders in `public/vendor/three/` (already in the repo before the engine rebuild). |
| supabase-js 2.121.0 | https://github.com/supabase/supabase-js, `dist/umd/supabase.js` from the `@supabase/supabase-js@2.121.0` npm package (SHA-256 `4ec3b7e87b1e41c3b11e62ff3a5a066bb8f35cc18a9f06ea97e03ed58952b782`) | MIT | The file, unchanged except for a comment at the top and one export line at the end, at `public/vendor/supabase/supabase.js`, with its licence. Used for logging in. To update it, take the same file from a newer version. |
| three.js RGBELoader (r170) | https://github.com/mrdoob/three.js, `examples/jsm/loaders/RGBELoader.js`, fetched from the `three@0.170.0` npm package to match the copy already vendored | MIT | The file, unchanged, at `public/vendor/three/examples/jsm/loaders/RGBELoader.js`. It reads the studio lighting file below. |
| Studio lighting: "Studio Small 09" HDRI, 1k | https://polyhaven.com/a/studio_small_09 by Sergej Majboroda (file: `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr`, SHA-256 `e7cfda5f4e98e623db12b8bfd0184e048488e4855d9c83e2751fb44a32e80c45`, fetched 2026-12-08) | CC0 1.0 (public domain; https://polyhaven.com/license read 2026-12-08: "Our assets are all licensed as CC0") | The file, unchanged, at `public/env/studio_small_09_1k.hdr` (1.6 MB). The studio's reflections and soft light on the car come from it. No credit is required; it is given here anyway. |
| DVSA anonymised MOT tests and results, February, May, August and November 2025 | https://www.data.gov.uk/dataset/c63fca52-ae4c-4b75-bab5-8b4735e1a4c9/anonymised-mot-tests-and-results | Open Government Licence v3.0 (commercial use allowed with attribution) | Counts only: `scripts/build-mot-stats.mjs` turns the raw files (kept out of the repo) into pass and fail shares by make, model and age in `public/mot-stats.json`. Credited on `/quote-check` and `/credits`. |
| Playwright | https://github.com/microsoft/playwright | Apache 2.0 | Dev dependency only, to drive Chromium in `test/studio-baseline.mjs`. Nothing is shipped to users. |
| glTF Transform | https://github.com/donmccurdy/glTF-Transform | MIT | Dev dependency only (`@gltf-transform/core`, `extensions`, `functions`), used by `scripts/compress-model.mjs` to weld, quantize and pack models. Nothing is shipped to users. |
| meshoptimizer | https://github.com/zeux/meshoptimizer | MIT | Dev dependency (the encoder, for `scripts/compress-model.mjs`). The decoder was already in `public/vendor/three/`. |
| sharp | https://github.com/lovell/sharp | Apache 2.0 | Dev dependency, rewrites PNG textures as lossless WebP in `scripts/compress-model.mjs`. |
| draco3dgltf | https://github.com/google/draco | Apache 2.0 | Dev dependency, so `scripts/compress-model.mjs` can open a Draco-packed model. |
| Car model: VW Golf Mk6 body | [Volkswagen Golf R MK6](https://sketchfab.com/3d-models/volkswagen-golf-r-mk6-463c9e0a7f1b49b3819c8dc454614345) by [DR1KING100K](https://sketchfab.com/DR1KING100K) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `golf.glb`: recoloured, cut into parts, some logos hidden, compressed. |
| Car model: VW Golf Mk6 wheels | [Volkswagen Golf MK 6](https://sketchfab.com/3d-models/volkswagen-golf-mk-6-72ff1ac5981e4b77a0aa2c22437eca82) by [DR1KING100K](https://sketchfab.com/DR1KING100K) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `golf-wheel.glb`: wheels only, recoloured. |
| Car model: BMW 1 Series F20 | [2018 BMW M140i](https://sketchfab.com/3d-models/2018-bmw-m140i-24f09cc46773424fb2a3922427f1c37d) by [Ddiaz Design](https://sketchfab.com/ddiaz-design) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `bmw.glb`: recoloured, cut into parts, repacked smaller. |
| Car library: the cars at `/cars` | Each car's title, maker, licence and link are on its own page and on `/credits`, written from the owner's list. The example is [Audi A3 2021 trim](https://sketchfab.com/3d-models/bb52322182cb47848a6b6ffd7b03bf87) by WillisChiejina | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Not in this repo. Resized, turned, made smaller, badges and number plates taken off, made recolourable. See `docs/CAR_LIBRARY.md`. |
| MediaPipe Tasks Vision 1.3.0 | https://www.npmjs.com/package/@mediapipe/tasks-vision (loaded from cdn.jsdelivr.net at runtime, not copied into the repo) | Apache 2.0 | `ObjectDetector` to find the car's bounding box in the browser for the photo framing check (`public/scan/detect.js`), and `ImageSegmenter` for the car's outline in the step 7 studio match (`public/scan/segment.js`). |
| Barlow v13 (Regular, Medium, SemiBold, Bold, ExtraBold), by Jeremy Tribby | https://github.com/jpt/barlow, as packed by Google Fonts (`https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700;800`, fetched 2026-12-29) | SIL Open Font License 1.1, no reserved font name (https://github.com/google/fonts/blob/main/ofl/barlow/OFL.txt read 2026-12-29). The owner said yes to it on 2026-12-29 | The basic Latin and extended Latin files, unchanged, at `public/assets/fonts/barlow-v13-*.woff2`, with the licence next to them. The Vietnamese files were left out. |
| PGlite 0.6.4 | https://github.com/electric-sql/pglite (npm, tests only, not on the site) | Apache 2.0 | A real Postgres inside Node, so tests can run our SQL and check who may read what (`test/pg.mjs`). |
| jpeg-js 0.4.4 | https://github.com/eugeneware/jpeg-js (npm dependency) | BSD-3-Clause | Decoding the scan photos on the server so paint and ride height can be measured from pixels (`lib/scan/analyse.mjs`). |
| EfficientDet-Lite0 (int8) object detection model | https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite (MediaPipe model, loaded at runtime) | Apache 2.0 | COCO `car` / `truck` detections (`public/scan/detect.js`). |
| DeepLab v3 image segmentation model (float32) | https://storage.googleapis.com/mediapipe-models/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite (loaded at runtime); the same file is published with its licence at https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-DeepLab-V3 (checked 2026-12-07, identical SHA-256) | Apache 2.0 | The `car` class mask, for the car's outline in each photo (`public/scan/segment.js`). |
| TRELLIS (image-large model and code, commit 193e050) | https://github.com/microsoft/TRELLIS, weights https://huggingface.co/JeffreyXiang/TRELLIS-image-large | MIT | Tool only, run in Google Colab by `tools/car-models/ModDIY_TRELLIS.ipynb` to turn a brandless car picture into a `.glb`. No TRELLIS code is in the app. The models it makes are ours. |
| FlexiCubes (TRELLIS submodule) | https://github.com/MaxtirError/FlexiCubes | Apache 2.0 | Part of TRELLIS, used by the same notebook only. |
| DINOv2 (image encoder TRELLIS loads) | https://github.com/facebookresearch/dinov2 | Apache 2.0 | Loaded by TRELLIS inside the notebook only. |
| TRELLIS.2 (code at rev 75fbf01, weights `microsoft/TRELLIS.2-4B`) | https://github.com/microsoft/TRELLIS.2, weights https://huggingface.co/microsoft/TRELLIS.2-4B | MIT | Tool only, run in Google Colab by `tools/car-models/ModDIY_TRELLIS2.ipynb`. It made the shape of `public/models/hatch-a.glb` from our own brandless picture. No TRELLIS.2 code is in the app. Its export step (`o_voxel.postprocess.to_glb`) is NOT used: it needs nvdiffrast (see "Looked at and not used"). `run_t2.py` has our own export instead. Also installed by the notebook, all MIT: CuMesh and FlexGEMM (github.com/JeffreyXiang), utils3d (github.com/EasternJournalist). |
| TRELLIS.2-Colab | https://github.com/soundling/TRELLIS.2-Colab | MIT | Read for the order of the install steps on Colab. `tools/car-models/install_t2.py` is our own script; no code copied. |
| DINOv3 ViT-L/16 (image encoder TRELLIS.2 loads) | https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m | DINOv3 License (Meta, gated: each user accepts it on Hugging Face) | Downloaded by the notebook at run time with the user's own token. Not in this repo and not in the app. The owner accepted the terms on 2026-12-15. |
| trimesh, embreex, SciPy, NumPy, Pillow | https://pypi.org/project/trimesh/ , https://pypi.org/project/embreex/ , https://scipy.org , https://numpy.org , https://python-pillow.org | MIT, BSD-2-Clause (it bundles Intel Embree, Apache 2.0), BSD-3-Clause, BSD-3-Clause, MIT-CMU | Python libraries `tools/car-models/split_parts_t2.py` imports to clean a raw model. Installed with pip when the tool is run; not in the app. |
| fast-simplification | https://github.com/pyvista/fast-simplification | MIT | Notebook only, cuts the raw mesh down to about 150k triangles. |

The scan's blur and exposure checks (`public/scan/photo-check.js`) and the shot outlines (`public/scan/outlines.js`) are our
own code and drawings.

Credits are shown in the 3D studio and on `/credits`. Demo only: the README says to replace these models before a public launch, and the 2026-12-08 licence review found signs that some were extracted from games or a maker's configurator, so their CC BY licence may not be valid. Do not charge users while they are in the app.

## Read for ideas only (no code copied)

| What | Source | Licence | Notes |
| --- | --- | --- | --- |
| three.js contact shadow example | `examples/webgl_shadow_contact.html` in three.js | MIT | The idea only: look at the object from below, draw height as darkness, blur, lay it on the floor. The shaders in `public/engine/stage.js` (`contactShadow`) are our own. |
| three.js car materials example | `examples/webgl_materials_car.html` in three.js | MIT | How parts are found by name and share a few materials. See `docs/ENGINE_MANIFEST.md`. |
| Blender, as its Python module `bpy` 5.0 | https://www.blender.org , https://pypi.org/project/bpy/ | GPL | A tool only: `tools/parts/make_parts.py` runs it to make the part files in `public/models/parts/`. No Blender code or assets are in the repo or the site. The shapes are our own, drawn by that script, so the files it writes are ours. |

## Looked at and not used

| What | Source | Why not |
| --- | --- | --- |
| nvdiffrast, nvdiffrec (NVIDIA renderers TRELLIS.2 uses to bake textures and to render previews) | https://github.com/NVlabs/nvdiffrast , https://github.com/NVlabs/nvdiffrec | NVIDIA Source Code License: "research or evaluation purposes only", no commercial use. The notebook installed both until 2026-12-15 and the first hatch-a file was exported through nvdiffrast, which is fine for a trial but not for a model on a site that earns money. Since then neither is installed, and `run_t2.py` reads colours straight from the voxels. **hatch-a.glb must be made again with the new export before it goes live.** |
| 4x4builder | https://github.com/theshanergy/4x4builder | Not reachable on GitHub on 2026-12-07. The only copy found (`torchesburn/4x4builder`) has no licence file, so its code was not read or used; only its file list was looked at. |
