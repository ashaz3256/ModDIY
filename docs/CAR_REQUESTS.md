# Car requests: one table, one set of routes

## The problem
The merge left two "request my car" features (docs/INTEGRATION.md, decision 1):

| | Site (public form) | Scan (signed in) |
|---|---|---|
| Table | `public.car_requests` | `public.scan_car_requests` |
| Who | anyone, with an email | a signed-in user (row-level security on `user_id`) |
| Fields | make, model, year, email | make, model, generation, body shape, year (optional), source |
| Duplicates | one row per email per make+model+year | none: every request and every scan made a row |
| Read back | `top_car_requests()`: public top 10 | `scan_car_request_counts()`: people and requests per model |
| Routes | `POST /api/car-requests`, `GET /api/car-requests/top` | `POST /api/scan/car-requests`, `GET /api/scan/car-requests/counts` |

The owner wants one list of demand. Two tables means two lists that never add up.

## The design

### One table: `public.car_requests`
The site's table is kept, because it already has the public insert policy, the deletion path and the owner's stats.
It gains the scan's columns:

| Column | Notes |
|---|---|
| `make`, `model` | as before |
| `year` | now optional (a scan rarely knows it); the public form still requires it |
| `email` | now optional; set by the public form |
| `user_id` | new; defaults to `auth.uid()`, so a signed-in insert fills it; deleted with the user |
| `generation`, `body_shape` | new, from the scan |
| `source` | new: `form` (public page), `request` (the form on /scan), `scan` (logged automatically) |
| `car_key` | `lower(make|model|year)`, with an empty year when it is not known |

Every row names someone: a check requires `email` or `user_id`. One person counts once per car: `unique (car_key, email)`
(as before) and `unique (car_key, user_id)` (new). Inserts use `resolution=ignore-duplicates`, so asking twice is not
an error, it just does not count twice.

Row-level security: anyone may insert a row with no `user_id`, or with their own; a signed-in user may read their own
rows. Nobody else reads the table except through the two functions below and the owner's service key.

### Reading it back
- `top_car_requests(p_limit)`: unchanged signature, now over every source. Public. Counts only, never emails.
- `car_request_counts()`: people and requests per make and model, over every source. Signed-in users only. Replaces
  `scan_car_request_counts()`.

### Routes
- `POST /api/car-requests`
  - with an `email` field: the public form, as before (validation, honeypot, rate limit, `car_requested` event).
  - without one: a signed-in request (the form on /scan). Needs the user's token when accounts are on; saved with that
    token so row-level security applies. With no Supabase settings (local work) it is kept in memory.
- `GET /api/car-requests/top`: public top list, as before.
- `GET /api/car-requests/counts`: signed-in demand per model (was `/api/scan/car-requests/counts`).
- Scans of an unsupported car log a `source = 'scan'` row through the same code as the signed-in request.
- `/api/scan/car-requests` and `/api/scan/car-requests/counts` stay as aliases for one release, so a page cached
  before the deploy still works. Remove them after that.

### Migration
`supabase/migrations/2026-12-08-one-car-requests-table.sql`. Safe on a database that has both tables, one, or
neither, and safe to run twice:
1. Creates `car_requests` if it is missing, then adds the new columns and constraints only if they are missing.
2. Copies every `scan_car_requests` row into `car_requests` (skipping rows that already exist there, and makes
   shorter than the site's 2-character minimum).
3. Replaces the policies and functions.
4. Leaves `scan_car_requests` and `scan_car_request_counts()` in place. Nothing writes to them any more. Drop them by
   hand once the copy has been checked (the SQL is at the end of the file, commented out).

A signed-in visitor adds their own requests; the public form is saved by the server (`2026-12-28-server-saves-forms.sql`). `supabase/schema.sql` is updated to the same end state, so a fresh database needs only that file.

### What it changes for counts
The scan used to count every request and every scan as a row. Now one person counts once per car (per year, when the
year is given). "Requests" in `car_request_counts()` is then the number of distinct car+year rows, which is a better
measure of demand anyway.
