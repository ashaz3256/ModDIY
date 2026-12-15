# Our own car models (brandless, AI-made)

The 4 Sketchfab models in `public/models/` are demo-only (see THIRD_PARTY.md). These tools make replacements we own.

1. Make a picture of a brandless car: no badges, blank plate, whole car in frame, three-quarter front view,
   plain white background. `hatch-reference.jpg` is the first one (made with an image AI, 2026-12-14).
2. Open `ModDIY_TRELLIS.ipynb` in Google Colab (free, T4 GPU):
   https://colab.research.google.com/github/ashaz3256/moddiy/blob/feature/own-car-models/tools/car-models/ModDIY_TRELLIS.ipynb
   Run the three cells; cell 3 asks for the picture and downloads a `.glb`.
3. The raw `.glb` is one mesh with vertex colours. Before it goes in the studio it is split into named parts
   (body, glass, lights, wheels) so the manifest can recolour them and swap wheels.

Why TRELLIS: MIT licence, free, and the result is ours. The free Hugging Face demos ran out of GPU time,
Tripo's free plan is non-commercial, Meshy's free plan needs a credit and limits downloads, and Hunyuan3D's
licence excludes the UK.

## The sharper tool: TRELLIS.2 (used for `hatch-a`)

`ModDIY_TRELLIS2.ipynb` (with `install_t2.py` and `run_t2.py`) runs TRELLIS.2 on the same free Colab T4. It needs a
Hugging Face token in the Colab secret `HF_TOKEN` and approved access to `facebook/dinov3-vitl16-pretrain-lvd1689m`
(Meta approves by hand). Each Colab session builds for about 55 minutes, then a car takes about 9 minutes and comes out
as a `.glb` with one colour per vertex. It is clearly better than TRELLIS v1: smooth panels, real spoked wheels, mirrors, handles.
The notebook is written by `make_notebook.py` from `install_t2.py` and `run_t2.py`; edit those, then run it.
TRELLIS.2's own export and its two NVIDIA renderers are research-only and are not installed (see THIRD_PARTY.md).

`split_parts_t2.py raw.glb out.glb [length in metres] [right|left|none]` turns that raw file into a studio car. It needs Python with
`trimesh`, `embreex`, `scipy`, `numpy` and `pillow`. What it does, in order:
- drops everything that cannot be seen from outside (about three quarters of the raw file is a rough interior);
- finds the four wheels from the tyre contact patches, and opens an arch gap round each so the car can be lowered;
- labels paint, glass, lights and dark trim from the texture colour and where each face is, then straightens the
  saw-toothed borders between them and smooths the panels;
- replaces each window area with a clean curved pane (the raw glass is crumpled and doubled);
- adds the black pillar between the door windows, and mirrors the side the picture showed (`right` by default)
  onto the other side;
- writes named pieces (`paint`, `glass_front`, `glass_rear`, `headlights`, `taillights`, `trim`, `WHEEL_FL` ...).
The thresholds were tuned on one model (the silver hatch). Expect to adjust them for the next body shape.

`public/models/hatch-a.glb` and `manifests/hatch-a.json` are the result. The car is not in `cars.json` yet (see
`docs/status/car-models.md`); `hatch-a.listing.json` holds its `cars.json` entry and its build fixtures for that day.

## Local PC (RTX 4070, 12 GB, Fedora): `install_t2_pc.py`, `run_t2_pc.py`, `gen_pc.sh`

The same recipe without Colab: a micromamba env (Python 3.11, gcc 12, CUDA 12.6 toolkit) in `~/car-models/env`, no sudo.
Build took 18 minutes. `run_t2_pc.py` differs from `run_t2.py` in four ways:
- colours are read at the closest point of the generated surface (as TRELLIS.2's exporter does), not on the rebuilt
  surface, which sat in empty voxels and gave black specks;
- `T2_RES=1024` runs the `1024_cascade` pipeline;
- meshes over 4M triangles are simplified before the rebuild, and `T2_REMESH_RES` sets a coarser rebuild grid
  (640 for 1024 on 12 GB: the full 1024 grid rebuilds to 21M triangles and CuMesh runs out of memory);
- the float16 attention cast is used only on pre-Ampere GPUs.

Results in `out-pc/` (seed 1, `hatch-reference.jpg`, 600k target faces):
- `hatch-512.glb`: 588k triangles, 11.8 MB, 1m47s, peak GPU 4.6 GB.
- `hatch-1024.glb`: 575k triangles, 11.5 MB, 3m39s, peak GPU 9.6 GB. Sharper lights, wheels and panel lines; the
  paint came out blue-grey rather than silver.
`preview_glb.py in.glb out.png` renders four quick views for checking a result.

## Body types and the scan prototype (local PC)

- `make_refs.py` makes reference pictures with FLUX.1-schnell (Apache 2.0) in 4-bit on a 12 GB GPU: text encoders
  first, then the transformer (cached quantised in `~/car-models/cache`), about 7 s a picture. FLUX draws maker-style
  badges whatever the prompt says, so each chosen picture had its grille badge painted over by hand; `refs/` holds the
  cleaned pictures only. Shapes that looked like a real model were not used.
- `out-pc/{saloon,estate,suv-small,coupe}-1024.glb` (raw, seed 1) and `*-studio.glb` (split). The estate and saloon
  split cleanly; the SUV's dark roof is partly labelled glass and the coupé's glass and arches are rough. The splitter's
  thresholds are still the hatch's (silver paint, hatch heights).
- `scan/scan_cut.py` cuts a car out of a phone photo with BiRefNet (ZhengPeng7/BiRefNet, MIT) and blanks plate-like
  areas; `scan/scan_to_3d.sh photo name side` runs cut-out, TRELLIS.2 at 1024 and the splitter. Tested on two FLUX street
  photos: cut-out 8 s, 3D about 3.5 min, shape and colour plausible from one photo, but reflections are baked into the
  paint and the splitter only works on light paint, so a scan should be shown with its own colours for now.
