# Photo checks

Run 2026-12-07 by `node scripts/photo-check-eval.mjs` on 3 photos (our demo photos plus any sets in `../test-scans`).
Every input photo counts as good, so a rejection is a false reject. Degraded copies should all be rejected.
Framing, angle and car-in-shadow checks need the browser detector and are not measured here.

False rejects: **0 of 3** (0%).
Caught when blurred: 100%. Caught when dark: 100%. Caught when washed out: 100%.

| Photo | Shot | Result | Sharpness | Mean | Blurred caught | Dark caught | Washed out caught |
| --- | --- | --- | --- | --- | --- | --- | --- |
| demo/golf-front.jpg | front34 | pass | 185.1 | 118 | yes | yes | yes |
| demo/golf-left.jpg | side | pass | 197.8 | 126 | yes | yes | yes |
| demo/golf-rear.jpg | rear34 | pass | 190.7 | 127 | yes | yes | yes |
