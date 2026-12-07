# Site session (branch: site-polish)

Goal: everything around the studio that a real user or a judge touches: accounts, legal pages, landing page,
letters of intent, and mobile quality.

Read first: CLAUDE.md, README.md, server.mjs, public/index.html, public/login.html, public/profile.html,
public/loi.html, public/launch.html, public/auth.js, public/styles.css, supabase/schema.sql, test/.

Do not edit public/studio.html, public/car.js, public/scan.html, public/garage.html, lib/studio/ or the finder files
in lib/: other sessions own those.

0. Commit the setup files already in this folder (CLAUDE.md, docs/, .claude/settings.json).
1. Audit: open every page at phone and desktop widths with the existing test/*.py approach and list what is broken,
   ugly or confusing in docs/SITE_AUDIT.md, with screenshots saved outside git.
2. Honest landing page: say clearly that ModDIY is an early demo, what works today and what is coming. No invented
   numbers, testimonials or partner logos.
3. Privacy policy and terms pages in plain English covering accounts, uploaded car photos (number plates, faces),
   letters of intent and cookies, plus a clear way to request deletion. Mark anything a lawyer should check.
4. Disclaimers where they matter: fitting guides are guidance, check the kit's own instructions; tell your insurer
   about modifications; AI images are concept images.
5. Accounts: sign up, log in, password reset and profile all work, give clear errors, and are covered by tests against
   a mocked Supabase.
6. Letters of intent: an owner-only export to CSV, a count by role and by `ref` source, and protection against spam
   submissions.
7. "Request my car" page: car make, model, year and email, saved to Supabase, with a public count of the most
   requested cars.
8. Accessibility: keyboard use, focus states, labels, contrast and reduced motion on every page you own.
9. Rate limits that live in Supabase instead of memory, behind one small helper other sessions can reuse. Document it.

## Backlog
10. SEO basics: titles, descriptions, social preview image tags, sitemap, robots.txt.
11. Analytics events (privacy-friendly, no third-party trackers) for the traction numbers: visits, builds started,
    builds saved, scans started, scans finished, letters signed. A simple owner-only stats page.
12. Error pages (404, 500) and a status banner the owner can switch on from an env variable.
13. Performance: page weight and load time for each page you own, before and after.
14. docs/SITE.md describing every page and route.
