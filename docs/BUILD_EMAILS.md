# "Email me this build"

A button on the studio's build sheet ("Email me this build") opens a small dialog: the visitor types their email and
gets their build and its parts list, so they can come back later. It brings visitors back without needing an account.

## What happens
1. `public/email-build.js` builds the dialog and posts to `POST /api/build-emails` with the car, mod names, the `/b`
   share query, the `/build` parts-search query and the price total (if the finder found one).
2. `lib/site/build-emails.mjs` checks it (valid email, at least one mod, spam traps, 6 per connection per hour, 4 per
   address per day) and saves it in `public.build_emails`.
3. If sending to visitors is set up (`RESEND_API_KEY` + `NOTIFY_FROM` on a verified domain) the email goes out at once
   and the row gets `emailed_at`. Otherwise the visitor sees "Saved, on its way shortly" and the row waits.
4. On `/stats` the owner sees the count, downloads the list as CSV, and (once sending is on) presses
   "Send waiting build emails" to send the ones that waited (50 per press).

## Rules
- Links in the email are rebuilt on `SITE_URL` (default https://moddiy.co.uk) from known query keys only, never
  copied whole from the browser.
- "Also email me about price drops and new mods" is a separate unticked box (`marketing_ok`). Only those rows may get
  other emails. Their email carries a one-click unsubscribe link (`/api/build-emails/unsubscribe?t=<token>`), which
  turns updates off for that address. Tokens never leave the server in the owner list or CSV.
- Deleting an account deletes build emails with that address. Privacy notice updated.
- The waitlist keeps its sign-ups in the same table, marked by `source` (docs/WAITLIST.md). They are left out of everything here.
- No new event names (to keep the shared event list stable); `/api/stats` counts rows in `tables.buildEmails`.

## Owner setup
- Run `supabase/migrations/2026-12-15-build-emails.sql` (or all of `supabase/schema.sql`, safe to re-run).
- To send: a Resend account with a verified domain, then `RESEND_API_KEY` and `NOTIFY_FROM` (for example
  `ModDIY <builds@yourdomain>`) in Vercel. Optional `SITE_URL` if the site moves off moddiy.co.uk.
