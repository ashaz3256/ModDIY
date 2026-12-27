# Garage quote check (`/quote-check`)

"Is your garage quote fair?" A free page, no account. People paste a garage quote or an MOT result and get, for each job:
what it is, how urgent it is, the usual UK price with a linked source, and what to ask the garage. Below that they can see
what their car usually fails its MOT on, and add an MOT reminder to their calendar.

## Files
| File | What it does |
| --- | --- |
| `public/quote-check.html` | The page |
| `public/index.html` | The home page: the same box, handed over inside the browser tab (`sessionStorage`), and four links |
| `public/light.css` | The lighter look, on top of `site.css`. To move another page over: add this file and `<body class="light">` |
| `public/quote-match.js` | Turns typed or pasted text into jobs, prices and MOT marks. Plain word matching, no AI, runs in the browser |
| `public/quote-check.js` | The jobs, prices, sources, verdicts, questions for the garage, calendar file |
| `public/mot-stats.js`, `public/mot-stats.json` | MOT failure shares by make, model, age and mileage, and the code that reads them |
| `public/mot-checks.js` | "More info" on each failure reason: how to check it yourself, and the DVSA rule it comes from |
| `scripts/mot-data-download.mjs`, `scripts/build-mot-stats.mjs` | Rebuild the MOT figures |
| `POST /api/quote-check/car` | `{ reg }` to `{ vehicle, mot, tax, models }` through the DVLA lookup. 60 an hour per connection. Used by `/mot` |
| `test/quote-check.test.mjs` | Tests for all of it |

## Rules
- Every price comes from a named UK page that was opened and read (`SOURCES`, `CHECKED`). A test fails without one. If there
  is no trustworthy price, the page says so. Never add a guess.
- The verdict compares with a published range. It never says a garage is dishonest, and "below" means "check what is included".
- Only one source page mentions VAT, so the page does not claim that the ranges include it.
- The quote text stays in the browser. The plate goes to the DVLA only: not stored, logged or sent back. 60 lookups an hour
  per connection (a room on one Wi-Fi shares one) and 1,500 an hour for the whole site.
- The DVLA has no model and no past advisories. So a plate shows figures for any model of that make and age (`brands` in the JSON),
  or for all makes when the make is rare (`ages`), and asks for the model to narrow it. The DVSA's MOT history service does, but was closed to new sign-ups on 2026-12-27.

## More info on each reason
What a part does and its price come from `ITEMS`. How to check it yourself is in `public/mot-checks.js`, written against the
DVSA's MOT inspection manual (read December 2026) and linked to the section. Checks never ask anyone to get under a car. A test
fails if a rebuild of the figures brings up a reason with no check.

## MOT figures
These moved to their own page, `/mot`, and to a page per car: see docs/MOT_PAGES.md. The notes below on the data still apply.

From the DVSA's anonymised MOT data (Open Government Licence v3.0, credited on the page, `/credits` and in THIRD_PARTY.md).
10,364,803 first tests of cars and vans from February, May, August and November 2025: four spread-out months, not the whole year.
A test that passed only after a fix on the spot counts as a fail. The matcher recognises 99% of the failure reasons. A car and
age needs 1,000 tests to be shown.

Mileage is optional on the page. Each car and age is also split into five mileage groups (`MILE_BANDS`), again with 1,000 tests
or more each; if a group has fewer, the page shows the figures for any mileage and says so. The readings are miles: the DVSA has
converted kilometres since the 2022 data. A zero means no reading was taken, and under 1,000 miles is treated as a typing slip:
those tests count for the age but not for a mileage group. What people type is used in the browser only.

    node scripts/mot-data-download.mjs    # 2.9 GB into scratch/mot (git-ignored)
    node scripts/build-mot-stats.mjs      # about 20 seconds, about 2.5 GB of memory

## Checking it works
- Links can open with a quote filled in: `/quote-check?q=front brake pads £150`.
- Usage is counted as `repair_viewed` and `reg_looked_up` with the path `/quote-check`, so there is no database change.
- Prices go out of date. Re-read the sources about twice a year and update `CHECKED`.
