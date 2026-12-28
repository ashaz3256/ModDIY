# The car library

Turns the owner's list of 3D cars (`data/moddiy-cars.csv`) into cars people can open at `/cars`, change the paint, wheels and ride height of, and
see credited. It runs on the owner's computer. **Nothing goes live until the owner approves it on the review page, and a car marked
`prototype` can never be in a public build.**

## Everyday use
| To do this | Run |
| --- | --- |
| Prepare every car that needs it (stop and start it whenever you like) | `npm run cars` |
| One car, or the next ten | `npm run cars -- --uid bb523221`, `npm run cars -- --limit 10` |
| See what would happen, and change nothing | `npm run cars -- --dry-run` |
| Prepare a car again | `npm run cars -- --uid bb523221 --redo` |
| Look at the cars and approve or reject them | `npm run cars:review`, then http://localhost:4300 |
| Use every approved car, prototypes too, on this computer | `npm run local:cars`, then http://localhost:3000/cars |
| Check nothing private is about to go live | `npm run check-release` |
| Take a car off the live site now | `/cars#owner`, signed in with an address in `OWNER_EMAILS` |

Cars are done in the owner's order: `start_with`, then the other public ones, then the prototypes. One that fails is logged and the rest carry on.

## Downloading: off until Sketchfab says yes
Without `--allow-download` the pipeline only uses files the owner downloaded by hand. This is on purpose. Checked 2026-12-28,
[Sketchfab's API terms](https://sketchfab.com/developers/terms) say that visitors of an app that uses the Download API must be able to log in with
their own Sketchfab account, unless there is an agreement with Sketchfab. We download once and show the car to everybody, so we need their OK first.

**By hand, meanwhile:** that rule is about the API. On a car's own page, press Download, choose **GLB**, put the file in `car-downloads/` under any name and run
`npm run cars`. Sketchfab writes the page's address inside the file, so each one is matched to the list. Files that do not fit are named and left alone.
They are copied to `.cars/originals/<uid>.glb`. A note can go beside a copy in `<uid>.json`:
`{ "note": "shown on the review page", "alsoCredit": [{ "name": "Someone", "why": "Remodelled from a car by" }] }`.

With `--allow-download` it needs `SKETCHFAB_API_TOKEN` in `.env`. The key is sent to `api.sketchfab.com` in a header and nowhere else: never to the
server the file comes from, and never into a log or an error.

## What happens to a car (`scripts/cars/`)
1. **Still free to use?** (`sketchfab.mjs`) Downloadable, CC BY and not tagged NoAI, asked before each download and again after a month. If not, it is skipped and logged.
2. **Download**, one at a time, waiting when Sketchfab says "too many" (429). Originals stay in `.cars/originals/`.
3. **Safe to open?** (`glb-safe.mjs`) Only a plain `.glb` whose parts are all inside the file. Archives are never opened and nothing in a file is ever run.
4. **Same size and way round** (`normalise.mjs`): metres, Y up, nose towards +z, centred, tyres on the ground. The real length comes from
   `data/car-sizes.json` (or `.cars/car-sizes.json` for prototypes, which must not be named in this repo). No length there: the size is a guess and is flagged.
5. **Two versions** (`optimise.mjs`): mobile (80,000 triangles, 1K pictures, aim under 5 MB) and high (200,000, 2K, 15 MB). Each is measured against the
   original from five sides. If it has moved too far, more detail is kept and it is flagged.
6. **Which part is which** (`detect.mjs`): paint, glass, wheels, bumpers and spoiler, each with how sure we are from 0 to 1 and why. Under 0.75 that part
   cannot be changed. If none can, the car is "view only". The ride height (`ride.mjs`) stops where a tyre would cut into an arch.
7. **Badges and number plates** are found by shape, place and writing, and ticked for removal. Approving takes them out of the files for good.
8. **Pictures** (`pictures.mjs`): thumbnail, front, side, rear, and one with each part in its own colour. Uses the graphics card if there is one.

Most cars take 12 to 30 seconds. The most detailed one so far took 75.

## Approving
The review page is its own small server that only this computer can reach. It is not part of the site. An approval is for those exact files: if a car
is prepared again and comes out different, it needs a new look. Approving also decides what visitors may change, never more than step 6 allowed.

## How prototypes are kept out
- **`release` is only ever read.** The pipeline never writes to the CSV. Change a row to `public`, run `npm run cars`, and that car is included if it is approved.
- **`data/cars-public.json`** is all the live site knows about cars: approved and `public`, worked out afresh on every run.
- **`data/cars-lock.json`** is the list of cars that *may* be shown, as one-way fingerprints. Any other car is refused, so the file says nothing about the prototypes except how many there are. This repo is public.
- **The server** (`lib/cars.mjs`) checks every car against the lock again, and shows no cars at all if the lock is missing. Private mode refuses to start on Vercel.
- **The build** (`scripts/check-release.mjs`, the `buildCommand` in `vercel.json`) reads every file that would be deployed. It fails if one names a
  prototype, was made from one, or is a 3D file or archive that is not in `data/our-models.json`. A failed build is not deployed, so the live site stays as it was.
- The CSV, `.cars/` and `car-downloads/` are gitignored, because they name or hold the prototypes.

`test/cars-release.test.mjs` puts a prototype into a build in 25 different ways and checks that each one is caught.

## On the site
`/cars` (search, make, type), `/cars/<car>`, and `/cars/shape?car=<name>` for a car we do not have: the closest body shape, labelled as an approximation.
Phones, slow connections and data savers get the mobile version. Leaving a car frees its memory. Every car's page and `/credits` give the title, maker,
licence and link, and say that we changed it. The off switch is the `car_flags` table (`supabase/migrations/2026-12-28-car-flags.sql`, run it once). A car that is
off is gone from the list, its page and its files within ten seconds. If the table cannot be read, no cars are shown.

`/cars` is not in the menu or the sitemap yet, because the live site has nowhere to load the files from.

## Where the files should live (not set up: needs the owner's OK)
The files must not go in git. The 41 public cars should come to well under 0.8 GB, the most the size aims allow (the Audi A3 is 3.4 MB for both versions, the
Honda e 24.6 MB).

| | Cost | For us |
| --- | --- | --- |
| **Cloudflare R2** (recommended) | [10 GB and all downloads free](https://developers.cloudflare.com/r2/pricing/), then $0.015 a GB a month | £0. The domain is already at Cloudflare. It may ask for a card |
| Vercel Blob | 1 GB on the free plan | Too close to the limit, and downloads count too |
| Supabase Storage | [1 GB on the free plan](https://supabase.com/pricing) | The same problem, and it shares its limit with the photos |

Use a private bucket and let the server hand out links that last a few minutes, so that switching a car off really does take its files away. Only approved public
cars are ever uploaded. Prototypes stay on the owner's computer.

## Tests
`npm test` covers the rules with made-up cars (`test/cars-*.test.mjs`). `npm run test:cars` (about 75 seconds, needs Chrome) runs the pipeline, approves cars on the
review page and uses them in the app on a computer and a phone. Neither goes online. To try something on a copy of the real cars, set `CARS_DIR`
to the copy: the public list and the lock are then written there too.
