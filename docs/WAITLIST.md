# The waitlist (`/waitlist`)

Where the promo videos send people ("Join the waitlist"). It asks for an email and, if they like, their car. The waitlist is
for seeing mods on their own car in 3D. Mods on a photo already work at `/garage`, so the page offers that once they have joined.

## Links to put on videos
`https://moddiy.co.uk/waitlist?ref=tiktok` (or `insta`, `youtube`, `m4-promo`, any short name). The name shows on `/stats`, so
you can see which video worked. TikTok and Instagram are also recognised without it.

## How it works
1. `public/waitlist.html` posts `{ email, car, source }` to `POST /api/waitlist` (`lib/site/waitlist.mjs`).
2. Sign-ups are saved in `public.build_emails` with a `source` of `waitlist` or `waitlist.<ref>`. **No SQL to run.** That table
   already had consent, an unsubscribe token and deletion with the account. `lib/site/build-emails.mjs` leaves these rows out of
   its list, its CSV and "Send waiting build emails".
3. One row per email. Joining again adds the car if it was missing, and puts back someone who had unsubscribed. The answer is
   the same either way, so the form does not say who is already on the list.
4. If a sign-up cannot be saved, the visitor is told. It is never shown as saved when it was not.

Limits: 40 sign-ups an hour per connection (phones on one network share a connection) and 5 a day per email address.

## The list
`/stats` shows how many, where they came from and what they drive. "Download waitlist (CSV)" has everyone who has not
unsubscribed, with an unsubscribe link for each person. **Put that link in every email you send them.**

The site does not email people when they join. Sending needs `RESEND_API_KEY` and `NOTIFY_FROM` (docs/BUILD_EMAILS.md).

Tests: `test/waitlist.test.mjs`.
