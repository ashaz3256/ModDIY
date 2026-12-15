# Wheel fitment check

Before someone clicks through to buy wheels in the parts finder, ModDIY compares what the listing states with the
checked figures for their car and shows the result on the offer card, next to the "View listing" button.

Code: `lib/wheel-fit.mjs` (pure, no network), wired in `lib/finder.mjs` (`applyWheelCheck`) and drawn by
`wheelFitView` in `public/views.js`. Tests: `test/wheel-fit.test.mjs`.

## Where the car figures come from

Only from `lib/ideas-car-notes.mjs` (`CAR_NOTES[slug].wheels`): bolt pattern (PCD), centre bore and bolt/nut thread
from Wheel-Size.com's European listings, with the source links shown under every check. Nothing is typed in by hand
except the two variants those notes already mention (Corsa D 1.7 CDTi and Corsa E 148 hp 1.4 Turbo on 5x110, 65.1 mm).
To cover a new car, add it to `CARS` in `lib/ideas.mjs`, its sourced `wheels` line in `lib/ideas-car-notes.mjs`, and a
name pattern in `FAMILIES` in `lib/wheel-fit.mjs`.

## How the car is recognised

From the free-text car ("2016 VW Golf GTI, five-door"): the model name plus either a generation word (Mk7, 6R, F20,
8V, R56, Corsa D) or a single year. A year on the first or last year of a generation is used only when the
neighbouring generation is also on the site (a 2012 Golf is a Mk6 or a Mk7, both 5x112), because the other side could
be a generation we have no data for. If a year is used, the card says which car we took it to be. Anything else gets
"Check yours".

## What the shopper sees

| Result | When | Offer |
| --- | --- | --- |
| Bolt pattern matches | PCD matches; bore matches or is not stated | Shown, as "check" (never "listed for your car") |
| Needs spigot rings | PCD matches, bore is bigger than the hub | Shown, with the ring size |
| Won't fit | PCD differs, or bore is smaller than the hub | Removed, unless the listing itself names the car (then shown with the warning) |
| Check yours | Listing states no PCD, the car has a variant on another fitment, or we do not know the car | Shown with what to ask |

Every check ends with "check the width, offset (ET) and tyre size with the seller": we have no sourced data for
arch and brake clearance, so a wheel is never shown as a confirmed fit on bolt pattern alone.

Only road-wheel searches are checked (`isWheelSearch`): not refurbs, paint, spacers, caps, nuts or steering wheels.

No SQL and no new keys are needed.
