# DIY install guides

`/guides` (hub) and `/guides/<slug>` (one page per guide). Data in `public/install-guides.js`, pages written by
`lib/guides-render.mjs` through `node scripts/build-guides.mjs` (commit the output), live parts in
`public/guides-page.js`, diagrams in `lib/guide-diagrams.mjs`, the AI helper in `lib/guide-help.mjs`
(`POST /api/guide-help`). Tests: `test/install-guides.test.mjs`.

Step-by-step DIY guides for easy mods. They bring in search traffic, send people to the parts finder (affiliate
income) and pass the jobs people should not DIY to mod fitters (leads, docs/FITTERS.md).

## What it does
- 26 guides in 5 groups. Added in round 2: interior trim wrap, legal number plates, mirror caps, grille swap, wind
  deflectors, mud flaps, panel air filter, gear gaiter (with the knob).
- Each page: difficulty, time, what it is, a DIY-or-fitter call for your experience (`advise()`), steps you can tick
  off (remembered per guide in localStorage), drawn diagrams on the tricky steps, tips, tools, "Based on" sources
  (`GUIDE_SOURCES`, every guide cites at least one), and JSON-LD HowTo for search.
- **Difficulty filter** on the hub: All, Easy, Medium, Hard, Fitter job, kept in `?level=` so it can be shared.
- **Your car**: type it once (shared with /repairs). For the 12 cars in `lib/ideas.mjs` the page shows body styles,
  wheel fitment and the matching notes from `lib/ideas-car-notes.mjs`, and part links search for that car.
- **Videos**: 9 guides have a vetted YouTube how-to (`VIDEOS`). Loaded from youtube-nocookie.com only when tapped.
  Each says who made it, which car it shows and where it differs from our steps. No videos for fitter jobs. We
  rejected an LED-retrofit headlight video (not legal in UK halogen lamps unless approved LEDr).
- **Ask about this step**: the AI answers from the guide and the car notes only, max about 120 words, and refuses
  illegal mods, DIY on fitter or safety jobs for beginners, torque figures, part numbers and prices. 20 questions per
  hour per IP. If the AI is down it answers with the step text and "check your part's instructions".
- **Parts you need**: each part opens the live parts finder (`/build?car=…&mod=…&ref=guides`), which carries the
  affiliate links. The page discloses the commission. No made-up prices.
- **MOT, law and insurance**: from `public/road-legal.js` (`ruleFor(cat, mod)`), one sourced set of rules.
- **Used by the build plan** (docs/BUILD_PLAN.md): it takes each guide's advice, time and tools. A new tool line that repeats one we have in other words
  goes in `SPLIT` in `lib/build-plan.mjs`; a test catches the common ones.
- **Get this fitted near me** (`public/quote-form.js`, shared with the build plan) posts to `/api/quotes` with `source: 'guides'` and a key that matches the right fitter
  trade (`leadKey()`). A test checks every guide reaches the right trade.
- Old links `/guides?g=<key>` redirect to the guide's own page.

## Safety rules
- Wheel spacers, lowering springs/coilovers and LED headlight units are fitter jobs: no DIY steps, a warning, and the
  fitter button is the main action at every experience level.
- Caliper painting is `safety: true`: beginners are told to use a fitter.
- Every guide that lifts the car carries the same "never under a car on a jack alone" step.
- Headlight LEDs only as approved LEDr bulbs; tint only on rear glass. Tests check these, and the AI rules.

## Not done (on purpose)
- No new event names (uses `parts_opened` and `quote_opened`), so no Supabase migration.
- No AI-made photos in the steps: they get small details wrong. Fine later as header pictures only.
- Own clips filmed on arij's Golf could replace the YouTube ones later (and double as TikTok content).
- Needs the owner: nothing. The AI helper uses the AI keys already set in Vercel.
