# Fitting requests ("Get this fitted near me")

Studio requests now go to up to 3 matching local mod fitters (docs/FITTERS.md, 2026-12-14); requests with no match, and
garage price requests from /repairs, are still handled by hand. The site promises no prices or quotes. Nothing is booked.

## Flow
1. Studio: "Fitting quotes" in the build sheet (or "Get fitting quotes" in the MOT check) opens a form with the build's
   mods, the car (pre-filled from the studio), postcode, when, name, email, optional phone, notes and a consent tick.
   Opening it counts `quote_opened`.
2. `POST /api/quotes` (lib/site/routes.mjs): honeypot and a 3-second minimum, validation (`quoteRequest` in
   lib/site/validate.mjs), rate limits (5 an hour per connection, 3 a day per email), then:
   - saves the row in `public.quote_requests` (with the service key: the table takes nothing straight from a browser), and
   - emails the owner (OWNER_EMAILS) through Resend if `RESEND_API_KEY` is set (lib/site/notify.mjs).
   Either one succeeding is enough, so a request is not lost if the table is missing or email is off. Both failing is
   a 502; neither configured is a 503. Counts `quote_requested`.
3. Owner: `/stats` lists requests (`GET /api/quotes`, owner only) with a status per request (new, contacted, quoted,
   booked, closed) saved by `PATCH /api/quotes/<id>`. The email has a reply-to of the customer.

## Data and privacy
Stored: name, email, phone, postcode, car, mods (key and label), timing, notes, consent, `?ref=` source, status and an
owner note. Garages are told only the car, mods and postcode. Account deletion removes requests by user id and email.
The privacy page lists this, Resend and garages.

## Setup
- Run `supabase/migrations/2026-12-09-quote-requests.sql` (or the whole `supabase/schema.sql`).
- Optional email: make a free Resend account with the owner's email, create an API key, set `RESEND_API_KEY` in Vercel
  (Production and Preview). Without a verified domain Resend only delivers to the account's own email, which is all
  owner alerts need. `NOTIFY_FROM` changes the sender once a domain is verified.
