# Warm-up timer (`/warm-up`)

Enter your car, sit in it, press start. It counts the time to sit with the engine running, says when to set off, then times
the gentle driving. `public/warm-up.js` has the rules, `public/warm-up.html` the page.

## The times

| | Over 10°C | 0 to 10°C | Below 0°C | Driven in the last hour |
|---|---|---|---|---|
| Sit: petrol, diesel | 30 s | 30 s | 60 s | 10 s |
| Sit: carburettor | 2 min | 2 min 30 s | 3 min | 30 s |
| Sit: hybrid, electric | 0 | 0 | 0 | 0 |
| Gentle: petrol, no turbo; carburettor | 5 min | 7 min | 10 min | 3 min |
| Gentle: turbo, not sure, diesel | 8 min | 10 min | 12 min | 3 min |

- The table is for makers we have no handbook advice for. **`public/warm-up-cars.js` has 16 makers**, each with a link, and their
  advice sets the sitting time: 10 seconds where they say "set off straight away", 30 for Ford and Nissan, 20 for Hyundai.
  Handbooks are for the cars and years named, not every car the maker sold. The longer times below 0°C are ours unless the
  handbook gives one. Carburettor cars, hybrids and electric cars keep the rules in the table.
- From sources: 20 to 30 seconds for modern cars (Motor1, Carfax), 2 to 3 minutes without fuel injection (AAA, Ageas), 5 to 10
  minutes of light driving for a turbo (SlashGear), nothing for electric cars (AAA, Ageas).
- **Our own estimates**: the extra time for cold weather, the times for an engine that is still warm, the gentle minutes for cars
  without a turbo, and the rev limits (3,000 petrol, 2,000 diesel). The page says so and puts the handbook first.

## How it works
- The plate uses the lookup `/mot` uses (`/api/quote-check/car`): no account, plate not kept. The DVLA does not say if a car
  has a turbo. `turboFor` works it out from maker, cc and year where that size was only sold one way, from general knowledge,
  not a source. Otherwise it stays "Not sure", which gets the careful answer. People can change it. Petrol cars from 1992 or before are taken as carburettor cars.
- **Nothing has to be picked.** `lib/warm-up.mjs` fills in what is missing and the choices sit behind "Something not right?".
  What somebody taps is never changed back.
  - Engine and turbo: the name and the rules above first, then the AI (`POST /api/warm-up/car`, the site's usual model), told to
    say "unsure" rather than guess. It is sent the car's name, or maker, size, year and fuel, never the plate. Answers are kept in memory;
    30 an hour each and 500 a day for the site.
  - Temperature: `GET /api/warm-up/weather`, from MET Norway, for the town Vercel thinks the visitor is in, rounded to about 7 km. **Off until
    `WEATHER_LOOKUP=met`**, because their terms must be accepted by a person. Until then it goes by the month. Phone networks can place people in the wrong town.
  - Last drive: warm if this phone's timer finished in the last hour. We cannot see drives made without the timer.
- `/warm-up?car=&make=&engine=&turbo=` opens it for a car.
- Time is worked out from the clock, so a reload or a locked phone does not lose it. The car and a run in progress are kept
  in the browser (`moddiy:warm-up`: name, maker, engine; `moddiy:warm-up-run`).
- It speaks and beeps, and asks the phone to keep the screen on. Nothing needs a tap once you are driving.
