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
