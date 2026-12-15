# Mod ideas by car and budget (/ideas)

Search pages like "Best mods for a Golf Mk6 under £300": one page per popular UK car and budget, each linking into the
parts finder (`/build?car=…&mod=…&ref=ideas`), where affiliate links earn. Goal: Google traffic and affiliate income.

## Files
- `lib/ideas.mjs`: the data. Cars (`CARS`), budgets (`BUDGETS`), mods (`MODS`), price sources (`SOURCES`, `CHECKED`)
  and `planFor(budget)`, which builds the "fits your budget" plan.
- `lib/ideas-car-notes.mjs`: per-car wheel fitment and known-fault notes (`CAR_NOTES`) and their sources (`CAR_SOURCES`).
- `lib/ideas-render.mjs`: turns the data into static HTML, plus the sitemap block.
- `scripts/build-ideas.mjs`: writes `public/ideas/*.html` and replaces the ideas block in `public/sitemap.xml`.
  **Run `node scripts/build-ideas.mjs` after any change to the data or the renderer**; `test/ideas.test.mjs` fails if
  the files on disk are out of date.
- `server.mjs` serves `/ideas` and `/ideas/<slug>` locally; on Vercel they are plain static files (`cleanUrls`).

## Rules
- Every £ figure has a named, linked UK source and the month it was read. The test checks that no other £ figure
  appears on a page. A mod with no trusted price guide shows "Live prices" and never counts towards a budget.
- Prices are starting prices (`from`), and the plan adds up starting prices only, never more than the budget.
- MOT, insurer and DVLA lines come from `public/road-legal.js` (`ruleFor`), so they match the studio's check.
- Car facts are limited to generation, years built, body styles, and the sourced notes in `lib/ideas-car-notes.mjs`.
- Each car has a "Know your <car> before you mod it" section: wheel fitment (bolt pattern, centre bore, bolt or nut
  thread, from Wheel-Size.com's European listings) and known faults or recalls worth checking before spending on mods
  (Haynes, What Car?, Parkers, Carwow). Every note links its source; a note only says what its source says, and holds
  no £ figures. The test checks every car has them and every source is used.

## Adding a car or budget
Add it to `CARS` or `BUDGETS` (a new car also needs an entry in `CAR_NOTES`), run `node scripts/build-ideas.mjs`, then `npm test`.

## Re-checking prices
Open each link in `SOURCES`, update the figures in `MODS` and the source names, set `CHECKED`, rebuild.

## Measuring it
Visits to the pages are counted by `site.js` like any page. Clicks into the finder carry `ref=ideas`, so `/stats`
shows finder visits and part clicks that came from these pages. No new event names were added.
