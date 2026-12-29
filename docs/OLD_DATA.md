# Deleting old data

The privacy page promises these dates. Until 2026-12-28 nothing kept them.

| Data | Table | Goes after |
| --- | --- | --- |
| Fitting quote requests, and which shops they went to | `quote_requests`, `fitter_leads` | 1 year |
| Letters of intent | `letters_of_intent` | 2 years |
| Car requests | `car_requests` | 2 years |
| "Email me this build" addresses | `build_emails` | 1 year, or at once when someone unsubscribes |
| Waitlist sign-ups (docs/WAITLIST.md) | `build_emails`, with a `source` of `waitlist` | 1 year, or at once when someone unsubscribes |

## Turning it on (the owner, once, in the Supabase SQL editor)
1. Run `supabase/migrations/2026-12-28-old-data-1-check.sql`. **It deletes nothing.** It ends with a table: `too_old` is how many rows would go.
2. If those numbers look right, run `supabase/migrations/2026-12-28-old-data-2-daily.sql`. It deletes them at 03:23 UTC that night and every night after.
   Deleted rows cannot be brought back.

To count again at any time: `select * from delete_old_data();`. To turn it off: `select cron.unschedule('delete-old-data');`.

The job runs inside the database (Supabase's `pg_cron`), so it does not depend on the website or on a key. The function can be run by the owner in the SQL
editor and by the server's service key. Visitors and signed-in users cannot run it.

`test/old-data.test.mjs` runs all of this on a real Postgres inside Node (PGlite), and fails if the dates in the SQL and on the privacy page differ.
