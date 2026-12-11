# Repairs: see the fix, then DIY or garage

`/repairs` (`public/repairs.html`, data in `public/repairs.js`, 3D in `public/repairs-view.js`, tests in
`test/repairs.test.mjs`).

Repairs sit alongside mods: mods are the hook, repairs are the bigger and proven market. The page is aimed at young
and first-time drivers.

## What it does
- Pick a job (13 today: wipers, headlight bulb, air and pollen filters, battery, spark plugs, oil and filter, front
  pads, front discs and pads, rear pads, brake fluid, cambelt, clutch) and your car and experience.
- A stand-in 3D car with your car's body shape and size (`car-shapes.js` + `car.js`) lights up roughly where the part
  sits. Parts under the bonnet or dashboard show through a see-through body. Labelled "Similar shape to your car, not an
  exact model".
- Difficulty, time, tools, the job in three steps, the MOT angle, and a warning where it matters (brakes, stop-start
  batteries, electric parking brakes, cambelts).
- A DIY-or-garage call (`advise()`): garage jobs always say garage; first-timers are told to use a garage for brakes.
- Side by side: **Do it yourself** (a sourced parts price where a guide gives one, otherwise "live prices" through the
  parts finder, `/build?car=…&mod=…`) and **Garage** (typical UK price range from a linked price guide).
- **Get a garage price** posts to the same `/api/quotes` route as the studio (docs/QUOTES.md), with
  `mods: [{ key: 'repair_<job>', label: 'Repair: <name>' }]` and `source: 'repairs'`. A person rings round by hand;
  there are no partner garages, and the page says so.

## Honesty rules
- Every £ figure has a named, linked source and the month it was read (`SOURCES`, `CHECKED`). A test fails if a price
  has no source or a source is unused. No UK mods market figure anywhere.
- No figure is given where no guide gives one (wipers, filters): the page says it is usually part of a service, or links
  the retailer's fitting service.
- Do not claim exact 3D for any car here. The spot is "roughly where this part sits on most front-engined cars".

## Events
`repair_viewed` (a job opened) and `repair_parts_opened` (live part prices opened). Added to the one list in
`lib/site/routes.mjs`, `public/site.js`, both lists in `supabase/schema.sql`, and the not-yet-run
`supabase/migrations/2026-12-09-quote-requests.sql`. Quote requests from /repairs count as `quote_requested` with path
`/repairs`.

## Next
- Job pages for specific cars (start with the most-requested cars), with step guides from named sources only.
- MOT history lookup (DVSA MOT History API, free key) to suggest jobs from advisories. Not the headline: MOT failure
  prediction exists elsewhere.
- Use the Golf's exact model when the car is a Golf Mk6.
