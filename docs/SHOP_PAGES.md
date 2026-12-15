# Shop pages for mod fitters

Every active shop from docs/FITTERS.md gets a free public page. Drivers can see who they'd be sent to, and shops get a
reason to want ModDIY leads: a page with their prices, builds and reviews that they can share. Code:
`lib/site/shops.mjs` (checks and routes), pages `public/shops.html`, `public/shop.html`, `public/my-shop.html`,
styles `public/shops.css`. Tests: `test/shop-pages.test.mjs`.

## Pages
- `/shops`: the fitter list. Filter by trade and by postcode area, district or full postcode (`?trade=tint&near=M14`).
  Best rated first.
- `/shops/<slug>`: one shop. What it fits with the shop's own "from" guide prices (or "Ask"), its description, website or
  Instagram, phone only if the shop ticks "show my phone", photos of finished builds, reviews with the shop's replies,
  and a "Design my build" button to the studio. The server puts the shop's name into the page title, description and
  canonical link (`shopMeta()`), so shared links and search results show it. Unknown, pending, paused or unlisted
  shops are a 404.
- `/my-shop`: the shop's own editor. Log in (Supabase account, confirmed email) with **the email the shop signed up
  with**. Edit description, website/Instagram, phone and whether it's shown, guide prices per trade, whether the page is
  listed (leads still come either way), add up to 12 build photos (shrunk to 1280 px JPEG in the browser; the shop
  ticks that no plates or faces can be read and the car's owner agrees), delete photos, reply to reviews.
- `/stats`: each shop row links to its page; a "Shop reviews" table lists every review, reported ones first, with a
  Shown tick to hide or show.

Never shown: contact name, email, full postcode (only the district, e.g. M12), notes, owner note. Viewing counts come
from the existing `visit` event, whose path is `/shops/<slug>`: no new event names.

## Reviews and abuse protection
- Signed-in drivers with a confirmed email only. One review per driver per shop (`unique (fitter_id, user_id)`):
  writing again replaces it and removes the old shop reply.
- A login with the shop's own email can't review that shop.
- Honeypot field and a 5-second minimum; 5 reviews a day per account, 10 a day per connection.
- 1-5 stars, 20-1000 characters, no links, emails, phone numbers or number plates (the community feed's checks).
- "Verified ModDIY job" when ModDIY passed one of that driver's requests (same email) to that shop. It does not prove
  the job was done; the terms say so.
- Anyone can report a review, counted once per connection per review. Three reports hide it (`hidden_by = 'reports'`)
  until the owner looks. If the owner shows it again it is `cleared` and reports no longer hide it; owner-hidden reviews
  stay hidden even if rewritten.
- Deleting an account deletes that driver's reviews.

## API
Public: `GET /api/shops`, `GET /api/shops/<slug>`, `GET /api/shops/<slug>/builds/<id>.jpg`,
`POST /api/shops/<slug>/reviews` (signed in), `POST /api/shop-reviews/<id>/report`.
Shop (signed in with the sign-up email): `GET|PATCH /api/my-shop`, `POST /api/my-shop/builds`,
`DELETE /api/my-shop/builds/<id>`, `POST /api/my-shop/reviews/<id>/reply`.
Owner: `GET /api/shop-reviews`, `PATCH /api/shop-reviews/<id>` (`hidden`).

## Data
New columns on `fitters`: `slug` (unique; new sign-ups get `name-xxxx`, existing shops are filled in by the migration),
`about`, `prices` (jsonb, `{ trade: { from, note } }`), `show_phone`, `listed`. New tables `fitter_builds` (photos as
JPEG data URLs, like community snapshots) and `fitter_reviews`. Server only (row-level security on, no policies).

## Setup
Run `supabase/migrations/2026-12-15-shop-pages.sql` (after `2026-12-14-mod-fitters.sql`), or the whole
`supabase/schema.sql`. Then tell switched-on shops about `/my-shop`.

## Not done (ideas)
- Photos are stored in the database. Fine for a few dozen shops; move to Supabase Storage if it grows.
- No "send this build to this shop only" button yet: the page sends drivers to the studio, which matches up to 3 shops.
