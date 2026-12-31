# Status

Each session kept its own status file. They are in `docs/status/`:

- [engine](status/engine.md)
- [scan](status/scan.md)
- [finder](status/finder.md)
- [site](status/site.md)
- [car models](status/car-models.md) (`feature/own-car-models`)

This `integration` branch merges all four session branches. See `docs/INTEGRATION.md`.

## Car profiles (`feature/car-profiles`, 2026-12-31)
- Done, waiting for the owner to merge: a social-style page for each car, on top of the build diaries. Cover photo, details, posts, likes, followers,
  a public list at `/car-profiles` and a button that opens the warm-up timer for that car. See docs/CAR_PROFILES.md.
- Needs the owner: run `supabase/migrations/2026-12-31-car-profiles.sql`. Without it, followers, likes, details and the list stay hidden.
- Decisions made without the owner: diaries became the profiles, so there is one place per car. A car is listed only if its owner asks and the site
  owner has looked at it. No comments or messages yet, because they need moderating.

## Warm-up timer (`feature/warm-up-timer`, 2026-12-31)
- Done, waiting for the owner to merge: `/warm-up`. Enter your car, sit in it, press start; it says when to set off and when the engine should be warm.
  No SQL and no new keys. See docs/WARM_UP.md.
- Done: made for each car. The maker's own handbook advice (16 makers, with links) sets the sitting time, and the plate's engine size says if it has a turbo.
- Decisions made without the owner: it is in the footer, not the menu (the menu is full at six). The weather is a tap, not the phone's location.
- Not checked: the voice and the screen staying on, on a real iPhone or Android phone.

## Barlow served by us (integration, 2026-12-29)
- Done, waiting for the owner to merge: no page asks Google for a font any more. The owner said yes to the SIL Open Font License for Barlow on 29 December
  (THIRD_PARTY.md). Main content on slow 4G: home 1.56 s to 0.96 s, `/garage` 1.76 s to 1.10 s, `/waitlist` 1.62 s to 0.99 s (docs/PERFORMANCE.md).
  `test/phone-speed.test.mjs` fails if a page asks Google for a font again. The privacy and credits pages were changed to match.
- Decision made without the owner: we serve the smaller files Google sends to phones, because most visitors come from TikTok. Small text may look very
  slightly softer on Windows. To undo it, fetch the same address as a Windows browser and give the files a new name.

