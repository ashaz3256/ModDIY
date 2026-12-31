# Car profiles

Each car gets its own page, like a social profile: cover photo, a few words, details, posts, followers and likes.

- It is built on the build diary (docs/DIARY.md): the diary is the profile and its entries are the posts, so diaries people
  already have become profiles and old `/d` links still work. Pages: `/diary` (my cars), `/diary?id=<id>` (one car),
  `/car-profiles` (the public list and the cars you follow). Code: `lib/car-profile.mjs`. Tests: `test/car-profile.test.mjs`.
- "Warm it up" opens `/warm-up` with the car, engine and turbo already filled in.
- The plate lookup fills in the details. The plate is not saved.

## Who sees what
- Private until the owner makes it public. Public means anyone with the link, as before.
- The list at `/car-profiles` is a separate tick, and the site owner (`OWNER_EMAILS`) checks the car there first. A new cover
  photo, name or description takes it off the list until it is checked again. New posts are not checked first: the site
  owner can take the car off the list or make the profile private.
- Followers and likes are numbers. Nobody, the car's owner included, is shown who.
- There are no comments or messages. They need reporting, blocking and somebody to moderate them.

## Setup
Run `supabase/migrations/2026-12-31-car-profiles.sql` (or all of `supabase/schema.sql`) in the Supabase SQL editor. Until then
profiles open and take posts, but followers, likes, details and the list are missing.
