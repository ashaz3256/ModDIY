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
