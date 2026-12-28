# Rate limits

One helper, `lib/site/ratelimit.mjs`, for any route that costs money or invites spam. Limits are stored in Supabase,
so they hold across Vercel instances and cold starts. Without Supabase they fall back to memory in the running process.

## Use it

```js
import { createSupabase } from './lib/site/supabase.mjs';
import { createRateLimiter, clientId } from './lib/site/ratelimit.mjs';

const limiter = createRateLimiter(createSupabase());          // once, at start-up

const r = await limiter.hit('preview:' + clientId(req), { limit: 10, windowSec: 3600 });
if (!r.ok) return new Response(JSON.stringify({ error: 'Too many tries. Wait ' + r.retryAfter + ' seconds.' }), { status: 429 });
```

- `key`: free text. Use `<action>:<who>`. `clientId(req)` gives a salted, one-way hash of the caller's IP (it reads
  `x-vercel-forwarded-for`, then `x-forwarded-for`, then the socket). For per-account limits use the Supabase user id.
  For per-email limits hash the email first, so no plain email lands in the table.
- `limit` and `windowSec`: fixed windows (for example 5 per 3600 seconds).
- Returns `{ ok, hits, retryAfter }`. `retryAfter` is in seconds.
- Inside `lib/site/routes.mjs` there is a shortcut, `limit(req, action, n, windowSec)`, which throws a 429 with a
  friendly message.

Web-standard handlers (`lib/studio/*.js`) get `x-forwarded-for` from server.mjs, so `clientId({ headers: Object.fromEntries(request.headers) })` works there.

## Set it up

1. Run the "Site tables" block at the bottom of `supabase/schema.sql`. It creates `rate_limits` and the
   `rate_limit_hit(key, limit, window_seconds)` function. Only the service role can call it.
2. Set `SUPABASE_SERVICE_ROLE_KEY` on the server (Vercel project settings). This key is secret. Never put it in a page.
3. Optional: set `RATE_LIMIT_SALT` to any random string so the IP hashes cannot be guessed from a list of IPs.

If the key is missing or the function is not created yet, the helper quietly uses memory. Check `/stats` or the
Supabase table `rate_limits` to confirm that rows appear.

## Limits in use

| Route | Limit |
| --- | --- |
| `POST /api/preview` (AI pictures) | 3 a day without an account, 15 with one, 60 for the whole site (`PREVIEW_DAILY_MAX`). See docs/PHOTO_PREVIEW.md |
| `POST /api/search` (live part searches) | 40 an hour and 80 a day per connection, 200 a day for the whole site (`SEARCH_DAILY_MAX`). A saved answer is not counted |
| `POST /api/fitment`, `/api/guide`, `/api/help` | counted together: 30 an hour and 100 a day per connection, 500 a day for the whole site (`FINDER_AI_DAILY_MAX`) |
| `POST /api/guide-help` | 20 an hour per connection, 500 a day for the whole site |
| `POST /api/scan/analyse` | 10 a day per account (`SCAN_DAILY_LIMIT`), 100 a day for the whole site (`SCAN_SITE_DAILY_MAX`) |
| `POST /api/quote-check/car`, `/api/scan/reg` (number plates) | counted together: 60 an hour per connection, 1,500 an hour for the whole site |
| `POST /api/builds` | 60 an hour per connection, and 200 saved builds per account (a database trigger; also 500 scans and 100 car requests) |
| `POST /api/build-emails` | 6 an hour per connection, 4 a day per address, 200 a day for the whole site |
| `POST /api/loi` | 5 per hour per connection, 2 per day per email (plus a database trigger: 2 per day per email) |
| `POST /api/car-requests` | 8 per hour per connection; one request per email per car |
| `POST /api/data-requests` | 5 per hour per connection |
| `POST /api/account/delete` | 5 per hour per connection |
| `POST /api/events` | 120 per minute per connection |

Old rows are cleared automatically (about 1 call in 50 deletes windows older than two days; a report on a shop review counts once a month, so its row is kept for 31 days).
