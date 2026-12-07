# Scan robustness

Run 2026-12-07 by `node scripts/robustness-eval.mjs` (no model calls). Cases: demo-golf; test sets come from `../test-scans` when they have answers and a cached model answer.
Each variation is applied to all four photos, except "hidden" (something in front of the car in the side photo only);
"hiddenAll" puts it over the same place in every photo, a worst case. The model answer for the clean photos is reused, so this measures the
pixel steps (paint, wheel colour, ride height) and the photo checks, not the model. "Asked" means the confirm
screen would ask the user to check the field (confidence under 0.6). Tolerances as in docs/SCAN_EVAL.md.

| Variation | Paint right | Wheel colour right | Ride right | Wrong but asked | Photos rejected by checks |
| --- | --- | --- | --- | --- | --- |
| clean | 1 / 1 | 1 / 1 | 1 / 1 | – | 0 / 4 |
| night | 0 / 1 | 0 / 1 | 0 / 1 | 3 / 3 | 0 / 4 |
| wet | 0 / 1 | 1 / 1 | 1 / 1 | 0 / 1 | 0 / 4 |
| dirty | 1 / 1 | 1 / 1 | 1 / 1 | – | 0 / 4 |
| hidden | 0 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 0 / 4 |
| hiddenAll | 0 / 1 | 1 / 1 | 1 / 1 | 0 / 1 | 0 / 4 |

## demo-golf (truth: clean photos)

| Variation | Paint ΔE | Paint confidence | Wheel ΔE | Ride error (mm) | Ride confidence | Check reasons |
| --- | --- | --- | --- | --- | --- | --- |
| clean | 0 | 0.8 | 0 | 0 | 0.55 | none |
| night | 23.8 | 0.31 | 28.1 | 20 | 0.55 | none |
| wet | 7.6 | 0.62 | 7.1 | 0 | 0.55 | none |
| dirty | 2.5 | 0.84 | 4.6 | 0 | 0.55 | none |
| hidden | 14.5 | 0.07 | 0 | 0 | 0.55 | none |
| hiddenAll | 26.1 | 0.8 | 5.7 | 0 | 0.55 | none |
