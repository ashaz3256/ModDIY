# Mod fitters and leads

ModDIY makes money by passing drivers who want a mod fitted to specialist shops (wrap, tint, wheels, suspension,
body kits, lighting, interior, audio, tuning), starting in Greater Manchester. General repair leads are left to
ClickMechanic, FixMyCar and Bumper. Drivers never pay. **Nothing is charged in code**: the owner counts leads per shop
on /stats and bills by hand, only once a price has been agreed with the shop. The site never promises prices or quotes.

## Driver side
Studio build sheet "Get this fitted near me" (and the same button in the MOT check) opens the form from
docs/QUOTES.md. The consent tick now covers passing name, email, phone, car, mods and postcode to up to 3 local fitters
(`share_ok`). `POST /api/quotes` saves the request, then (studio requests only, never `/repairs`):
1. reads active shops (`fitters.status = 'active'`),
2. `matchFitters()` in `lib/site/fitters.mjs`: a shop must cover the postcode (area like `M`, or district like `M14`) and
   fit at least one of the build's trades. Best first: most trades covered, district over area, fewest leads in the
   last 30 days, oldest sign-up. Up to 3.
3. saves one `fitter_leads` row per shop and counts `lead_matched`,
4. emails each shop the lead (`leadEmail()`: only the mods that shop fits, driver's contact, reply-to the driver) **only
   when `NOTIFY_FROM` is on a verified Resend domain**. Without that the lead is saved unsent for the owner to forward.
The owner email for the request says which shops it went to, or "find by hand". Matching problems never fail the
request. The form tells the driver how many shops it went to, or that a person will look for one.

Mods map to trades through the studio category (`TRADES` in `lib/site/fitters.mjs`). A test fails if a catalogue
category has no trade, so a new category needs a line there.

## Shop side
`/fitters` (public/fitters.html): shop name, contact, email, optional phone, website or Instagram, postcode, trades,
areas (Greater Manchester areas as ticks plus optional districts; the shop's own area is always added), notes and a
consent tick. `POST /api/fitters`: honeypot, 3-second minimum, 5 an hour per connection, 2 a day per email. Saved as
`pending`; the owner gets an email and counts `fitter_signed_up`. A pending shop gets no leads.

## Owner side (/stats)
- Mod fitters: trades, areas, contact, leads (30 days / all / not billed), status pending / active / paused.
- Leads: shop, request, "Email shop" (a ready mailto with the lead) and a Sent tick when shop emails are off, and a
  Billed tick (`billed_at`) for manual invoicing.
- Requests table shows which shops each request went to.
Owner API: `GET /api/fitters`, `PATCH /api/fitters/<id>` (status, owner_note), `PATCH /api/fitter-leads/<id>`
(`sent`, `billed` booleans).

## Shop pages
Each active shop also gets a public page with prices, build photos and reviews: see docs/SHOP_PAGES.md.

## Data
`public.fitters`, `public.fitter_leads` (cascade-deleted with the request or shop), `quote_requests.share_ok`. No
policies: server only, service key. Account deletion also removes a shop signed up with the same email.

## Setup
1. Run `supabase/migrations/2026-12-14-mod-fitters.sql` (after `2026-12-09-quote-requests.sql`), or the whole
   `supabase/schema.sql`.
2. Add shops: they sign up at /fitters (or fill it in for them after a visit), then set them to active on /stats.
3. Optional: verify a domain in Resend and set `NOTIFY_FROM` (for example `ModDIY <leads@yourdomain>`) and
   `RESEND_API_KEY` in Vercel so shops are emailed leads automatically.
