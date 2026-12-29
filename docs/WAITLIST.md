# The waitlist (`/waitlist`)

Where the promo videos send people ("Join the waitlist"). It asks for an email and, if they like, their car. The waitlist is
for seeing mods on their own car in 3D. Mods on a photo already work at `/garage`, so the page offers that once they have joined.

## Links to put on videos
The short links `moddiy.co.uk/tiktok`, `/insta` and `/youtube` open the waitlist with the right name on it. For any other name use
`https://moddiy.co.uk/waitlist?ref=m4-promo`. The name shows on `/stats`, so
you can see which video worked. TikTok and Instagram are also recognised without it.

## How it works
1. `public/waitlist.html` posts `{ email, car, source }` to `POST /api/waitlist` (`lib/site/waitlist.mjs`).
2. Sign-ups are saved in `public.build_emails` with a `source` of `waitlist` or `waitlist.<ref>`. **No SQL to run.** That table
   already had consent, an unsubscribe token and deletion with the account. `lib/site/build-emails.mjs` leaves these rows out of
   its list, its CSV and "Send waiting build emails".
3. One row per email. Joining again adds the car if it was missing. Someone who unsubscribed was deleted, so joining again is a new sign-up. The answer is
   the same either way, so the form does not say who is already on the list.
4. A sign-up is deleted one year after it was made, by the same nightly job as the build emails (docs/OLD_DATA.md), and at once
   when someone unsubscribes. The waitlist page, the privacy page and the SQL all say so, and a test holds them together. So
   **email people within a year of them joining**.
5. If a sign-up cannot be saved, the visitor is told. It is never shown as saved when it was not.

Limits: 40 sign-ups an hour per connection (phones on one network share a connection) and 5 a day per email address.

## The list
`/stats` shows how many, where they came from and what they drive. "Download waitlist (CSV)" has everyone who has not
unsubscribed, with an unsubscribe link for each person. **Put that link in every email you send them.**

## The email they get
Each person gets one email saying they are on the list, with a link to try a mod on a photo and an unsubscribe link (`welcomeEmail` in
`lib/site/waitlist.mjs`). Sending needs `RESEND_API_KEY` and `NOTIFY_FROM` (docs/BUILD_EMAILS.md).
- It stops at 80 a day (`WAITLIST_EMAILS_PER_DAY`), because Resend's free plan sends 100 a day for everything and drops the rest. On a paid plan, raise it.
- A sign-up is saved first, so a failed email never loses one. `emailed_at` stays empty, and joining again sends the email. Nothing sends the missed ones on its own.
- Visits from its link show on `/stats` as `welcome-email`.

Tests: `test/waitlist.test.mjs`.
