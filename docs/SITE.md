# Site map: pages and routes

The Node server is `server.mjs`. On Vercel, files in `public/` are served directly (with `cleanUrls`, so `/privacy` serves
`public/privacy.html`). Everything else goes to the server function. Pages marked *other session* belong to the studio
and finder sessions; this session did not change them.

## Pages

| Path | File | What it is | Owner |
| --- | --- | --- | --- |
| `/` | `index.html` | Landing page: what ModDIY is, what works today, what is demo only, what is coming. Shows a notice after `?deleted=1`. | site |
| `/demo`, `/build` | `finder.html` (+ `app.js`, `views.js`, `styles.css`) | Parts finder and fitting guide. `/build?car=…&mod=…` starts a search. Was `index.html`. | site shell, finder logic other session |
| `/studio` | `studio.html`, `car.js` | 3D build studio. `?showcase=1` plays the demo reel. | other session |
| `/scan` | `scan.html` | Photo upload; today shows a sample Golf. Needs login when accounts are on. | other session |
| `/garage` | `garage.html` | AI concept images of mods on a photo. | other session |
| `/login` | `login.html` (+ `auth-forms.js`) | Log in, create account, forgot password, set new password (`?mode=reset`, `?mode=signup`, `?next=/path`). | site |
| `/profile` | `profile.html` | Name, email, scans, password reset email, delete account. Needs login. | site |
| `/loi` | `loi.html` | Letter of intent with a live letter preview. `?ref=instagram` records where it came from. | site |
| `/repairs` | `repairs.html` (+ `repairs.js`, `repairs-view.js`) | Repairs: pick a job, see roughly where the part is on a 3D stand-in, difficulty, tools, time, MOT, DIY parts vs typical garage price (sourced), and a garage price request. See docs/REPAIRS.md. | site |
| `/ideas`, `/ideas/<car>-under-<budget>` | `ideas/*.html` (made by `scripts/build-ideas.mjs` from `lib/ideas.mjs`) | Mod ideas by car and budget for search traffic: sourced starting prices, MOT/insurance lines, links into the finder. See docs/IDEAS.md. | site |
| `/request-car` | `request-car.html` | Ask for a car to be added; public top-10 list. | site |
| `/waitlist` | `waitlist.html` | Where the promo videos send people: email and car. `?ref=tiktok` records where they came from. See docs/WAITLIST.md. | site |
| `/launch` | none | The launch video came down on 29 December 2026. Goes to `/`. | site |
| `/privacy`, `/terms` | `privacy.html`, `terms.html` | Plain-English privacy notice (with a deletion request form) and terms. Lawyer-check notes are marked. | site |
| `/stats` | `stats.html` | Owner-only traction numbers and the letters CSV download. | site |
| any unknown page | `404.html` | Served with status 404 to browsers (JSON stays for API calls). | site |
| server fault | `error.html` | Served with status 500 to browsers. | site |
| `/robots.txt`, `/sitemap.xml` | same names | Search engine files. Update `sitemap.xml` when a public page is added. | site |

Shared files for site pages: `site.css` (look, focus rings, reduced motion, footer, banner) and `site.js`.

### Adding the footer, banner and visit counts to another page
Add `<script src="/site.js" defer></script>` to the page's `<head>`. It adds the footer with the legal links if the
page has none, shows the owner's status banner, and counts one visit. To count an action, call
`window.modTrack?.('build_started')` (or `build_saved`, `scan_started`, `scan_finished`). The studio and scan pages
should do this for builds and scans; they belong to other sessions, so this is not wired up yet.

## API routes

### Site (`lib/site/routes.mjs`)
| Route | Who | What |
| --- | --- | --- |
| `GET /api/site-status` | anyone | `{ banner: { message, level } \| null }` from `SITE_BANNER` and `SITE_BANNER_LEVEL` (`info`, `warn`, `bad`). |
| `POST /api/events` | anyone | `{ name, path, ref }`. Counts one event; returns 204. No cookies, no IP stored. Skipped by `site.js` under Do Not Track or Global Privacy Control. The photo page's steps are `build_started` with a path of their own (`/garage/photo`, `/garage/picture`, `/plan/opened`: `STEPS` in `lib/site/routes.mjs`), because the database takes a fixed list of names. /stats shows them for each `?ref=` link, one person counted once a day, and leaves them out of builds started. |
| `POST /api/loi` | anyone | Validates and saves a letter of intent. Honeypot field `website` and a minimum fill time (`elapsed` ms). Rate-limited. 422 returns `{ fields }`. |
| `GET /api/loi/export.csv` | owner | All letters as CSV (UTF-8 with BOM, spreadsheet formulas neutralised). |
| `GET /api/loi/stats` | owner | Letters counted by role (`customer_type`), by `ref` source and by intent. |
| `POST /api/car-requests` | anyone | `{ make, model, year, email }`. One per email per car. |
| `GET /api/car-requests/top` | anyone | Top 10 cars with counts. Never emails. |
| `POST /api/waitlist` | anyone | `{ email, car, source }`. One per email. See docs/WAITLIST.md. |
| `GET /api/waitlist`, `GET /api/waitlist/export.csv` | owner | How many joined, by source and by car; the list as CSV with unsubscribe links. |
| `POST /api/data-requests` | anyone | `{ email, kind: delete\|export\|other, details }` for people without an account. |
| `POST /api/account/delete` | signed-in user | `{ confirm: "DELETE" }`. Deletes scans, the user's letters and car requests (by user id and email), then the login. |
| `GET /api/stats?days=30` | owner | Event totals and daily counts, plus scans, letters and car requests counted from the tables. |

"Owner" means a logged-in Supabase user whose confirmed email is in `OWNER_EMAILS`. These routes also need
`SUPABASE_SERVICE_ROLE_KEY`.

### Accounts and studio (server.mjs)
| Route | What |
| --- | --- |
| `GET /api/config` | Public Supabase URL and anon key for the browser. |
| `GET/POST /api/scan` | Photo scan through fal.ai (paid). POST needs login when accounts are on; counts `scan_started`. |
| `POST /api/preview` | AI concept render (paid). |

### Finder (server.mjs, `lib/`)
`GET /api/example`, `GET /api/build`, `GET /api/guide`, `GET /api/products/:id`, `GET /api/products/:id/photo`,
`GET /api/booklets/:product/:guide`, `POST /api/search`, `POST /api/costs`, `POST /api/fitment`, `POST /api/guide`,
`POST /api/help`. See README.md.

## Environment variables used by the site
| Variable | Needed for |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Accounts, letters, car requests (public values). |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secret.** Owner stats and export, account deletion, event counts, Supabase-backed rate limits. |
| `OWNER_EMAILS` | Comma-separated emails allowed to open `/stats`. |
| `RATE_LIMIT_SALT` | Optional. Random string mixed into IP hashes. |
| `SITE_BANNER`, `SITE_BANNER_LEVEL` | Optional status banner on every page that loads `site.js`. |

## Database
Run all of `supabase/schema.sql` (the "Site tables" block at the end is new). Tables: `scans`, `letters_of_intent`,
`car_requests`, `data_requests`, `site_events`, `rate_limits`. See `docs/RATE_LIMITS.md` for the rate-limit helper.

## Tests
`npm test` runs everything. Site tests use a fake Supabase (`test/supabase-mock.mjs`): `test/site.test.mjs` for the
routes and `test/auth.test.mjs` for sign-up, login, reset and profile.