## The owner's car off the site, short links (integration, 2026-12-29)
- Live since 29 December (#68), checked at phone size on the live site after the merge: no picture of the owner's car is on the site. Gone: the photo on the home page, "Use our Golf" on `/garage`, "See a demo
  with our car" on `/scan`, the AI picture on `/waitlist` (and when that page is shared) and the AI picture at the end of the studio's demo reel.
  `test/phone-speed.test.mjs` fails if one comes back.
- The four photos moved to `test/fixtures/golf/`, because the scan tests need them. They are not on the site, but this repo and its history are public. The
  owner said on 29 December to keep them there for now. Without a photo of their own, visitors to `/garage` and `/scan` no longer have a sample to try.
- Live (#68): `moddiy.co.uk/tiktok`, `/insta` and `/youtube` open the waitlist and are counted under that name on `/stats`.
- Done: the four `2026-12-28-*.sql` files were run on the real database on 29 December, as the owner asked. Only signed-in people can add scans, builds and
  car requests themselves; the server saves the other forms. Nothing was past its date (every `too_old` was 0), so the nightly clear-out was switched on
  (03:23 UTC). To turn it off: `select cron.unschedule('delete-old-data');`
- Optional, for the owner: Vercel recommends two addresses for moddiy.co.uk and only `216.198.79.1` is set. The other is `64.29.17.1` (Cloudflare DNS, type A,
  name `@`, DNS only, added next to the first). It is a spare, not a fix: connections dropped during heavy testing on 29 December, most likely because Vercel
  was limiting the test traffic. Both addresses took every connection once the testing stopped. Test the live site gently.
- Done: the owner joined the waitlist on the live site on 29 December and says it works.

## Share, counting, phone speed, launch video (integration, 2026-12-29)
- Live: the waitlist (#66, 29 December). `moddiy.co.uk/waitlist` was checked at phone size after the merge.
- Live since 29 December (#67), checked at phone size on the live site after the merge:
  - **Share** on `/garage`, next to "Save picture": a 1080 x 1920 before and after made on the visitor's device. See docs/PHOTO_PREVIEW.md.
  - **What each link brings** on `/stats`: visits, photo added, picture made, plan opened, shared and joined the waitlist for each `?ref=`. No cookies.
  - **Phone speed**: main content on slow 4G went from 2.14 s to 1.70 s on the home page and 1.97 s to 1.62 s on the waitlist. `/garage` did not
    get faster (1.54 s, now 1.71 s, still well under 2.5 s). The home page and waitlist no longer jump while loading. Numbers in docs/PERFORMANCE.md.
  - **Launch video** taken off: page, file and poster. `/launch` goes to the home page. It is still in the git history
    (`git show 9a06e9e:public/assets/moddiy-launch.mp4`), which is public.
- Decisions made without the owner:
  - Waitlist emails are kept for up to a year, because the old-data job already clears that table after a year. The pages were changed to say so, not the job.
  - The new steps use an event name the database already takes, with a path of their own, so there is no SQL to run.
  - `/stats` counts a person once a day in each column, so a refresh does not look like interest.
  - Lowering is left off the shared picture, because the AI cannot show it. It stays in the link.
  - A car name with a plate, email or phone number in it is written as "My car" on the shared picture.
- Not checked: the real share menu on an iPhone or an Android phone. It was tried with a stand-in, and the download was tried for real.
- Needs the owner:
  - Try Share on your own phone.

## Waitlist for the promo videos (`feature/waitlist`, 2026-12-28)
- Why: the M4 promo ends on "Join the waitlist" and the site had nowhere to join.
- Done: `/waitlist` (email and car), a waitlist section and CSV on /stats, a link on the home page, the privacy notice, tests. No SQL to run and
  no new keys. See docs/WAITLIST.md.
- Decisions made without the owner: the waitlist is for seeing mods on your own car in 3D, because mods on a photo already work at /garage.
  It is not in the menu or footer (that edits every page).
- Done on 29 December: people are emailed once when they join, at most 80 a day (Resend's free plan allows 100 for everything). See docs/WAITLIST.md.
- Needs the owner: put `moddiy.co.uk/tiktok` in the TikTok bio once it is live. Until then, `moddiy.co.uk/waitlist?ref=tiktok`.

## Live since 2026-12-28 (#64)
- The mod picture, build plan, voting page, drag race, plate covering, phone pass and server changes are on moddiy.co.uk. Checked on the live
  site after the merge: all 404 pages in the sitemap load, a real number plate gives its report, and the photo page to build plan works on
  phone and desktop (with a stand-in picture, so nothing was paid for).
- Run on 29 December: the four `supabase/migrations/2026-12-28-*.sql` files.

## Number plates on photos (integration, 2026-12-28)
- Why: the owner asked for five public domain or CC0 photos from Wikimedia Commons to go through `/garage` as a visitor's would, with no
  plate readable, including on cars behind. People were blurred there but plates were not.
- Done: `public/plates.js` finds plates on the visitor's device and blanks them before a photo can be sent. "Cover a number plate" lets them
  cover one it missed. The picture prompt says a blank plate stays blank. Tests: `test/plates.test.mjs`.
- Checked with 20 real AI pictures of five cars (2026-12-28, 22 paid calls of the 25 allowed): wheels, wraps, roofs, front lips, calipers and
  side skirts come out well. The very first one came back unchanged and the page still called it ready: now the server notices, tries once
  more with the better model, and the page owns up if that did not help. The requests are worded more firmly.
- Lowering does not work in AI pictures, with either model. The page says so and does not spend a picture on it alone.
- The AI wrote made-up letters on a blanked plate in 2 of 4 Fiesta pictures. The page now checks those spots and blanks them again.
- Fixed: a photo or words chosen before the page's script had loaded were lost. They are picked up now.
- Not covered by itself: white on black plates, fewer than three characters, steep angles. The page asks people to look.
- `/hot` and `/diary` still ask people to cover the plate by hand and confirm it, because those photos are published.
- The test photos, the results and the plates in them are not in this repo and must not be added.

## Phone and desktop pass (integration, 2026-12-28)
- Why: the owner asked for every type of page to be checked at 375 px and on a desktop: layout, speed, dead links, confusing words, untrue claims, keyboard
  and screen readers.
- Checked by one reviewer per page type, then by two more who tried to prove each finding wrong. 190 findings: 189 were real, and
  one needs the owner (the first one below).
- Done: about 185 fixes across the site. Forms point at the box that is wrong and say when there is no signal. Messages appear where the person is looking.
  Everything can be worked from a keyboard. Words are plainer, and claims the site cannot back up are gone.
- Done: the quote checker reads "£85 each", two jobs on one line, and labour or VAT on a line of its own.
- Done: the privacy page now lists everything that is kept, and the owner is emailed when somebody asks for their data.
- Done: four guide drawings redrawn, and all guide and idea pages rebuilt.
- Done: in the 3D studio the car stays in view on a phone once a mod is on it, nothing hides behind the mod bar on a laptop, and picking a mod with the
  keyboard no longer loses your place. The studio says it is loading instead of showing a black screen.
- Next: a smaller Golf file for phones. The studio still takes long on a slow connection (3.8 MB for the car). Left because the owner put the 3D cars on hold.
Needs the owner:
- Has any fitting shop signed up yet? The studio form says "we only have a few partner shops so far", and /repairs says there are none. One of them is
  wrong. A test holds the studio wording, so it was left.
- The owner added `RESEND_API_KEY` and `NOTIFY_FROM` in Vercel on 29 December. Not checked: that a real email arrives. If none do, look at the domain in Resend.
- Ask a mechanic to read `public/mot-checks.js` and the guides.
- Visit counts have no end date. The privacy page says so. Decide how long to keep them.
Decisions made without the owner:
- The 8 MB people checker is only fetched once somebody chooses a photo or starts a scan. If it has not arrived, the page says the photo was not checked.
- On a phone the studio's number plate box is now behind "Views", so the car can be seen.
- Wheel shapes in the studio are still not saved in a build. The page now says so.
- "Try it on my car" on the community page is now "Open in 3D", because it opens the car it was built on.

## Tidying what the site accepts and keeps (integration, 2026-12-28)
- Why: the owner asked for a check of every route, upload, limit and database rule before showing the site to more people.
- Done: daily limits for everything that costs money (docs/RATE_LIMITS.md), and limits on how much one account can keep.
- Done: the forms are saved by the server only. Needs the SQL below; the site works the same before and after it.
- Done: a shared studio build with a picture now waits for the owner on `/hot`, like a real car does. One without a picture goes up at once.
- Done: the owner can take a public diary down, on the diary's own page. "Email me this build" is written from our own menu and link.
- Done: the login library is in the repo (`public/vendor/supabase/`), so it only changes when we change it.
Needs the owner:
- Run on 29 December: `supabase/migrations/2026-12-28-server-saves-forms.sql`.
- Look at `/hot` for studio builds that are waiting, as well as cars.
- Set a monthly spending limit with each paid service (Anthropic, Groq, Tavily, Vercel AI Gateway).
Decisions made without the owner:
- The list that keeps private cars off the site is now a list of the cars that may be shown. Anything else is refused, and the file names no other car.
- "Most requested cars" shows only makes and models we know, in our own spelling. The owner still sees what people typed.
- Limits are set well above normal use and can be changed in Vercel (`SEARCH_DAILY_MAX`, `FINDER_AI_DAILY_MAX`, `SCAN_SITE_DAILY_MAX`).
- Where the old Golf demo photo came from is not recorded, so replace it if it is ever used in public.

## Your build plan, and old data (integration, 2026-12-28)
- Why: the owner wants "See a mod on your car" to lead to something you can act on, and the privacy page promised deletions that nothing did.
- Done: `/plan`, "Your build plan". Every mod in fitting order, who should fit it, time, one tools list, MOT and insurance, sourced prices, guides, parts and
  a fitter form. The car and mods come across from `/garage`. Save, print or share it; the photo is never in it. See docs/BUILD_PLAN.md.
- Done: SQL that deletes quote requests and build emails after one year, and letters and car requests after two. It counts first. See docs/OLD_DATA.md.
- Tests can now run our SQL on a real Postgres inside Node (`test/pg.mjs`), for tests only.
Needs the owner:
- Run on 29 December: `supabase/migrations/2026-12-28-old-data-1-check.sql`, then `2026-12-28-old-data-2-daily.sql`.
Decisions made without the owner:
- A saved plan stays in that browser and not in the account. It needs no new table and no login, and accounts can be added later.
- The old-data job runs inside Supabase, not on Vercel, so a missing key or a paused site cannot stop it.
- Deleting is a second file, so nothing goes until the owner has seen the counts.

## The car library: 171 cars from the owner's list (integration, 2026-12-28)
- Why: the owner asked for every car in `data/moddiy-cars.csv` to be added through one repeatable command. 41 may be public. 130 are prototypes for our own
  computers only. See docs/CAR_LIBRARY.md.
- Done, step A: the pipeline, the review page, `/cars`, credits, the request link, the off switch and the lock that keeps private cars off the site.
- Done, step B: the first 12 cars, downloaded by hand, are prepared and on the review page: 11 ready, and the VW Golf Mk2 "view only". The Audi A3 2021 is the
  example car. Nothing is approved yet, so nothing shows on the live site.
- Owner's decisions (2026-12-28): one car whose maker says it was reworked from someone else's model is now local only. The BMW M5 is off the site.
- Fixed in the pipeline, for every car: wheels stored turned or leaning are put straight, grilles and wipers are no longer taken for badges, flat sheets on the
  ground are taken off, and plate shapes are told apart from trim.
- Next: C (29 cars), D (129 prototypes), once Sketchfab answers. Automatic downloads stay off until then.
Needs the owner:
- Approve or reject the 12 cars (`npm run cars:review`). Reject the Golf Mk2: it is a scan of a real parked car with its real number plate.
- Close pull request 58: it still holds a car that is now local only.
- Ask Sketchfab whether we may download the cars once and show them to everybody (the message is written). Nothing is downloaded until they agree.
- Storage for the files: Cloudflare R2 is recommended, free at our size. Not set up.
- Run on 29 December: `supabase/migrations/2026-12-28-car-flags.sql`, which `/cars` needs.
Decisions made without the owner:
- The list and the `.cars` folder are kept out of git, because this repo is public and they name the prototypes.
- Any 3D file that is not in `data/our-models.json` stops a build, so a private car cannot slip in under another name.
- `/cars` is not in the menu or the sitemap until the live site has cars to show.
- A saved studio build of the M5 now says that the car is no longer available, rather than opening another car.
- The Honda e keeps more detail than the size aims allow (18 MB and 6 MB), because at the target it lost its shape.

## See a mod on your car, voting and a drag race (integration, 2026-12-28)
- Why: the owner wants asking about a mod and seeing it on a photo to be the main thing, plus a community: "how hot is your car",
  competitions people vote in, and a mini drag race.
- Done: `/garage` is now "See a mod on your car". Ask in plain words, add a photo, get an AI picture, change it on the same photo. The home page
  leads with it. See docs/PHOTO_PREVIEW.md.
- Done: AI pictures now have a daily limit (3 without an account, 15 with one, 60 for the whole site). Before this there was none.
- Done: `/hot`, "How hot is your car?", with a new competition each month, and `/race`, a drag race with a "dare a friend" link. See docs/HOT.md.
  Both use the database as it is.
- Left alone: the 3D models. The owner said they are bad and to leave them for now, so the photo page does not lead to 3D.
Needs the owner:
- OK and a limit for a few real AI pictures. Everything so far was tested with a stand-in, so how good the pictures look is not known.
- First entries for `/hot`: real cars, from friends. It is empty at launch and we do not add made-up ones.
- Check entries: log in with an account listed in `OWNER_EMAILS` (Vercel) and open `/hot`. Entries wait until that is done.
Decisions made without the owner:
- Real photos are allowed on `/hot` (before, only 3D pictures could be shared), because it is about people's own cars. The plate is covered before
  sending and nothing shows until the owner has looked at it.
- Votes need a free account to count, so it is one each. No prize, and no leaderboard for race times, because a browser can fake them.
- "Mod check" gave up its place in the menu to "Hot cars". It is still in the footer and on the home page.

## Ready to show investors (integration, 2026-12-27)
- Why: the owner wants the site good enough to show VCs.
- Done: the MOT check has its own page (`/mot`) and the home page leads with the number plate. 270 car pages, 36 make pages and a ranking come
  from the same data. See docs/MOT_PAGES.md.
- Done: every page except the 3D studio, scan and photo garage now has the same light look, menu, footer and share picture. Notes to
  ourselves ("check before launch", "owner to confirm") and hackathon wording are off the public pages; a test keeps them off.
- Done: one failed MOT in three had nothing wrong that the driver could not have checked at home (`all.only` in the data). It is on the home page
  and /how-it-works, with a test that ties the words to the data.
- Fixed: /stats called checks of a mod "MOT checks opened". It now counts number plates, MOT reports and garage quotes separately, by page.
  Visitors are counted afresh each day, so it cannot show how many came back.
- Changed: the parts finder no longer says it "checks the part fits"; it shows what each shop says about fit.
- `node test/e2e.mjs --size=phone|desktop --part=pages|3d|build` runs a quarter of the browser test, so the parts can run side by side.
- Fixed (2026-12-28): Vercel refused every build since c9c7d93, because `includeFiles` in vercel.json had grown past its 256 characters. The live
  site was never affected. It is shorter now and `test/deploy.test.mjs` checks the limit. After a push, check that the Vercel build passed too.
- Fixed (2026-12-28): that shorter setting then took the live home page, car pages and plate lookup down for about a minute when #61 was merged, until
  the old version was put back. Vercel compiles server.mjs and all it imports, and renames some files; `lib/**` in `includeFiles` copied the raw code
  back over the top. The older setting had no outer braces, so it had matched nothing. Now it lists only files read by path, and a test fails if it
  lists code. **A passing build does not prove the site runs: open the branch preview's home page before merging to `main`.**
- Live since 2026-12-28 (PR #61, then #62 with the fix). Checked on moddiy.co.uk: all 401 pages in the sitemap load, and a real number plate gives a full
  report with the model worked out, at phone and desktop sizes. The per-tool counts now show on /stats.
- Checked (2026-12-28): the whole browser test passes on phone and desktop. The slowest step by far is adding a mod in the 3D studio (about
  5 minutes on desktop), because the test draws the 3D without a graphics card.
- Checked: all 23 database tables the site needs exist on the live project (issue #3 can be closed once the owner agrees).
- Done (2026-12-28): hello@moddiy.co.uk works (Cloudflare Email Routing, receive only; a test email was forwarded). The privacy page names who is
  responsible for data, at the owner's request, and gives this address. Live since #63.
- Decisions made without the owner: number plate first on the home page, quote box second; the menu is five links (MOT check, Check a quote, Repairs, Mod
  check, Account), with Find parts and 3D Studio in the footer; letters of intent signed from now on say they may be shown to investors (it
  said the A:ME judges before).
- Needs the owner:
  - A lawyer to read the privacy notice and terms, and to confirm how long quote requests (one year), letters and car requests (two years)
    are kept. Nothing deletes old rows automatically yet.
  - Someone who works on cars to read the ten-minute checks in `public/mot-checks.js`.
  - A decision on real MOT history for each car, the biggest thing rivals have and we don't. DVSA's own service is still closed to new
    sign-ups (checked 2026-12-28), but UK Vehicle Data sells it prepaid: £50 plus VAT for 833 cars, credits last 12 months. It includes the
    model, past fails, advisories and mileage. Ask them first whether a free public checker is allowed: their terms ban reselling lookups
    without permission, adverts that use plate data, and keeping a result past midnight. Our code would also need a daily spending cap.
  - The parts search is out of Tavily credits (last seen 26 December). Results fall back to saved listings, Claude search or shop links.
  - Vercel's Hobby plan is for non-commercial sites. Move to a paid plan before earning money.
  - The GitHub repo is public, still described as a hackathon project, has no licence file, and its open issues can be read by anyone.
  - 3 of the 4 Sketchfab car models may have come from games or a car maker's own tool (issue #10). Replace them before charging or advertising.

## Is your garage quote fair? (integration, 2026-12-27)
- Why: the owner wants real users from one genuinely useful free tool, ahead of the 3D work. This is it. See docs/QUOTE_CHECK.md.
- Done: `/quote-check` (paste a quote or MOT result, see meaning, urgency, usual price with source, questions to ask), MOT expiry by
  number plate, what each model usually fails on (10.4 million real tests), calendar reminder. Linked from the home page and /repairs.
- Done: first page in the lighter look (`public/light.css`). Every other page still has the dark look.
- Changed: front and rear brake prices on /repairs now use RAC's 2026 figures (pads £100-300, discs and pads £200-500 per axle).
  The older ClickMechanic figures were lower, and the two pages would have disagreed.
- Decisions made without the owner: not in the main menu yet (that edits about 90 pages and would clash with `feature/simplify`);
  a calendar file plus GOV.UK's own reminders instead of our own emails; four months of MOT data instead of twelve.
- Done (2026-12-27, the owner liked the look and asked for less on the home page): the home page is now the quote box and four links,
  in the lighter look. What was cut (the lists of what works, what is a demo and what is planned) is still in git history. The quote typed
  there is handed to /quote-check in sessionStorage, never in the address, so it is not sent to the server.
- `feature/simplify` also has a new home page, built around photos of mods. The two will conflict on `public/index.html`: keep this one
  unless the owner decides otherwise. Its shorter menu does not have the quote check in it.
- Done (2026-12-27, the owner said go): the main menu is six links on all 98 pages that have it (Check a quote, Repairs, Mod check, Find parts, 3D Studio,
  Account). Guides, ideas, community, build diary, fitters and scan are linked from the home page footer.
- Done: /repairs and /mod-check are in the lighter look with less text. Mod groups on /mod-check start shut, so the page is far shorter on a
  phone. The 3D car on /repairs stays on a dark panel, because the lit part is hard to see on white.
- `feature/simplify` has a different menu. After merging it, keep `lib/site/nav.mjs` from here and run `node scripts/sync-nav.mjs`.
- Next: the remaining pages (guides, ideas, community, fitters, account, legal), then the finder and the studio.
- Needs the owner: about 10 real quotes or MOT sheets (names and plates covered) to test it on.
- Live since 2026-12-27 (PR #60), checked on moddiy.co.uk with a real plate lookup: mileage on "What does your car usually fail on?", and a number plate now shows figures
  straight away for that make and age, before a model is picked (docs/QUOTE_CHECK.md, MOT figures). Each reason has a "More info" button: what it is, how to check
  it before the test, the usual price and the official rule.
- Live since 2026-12-27 (PR #59). Checked on moddiy.co.uk: the pages work, and the number plate box returns real DVLA data with an MOT date.
- Owner's decision (2026-12-27): keep the name ModDIY for now, knowing that MODDIY (moddiy.com) is an established PC cable shop.
- Done (2026-12-27): the owner bought moddiy.co.uk (Cloudflare). DNS points at Vercel ("DNS only", not proxied), www forwards to the main address, and
  the certificate works. Every page, email link and share picture now uses it. moddiy.vercel.app keeps working, and old shared links still open.
- Done: Supabase accepts moddiy.co.uk for sign-in links, and it is the Site URL.

## Parts finder when live search runs out (integration, 2026-12-15)
- Cause: on 2026-12-15 the parts finder on production said the search service had "reached its rate or usage limit" for every shop.
  Tavily's free plan gives 1,000 credits a month. One finder search makes up to 3 advanced searches (2 credits each) for each of
  3 shops, plus page reads: about 15-20 credits. That is roughly 50-60 searches a month, and a whole build runs one search per mod.
- Done: finder results with listings are saved in the shared cache (`search-v1` in finder_cache, 7 days). The server reuses them
  for 6 hours (`savedFreshMs`), so repeat searches on other server instances cost nothing. When live search fails for every shop,
  the last saved listings (up to 7 days old) are shown with "listings we found on <date>". After a 432/433 (out of credits) no more
  search calls are made for 30 minutes (60 s after a 429).
- Done: visitors never see the name of the search or AI service. `publicMessage()` / `SEARCH_MESSAGES` in lib/providers.mjs turn
  provider failures into plain words; the full message is still logged ("provider failure", "search provider paused").
- Done (arij asked to use their API credits): when Tavily is out of credits, missing or refused, searches go through
  Claude's web search tool on ANTHROPIC_API_KEY (`claudeSearch` in lib/providers.mjs; basic `web_search_20250305`, one search
  per call, shop domains kept, UK location). Cost: $10 per 1,000 searches plus the result tokens; one finder search makes up to
  9 searches. Capped at SEARCH_FALLBACK_PER_DAY (default 200) per server instance; SEARCH_FALLBACK=off turns it off;
  ANTHROPIC_SEARCH_MODEL picks the model (default ANTHROPIC_MODEL; claude-haiku-5-5 is far cheaper for this).
- Optional for the owner: a paid Tavily plan (Project, $30/month, 4,000 credits) or pay-as-you-go ($0.008/credit after the free credits).
  The key stays the same. Nothing in the code needs changing.

## Phone UI pass (`feature/phone-ui-pass`, 2026-12-15)
- Done: site pages fold the main menu behind a Menu button at 720px and below (public/site.js adds it; with no script the menu wraps as before).
  Every tap target checked at 375px is 44px or more (header, footer, finder menu, scan, garage chips, login, ideas links, fitter tick boxes).
  Smallest text raised (9-10.5px labels to 11.5px, 11px mono labels to 12px). Finder menu is one swipeable row.
- Studio on phones (600px and below): camera and extra buttons fold behind "Views"; once a mod is picked the build sheet shows price and
  "Find all parts" with the other six buttons behind "Share, render and more"; the empty "Pick a mod" box is hidden; header no longer wraps.
- Checked: no sideways scrolling on 17 pages at 375px; axe-core WCAG A/AA clean except one studio chip (a label with aria-pressed, left as is).
- Next: arij's own phone click-through.

## Wheel fitment check (`feature/part-fitment-check`, 2026-12-15)
- Done: wheel offers in the parts finder now show a check against the car's sourced bolt pattern, centre bore and
  bolt thread (Wheel-Size.com figures from lib/ideas-car-notes.mjs): "matches", "needs spigot rings", "check yours",
  or removed when it cannot bolt on. Wheels that only state a matching PCD are now shown (as "check", not "listed").
  See docs/FITMENT_CHECK.md.
- Decision made without the owner: width, offset (ET) and tyre size are never judged (no sourced data), so a wheel is
  never "listed for your car" on bolt pattern alone. Only the 12 cars on the ideas pages are covered; others get
  "Check yours".
- Needs the owner: nothing (no SQL, no keys).

## Refer a friend (`feature/refer-a-friend`, 2026-12-15)
- Done: personal invite link on the profile (copy/share, "N friends joined"), the same code added to studio
  "Share my build" links (TikTok video links keep ref=tiktok), credit after sign-up for accounts under 7 days old,
  once per account, never your own code. /stats: "Friends joined" tile and a "friend invites" source row. See
  docs/REFERRALS.md.
- Needs the owner: run supabase/migrations/2026-12-15-referrals.sql (or all of schema.sql). Decide whether to offer a
  reward; nothing is given automatically.


## Insurance quote links (`feature/insurance-quotes`, 2026-12-15)
- Done: "Insurance that covers your mods" box under the studio MOT and legal check and on /mod-check: GoCompare,
  MoneySuperMarket, Adrian Flux, Keith Michaels, Greenlight. Plain links until IDs are set; Awin tagging for the two
  comparison sites, `INSURANCE_LINKS` for direct broker deals. New event `insurance_clicked`. See docs/INSURANCE.md.
- Needs the owner: run supabase/migrations/2026-12-15-insurance-events.sql (or all of schema.sql) so clicks are counted.
  Join GoCompare and MoneySuperMarket on Awin, then add them to AWIN_PROGRAMMES on Vercel. Optional: ask Adrian Flux
  for a partner link.

## Before / after slider (`feature/before-after-slider`, 2026-12-15)
- Done: public/before-after.js. Shared builds (/b) have a "Before / after" button; "Share your build" has
  "Before / after slider". Stock and modded are taken from one camera (3D models: engine snapshot framed on one box
  round both versions; stand-ins: the live view held still), then a handle is dragged across (mouse, finger, arrow
  keys). It sweeps once when opened and again on Play, for screen recording. `&ba=1` on a /b link opens it straight away.
- Needs the owner: nothing. No new events or migrations.
- Seen while testing, not changed: a stand-in with a hand-mixed wrap colour (`custom=wrap:...`) shows its own paint,
  not the wrap, on /b, with or without this change.

## Email me this build (`feature/email-my-build`, 2026-12-15)
- Done: "Email me this build" on the studio build sheet (docs/BUILD_EMAILS.md). Saves to `build_emails`, emails the
  build, its /b link and /build parts link when sending is set up; owner list, CSV and "send waiting" on /stats.
- Needs the owner: run `supabase/migrations/2026-12-15-build-emails.sql` (or schema.sql). For sending: Resend with a
  verified domain, then RESEND_API_KEY + NOTIFY_FROM in Vercel. Until then emails are saved and sent later from /stats.

## Is my mod legal? (`feature/mod-legality-checker`, 2026-12-15)
- New public page /mod-check (docs/MOD_CHECK.md): 38 mods, each with MOT, road-legal, insurer and DVLA answers
  linked to the DVSA MOT manual, GOV.UK, legislation.gov.uk and the Financial Ombudsman. Studio mods reuse
  public/road-legal.js. Window tint calculator, share links (?m=), linked from the studio's MOT dialog, the home
  page and the sitemap. Counted as `legal_checked`, so no database change.
- "Mod check" is in the shared main menu (lib/site/nav.mjs, synced to every page).
- Needs the owner: nothing.

## DIY install guides (`feature/install-guides`, 2026-12-15)
- Done: `/guides` with 19 step-by-step guides for easy mods (docs/INSTALL_GUIDES.md). Parts open the live finder;
  MOT/legal lines come from road-legal.js; safety-critical jobs (spacers, springs, headlight units, calipers for
  beginners) go to "Get this fitted near me" and are matched to fitters by trade. Linked from the home nav and sitemap.
- Needs the owner: nothing. No new events or migrations.
- Round 2 (`feature/guides-polish`): 26 guides, each on its own page (/guides/<slug>), sourced steps, 9 diagrams,
  tick-off steps, car notes for 12 cars, difficulty filter, 9 vetted YouTube videos (tap to load), and an
  "Ask about this step" AI helper (/api/guide-help, 20 an hour per IP, falls back to the guide text). No new events.

## Mod ideas by car and budget (`feature/mod-ideas-pages`, 2026-12-15)
- Done: 48 static pages, "Best mods for a <car> under £<budget>", for 12 popular UK cars at £100, £300, £500 and
  £1,000, plus the `/ideas` hub. All in the sitemap, linked from the home page nav. Every £ is sourced (docs/IDEAS.md).
- Next: submit the sitemap in Google Search Console (owner, needs the domain verified); re-check prices every few
  months; more cars from `/request-car` demand.
- Needs the owner: Search Console. Affiliate IDs on Vercel (EBAY_CAMPAIGN_ID, AWIN_*) so finder clicks from these
  pages earn.

## TikTok before/after video (`feature/tiktok-video`, 2026-12-11)
- Done: "Share my build" now offers "Make my TikTok video": an 11 s vertical 720x1280 clip recorded in the browser from
  the 3D view (public/build-video.js). Stock car turning, a flash, the mods go on ("MODDED"), the mods and the price
  count in ("£340 to get this look"), then an end card with the price, "Build yours free" and the site address.
  MP4 where the browser can write it (Safari, Chrome 126+), WebM otherwise; no sound (people add a TikTok sound).
  Share video (phones, Web Share API with files) or Save video. Hidden where MediaRecorder or canvas streams are missing.
- Tracking: video_made and video_shared events. The video's share text carries the build link with `&ref=tiktok`.
  site.js keeps a visit's `?ref=` (or a tiktok.com / instagram.com referrer) for the rest of that tab, so builds started
  later in the visit count for the source. /stats has a "Where visitors came from" table (site_ref_stats()).
- Needs the owner: run `supabase/migrations/2026-12-11-video-events.sql` in Supabase (until then those two events are
  refused by the database and the source table stays empty; nothing else breaks).
- Decision: the video button sits inside the share dialog rather than as a fourth studio button, to keep the phone
  build sheet uncluttered. Easy to move.

## Shop pages for mod fitters (feature/fitter-profiles, 2026-12-15)
Done: public page per active shop at /shops/<slug> (services, guide prices, build photos, reviews, shop replies), a
"Fitters near me" list at /shops, the shop's own editor at /my-shop (log in with the sign-up email), review moderation on
/stats. Reviews need a confirmed login, one per driver per shop, rate limited, no plates/contact details/links, three
reports hide one until the owner looks. See docs/SHOP_PAGES.md. No new event names.
Needs the owner: run `supabase/migrations/2026-12-15-shop-pages.sql` (after the mod-fitters one), or all of schema.sql.
Decisions made without the owner: page address is the shop name plus 4 random characters (no clashes between shops
with one name); photos stored in the database like community snapshots; only the postcode district is shown; the phone
is hidden unless the shop ticks it; the "Fitters near me" nav link is only on the three new pages, to keep other
pages' edits out of this branch.

## Mod fitter leads (feature/mod-fitter-leads, 2026-12-14)
Done: "Get this fitted near me" in the studio passes a build to up to 3 active local specialist shops (docs/FITTERS.md);
`/fitters` shop sign-up (pending until the owner switches it on); leads per shop with Sent and Billed ticks on /stats.
Events `fitter_signed_up`, `lead_matched` (in every event-name list). Removed a stray `=======` conflict line from
supabase/schema.sql that would have stopped the file from running.
Needs the owner:
- Run `supabase/migrations/2026-12-14-mod-fitters.sql` (after `2026-12-09-quote-requests.sql`), or all of schema.sql.
- Sign up shops and set them to active on /stats. Billing is manual; agree any price with a shop first.
- Optional: a verified Resend domain plus NOTIFY_FROM so shops get leads by email; until then forward from /stats.

## Community builds, price alerts, resale guidance (2026-12-09)
Done:
- Community feed at `/community` (`lib/community.mjs`): "Share to community" on the studio's build sheet publishes the
  car name, an optional title, the picks and a JPEG of the 3D car. Public feed with likes, a car filter and "Try it on my
  car" (opens `/studio?community=<id>`). No user id, name, email or customer photo is ever sent to the browser; titles and
  car names that look like a UK plate, email or phone number are refused. The poster can hide, show or delete a post
  (profile page); the site owner (OWNER_EMAILS) can hide any post, and the poster cannot show it again.
- Price-drop alerts (`lib/price-watch.mjs`): "Alert me if it drops" on priced finder listings. A daily Vercel cron
  (`/api/cron/price-check`, 06:00 UTC, the Hobby limit is once a day) re-runs the finder search for up to
  PRICE_CHECK_SEARCHES (default 3) car+mod pairs, oldest first, sharing one search per pair, and emails through Resend
  when the cheapest priced listing that fits is at least £1 and 5% lower. Drops also show on the profile. Unsubscribe link
  in every email.
- Resale guidance (`public/resale.json`): one note per studio category (adds / little effect / reduces / depends) with
  reasons, citing carwow and Motorway where they say something. Shown in the studio's mod guide, under the build sheet
  and on feed cards. No per-mod money figures (no source gives them).
- Funnel events: build_published, build_liked, price_watch_added, price_alert_sent.
Needs the owner:
- Run `supabase/migrations/2026-12-09-community-price-alerts.sql` in the Supabase SQL Editor (also in schema.sql).
- Set CRON_SECRET in Vercel (any long random string) to switch the daily check on.
- For emails: a Resend account, a verified sending domain, then RESEND_API_KEY and ALERT_FROM_EMAIL in Vercel.
Decisions made without the owner:
- Posts are made from the studio only, never from /garage or /scan, so no real photo (plates) can reach the feed.
- Pictures are stored as a small JPEG in the table (no storage bucket to set up). Fine for hundreds of posts.

## Repairs (feature/repairs, 2026-12-11)
Done: `/repairs` page (docs/REPAIRS.md): 13 jobs with difficulty, tools, time, MOT notes, a DIY-or-garage call, the part
lit up on a 3D stand-in, sourced typical garage prices, live part prices through the finder, and garage price requests
through `/api/quotes`. Home page leads with "Fix it. Mod it." and every page's nav links Repairs.
Needs the owner:
- Run `supabase/migrations/2026-12-09-quote-requests.sql` (now also adds `repair_viewed`, `repair_parts_opened`).
- Re-check the garage prices every few months; they are typical ranges read in December 2026.

## Any car (integration, 2026-12-09)
Done:
- `public/car.js`: the hand-built car has five body shapes (hatchback, saloon, estate, coupe, SUV; van/MPV/pickup/
  convertible map onto them) and scales to a car's length, width and height. It can take the customer's paint and rim colours.
- `public/car-shapes.js`: guesses shape and size from any typed name (table of common UK cars, no network call).
  Unknown names get an average hatchback, and the studio says so.
- Studio: "Show my car" box, `?generic=auto&car=<name>` (or a shape), a shape picker, the label "Similar shape · not
  your exact car", and "Try these mods on your own photos", which hands the car and picks to /garage.
- /scan: the quick preview and the confirm screen never dead-end. A car with no exact model opens the stand-in with the
  scan's colours and parts. No build is saved for those (builds need a car from the catalogue). BUILD_SCHEMA unchanged.
- Copy on /, /scan and /request-car says "any car", with exact 3D only for the Golf Mk6.
Decisions made without the owner:
- Photos are not handed from /scan to /garage: the scan page never stores full photos (number plates), so people add
  them again in the garage.
Next: exact models for the most-requested cars (needs commercial-use models; costs money, owner decides).

## Affiliate links (#16)

- Done: `AFFILIATE_LINKS` rules can carry a `params` object, so eBay Partner Network links (five tracking parameters) work. Still off unless the variable is set.
- Done: ready-made rules for eBay Partner Network UK and Awin (AliExpress UK 7035, Euro Car Parts 3997, Demon Tweeks 6538) in `lib/affiliate-programmes.mjs`. Each switches on only when the owner's ID is set: `EBAY_CAMPAIGN_ID`, and `AWIN_PUBLISHER_ID` with `AWIN_PROGRAMMES` listing the advertisers that approved them.
- Needs the owner: join eBay Partner Network UK and Awin, join the three advertisers on Awin, then set those variables on Vercel Preview first and check a few part links.

## Model credits (`fix/model-credits`, 2026-12-08)

Done: linked CC BY 4.0 credits in the studio (also on phones, as a link), a `/credits` page, and a "not affiliated with VW or BMW" line in the footer, studio and terms.

Needs the owner: the licence review found signs that 3 of the 4 Sketchfab car models were extracted from games or a maker's configurator, so their CC BY licence may not be valid. Fine for the demo; replace all four before charging users or running ads.

## Reg lookup, sharing and build cost (`feat/reg-share-cost`, 2026-12-09)
Done:
- Number plate lookup in the studio ("Look up my number plate") and on /scan (`public/reg-box.js`). The DVLA gives make,
  colour and year but no model, so the customer picks the model from a short list per make (`public/car-models.js`) or
  types it. The studio then opens the stand-in in the DVLA colour (`?paint=`). Off until `REG_LOOKUP=dvla` and
  `REG_LOOKUP_KEY` are set; `REG_LOOKUP=mock` works for demos (AB12 CDE, MD18 BMW).
- Build cost (`public/build-cost.js`): the finder's build page shows "£640 to get this look", the cheapest offer per mod
  (delivered price when known, leaving out listings the supplier says do not fit), and says which mods still need a
  price. The total is kept in the browser for a week, and the studio's build sheet shows it for the same car and mods.
- Share my build (`public/share.js`): a 1080x1350 picture (Instagram feed, TikTok photo posts) with the car, mods and
  total, shared through the phone's share sheet or saved; and a link `/b?shared=1&...` that carries the whole build in
  its query string (nothing stored, never a number plate). Anyone can open it without an account; the server gives it
  its own preview title and text.
- Funnel events: `reg_looked_up`, `build_priced`, `build_shared`, `share_opened` (on /stats).
Needs the owner:
- Run `supabase/migrations/2026-12-09-share-cost-events.sql` (or the whole `schema.sql`), or the four new events are
  refused by the database.
- Apply for a DVLA VES key (free): https://register-for-ves.driver-vehicle-licensing.api.gov.uk/ , then set
  `REG_LOOKUP=dvla` and `REG_LOOKUP_KEY` in Vercel.
Decisions made without the owner:
- The studio shows a price only once the finder has priced that exact build; there are no guessed "typical" prices.

## Polish branch (`auto/polish`)
Task list: `AUTOTASK.md`.

### Done
- `npm run test:e2e`: one Playwright smoke run at phone and desktop sizes (home, sign up and log in against a mock,
  demo scan through to saving the build, studio with one mod and the finder link, both "request my car" forms,
  privacy). Needs Chromium (`npx playwright install chromium`, or `BROWSER_EXECUTABLE`). Fixed on the way: saving a
  build crashed with a 500 when the database insert returned no row (now a 502 that says so).
- Removed what the merge left dead: the studio's polling of the old photo-to-3D route (`/studio?scan=`), the
  `markScan` helper it used, its status pill, and three copies of the Bearer-token regex in `server.mjs`.

- One "request my car": the public form, the form on /scan and scans of unsupported cars all write to
  `public.car_requests`; one set of routes (`POST /api/car-requests`, `GET /api/car-requests/top`,
  `GET /api/car-requests/counts`). Design in `docs/CAR_REQUESTS.md`, migration in
  `supabase/migrations/2026-12-08-one-car-requests-table.sql` (also folded into `schema.sql`).

- `.env.example` lists all 36 variables the app reads, one note each, no values; a test fails when code reads one
  that is not listed, and checks the server starts from an unedited copy. README "Run it locally" (checked from a
  fresh clone: `npm ci`, copy `.env.example`, `npm run local`, every page answers, `npm test` passes). New script
  `npm run local` loads `.env` (Node 22.9+). Fixed on the way: an empty `ANTHROPIC_EFFORT` was sent to the API as ''.

- Accessibility and reduced motion on /scan and /studio. Scan: the check and request panels are dialogs that take
  focus, give it back when they close, and close on Escape; focus stays put when the check list redraws; each "Looks
  right" button names its item; the ride-height slider is a 32px target; the spinner and photo zoom calm down with
  reduced motion. Studio: no slow orbit with reduced motion; the category tabs use arrow keys (one tab stop); the mod
  count is announced; the render images have alt text; the guide gives focus back when it closes; the "Any colour"
  chip shows a focus ring. The e2e run checks names, dialog focus, Escape, the tabs and the orbit.

- `docs/HANDOVER.md`: what works, what is half done, what to do next, and how to add a car.

- **MOT and legal check** (docs/ROAD_LEGAL.md): every studio mod says what the MOT, the law and insurers make of it,
  with links to DVSA, GOV.UK, legislation.gov.uk and the Financial Ombudsman; a build-wide check with common traps.
- **Fitting quotes** (docs/QUOTES.md): request form in the studio, `quote_requests` table, owner list on /stats,
  optional owner email through Resend. Events `legal_checked`, `quote_opened`, `quote_requested`.

### In progress
- Nothing. All six items in `AUTOTASK.md` are done; it has no backlog section.

### Decisions made without the owner
- **Old `/api/scan` route kept.** Nothing in the site calls it any more (the scan page uses `/api/scan/analyse`), but it
  is switched off by default (`SCAN_MODE=reconstruct` turns it on) and has its own tests, which the rules say not to
  delete. Deleting `lib/studio/scan.js`, its `studioApi` entry in `server.mjs` and `test/scan-mode.test.mjs` is the
  next step if the owner does not want photo-to-3D back.
- **E2E clicks the studio's mod chip through the DOM.** Headless Chromium renders the car with software WebGL, which
  starves animation frames, so Playwright's "stable" check and frame-based polling time out. The test waits for the
  car (`window.__test.ready`, local only), then clicks the chip's own `onclick`, and polls every 250 ms.
- **Car requests keep the site's table name** (`car_requests`), because the public insert policy, account deletion and
  the owner's stats already use it. The scan's table is copied in and left in place, not dropped; the drop is written
  at the end of the migration, commented out.
- **`/api/scan/car-requests` kept as an alias** for one release, so a page cached before the deploy still works.
- **Scan requests need a 2-letter make**, the same as the public form and the shared table's check (one scan test now
  uses `MG` instead of `A`, and a new assertion checks `A` is refused).
- **Scan and signed-in counts now count one row per person per car**, not one per request (docs/CAR_REQUESTS.md).
  Two existing scan tests were updated to the new table name, URL and row (with `car_key`); every assertion they made
  is still made.

### Needs the owner
- **Run `supabase/migrations/2026-12-09-quote-requests.sql`** (or the whole `schema.sql`) for quote requests and the
  three new events. Until then a request is only kept if email is set up.
- **Optional: set `RESEND_API_KEY`** in Vercel to get an email for each quote request (docs/QUOTES.md).
- **Run `supabase/migrations/2026-12-08-one-car-requests-table.sql`** in the Supabase SQL editor (or the whole
  `schema.sql`). It has not been run against a real Postgres: there is none on this machine, and adding PGlite (an
  in-process Postgres for tests) as a dev dependency was blocked by the session's permissions. A test checks the
  script's guards as text. Try it on a Supabase branch or a copy first, then check the counts with the queries at the
  end of the file before dropping `scan_car_requests`.
- **Reduced motion now stops the studio's slow orbit too.** The engine session had kept it on purpose; a car turning
  by itself is exactly what the setting asks to avoid, and `?motion=1` still turns all motion back on for demos.
- **No axe-core.** Adding packages is blocked in this session, so the accessibility pass used a hand-written check
  (names, target sizes, running animations, focus styles) and the e2e assertions above. An axe or screen-reader pass
  by a person is still worth doing.

## One main menu on every page (integration, 2026-12-15)
Done: `lib/site/nav.mjs` holds the menu (DIY guides, Mod ideas, Repairs, 3D Studio, Find parts, Community, Build diary,
Fitters near me, Scan my car, Account). `node scripts/sync-nav.mjs` copies it into every page; the ideas generator uses
it too; `test/nav.test.mjs` fails if any page differs.
Decisions made without the owner: Request my car, Letter of intent and For fitters left the top menu (they are in the
footer of the home page and most pages) to keep the menu to one or two rows on a phone. Add the legality checker
(/mod-check) to MAIN_NAV when its PR is merged.
