# Scan cost

Run 2026-12-07 by `node scripts/cost-report.mjs` (no model calls), for four phone photos as the page sends them (1600 px long side, 4:3). One scan makes **one** model call;
everything else (photo checks on the phone, paint, ride height, wheel colour, privacy) costs no API money.
Prices per million tokens: claude-opus-5-5 $4 in / $20 out; claude-sonnet-5-5 $2 in / $10 out; claude-haiku-5-5 $0.1 in / $0.5 out; claude-fable-5-2 $8 in / $40 out.
Token figures are estimates (image tokens about width x height / 750; text about 4 characters a token; a thinking
allowance of 400 tokens at effort "low"), so treat them as within about 25%. A live eval run gives real ones.

## Cost per scan, by step (Claude Opus 5.5, photos sent at 1600 px)

| Step | Where | Tokens | Cost |
| --- | --- | --- | --- |
| Photo checks, people blurred | phone | 0 | $0 |
| Four photos into the model, each 1600x1200 | API input | 10240 | $0.0410 (64%) |
| Instructions and answer form | API input | 1809 | $0.0072 (11%) |
| Structured answer | API output | 385 | $0.0077 (12%) |
| Thinking (allowance) | API output | 400 | $0.0080 (13%) |
| Paint, ride height, wheel colour, plates | server, about 388 ms of CPU on the demo photos | 0 | about $0 |
| **Total** | | 12049 in, 785 out | **$0.0639** |

At the default limit of 10 scans a day, the most one user can cost is $0.6390 a day.

No real usage yet: the eval has not been run live (no photo sets, and it costs money). This report will show it once it has.

## Two ways to cut it

### 1. Send smaller photos to the model (setting `SCAN_MODEL_PX`, built, off by default)

Photos are the largest part of the bill. The model only identifies the car and marks boxes; the colour and ride height are
measured on the full photos, which the server has either way. With `SCAN_MODEL_PX=1024` the model sees each photo at 1024x768:
4196 image tokens instead of 10240, so **$0.0397 a scan instead of $0.0639** (38% less).
Risk: smaller boxes are less exact, which matters most for the tyre and arch line used by ride height (the pixel step
refines them, but needs the box in the right place). Before switching it on: run `node scripts/scan-eval.mjs` twice on the
test sets, without and with `SCAN_MODEL_PX=1024`, and keep it only if paint and ride accuracy hold.

### 2. A cheaper model for the one call (setting `ANTHROPIC_MODEL`, already there)

| Model | Cost a scan (1600 px) | With smaller photos |
| --- | --- | --- |
| claude-opus-5-5 | $0.0639 | $0.0397 |
| claude-sonnet-5-5 | $0.0319 | $0.0199 |
| claude-haiku-5-5 | $0.0016 | $0.0010 |

Sonnet 5.5 halves the cost at the same token counts. Haiku 5.5 is about 40 times cheaper than Opus, but identifying a
car generation and bumper variant is the hard part of this call, so it needs the eval to prove itself. Same test: run
the eval with `ANTHROPIC_MODEL=claude-sonnet-5-5` (then Haiku) and compare car, bumper and mods accuracy. The answer
form is the same for every model, so nothing else changes. Both levers stack.

Not worth it here: prompt caching (the instructions and form are only a few thousand tokens and come before four new
photos every time, so the saving is small), and the Batch API (half price, but the user is waiting for the answer).
