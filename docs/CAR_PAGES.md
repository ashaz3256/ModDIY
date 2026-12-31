# Car pages (`/feed` and `/c/<handle>`)

A social profile for a car. The car has the account, as far as anyone can see: its driver's name never shows. Code:
`lib/car-pages.mjs` (API, both stores), `public/feed.html`, `public/car-page.html`, `public/car-social.js` and `.css`.
Tests: `test/car-pages.test.mjs`, which runs the same story in memory and against a real Postgres.

- **A page**: name, make and model, year, engine, power, colour, bio, cover and profile photo, followers, and three tabs: posts,
  mods, photos. Up to five cars per person. The address (`/c/weekend-golf`) is chosen once and never changes.
- **Mods** are the car's build diary (`docs/DIARY.md`), so nothing is typed twice. Linking a private diary makes it public, and the
  form says so. Make the diary private again and the mods leave the page. A post can be about one of those mods.
- **Feed**: all cars, or the cars you follow and your own. Anyone can read. Liking, following and reporting need an account, and
  commenting needs a car page, because comments are signed by a car.

## Keeping it safe
- Number plates, emails, phone numbers and web links are refused in everything typed, and in the page address.
- Photos go through the same steps as diary photos on the device (`public/diary-photo.js`). Then **nobody but the owner sees a photo
  until the site owner has checked it**: an `OWNER_EMAILS` account opens `/feed` and sees "Waiting for you to check". Without
  `OWNER_EMAILS`, photos wait for ever.
- Words go up at once. Anyone signed in can report a page, post or comment. Three different people hide a post or comment until it
  is checked. A page is never hidden by reports alone.
- A car can delete any comment on its own posts. The owner can hide or delete the page. Deleting the account deletes everything.
- Pages are `noindex`: people share the link, search engines do not list it.

## Setup
Run `supabase/migrations/2026-12-31-car-pages.sql` (or all of `supabase/schema.sql`) in the Supabase SQL editor **before** this goes
live. Until then `/feed` says it could not reach the database. Counted with existing event names: `build_published` with path
`/feed` (a page was made) and `share_opened` with path `/c`.
