# How the car scan works

The scan turns four phone photos of a real car into a **build record** (see `docs/BUILD_SCHEMA.md`). That record sets up
one of our shared base 3D models with the car's paint, wheels, ride height, bumper, tint and visible parts. It does not
build a new 3D model from the photos. That older route (`/api/scan`, photo-to-3D) is off unless `SCAN_MODE=reconstruct`.

## 1. Taking the photos (in the browser, `/scan`)

The page asks for four photos, in order, each with an outline drawing to line up with (`public/scan/outlines.js`):

1. **front34**: front corner, front and side both showing
2. **side**: level with the middle of the car, side on
3. **rear34**: back corner
4. **wheel**: close-up of one wheel

Each photo is checked on the phone before it is accepted (`public/scan/photo-check.js`). A rejected photo gets one
plain reason and the user retakes it:

- **Blur**: sharpness from the strongest edges in the picture. Sharp demo photos score 150 or more; under 70 is rejected.
- **Light**: too dark, too washed out, or the car itself in deep shadow or against the sun.
- **Framing**: a small object detector (MediaPipe, runs on the phone) finds the car and checks it isn't cut off or too small.
- **Angle**: from the shape of the car's box. A "side" photo that is too narrow was taken from the corner, and a
  corner photo that is too wide was taken from the side.

If the detector can't load (offline, blocked), the framing and angle checks are skipped rather than blocking the
user, and a note says so.

**Privacy on the phone**: anyone in the picture is pixelated before the photo is kept or uploaded
(`public/scan/privacy.js`). Photos are shrunk to 1600 px.

Optional: a number plate box fills in the make, year and starting colour from a lookup service (`lib/scan/reg.mjs`).
The plate goes only to that service and is never stored.

## 2. Reading the photos (on the server, `POST /api/scan/analyse`)

Signed-in users only, with a daily allowance per user counted in Supabase (`lib/scan/limit.mjs`). Over the limit, the
request stops before anything is paid for.

Then **one** model call (`lib/scan/analyse.mjs`) looks at all four photos together and answers a fixed form:

