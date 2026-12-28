# The MOT check and the car pages

The main tool on the site. Type a number plate, see when the MOT and tax run out, what cars like yours fail on, what you can
check yourself in ten minutes, and what the rest usually costs.

| Address | What | Where |
|---|---|---|
| `/` | Number plate box first, garage quote box second | `public/index.html` |
| `/mot` | The report for one car | `public/mot.html`, `public/mot-report.js` |
| `/mot/ford-fiesta` | One page per model (270) | `lib/mot-pages.mjs` |
| `/mot/ford` | One page per make (36) | `lib/mot-pages.mjs` |
| `/mot/ranking` | Every model ranked against others the same age | `lib/mot-pages.mjs` |
| `/how-it-works` | Sources, method, limits | `public/how-it-works.html` |

## The figures
- 10,364,803 first MOT tests of cars and small vans from February, May, August and November 2025 (DVSA, Open Government Licence v3.0).
  `scripts/mot-data-download.mjs` fetches them, `scripts/build-mot-stats.mjs` counts them into `public/mot-stats.json` (served) and
  `data/mot-models.json` (server only). It needs about 3 GB of memory and 30 seconds. Run one at a time.
- A car "failed" if it did not pass as it arrived, even if the garage fixed it on the spot.
- Nothing is shown from fewer than 1,000 tests. If a model is too rare at an age or mileage, the page shows a wider group and says so.
- Cars are only compared with cars of the same age. Mileage is shown but not evened out, so vans and family cars rank lower partly
  because they do more miles. The ranking page says this.
- The words are always "cars like yours", never "your car will".

## The ten-minute checks
`EASY` in `public/mot-checks.js`: eight things anyone can look at without tools. The dark blue dots are the share of cars that failed on
at least one of them, counted from the tests (not added up from the separate reasons, because one car can fail on several).
`all.only` is the share that failed on nothing else: 9.4 of every 28 fails, so one failed MOT in three had nothing wrong that the driver
could not have checked at home.
If you change what a check covers, or their order, rebuild the figures. The advice was written from the DVSA inspection manual. No mechanic has
read it yet.

## Working out the model
The DVLA gives the make, engine size, fuel and year, but never the model. `lib/model-guess.mjs` says which models those usually mean.
Tested on 2.7 million cars it had not seen (`node scripts/build-mot-stats.mjs --test-guess`):

| | Right |
|---|---|
| First guess | 64% |
| In the first three | 91% |
| Somewhere in the list | 98% |
| First guess, when it is at least 90% sure (24% of cars) | 97% |

So the page picks the model by itself only at 90% or more, and says so. Otherwise it shows the make's figures at once and asks.

## Privacy
The plate goes from the box to the DVLA lookup and is then dropped. It is never in an address, a log, the page or browser storage after
the lookup. The report, without the plate, is kept in the browser tab so a reload does not lose it.

## The shared look
`lib/site/page.mjs` is the frame for pages our code writes (car pages, guides, mod ideas). `public/light.css` is the look. Only the
3D studio, scan and photo garage stay dark. The menu and footer are in `lib/site/nav.mjs`; run `node scripts/sync-nav.mjs` after a change.

After changing the data: `node scripts/build-mot-sitemap.mjs`, then `npm test`.
