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
- paint finish, factory or aftermarket wheels (and which factory wheel, when the car has a list), front bumper type,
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
request in the `car_requests` table.

## 3. Checking with the user (confirm screen)

The result opens as a list of fields (`public/scan/confirm.js`). Any field under **0.6 confidence**, a missing paint
colour, or an unknown car is marked **Please check**. The user must tap "Looks right" or correct it before "Save my
build" works. The fields they checked are recorded in `confirmedByUser`.

## 4. Saving (`POST /api/builds`)

The build is checked strictly (`lib/scan/builds.mjs`) and saved to the `builds` table in Supabase under the user's own
account (row-level security). `GET /api/builds` lists a user's builds; `GET /api/builds/<id>` loads one. The studio
opens with the saved colours. Full `applyBuild` in the 3D engine is step 7, waiting on the engine branch.

The only picture kept after a scan is a small thumbnail for the studio, cropped to the car, with plates filled in.

## Cars without a model yet

"Request my car" (`/scan`) records make, model, year and body shape. `GET /api/car-requests/counts`, or
`select * from car_request_counts();` in Supabase, shows demand per model, counting each person once.

## Measuring it

| Command | What it tells you | Cost |
| --- | --- | --- |
| `node scripts/scan-eval.mjs --dry` | Accuracy per field on the test sets in `../test-scans`, from cached model answers | Free |
| `node scripts/scan-eval.mjs` | The same with live model calls, at most 40 per run | Paid |
| `node scripts/photo-check-eval.mjs` | How often the photo checks wrongly reject a good photo, and whether they catch bad ones | Free |
| `node scripts/robustness-eval.mjs` | How paint, wheel colour and ride height hold up at night, wet, dirty and partly hidden | Free |
| `node scripts/demo-build.mjs` | Rebuilds the demo result shown by "Try the demo" | Free |

Reports land in `docs/SCAN_EVAL.md`, `docs/PHOTO_CHECKS.md` and `docs/SCAN_ROBUSTNESS.md`.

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
| `lib/scan/analyse.mjs` | the model call and putting the build together |
| `lib/scan/paint.mjs`, `colour.mjs` | paint colour from pixels |
| `lib/scan/ride.mjs` | ride height from pixels |
| `lib/scan/catalogue.mjs` | supported cars, bumpers, wheel lists, visible parts |
| `lib/scan/builds.mjs` | checking, saving and loading builds |
| `lib/scan/limit.mjs` | daily scan allowance |
| `lib/scan/reg.mjs` | number plate lookup |
| `lib/scan/requests.mjs` | car requests and demand counts |
| `lib/scan/eval.mjs`, `image.mjs`, `variations.mjs` | scoring, resizing and test variations for the reports |
