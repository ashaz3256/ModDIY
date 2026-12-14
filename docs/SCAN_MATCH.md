# Studio match check (step 7)

Run 2026-12-07 by `node scripts/match-eval.mjs` (no model calls; needs Chrome and the internet for the segmenter).
After a scan is saved, the studio shows the build on the base car and compares the engine's snapshots (front corner,
side, rear corner) with the customer's photos: the car's outline (overlap of the two shapes, each squeezed into a
48 x 32 grid, and the width-to-height ratio) and its body colour. A poor match puts a note in the studio.

Limits (`public/scan/match.js`): a view's shape is off below 0.65 overlap or past 0.3 on the ratio
(log scale), and the build is flagged for shape when 2 views are off. Colour is flagged when the middle view
differs by more than 15 (CIEDE2000, lightness counted half because studio light and daylight differ). A view where
the car runs off the edge of the photo is not judged on shape.

## What it can and cannot catch

- Right car passes: **9 of 9** synthetic cases.
- Wrong base car flagged: **0 of 18**. The Golf, M5 and F20 are too alike in outline at this
  resolution, so the check does not try to tell them apart. The model identifies the car, and the confirm screen asks
  the customer when it is unsure.
- synthetic tall body (SUV-like) on vw-golf-mk6: flagged ("The shape doesn't match your front corner and side and rear corner photos well. It may be a different model or body style.").
- synthetic tall body (SUV-like) on bmw-m5-f90: flagged ("The shape doesn't match your front corner and side and rear corner photos well. It may be a different model or body style.").
- synthetic tall body (SUV-like) on bmw-1-series-f20: flagged ("The shape doesn't match your side and rear corner photos well. It may be a different model or body style.").
- synthetic red golf, silver build on vw-golf-mk6: flagged ("The paint colour looks different from your photos.").

Synthetic photos: each car's own snapshot, cut out, stretched by 0.9 to 1.1 (a few degrees off the guided angle),
sometimes mirrored (the other side of the car), on a street background, and outlined by the real segmenter. Real
photos will be noisier. Run this again once `../test-scans` has sets, and move the limits if the right car is flagged.

