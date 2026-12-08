# Status (branch: site-polish)

## Done
- Step 0: setup files committed.
- Step 1: audit of every page at phone and desktop sizes: `docs/SITE_AUDIT.md` (screenshots kept outside git).
- Step 2: honest landing page at `/` (works today / demo only / coming). The finder moved from `index.html` to `finder.html` and is still at `/demo` and `/build`.
- Step 3: `/privacy` and `/terms` in plain English, with "check before launch" notes and a deletion request form.
- Step 4: disclaimers in the fitting guide (every step), the finder, the landing page, the footer and the launch video page.
- Step 5: login, sign-up, reset (now with a repeat-password check and expired-link message) and profile (name, reset email, delete account). Logic in `public/auth-forms.js`, tested in `test/auth.test.mjs` against a mocked Supabase client.
- Step 6: letters of intent go through `/api/loi` (validation, honeypot, minimum fill time, IP and email rate limits, plus a database trigger). Owner-only CSV export and counts by role and `ref` source at `/stats`.
- Step 7: `/request-car` (make, model, year, email), stored in `car_requests`, with a public top-10 list.
- Step 8: accessibility: skip links, landmarks, labels, visible focus rings, 44px controls, reduced motion, better contrast on the letter. Automated check: no missing labels or names, one h1 per page, focus visible while tabbing.
- Step 9: Supabase-backed rate limits behind `lib/site/ratelimit.mjs`, documented in `docs/RATE_LIMITS.md`.
- Backlog 10: titles, descriptions, canonical and social preview tags, `robots.txt`, `sitemap.xml`.
- Backlog 11: privacy-friendly event counts (`/api/events`, `site.js` `modTrack()`), owner stats page `/stats`.
- Backlog 12: HTML 404 and 500 pages; status banner from `SITE_BANNER` / `SITE_BANNER_LEVEL`.
- Backlog 13: before/after page weight and load times in `docs/PERFORMANCE.md`.
- Backlog 14: `docs/SITE.md` lists every page, route and setting.
- Tests: `test/site.test.mjs` and `test/auth.test.mjs` (18 new tests) with a fake Supabase in `test/supabase-mock.mjs`.

## In progress
- Nothing.

## Next (ideas, not started)
- Studio and scan pages: call `window.modTrack('build_started' | 'build_saved' | 'scan_finished')` and load `/site.js` (other sessions own those files; see docs/SITE.md).
- An email when a requested car is added (needs an email provider, which costs money).

## Needs the owner
- **Run the "Site tables" block in `supabase/schema.sql`** in the Supabase SQL Editor.
- **Set in Vercel:** `SUPABASE_SERVICE_ROLE_KEY` (secret), `OWNER_EMAILS` (your login email), optionally `RATE_LIMIT_SALT` (any random string). Without the service key, letters and car requests still save with the public key, but rate limits fall back to memory, and owner stats, CSV export, account deletion and event counts are off.
- Once the service key is set, optionally close the direct public insert on letters: `revoke insert on public.letters_of_intent from anon, authenticated;` (the site then only accepts letters through `/api/loi`).
- **Privacy notice:** fill in the responsible person's name and a contact email (marked in `/privacy`), confirm retention periods, and get a lawyer to check both the privacy notice and the terms before promoting beyond the hackathon.
- **Fonts:** about 90 KB per page comes from Google Fonts. Self-hosting would remove a third-party request, but the fonts use the SIL Open Font License, which is not on the pre-approved licence list. Decide whether that is OK.
- Check that the provider list in `/privacy` matches what is switched on in production (Anthropic or Groq, Tavily, fal.ai, Google or the Vercel AI Gateway).

## Decisions made without the owner
- Python Playwright is not installed and I may not install global software, so the audit and checks drove the installed Chrome over the DevTools protocol instead of `test/*.py`.
- `/` now shows a landing page instead of redirecting to `/login`. Easy to undo: point `/` back at `finder.html` in `server.mjs` and swap the files. Reason: the task asks for an honest landing page, and the login redirect hid the product from new visitors.
- Letters now go through the server instead of straight from the browser to Supabase, so spam checks and rate limits can't be skipped. If the service key is missing, the server uses the public key, so letters still save.
- Owner = a logged-in user whose confirmed email is in `OWNER_EMAILS` (no new roles table). Simple to change later.
- Event counts store a daily, salted, one-way visitor hash (no IP, no cookies), and `site.js` sends nothing under Do Not Track or GPC.
- Account deletion also deletes letters of intent and car requests that match the account's email.
- The login tab switch now uses pressed buttons instead of ARIA tabs (simpler for screen readers; there are no tab panels).

## Known problems not caused by this session
- `npm test`: 1 test fails before any change: build.test.mjs "missing and mismatched manuals allow an exact link or original PDF with real page numbers" (422 !== 200). Probably needs Poppler (`pdftotext`), which is not available on this Windows machine. Left alone.
