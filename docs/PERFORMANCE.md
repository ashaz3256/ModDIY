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

Biggest remaining cost: about 90 KB of web fonts from Google on every page (mostly Inter). Self-hosting the fonts would
remove the third-party request and the privacy disclosure. Inter, Barlow Condensed and JetBrains Mono use the SIL
Open Font License, which is not on the list of licences the team may use without asking. **Needs the owner** (see STATUS.md).

To repeat the measurement, start the server and run a DevTools-protocol script like the one described above. The
script lived in the session scratchpad and is not part of the repo.
