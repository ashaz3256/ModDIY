# Build diaries

A signed-in user keeps one diary per car and logs each mod they actually did: what they did, the type of mod, the
date, what it cost, notes and a photo. Page: `/diary` (your diaries, and `/diary?id=<id>` for one). Code:
`lib/diary.mjs` (API and stores), `public/diary.html`, `public/diary-photo.js`. Tests: `test/diary.test.mjs`.

Since 2026-12-31 each diary is also the car's profile page: see docs/CAR_PROFILES.md.

## Sharing
- Private by default. The owner ticks "Public profile" under "Share and settings" to get a share link: `/d?id=<id>`.
  `/d` is served by `server.mjs` (like `/b`) so WhatsApp, iMessage and X show the diary's own title, totals and its
  latest photo. Making a diary private again stops the link working.
- A diary can point at the owner's planned build (a `/b` link from "Share my build", only the share keys are kept)
  and at one of their own community posts. A public diary linked to a post shows a "Build diary" button on that post
  in `/community`.
- "Find parts like this" on each entry opens the parts finder for that car and mod (affiliate links apply there).
- Counted with existing events, so no event list changed: `build_shared` with path `/diary` (made public, link
  copied or shared) and `share_opened` with path `/d` (a share link opened).

## Privacy
- Diary photos are the owner's own photos, so they can show plates, people and homes. Before upload the page shrinks
  the photo to 1280 px, which also drops its EXIF data (GPS), pixelates people found by the in-browser detector,
  and makes the owner drag a box over each plate (filled and pixelated with `public/scan/privacy.js`) or tick that
  there is no readable plate. The server refuses a photo sent without that check (`photoChecked`).
- Diary text that looks like a UK plate, email or phone number is refused (`personalText` from `lib/community.mjs`).
- No user id, name or email is sent with a diary. A private diary and its photos go only to the owner.
- Deleting the account deletes the diaries (foreign keys cascade).

## Setup
Run `supabase/migrations/2026-12-15-build-diaries.sql` (or all of `supabase/schema.sql`, which is safe to re-run) in
the Supabase SQL editor. Until then the diary API answers 502 on Vercel. Photos are stored in the table, like
community snapshots (max ~300 KB each, 100 entries per diary, 10 diaries per person).
