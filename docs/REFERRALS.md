# Refer a friend

Every signed-in driver gets a personal invite link, `https://<site>/?ref=f-<code>`, on their **profile** page
(Invite friends: copy or share). The same `ref=f-<code>` is added to their "Share my build" links from the studio, so
every build someone posts brings credit back to them. TikTok video links keep `ref=tiktok` instead, so /stats can
still tell TikTok traffic apart.

## How a friend is credited
1. A visitor opens a link with `?ref=f-<code>`. `public/site.js` counts the visit under that ref (like `?ref=tiktok`)
   and keeps the ref in `localStorage` (`moddiy:invite`), so it survives the confirmation email opening a new tab.
2. Once they are signed in on any page that loads `public/auth.js`, it calls `POST /api/invite/claim { ref }`.
3. The server (`lib/referrals.mjs`) credits the code's owner when: the code exists, it is not the person's own code,
   the account is less than 7 days old, and the account has not been credited before. One credit per new account.

## Where to see it
- **Profile:** "N friends have joined through your link". Nobody is told *who* joined.
- **/stats (owner):** a "Friends joined from invite links" tile, and a "friend invites" row in "Where visitors came
  from" that adds up visits, builds and shares from all personal links.
- Top referrers (for a thank-you or prize, decided by hand), in the Supabase SQL editor:
  ```sql
  select u.email, count(*) as friends from public.referrals r join auth.users u on u.id = r.referrer_id
  group by u.email order by friends desc limit 20;
  ```

## Setup
Run `supabase/migrations/2026-12-15-referrals.sql` (or all of `supabase/schema.sql`, which is safe to re-run). It
adds the tables `referral_codes` and `referrals`. No new event names and no environment variables. Until the SQL is
run, the profile card says the link is not available, and share links simply go out without a code.

## Not done (owner's choice)
No automatic rewards. If you offer one (merch, a featured build, a free fitter quote), say so on the profile card and
check the top referrers query for accounts that look fake (same email pattern, never used the studio).
