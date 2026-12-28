# ModDIY

**Will your car pass its MOT, and is the garage's price fair?** Live at <https://moddiy.co.uk>. Free, no account.

- **MOT check** (`/mot`): type a number plate and see when the MOT and tax run out, what cars like yours fail on (10.3 million real
  tests), what to check yourself first, and what the rest usually costs. See [docs/MOT_PAGES.md](docs/MOT_PAGES.md).
- **Quote check** (`/quote-check`): paste a garage quote or MOT result to see what each job means and the usual UK price, with its
  source. See [docs/QUOTE_CHECK.md](docs/QUOTE_CHECK.md).
- **Repairs, mod law, DIY guides, a parts finder and a 3D studio** for people who want to do more themselves.

## Run it locally

From a fresh clone, with [Node.js](https://nodejs.org) 22.9 or later (`node -v` to check):

```sh
git clone <this repo> moddiy && cd moddiy
npm ci                      # installs the exact versions in package-lock.json
cp .env.example .env        # optional: every setting is empty, and that works
npm run local               # loads .env, restarts on file changes
```

Open <http://localhost:3000/>. With nothing set in `.env` you get the full site without any accounts or paid calls:

- `/` home, `/studio` the 3D studio (Golf and 1 Series models are in the repo), `/scan` with
  **Use demo photos** (worked out in advance, no model call), `/demo` the product finder's saved Golf example,
  `/request-car`, `/privacy`.
- Login is off, so `/scan` and `/studio` open without one. Saved builds and car requests live in memory until you
  stop the server. Forms that need the database (letters of intent, the public request form, data requests) say they
  are not switched on yet.

Turn things on by filling in `.env`; every variable has a one-line note there. The usual ones:

| To get | Set |
|---|---|
| Accounts, saved builds, forms | `SUPABASE_URL`, `SUPABASE_ANON_KEY` (run `supabase/schema.sql` once first); `SUPABASE_SERVICE_ROLE_KEY` and `OWNER_EMAILS` for owner pages |
| Live product search | `TAVILY_API_KEY` and `GROQ_API_KEY`, or `ANTHROPIC_API_KEY` |
| Real photo scans | `ANTHROPIC_API_KEY` or `GROQ_API_KEY` (paid per scan). Without Supabase there is no daily limit per user |
| Studio AI renders | `AI_GATEWAY_API_KEY` |

Set `PORT` to use another port. The server listens on all interfaces, so a phone on the same Wi-Fi can open
`http://<laptop-LAN-IP>:3000/`. `npm start` runs the same server without loading `.env` (as on Vercel).

Tests, all free (saved fixtures and mocks, no keys needed):

```sh
npm test                           # unit and route tests
npx playwright install chromium    # once, for the browser tests
npm run test:e2e                   # phone and desktop smoke run in a real browser
```

Reading fitting-guide PDF booklets during a live finder search uses Poppler's `pdftotext` and `pdftoppm`
(`poppler-utils` on Debian and Ubuntu). Nothing else needs them.

### Finder details

Open [the product finder](http://localhost:3000/demo). The page starts with the labelled saved Golf example. Edit either field and select **Find all parts** to run a live search. The server listens on all interfaces. To open it on another phone on the same Wi-Fi, use `http://<laptop-LAN-IP>:3000/demo`. Set `PORT` to change the port.

Live discovery and page extraction use `TAVILY_API_KEY` and `GROQ_API_KEY` in the Node process environment. Both are already connected in the Cloud environment. Set `GROQ_MODEL` or `GROQ_VISION_MODEL` to override the default `qwen/qwen3.8-27b`. Product extraction uses one listing per call to stay within the connection’s output budget. If the primary text model reaches its allowance, product extraction can use `openai/gpt-oss-120b` through the same Groq key. Set `GROQ_FINDER_FALLBACK_MODEL` to change this fallback. Fitting-guide and help model selection is unchanged. The saved Golf shopping list and fitting guide work with both keys absent. Step help can quote its saved source when Groq is unavailable.

To use Claude instead of Groq, set `ANTHROPIC_API_KEY`: every model call (extraction, search terms, step help with photos) then goes to the Anthropic Messages API through `@anthropic-ai/sdk`. `ANTHROPIC_MODEL` picks the model (default `claude-opus-5-5`; `claude-haiku-5-5` is the cheaper, faster choice) and `ANTHROPIC_EFFORT` the effort (default `low`). On Opus, Sonnet 5.5 and Fable models a request that Claude's safety checks decline is re-run on a fallback model in the same call (`fallbacks: "default"`). Remove the key to go back to Groq.

## Live deployment

The combined app runs at <https://moddiy.co.uk> on Vercel (the older <https://moddiy.vercel.app> still works). `server.mjs` has a default export that Vercel serves, and `vercel.json` sets the time limit and bundled files. Every push to `main` deploys automatically; other branches get a preview link. Live search needs `TAVILY_API_KEY` and `GROQ_API_KEY` set in the Vercel project, and the photo scan needs `ANTHROPIC_API_KEY` or `GROQ_API_KEY` (`FAL_KEY` only for the old photo-to-3D route, which is off). Poppler is not available there, so PDF booklet reading only works when run locally. The cache is in `/tmp` and is not kept between cold starts, unless the optional Supabase cache is on: run `supabase/finder-cache.sql` once and set `SUPABASE_SERVICE_ROLE_KEY` (server only) next to `SUPABASE_URL`.

## Accounts and database

Sign-in uses Supabase Auth, and a `scans` table records each user's photo scans. The flow is `/login` → `/scan` (upload photos) → `/studio` (the user's 3D car). `/scan` and `/studio` need a signed-in user, but `/studio?showcase=1` and the product finder stay open. `POST /api/scan` refuses requests without a valid login, because scans cost money.

1. Create a project at [supabase.com](https://supabase.com). In **SQL Editor**, run `supabase/schema.sql`.
2. In **Project Settings → API**, copy the Project URL and the `anon` public key. Set them as `SUPABASE_URL` and `SUPABASE_ANON_KEY` in the Vercel project, and in your shell when running locally.
3. In **Authentication → URL Configuration**, set the Site URL to `https://moddiy.co.uk` and add `https://moddiy.co.uk/**`, `https://moddiy.vercel.app/**` and `http://localhost:3000/**` to the redirect URLs. For a quick demo, you can turn off **Confirm email** under Authentication → Providers → Email.

For the demo, **Build my 3D car** on `/scan` no longer calls the paid photo scan: any photos play a short loading screen, then open the Golf in the studio. These uploads are recorded as `sample_shown`, not `model_ready`, so the traction numbers stay honest. `/api/scan` still exists for when real scans return.

**Letters of intent.** `/loi` lets a driver, garage, retailer or club sign a short, non-binding letter with their name, role, contact details and what they would pay. The date is filled in automatically. The page posts to `/api/loi`, which checks the fields, drops spam (a hidden field and a minimum fill time) and rate-limits by connection and email before saving to the `letters_of_intent` table. Nobody can read that table through the public API. The owner can download all letters as CSV and see counts by role and by `ref` source at `/stats`. Add `?ref=instagram` (or similar) to a shared link to see where letters come from.

**Site pages, owner stats and privacy.** `/` is a landing page that says what works today. The finder is at `/demo`. `/privacy`, `/terms` and `/request-car` are new, and `/profile` can delete an account. Owner features (`/stats`, CSV export, account deletion, event counts, rate limits kept in Supabase) need two more server settings: `SUPABASE_SERVICE_ROLE_KEY` (secret, server only) and `OWNER_EMAILS` (the owner's login email). Run the "Site tables" block at the end of `supabase/schema.sql`. `SITE_BANNER` shows a message on every site page. Every page and route is listed in [docs/SITE.md](docs/SITE.md).

Without the two keys, the pages stay open and nothing is recorded. Each scan row starts as `uploaded` and becomes `model_ready` when the user's 3D car loads in the studio, or `failed`. The traction queries (accounts, users who uploaded, users who got a finished 3D car) are at the bottom of `supabase/schema.sql`.

## 3D Build Studio

The viewer now lives in this app. Open [the studio](http://localhost:3000/studio), pick mods on a demo car, and select **Find all parts** to search the complete build. All categories can be searched; installation steps depend on the selected kit and its source instructions.

- Pages: `/studio` (3D editor), `/scan` (photos to 3D) and `/garage` (mods on a photo). Add `?showcase=1` to `/studio` for the looping demo reel, which uses a saved render and makes no paid calls.
- Files: `public/studio.html` (the page), `public/engine/` (everything drawn in 3D), `public/scan.html`, `public/garage.html`, `public/car.js`, `public/guides.json`, `public/models/`, `public/demo/`. Three.js loads from jsDelivr.
- AI render (`POST /api/preview`) and photo scan (`/api/scan`) are in `lib/studio/` and load on first use, so the finder and its tests run without them. Renders need `AI_GATEWAY_API_KEY` (Vercel AI Gateway) or `PREVIEW_PROVIDER=google` with `GOOGLE_GENERATIVE_AI_API_KEY`. The old photo-to-3D route needs `FAL_KEY`. Both cost money per call. `SCAN_MODE` picks the scan: `configure` (the default) turns four photos into a build record for a shared base car (`POST /api/scan/analyse`, see `docs/BUILD_SCHEMA.md`); `reconstruct` switches the old fal photo-to-3D route at `/api/scan` back on, which otherwise answers 404. The analysis makes one vision call through `lib/providers.mjs` (Claude with structured output when `ANTHROPIC_API_KEY` is set, otherwise Groq) and then measures paint colour and ride height from the photo pixels (`lib/scan/`). They need Node.js 22 or later.
- Demo car models are labelled "Demo car" with a credit line. The Golf and 1 Series models are for the demo only and should be replaced before any public launch.

## Viewer handoff

Pass the same natural car and modification descriptions shown in the viewer, including the selected finish. The route starts the search immediately. Use the feature server’s origin when the viewer runs on another host or port.

```js
function showProducts(car, mod, featureOrigin = window.location.origin) {
  const url = new URL('/build', featureOrigin);
  url.search = new URLSearchParams({ car, mod }).toString();
  window.location.assign(url.href);
}

// Inside the viewer’s “Show products” click handler
showProducts('2019 Ford Fiesta ST Mk8', 'Maxton Design gloss black spoiler cap');
```

[Open the prefilled Fiesta search locally](http://localhost:3000/build?car=2019+Ford+Fiesta+ST+Mk8&mod=Maxton+Design+gloss+black+spoiler+cap). The [original three-field Golf link](http://localhost:3000/build?vehicle_id=vw-golf-gti-mk7-2016&mod_id=mirror-caps&finish=gloss-black) still opens the saved kit. The earlier `#install/prepare` link also works.

## Products, costs and manuals

- **Discovery and comparison.** Separate Tavily lanes search eBay UK, AliExpress and UK specialists in parallel. Each lane uses a concise generation/part query, a broader query and useful part synonyms. Up to 20 hits per query are retrieved, then direct listing pages and supplier collection links are read. Retailer exclusion domains had reduced recall in live checks, so source routing happens locally. Up to 10 eBay, 10 AliExpress and 16 specialist candidates plus six collection links per lane reach page reading. Every readable shortlisted listing reaches extraction, with no early stop or four-result cap. Fitment evidence is prioritised and facts cite numbered source lines, avoiding rewritten quotes that fail validation. Source diagnostics count candidates, usable offers and exclusion reasons.
- **Comparison.** Eight kit groups appear initially with Show more. Exact manufacturer part number, brand, finish and pack identify Compare sellers groups. Every seller offer retains its own product ID, cost sheet, listing URL and guide. Source filters and Lowest delivered price work locally. Unknown delivery sorts after confirmed totals. Shipping thresholds, regional surcharges or conflicting free-delivery claims keep that total unconfirmed, with the listing’s terms visible. An AliExpress price must have source text tying the finish, quantity and GBP price together. From prices and unspecified variants stay unpriced. Seller feedback requires both percentage and count from the seller block. Evidence supports materials, contents, mounting, returns and warranty. Unread marketplaces have labelled direct search links instead of product cards.
- **Costs.** Node calculates quantities, personal prices and owned tools in integer pence. Included items appear once in the box contents. Unknown delivery or required extras leave a known subtotal. Tools evidenced in a matched guide can appear with their original page reference.
- **Fitting.** The server first follows instructions on the selected product page and can then search for the manufacturer and part number. An unresolved match opens the manual-link and PDF-upload form. It retains original ordering, manufacturer cautions and PDF page numbers. Scanned pages and damaged text layers may require Groq vision. Next and Back use the loaded steps.
- **Persistence.** Priced results are cached for eight minutes and empty results for 20 seconds. For the next day, a repeat search can revisit previously matched listing URLs and read the current pages again. Matched guides are keyed by car, product, source and manual version, with a 24-hour automatic lookup cache. Install progress and recent text chat are saved in that browser under the product and guide IDs. Resume pins the manual used for that install. Public product records, prepared guides and successfully matched uploaded booklets use `.pitlane-cache/`. Set `PITLANE_CACHE_DIR` for another storage location. Uploaded manuals are selected per install. Photo attachments are resized in the browser and sent with the current question. The app stores only the text conversation in localStorage.

## Product checks before purchase

- **Saved Golf.** The genuine gloss-black replacement pair is **5G0072530A**. Volkswagen Parts UK lists the 2013–2017 GTI. Confirm the VIN and equipment code **7Y0**. The listing excludes **7Y1** and **79H**. Check the stock, checkout delivery to the driver’s postcode and prices of any tools they need. The saved snapshot lists the pair at £177.26 and a £321.94 known subtotal if buying all tools and supplies. [Volkswagen Parts UK](https://volkswagenpartsuk.co.uk/parts/golf-7-mirror-caps-gloss-black/)
- **Saved fitting source.** ROSIER links Volkswagen’s booklet from the exact A-suffix listing. The English fitting sequence and diagrams are on page 12. Volkswagen recommends a dealer or qualified workshop. The label on the kit and the booklet in the box should agree. [Exact-SKU listing](https://shop.rosier.de/volkswagen-spiegelkappen-schwarz-hochglanz-golf-5g0072530a/5g0072530a) · [Original booklet](https://shop.rosier.de/media/80/1d/20/1738742944/5G0072530A-Einbauanleitung.PDF#page=12)
- **Fiesta live check.** For a 2019 Fiesta ST Mk8, Autobeam’s deep gloss black V.1 listing **FO-FI-8-ST-CAP1G** displayed **£135.60 including VAT** and explicitly listed **Ford Fiesta ST MK8 (2018–2021)**. Maxton Design UK listed both its gloss-black V.1 **FO-FI-8-ST-CAP1G** and V.2 **FO-FI-8-ST-CAP2G** at **£129.00**. Its V.1 listing links the manual used in the live walkthrough. Confirm the version, finish and postcode delivery with the selected retailer. [Autobeam V.1](https://autobeam.co.uk/products/spoiler-cap-v-1-fiesta-mk8) · [Maxton V.1](https://www.maxtondesign.co.uk/body-kits/ford/ford-fiesta/ford-fiesta-mk8/ford-fiesta-mk8-st-line/spoiler-cap-v.1-ford-fiesta-st-st-line-mk8) · [Maxton V.2](https://www.maxtondesign.co.uk/body-kits/ford/ford-fiesta/ford-fiesta-mk8/ford-fiesta-mk8-st-line/spoiler-cap-v.2-ford-fiesta-st-st-line-mk8) · [Maxton manual](https://www.maxtondesign.co.uk/pdf/mxtn-manual-spoiler-cap.pdf)

`data/catalogue.json` holds the single saved example. Live searches work without catalogue edits. The saved kit and fitted photos link to their suppliers, and the two saved diagrams link to the original booklet. Font and icon licences are under `public/assets/fonts`.

## Reproduce the tests

```sh
npm test
python test/mobile.py
python test/multi.py
```

The browser suite uses Python Playwright and Chromium. Install the `playwright` Python package and its Chromium browser, or set `BROWSER_EXECUTABLE` to an existing Chromium executable. The tests start isolated servers with fixture providers, including 12 seller offers across 11 distinct kits. They exercise prefilled and typed searches, supported and unsupported selections, missing prices, tool ownership, manual matching, PDF uploads, step navigation, photo help, per-kit chat, refresh, provider errors, stale responses, source filters, delivered-price sorting, seller grouping and Show more at 320, 390 and 1440 pixels.

Live verification used the configured Tavily and Groq services, actual UK supplier pages, Maxton’s PDF and image-aware help for the saved VW kit. Groq initially returned HTTP 413 for a large extraction request and HTTP 429 during PDF reading. Smaller extraction batches, cached transcripts and a retry completed the live journey. An electric Nissan Leaf search for a factory petrol exhaust tip returned zero eligible products after three retailer pages were checked. The browser fixtures give the same edge cases on each run without consuming provider quota.

The latest [product finder verification](verification/product-finder-2026-12-05.md) records the fresh Audi search, source counts, listing checks and comparison regressions.

## Search a complete build

In the Studio, **Find all parts** passes every selection to the finder in build-sheet order. Press Enter on a selected modification to open the same whole-build search. Searches start together (up to three at once), with completed results appearing immediately in the original order. Each modification has compact comparison cards, its own source filter, sorting and Show more. An unavailable or empty category does not hide the others. Every category is searched, including selections from older links marked `fitterOnly`.

The shared viewer helper is `buildUrl(car, [{ mod: 'Gloss black roof spoiler' }, { mod: 'Gloss black mirror caps' }])` from `/build-selection.js`. It creates `/build?car=…&mods=…` with an encoded JSON array. Existing `car`/`mod` links and the saved three-field Golf handoff are unchanged. On the finder, separate modifications with commas or put one per line. Enter searches the whole list; Shift+Enter adds a new line. Each offer retains its exact product ID and installation guide.

## Prepared BMW demo

Open `/scan`, type the actual car details (BMW selects the F20; Golf selects the Mk6) and set the starting paint and wheel colours. Add 3–5 photos, then select **Open my 3D preview**. The BMW remains hidden from the normal studio selector and appears in the prepared photo session. Photos stay in the browser; this is explicitly a prepared-model preview, not photogrammetry or automatic colour detection. The F20 asset is an M140i, so trim and bumpers may differ from the uploaded car.

The preview preserves the entered car details for **Find all parts**. Starting colours are the base appearance, not extra modifications in the shopping list. Refresh preserves the photo session in the same tab. A missing session sends the user back to photos rather than displaying a different car. Existing sign-in and sample-use logging remain in place.

The viewer engine, model decoders and Studio/upload fonts are served locally for demo reliability. Parts searches, AI renders and configured account services still need network access. Third-party licences are included under `public/vendor`; model credits remain visible in the Studio.

## 3D studio screenshot baseline

`node test/studio-baseline.mjs` (or `npm run test:studio`) loads `/studio` for every car in `public/models/cars.json`, plus the hand-built fallback car, and photographs the 3D canvas: stock, each mod the car supports, lights on, a custom colour and the prepared-photo path, from three fixed angles (interior mods from the two seats). It compares each picture with `test/studio-baseline/baseline.json` and exits 1 on any difference, writing the new picture and a diff to `test/studio-baseline/_out/`. `--update` saves a new baseline; `--car=golf` and `--only=wrap` narrow a run. It uses software rendering, so results do not depend on the graphics card, and makes no paid calls. It needs Playwright's Chromium: `PLAYWRIGHT_BROWSERS_PATH=.playwright-browsers npx playwright install chromium`, or set `BROWSER_EXECUTABLE`. Only the hashes are committed; the images stay on disk in `test/studio-baseline/images/`.

`node test/studio-smoke.mjs` is the quick companion (about two minutes): it clicks through tabs, options, seats, lights, the showcase reel and a scan file with animation on, and fails on any page error.

`node test/studio-builds.mjs` (about a minute) checks the build interface from `docs/BUILD_SCHEMA.md` on the real models: it loads each car with `loadCar`, shows the builds in `test/fixtures/builds.json` with `applyBuild`, checks what was skipped and what the car then looks like, and takes the four `snapshot` views. The same builds are checked without a browser by `npm test` (`test/engine-build.test.mjs`).

The car library at `/cars` is filled by a pipeline that runs on the owner's computer (`npm run cars`, then `npm run cars:review`). See `docs/CAR_LIBRARY.md`. `npm run test:cars` checks all of it in a browser (about 75 seconds).

To add a car to the studio, follow `docs/ADD_A_CAR.md`: `node scripts/prepare-model.mjs` lists what is in a model, drafts its manifest (`--draft`) and checks a manifest against its model (`--check`).

`node scripts/compress-model.mjs public/models/<file>.glb` makes a model file smaller without changing its shapes or the names a manifest relies on (add `--dry` to see the saving first), and `node scripts/measure-load.mjs` prints what each car downloads and how long it takes to appear. Run the screenshot test after compressing a model.

Run `python test/scan.py` for the photo → prepared BMW → multi-mod parts handoff regression (Python Playwright and Chromium required).
