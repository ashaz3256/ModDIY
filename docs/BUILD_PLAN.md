# Your build plan (`/plan`)

Where "See a mod on your car" leads: every mod you picked, in the order to do them, with who should fit each one and what to sort out first.

## How you get there
`/garage` shows it under the picture ("Get my build plan"), or before one ("Skip the picture and see the build plan"). The car and mods travel in the address, so
nobody types them twice: `/plan?car=VW+Golf+Mk6&mods=lowered,wheels_bronze&xp=some`. "Change the mods" goes back the same way, with the photo still there.

## What it shows, and where each part comes from
| Part | From |
| --- | --- |
| The order, and why | `STAGES` and `whyHere` in `lib/build-plan.mjs`: ride height and brakes, wheels, body parts, colour, glass and cabin |
| Do it yourself, with care, or use a fitter | The guide's own advice for your experience (`advise()` in `public/install-guides.js`). Safety jobs always say fitter |
| Time and tools | The guide. Tools are one list with each tool once, for the jobs you might do yourself |
| MOT, law and insurance | `public/road-legal.js`, with its sources |
| Prices | `lib/ideas.mjs` only, each with its named source. No source means "We don't have a price we trust for this one" |
| Find parts, How to fit it, Get it fitted | `/build`, `/guides/<guide>`, and the same quote form as the guides (`public/quote-form.js`, `POST /api/quotes`) |

The total adds up the lowest price of each job done the way we suggest. So a tin of caliper paint is not counted when we say a shop should do it.

## Saving, printing and sharing
- **Save** keeps it in this browser (`moddiy:plans`, up to 12). Not in the account: see "Decisions" in docs/STATUS.md.
- **Print** opens every rule and price, and hides the buttons.
- **Share** copies the address. **The photo is never in the plan or its link**, and a car name with a number plate, email or phone number in it is left out.
- Plans are kept out of search engines (`noindex`). The empty page can be found.

Only real option keys are read from the address, one of each kind and 24 at most. Anything else is dropped and said so.

Tests: `test/build-plan.test.mjs`, and the walk from photo to plan in `test/e2e.mjs`.
