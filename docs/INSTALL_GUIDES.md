# DIY install guides

`/guides` (`public/guides.html`, data in `public/install-guides.js`, tests in `test/install-guides.test.mjs`).

Step-by-step DIY guides for easy mods. They bring in search traffic, send people to the parts finder (affiliate
income) and pass the jobs people should not DIY to mod fitters (leads, docs/FITTERS.md).

## What it does
- 19 guides in 5 groups: debadge, chrome delete, roof wrap, interior/number plate LEDs, brighter headlight bulbs (legal
  way), LED headlight units, front lip, side blades, boot lip spoiler, diffuser, ambient lighting, gear knob, seat
  covers, dash cam, rear tint, caliper paint, wheel spacers, lowering springs/coilovers, short shifter.
- Each: difficulty, time, what it is, a DIY-or-fitter call for your experience (`advise()`), steps, tips, tools.
- **Parts you need**: each part opens the live parts finder (`/build?car=…&mod=…`), which carries the affiliate links.
  The page discloses the commission. No made-up prices.
- **MOT, law and insurance**: taken from `public/road-legal.js` (`ruleFor(cat, mod)`) so there is one sourced set of
  rules. Guides with no studio category (debadge, interior LEDs, gear knob, dash cam, spacers, short shifter) give their
  own lines, citing the same `SOURCES`.
- **Get this fitted near me** posts to `/api/quotes` with `source: 'guides'` and one mod whose key matches the right
  fitter trade (`leadKey()`): the studio option key, else `<category>_custom`, else `guide_<key>` (no trade; the owner
  finds a shop by hand). A test checks every guide reaches the right trade.
- Deep links: `/guides?g=<key>&car=<car>&xp=none|some|lots`.

## Safety rules
- Wheel spacers, lowering springs/coilovers and LED headlight units are fitter jobs: no DIY steps, a warning, and the
  fitter button is the main action at every experience level.
- Caliper painting is `safety: true`: beginners are told to use a fitter.
- Every guide that lifts the car carries the same "never under a car on a jack alone" step.
- Headlight LEDs only as approved LEDr bulbs; tint only on rear glass. A test checks for these.

## Not done (on purpose)
- No new event names: it uses the existing `parts_opened` and `quote_opened`, so no Supabase migration is needed.
  Add `guide_viewed` later if guide traffic needs its own count.
- No 3D view (the studio has no deep link to a single mod yet), and no per-guide URLs (`/guides/<key>`) for SEO.
