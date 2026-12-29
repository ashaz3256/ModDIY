# Shape fit: does the base Golf's outline match the photos? (measurement only)

Run 2026-12-08 by `node scripts/shape-fit.mjs`. No model calls; needs a browser and the internet (the
segmenter loads from a CDN). Nothing from this experiment is used by the app.

## Method

- Photos: the four demo photos of our own silver Golf Mk6 (`test/fixtures/golf/golf-*.jpg`). There are no other photo sets
  on this machine (`test-scans` is missing), so this is one car. Each photo is outlined by the scan's car segmenter.
- Renders: the base Golf (`vw-golf-mk6`, demo paint) from the engine's snapshot views. Each outline is squeezed into
  the 48 x 32 grid the studio match uses, and compared by overlap (intersection over union, mirror image allowed)
  and width-to-height ratio (absolute log difference). See `public/scan/match.js`.
- The demo photos are head-on front, two sides and head-on rear, not the guided corner shots, and there is no wheel
  photo of the whole car. So the guided views are measured as asked, and the fitting is done on renders from the
  angles the photos were really taken from (head-on front and rear were added for this run only).
- Ride height is changed through the build (`rideOffsetMm`, the body moves, the wheels stay on the floor). Wheel size
  and track are changed by scaling and moving the four wheel hubs in the browser; a larger wheel is lifted so it
  still stands on the floor. Brake discs and calipers are left where they are.

## The guided views (front corner, side, rear corner), standard car

| Photo | Car cut off by the photo edge | Render view | Overlap | Ratio difference |
| --- | --- | --- | --- | --- |
| front | no | front corner | 0.811 | 0.599 |
| left | yes | side | 0.721 | 0.415 |
| rear | no | rear corner | 0.809 | 0.347 |
| **mean** | | | **0.780** | 0.454 |

The wheel view is a close-up with no whole-car outline, so it is not compared (the studio match skips it too).
Front and rear here compare corner renders with head-on photos, so their numbers say little about shape.

## The same angles as the photos, standard car

| Photo | Car cut off by the photo edge | Render view | Overlap | Ratio difference |
| --- | --- | --- | --- | --- |
| front | no | head-on front | 0.814 | 0.338 |
| left | yes | side | 0.721 | 0.415 |
| right | yes | side | 0.811 | 0.205 |
| rear | no | head-on rear | 0.757 | 0.058 |
| **mean** | | | **0.776** | 0.254 |

With the demo build's ride height (-10 mm): mean overlap 0.773.
Noise: rendering the standard car a second time gave 0.776 (identical). One grid cell of the
side view is about 0.1% of its area, so changes under about 0.005 are within what the 48 x 32 grid can resolve.

## One change at a time

### Ride height

| ride (mm) | Mean overlap | Change | Mean ratio difference |
| --- | --- | --- | --- |
| -60 | 0.763 | -0.012 | 0.266 |
| -40 | 0.772 | -0.004 | 0.260 |
| -30 | 0.772 | -0.004 | 0.260 |
| -20 | 0.772 | -0.003 | 0.256 |
| -10 | 0.773 | -0.003 | 0.254 |
| 0 | 0.776 | +0.000 | 0.254 |
| 10 | 0.778 | +0.002 | 0.250 |
| 20 | 0.778 | +0.002 | 0.248 |
| 30 | 0.778 | +0.002 | 0.248 |
| 40 | 0.780 | +0.004 | 0.243 |

### Wheel size

| wheel (x fitted) | Mean overlap | Change | Mean ratio difference |
| --- | --- | --- | --- |
| 0.9 | 0.776 | +0.000 | 0.252 |
| 0.95 | 0.777 | +0.001 | 0.254 |
| 1 | 0.776 | +0.000 | 0.254 |
| 1.05 | 0.776 | +0.000 | 0.251 |
| 1.1 | 0.775 | -0.000 | 0.250 |
| 1.15 | 0.776 | -0.000 | 0.251 |

### Track

| track (mm per side) | Mean overlap | Change | Mean ratio difference |
| --- | --- | --- | --- |
| -30 | 0.777 | +0.001 | 0.252 |
| -15 | 0.776 | +0.000 | 0.252 |
| 0 | 0.776 | +0.000 | 0.254 |
| 15 | 0.776 | -0.000 | 0.251 |
| 30 | 0.773 | -0.003 | 0.250 |
| 45 | 0.772 | -0.004 | 0.250 |

## All three together

Best found (coordinate search over the values above, two passes): ride 40 mm, wheels x0.9, track +0 mm per side.
Mean overlap 0.776 -> 0.781 (+0.005); mean ratio difference 0.254 -> 0.241.

| Photo | Car cut off by the photo edge | Render view | Overlap | Ratio difference |
| --- | --- | --- | --- | --- |
| front | no | head-on front | 0.810 | 0.316 |
| left | yes | side | 0.734 | 0.383 |
| right | yes | side | 0.826 | 0.173 |
| rear | no | head-on rear | 0.754 | 0.091 |
| **mean** | | | **0.781** | 0.241 |

## What this says

- The best combination improves the mean overlap by 0.005. Check the per-view table: an improvement on one
  view that costs another usually means the knob is fitting the segmenter's errors, not the car.
- The search's favourite ride height is 40 mm, but this car sits at about -10 mm (the demo build, read from the
  same photos by the arch gap). The demo photos are taken close and from above, with the car cut off at the edges in
  some of them, so a taller, shorter or wider render fits the camera's perspective and framing, not the car. A shape
  fit on photos like these would move the car the wrong way.
- The outline is normalised to the car's bounding box before it is compared, so overall size never counts. Ride
  height and wheel size only count through the car's proportions (height against length or width, and where the
  wheels sit in the box). Track only shows in the head-on views, where the tyres are a few cells at the bottom corners.
- One car, one set of photos, and the photos are not at the guided angles. Do not tune anything from this. Run it
  again on real guided sets once `test-scans` exists, and only then decide whether a shape fit is worth building.
