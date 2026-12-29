# Page weight and load time (backlog 13)

Measured on this PC with headless Chrome over the DevTools protocol, cache off, throttled to a mid-range phone on 4G
(9 Mbit/s down, 60 ms latency), against the local Node server. "Before" is the page as it was at commit `fcd99d5`,
served from the same server. Each page was loaded once, so treat differences under about 50 ms as noise.

| Page | Before: requests / own KB / third-party KB / load ms | After: requests / own KB / third-party KB / load ms |
| --- | --- | --- |
| `/` | 18 / 346 / 70 / 623 (was the parts finder) | 9 / 17 / 93 / 400 (landing page) |
| `/demo` (finder) | same page as `/` before | 21 / 350 / 69 / 651 |
| `/login` | 8 / 19 / 91 / 322 | 12 / 31 / 91 / 367 |
| `/loi` | 7 / 20 / 91 / 355 | 11 / 29 / 91 / 365 |
| `/profile` | 7 / 14 / 91 / 353 | 12 / 29 / 91 / 381 |
| `/launch` | 12 / 48 / 91 / 546 | 16 / 56 / 91 / 561 |
| `/privacy`, `/terms`, `/request-car`, `/stats` | new | 9–10 / 16–22 / 91 / 370–380 |

What changed:
- `/` is now about 20 times lighter for a first visit (17 KB instead of 346 KB of our own files), because the finder's
  photos and scripts load only on `/demo`.
- The site pages now share `site.css` and `site.js` (about 10 KB together, cached after the first page). On a single
  uncached page that adds 3 to 5 requests and about 10 KB, so each page alone is slightly heavier than before. From the
  second page on, those files come from the cache. Load times stayed within noise.
- Google Fonts now asks only for the Barlow weight the pages use (800). Browsers already downloaded only the font
  files a page needs, so this trims the CSS request, not the downloads.
- `/profile`, `/login` and `/stats` also load the Supabase library from jsDelivr when accounts are switched on. It
  is not in these numbers, because the measurement ran without Supabase keys.

The biggest remaining cost then was about 90 KB of web fonts from Google on every page. Barlow has been served by us since 29 December 2026 (below).

To repeat the measurement, start the server and run a DevTools-protocol script like the one described above. The
script lived in the session scratchpad and is not part of the repo.

# Phones on slow 4G (29 December 2026)

Lighthouse 13.9.1, phone, its standard slow 4G (150 ms, 1.6 Mbit/s, processor 4 times slower). The middle of five runs. Before is the live site
(`9765e93`), after is the Vercel preview of `c168cd5`. Main content is Largest Contentful Paint: aim for under 2.5 s. Jump is Cumulative Layout
Shift: under 0.1 is good.

| Page | Main content, before | after | Jump, before | after | Size, before | after | Score, before | after |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | 2.14 s | 1.70 s | 0.146 | 0.000 | 239 KB | 141 KB | 93 | 99 |
| `/garage` | 1.54 s | 1.71 s | 0.001 | 0.000 | 121 KB | 124 KB | 100 | 99 |
| `/waitlist` | 1.97 s | 1.62 s | 0.086 | 0.000 | 202 KB | 101 KB | 97 | 99 |

- The slowest single run was 2.42 s before and 2.13 s after. An earlier three-run check had one home page run at 2.56 s.
- `/garage` has no photo to shrink. Its main content is text, which waits for the styles. It gained the Share panel, and the two copies are on different
  addresses, so most of the difference is likely noise.
- What changed: the first photo came in phone sizes (`srcset`, WebP), the menu stays out of sight until `site.js` has folded it, and until Barlow
  arrives text is set in the phone's own font scaled to the same size (`light.css`). `test/phone-speed.test.mjs` holds the last two.
- What was left: every page waited for a style sheet from Google Fonts. Done later the same day, below.
- The home page and waitlist numbers are with their photo. Both photos came off later the same day, so there is now less to load.

# Barlow served by us (29 December 2026, later)

Same tool and settings, both on Vercel previews, the middle of five runs. Before is `aef49a1` (the site as it was live, without the two car photos),
after is `6346b93`.

| Page | Main content, before | after | Jump, before and after | Size, before | after | Score, before | after |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | 1.56 s | 0.96 s | 0.000 | 91 KB | 92 KB | 99 | 100 |
| `/garage` | 1.76 s | 1.10 s | 0.000 | 124 KB | 125 KB | 99 | 100 |
| `/waitlist` | 1.62 s | 0.99 s | 0.000 | 76 KB | 76 KB | 99 | 100 |

- The slowest single run was 1.83 s before and 1.20 s after.
- What changed: the page no longer waits for a style sheet from Google. The rules are in `light.css` and the files in `public/assets/fonts/barlow-v13-*`.
- The files are the ones Google sends to phones (15 KB a weight). The ones it sends to computers are 22 KB, because they carry sharpening for Windows
  screens. With those the pages were about 30 KB heavier.
- Browsers keep the files for a year (`vercel.json`), so a new version of the font needs a new file name.