| Case | Car shown | Right car | Front corner | Side | Rear corner | Colour | Flagged |
| --- | --- | --- | --- | --- | --- | --- | --- |
| synthetic vw-golf-mk6 x0.9 | vw-golf-mk6 | yes | 0.91 / 0.088 | 0.933 / 0.128 | 0.933 / 0.026 | 1.1 | no |
| synthetic vw-golf-mk6 x0.9 | bmw-m5-f90 | no | 0.868 / 0.066 | 0.881 / 0.258 | 0.872 / 0.122 | 2.4 | no |
| synthetic vw-golf-mk6 x0.9 | bmw-1-series-f20 | no | 0.881 / 0.12 | 0.894 / 0.158 | 0.908 / 0.04 | 4.6 | no |
| synthetic vw-golf-mk6 x1 mirrored | vw-golf-mk6 | yes | 0.904 / 0.162 | 0.931 / 0.049 | 0.942 / 0.094 | 0.5 | no |
| synthetic vw-golf-mk6 x1 mirrored | bmw-m5-f90 | no | 0.879 / 0.14 | 0.888 / 0.18 | 0.888 / 0.002 | 2 | no |
| synthetic vw-golf-mk6 x1 mirrored | bmw-1-series-f20 | no | 0.892 / 0.193 | 0.896 / 0.079 | 0.899 / 0.08 | 4.2 | no |
| synthetic vw-golf-mk6 x1.1 | vw-golf-mk6 | yes | 0.889 / 0.187 | 0.924 / 0.04 | 0.95 / 0.141 | 1.2 | no |
| synthetic vw-golf-mk6 x1.1 | bmw-m5-f90 | no | 0.911 / 0.165 | 0.873 / 0.091 | 0.89 / 0.045 | 1.4 | no |
| synthetic vw-golf-mk6 x1.1 | bmw-1-series-f20 | no | 0.914 / 0.218 | 0.886 / 0.009 | 0.917 / 0.127 | 1.5 | no |
| synthetic bmw-m5-f90 x0.9 | vw-golf-mk6 | no | 0.831 / 0.02 | 0.876 / 0.11 | 0.885 / 0.021 | 2.6 | no |
| synthetic bmw-m5-f90 x0.9 | bmw-m5-f90 | yes | 0.891 / 0.042 | 0.913 / 0.021 | 0.93 / 0.117 | 1.4 | no |
| synthetic bmw-m5-f90 x0.9 | bmw-1-series-f20 | no | 0.879 / 0.012 | 0.887 / 0.079 | 0.92 / 0.035 | 0.8 | no |
| synthetic bmw-m5-f90 x1 mirrored | vw-golf-mk6 | no | 0.865 / 0.091 | 0.872 / 0.176 | 0.868 / 0.096 | 2.5 | no |
| synthetic bmw-m5-f90 x1 mirrored | bmw-m5-f90 | yes | 0.932 / 0.07 | 0.907 / 0.045 | 0.899 / 0 | 0.4 | no |
| synthetic bmw-m5-f90 x1 mirrored | bmw-1-series-f20 | no | 0.925 / 0.123 | 0.897 / 0.145 | 0.904 / 0.082 | 1.1 | no |
| synthetic bmw-m5-f90 x1.1 | vw-golf-mk6 | no | 0.861 / 0.149 | 0.904 / 0.274 | 0.884 / 0.204 | 2.5 | no |
| synthetic bmw-m5-f90 x1.1 | bmw-m5-f90 | yes | 0.916 / 0.128 | 0.936 / 0.143 | 0.942 / 0.108 | 0.4 | no |
| synthetic bmw-m5-f90 x1.1 | bmw-1-series-f20 | no | 0.922 / 0.181 | 0.91 / 0.244 | 0.926 / 0.19 | 0.2 | no |
| synthetic bmw-1-series-f20 x0.9 | vw-golf-mk6 | no | 0.832 / 0.017 | 0.91 / 0.059 | 0.886 / 0.049 | 2.7 | no |
| synthetic bmw-1-series-f20 x0.9 | bmw-m5-f90 | no | 0.884 / 0.039 | 0.876 / 0.19 | 0.861 / 0.145 | 1.8 | no |
| synthetic bmw-1-series-f20 x0.9 | bmw-1-series-f20 | yes | 0.892 / 0.014 | 0.885 / 0.089 | 0.915 / 0.063 | 1.9 | no |
| synthetic bmw-1-series-f20 x1 mirrored | vw-golf-mk6 | no | 0.842 / 0.061 | 0.903 / 0.033 | 0.906 / 0.081 | 3.5 | no |
| synthetic bmw-1-series-f20 x1 mirrored | bmw-m5-f90 | no | 0.884 / 0.039 | 0.91 / 0.098 | 0.883 / 0.015 | 0.5 | no |
| synthetic bmw-1-series-f20 x1 mirrored | bmw-1-series-f20 | yes | 0.889 / 0.092 | 0.914 / 0.003 | 0.924 / 0.067 | 0.8 | no |
| synthetic bmw-1-series-f20 x1.1 | vw-golf-mk6 | no | 0.883 / 0.153 | 0.914 / 0.093 | 0.914 / 0.115 | 3 | no |
| synthetic bmw-1-series-f20 x1.1 | bmw-m5-f90 | no | 0.912 / 0.132 | 0.907 / 0.038 | 0.888 / 0.019 | 1.1 | no |
| synthetic bmw-1-series-f20 x1.1 | bmw-1-series-f20 | yes | 0.937 / 0.185 | 0.917 / 0.063 | 0.938 / 0.101 | 1 | no |
| synthetic tall body (SUV-like) | vw-golf-mk6 | no | 0.909 / 0.309 | 0.941 / 0.457 | 0.932 / 0.344 | 0.8 | shape |
| synthetic tall body (SUV-like) | bmw-m5-f90 | no | 0.896 / 0.331 | 0.882 / 0.588 | 0.904 / 0.441 | 0.8 | shape |
| synthetic tall body (SUV-like) | bmw-1-series-f20 | no | 0.913 / 0.277 | 0.896 / 0.487 | 0.908 / 0.358 | 1.9 | shape |
| synthetic red golf, silver build | vw-golf-mk6 | no | 0.922 / 0.058 | 0.916 / 0.066 | 0.932 / 0.041 | 25 | colour |
| demo-golf | vw-golf-mk6 | yes | 0.809 / 0.605 | 0.716 / 0.42 (cut off) | 0.812 / 0.352 | 15.5 | shape, colour |
| demo-golf | bmw-m5-f90 | no | 0.773 / 0.627 | 0.706 / 0.551 (cut off) | 0.779 / 0.448 | 18.4 | shape, colour |
| demo-golf | bmw-1-series-f20 | no | 0.792 / 0.574 | 0.732 / 0.45 (cut off) | 0.813 / 0.366 | 18.6 | shape, colour |

Cells: outline overlap / ratio difference. Wrong-car rows carry the right car's paint, so only the outline can catch them.
The demo-golf photos are close-ups from other angles than the guided shots (the demo skips the photo checks), so the studio does not run the match for the demo.
