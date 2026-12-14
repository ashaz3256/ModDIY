# How the server side works

This explains the server half of ModDIY in plain English: what runs where, what each file is for, and what happens
when a person clicks something. For the parts finder in more detail, read `docs/FINDER.md`. For how to run it, read
`README.md`.

## The big picture

ModDIY lets a driver pick modifications on a 3D car, then finds real UK listings for those parts, works out what they
cost, and shows how to fit them.

```
 Browser pages (public/)                 Server (server.mjs)                     Outside services
 ---------------------                   -------------------                     ----------------
 /demo, /build  parts finder  ---------> /api/search, /costs, /fitment,  ------> Tavily (web search, page text)
 /studio        3D editor                /guide, /help, /products/...    ------> Groq or Claude (reads pages, guides)
 /scan, /garage photos to 3D     ------> /api/scan, /api/preview         ------> fal.ai (3D scan), image AI (renders)
 /login, /profile, /loi          ------> Supabase directly from the page ------> Supabase (accounts, scans, letters)
```

It is one Node.js program. On Vercel `server.mjs` is run as a serverless function, so it may be started cold at any
time and anything kept in memory or in `/tmp` can disappear. Locally `npm start` runs it as an ordinary server.

## The golden rule of the finder

A language model reads the web pages, but **it is never trusted**. It only points at evidence ("the price is on line
7", "the fitment sentence is this one"). The server then checks every quote against the real page text. A price, a
fitment claim or a part number that cannot be found on the page is thrown away. When the server is unsure it says
"unconfirmed" or "price to confirm" instead of guessing. This is what the eval (`docs/EVAL.md`) measures.

## Files, by job

### The web server
- `server.mjs` — the front door. It turns each request into a call to the right module, serves the pages in
  `public/`, and makes sure every failure comes back as a short JSON message, never a blank page. It also keeps long
  searches alive by sending a space every five seconds so proxies do not cut the connection.

### Finding parts (`lib/`)
- `finder.mjs` — runs a search from start to finish: builds queries, gathers pages, asks the model to read each one,
  checks the answer, ranks the results. Also does the cost sheet and the "does it fit my car?" follow-up.
- `discovery.mjs` — chooses which pages to look at. Searches eBay, AliExpress and UK specialist shops in three
  parallel lanes, drops pages for the wrong part, model, generation, body style or year, and records why.
- `sources.mjs` — turns a web page into evidence: title, price data, part number, seller, manual links and the page
  text. Also the shared text helpers (`clean`, `fold`, `hasQuote`).
- `offer-details.mjs` — builds the comparison facts for one offer (seller, pack size, delivery, returns) and the key
  that groups identical kits from different sellers.
- `affiliate.mjs` — optional tagged links, off unless configured.
- `providers.mjs` — talks to the outside world: Tavily, Groq, Claude, and fetching shop pages safely. It refuses
  private network addresses, so nobody can use it to reach internal systems. Provider errors become plain messages.

### Fitting guides (`lib/`)
- `guides.mjs` — finds a manufacturer's fitting booklet for the exact product, reads it (PDF or web page), checks it
  names this kit, and rebuilds each step from the original lines with page references. If anything cannot be traced
  to the source, it refuses and says what to check instead of inventing a step.
- `fit-help.mjs` — answers questions about one step, with an optional photo. If the AI is down it quotes the saved
  source text instead.
- `builds.mjs` — reads `data/catalogue.json`, the single saved example (a VW Golf with gloss black mirror caps) that
  works with no keys at all.
- `guide-schema.mjs` — checks that guide data is complete and sourced (used by the tests).

### Remembering things (`lib/`)
- `store.mjs` — a small cache: memory plus files on disk.
- `store-supabase.mjs` — an optional second layer in Supabase so the cache survives Vercel cold starts. If Supabase
  is slow or down the app carries on with the local cache.

### The 3D studio (owned by another part of the project)
- `lib/studio/preview.js` — turns a screenshot plus chosen mods into a realistic AI picture. Costs money per render.
- `lib/studio/scan.js` — turns photos of a car into a 3D model through fal.ai. Costs money per scan, so it needs a
  signed-in user and has a per-visitor limit.
- `lib/mods.mjs` and `data/mods-catalogue.json` — the proposed single list of mods (`docs/MODS_CATALOGUE.md`).

### The browser side (`public/`)
- `index.html`, `app.js`, `views.js`, `comparison.js`, `costs.js` — the parts finder page. Money arithmetic is in
  `costs.js` and is shared with the server, in whole pence, so there are no rounding errors.
- `studio.html`, `car.js`, `scan.html`, `garage.html` — the 3D editor and photo pages.
- `guides.json` — words for the studio's guide panel; every step must name its source.

## What happens when someone searches

1. The page sends the car and the mod to `POST /api/search`.
2. The server checks the text, and answers from memory if the same search ran in the last eight minutes.
3. It builds up to three search phrases and runs eBay, AliExpress and UK shop searches at once.
4. Each hit is filtered (right part? right car? not a search page? not a duplicate?) and the shortlist's pages are
   read. Pages that are blocked or too thin get a second try through Tavily's page reader.
5. Each page goes to the model on its own, three at a time. The model answers with line numbers and short quotes.
6. The server checks each quote. It works out the price in pence, the fitment, what is in the box, and the delivery
   cost. Fitment must name the right model, generation, body style and facelift or be shown as a question.
7. Results are ranked (priced and confirmed first), saved so later clicks can find them, and sent back with a count of
   what was checked and why other pages were skipped.
8. If a shop or a service fails, the answer still arrives, with a note saying which part failed.

Opening a result then uses the saved record: `/api/costs` adds up what it will cost (including tools the person says
they already own), `/api/fitment` settles a fitment question, and `/api/guide` finds the fitting manual.

## What can cost money or needs a key

| Thing | Setting | Without it |
|-------|---------|-----------|
| Web search and page text | `TAVILY_API_KEY` | live search is unavailable; the saved Golf still works |
| Reading pages and guides | `GROQ_API_KEY`, or `ANTHROPIC_API_KEY` to use Claude | same |
| Photo to 3D | `FAL_KEY` | scan disabled; the demo uses a saved model |
| AI renders | `AI_GATEWAY_API_KEY` or Google key | renders disabled |
| Accounts | `SUPABASE_URL`, `SUPABASE_ANON_KEY` | pages stay open, nothing is recorded |
| Durable cache | `SUPABASE_SERVICE_ROLE_KEY` (server only) | cache is lost on cold starts |
| Affiliate links | `EBAY_CAMPAIGN_ID`, `AWIN_PUBLISHER_ID` + `AWIN_PROGRAMMES`, or `AFFILIATE_LINKS` | plain links |

Tests never use paid services: they use saved fixtures and fake providers.

## Safety and privacy choices

- Shop pages are fetched only from public addresses, with size and time limits, and every redirect is checked again so it cannot lead into a private network.
- Error messages shown to people are written for them. Internal errors are never passed through.
- The Supabase cache table has no public access: only the server's secret key can read or write it, and it holds only
  public retailer data.
- Photos used for step help are checked (type, size, real image bytes) and are not stored on the server.
- Fitting advice always says "check the booklet in the box" and keeps the manufacturer's cautions with each step.

## Where to change things

| To change | Look at |
|-----------|---------|
| What counts as the wrong car (generation, doors, facelift) | `conflictsWithCar` in `lib/discovery.mjs` and `verifiedFit` in `lib/finder.mjs` |
| How a price is accepted | `verifiedPrice` in `lib/finder.mjs` |
| How many model calls run at once | `extractionConcurrency` in `lib/finder.mjs` |
| The overall search time limit | `searchBudgetMs` in `lib/finder.mjs` |
| Which shops are searched | `sourceDefinitions` in `lib/discovery.mjs` |
| The search wording for a type of part | `synonyms` and `searchQueries` in `lib/discovery.mjs` |
| Cache lifetimes | `searchTTL` in `lib/finder.mjs`, `ttls` in `lib/store-supabase.mjs` |
| The saved example | `data/catalogue.json` (checked by `npm test`) |

## Tests

`npm test` runs about 180 tests with no network. `npm run eval` prints the search-quality scores. The browser journeys
in `test/*.py` need Python Playwright and are run separately. One test (`build.test.mjs`, uploaded PDF booklet)
needs the Poppler PDF tools, which are not installed on the Windows development machine.