- which car it is (only one of our supported cars, or "none"), and its body shape;
- paint finish, factory or aftermarket wheels (which factory wheel from the car's list, or for aftermarket wheels the closest shared design: five-spoke, twin-spoke, multi-spoke or mesh), front bumper type,
  tinted rear windows, and which visible aftermarket parts are fitted;
- an honest confidence for each answer;
- **where to measure**: boxes on plain body panels, neutral references (the white of a plate, grey tarmac), the wheel
  face, each tyre in the side photo, and number plates (to hide them later).

The model is **not** asked for the paint colour or ride height. Those are measured from the pixels:

- **Paint colour** (`lib/scan/paint.mjs`): the body panel pixels are colour-corrected using the white and grey
  references, so a warm evening light or a cool shade doesn't change the answer. The main colour of each photo is
  found, the photos are combined, and one photo that disagrees with the others is dropped. Confidence falls when the
  photos disagree, when there are few pixels, or when the light was too strange to correct fully (street lights at
  night).
- **Ride height** (`lib/scan/ride.mjs`): in the side photo, the gap between the top of the tyre and the wheel-arch lip,
  as a share of the tyre's size, compared with that car's standard gap. The edges are found as steps in brightness.
  If no clear edge exists (a black car on a black arch liner), the model's guess is used with low confidence.
- **Wheel colour**: the lighter part of the wheel face (the spokes rather than the gaps between them).

Anything in the model's free text that looks like a number plate is removed. The server keeps no photos.

If the car isn't one we support, the result says so plainly, offers the nearest body shape we have, and notes the
request in the `car_requests` table (`source = 'scan'`, see docs/CAR_REQUESTS.md).

## 3. Checking with the user (confirm screen)

The result opens as a list of fields (`public/scan/confirm.js`). Any field under **0.6 confidence**, a missing paint
colour, or an unknown car is marked **Please check**. The user must tap "Looks right" or correct it before "Save my
build" works. The fields they checked are recorded in `confirmedByUser`.

## 4. Saving (`POST /api/builds`)

The build is checked strictly (`lib/scan/builds.mjs`) and saved to the `builds` table in Supabase under the user's own
account (row-level security). `GET /api/builds` lists a user's builds; `GET /api/builds/<id>` loads one. The studio
opens with the saved colours. The studio then shows the full build on the 3D car (section 5).

The only picture kept after a scan is a small thumbnail for the studio (in the tab's sessionStorage), cropped to the
car, with plates filled in. People were pixelated when each photo was added. If no plate box is known for that photo
(the quick preview has no scan; or the scan found none), the whole thumbnail is pixelated into 40 columns instead, so a
missed plate cannot be read. Tested in `test/scan-privacy.test.mjs` and `test/scan-handoff.mjs`.

## 5. Opening it in the studio, and checking it looks right

Saving opens `/studio?prepared=1&build=<id>`. The studio puts the build's car on show (`engine.loadCar`) and applies the
build (`engine.applyBuild`). The engine lists anything it can't show yet (for example an R bumper on the Golf).

Before the photos are dropped, the scan page keeps a **signature** of the front corner, side and rear corner photos.
That is the car's outline as a 48 x 32 grid of on/off cells (from a car segmenter that runs on the phone), its
width-to-height ratio, and one body colour. No photo pixels are kept. The studio makes the same signatures from the 3D
car (`engine.snapshot`) and compares them (`public/scan/match.js`):

- **Outline**: how much the two shapes overlap, and whether the ratio is close. The mirror image counts, because the
  customer may have stood on either side. Flagged when two of the three views are off.
- **Colour**: the difference between the photo's body colour and the 3D car's, with lightness counted half (the studio
  lights are brighter than a street). Judged on the middle of the three views.

A poor match shows a plain note: the shape doesn't fit (perhaps a different model or body style), or the paint looks
different. What it can and can't catch is measured in `docs/SCAN_MATCH.md`. It catches a different body shape and wrong
paint, but cannot tell our three base cars apart by outline: they are too alike.

## Cars without a model yet

"Request my car" (`/scan`) records make, model, year and body shape in the same table as the public `/request-car`
form (docs/CAR_REQUESTS.md). `GET /api/car-requests/counts`, or `select * from car_request_counts();` in Supabase,
shows demand per model from both, counting each person once.

## Measuring it

| Command | What it tells you | Cost |
| --- | --- | --- |
| `node scripts/scan-eval.mjs --dry` | Accuracy per field on the test sets in `../test-scans`, from cached model answers | Free |
| `node scripts/scan-eval.mjs` | The same with live model calls, at most 40 per run | Paid |
| `node scripts/photo-check-eval.mjs` | How often the photo checks wrongly reject a good photo, and whether they catch bad ones | Free |
| `node scripts/robustness-eval.mjs` | How paint, wheel colour and ride height hold up at night, wet, dirty and partly hidden | Free |
| `node scripts/demo-build.mjs` | Rebuilds the demo result shown by "Try the demo" | Free |
| `node scripts/match-eval.mjs` | Where the studio match limits sit: the right car against the wrong ones (needs Chrome) | Free |
| `node test/studio-match.mjs` | The studio hand-off and match check end to end in Chrome | Free |
| `node test/scan-handoff.mjs` | The whole hand-off as a customer clicks it, phone and desktop size: /scan with four photos of a Golf, confirm screen, saved build, studio with the build applied (`--shots=DIR` saves screenshots) | Free |

Reports land in `docs/SCAN_EVAL.md`, `docs/PHOTO_CHECKS.md`, `docs/SCAN_ROBUSTNESS.md`, `docs/SCAN_COST.md` and
`docs/SCAN_MATCH.md`. The Chrome scripts need `BROWSER_EXECUTABLE` set to a Chrome or Chromium executable (or
Playwright's Chromium in `.playwright-browsers/`).

## Settings

| Setting | Meaning |
| --- | --- |
| `SCAN_MODE` | `configure` (default, this pipeline) or `reconstruct` (old photo-to-3D route) |
| `SCAN_DAILY_LIMIT` | scans per user per day, default 10 |
| `REG_LOOKUP`, `REG_LOOKUP_KEY` | `dvla` with a DVLA key, or `mock`; unset hides the plate box |
| `ANTHROPIC_API_KEY` / `GROQ_API_KEY` | the model used for step 2 |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | accounts, builds, limits and car requests; unset keeps local work open with memory stores |

## Files

| File | Job |
| --- | --- |
| `public/scan.html` | the scan page: capture, confirm screen, request form |
| `public/scan/photo-check.js` | on-phone photo checks |
| `public/scan/detect.js` | loads the on-phone car and person detector |
| `public/scan/privacy.js` | pixelating people, filling plates, cropping to the car |
| `public/scan/outlines.js` | the four guided shots and their drawings |
| `public/scan/confirm.js` | which fields need checking, edits, the studio hand-off |
| `public/scan/segment.js` | loads the on-phone car segmenter (outline for the studio match) |
| `public/scan/match.js` | outline and colour signatures, and the match verdict |
| `public/scan/studio-match.js` | keeping signatures on /scan; opening and checking the build in the studio |
| `lib/scan/analyse.mjs` | the model call and putting the build together |
| `lib/scan/paint.mjs`, `public/scan/colour.js` | paint colour from pixels (the colour maths is shared with the browser) |
| `lib/scan/ride.mjs` | ride height from pixels |
| `lib/scan/catalogue.mjs` | supported cars, bumpers, wheel lists, visible parts |
| `lib/scan/builds.mjs` | checking, saving and loading builds |
| `lib/scan/limit.mjs` | daily scan allowance |
| `lib/scan/reg.mjs` | number plate lookup |
| `lib/scan/requests.mjs` | car requests and demand counts |
| `lib/scan/eval.mjs`, `image.mjs`, `variations.mjs` | scoring, resizing and test variations for the reports |
