-- ModDIY database. Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Accounts themselves live in Supabase Auth (auth.users). This table records each photo scan a user starts
-- and whether it reached a finished 3D car, which is the product's main action.

create table if not exists public.scans (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scan_id       text not null,                      -- id returned by /api/scan
  car_name      text,
  photo_count   smallint check (photo_count between 1 and 10),
  status        text not null default 'uploaded' check (status in ('uploaded', 'model_ready', 'failed', 'sample_shown', 'analysed', 'build_saved')),
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,
  unique (user_id, scan_id)
);

-- 'sample_shown': the user uploaded photos and was shown the sample 3D car (no real scan ran).
-- 'analysed': the four photos were analysed into a build record. 'build_saved': the user confirmed and saved it.
-- For a project created before these statuses existed:
--   alter table public.scans drop constraint if exists scans_status_check;
--   alter table public.scans add constraint scans_status_check check (status in ('uploaded', 'model_ready', 'failed', 'sample_shown', 'analysed', 'build_saved'));

create index if not exists scans_user_idx on public.scans (user_id, created_at desc);

alter table public.scans enable row level security;

-- Let signed-in users reach the table through the API (row-level security below still limits them to their own rows).
grant usage on schema public to authenticated;
grant select, insert, update on public.scans to authenticated;
revoke insert on public.scans from anon;

-- Each signed-in user can only see and change their own scans.
drop policy if exists "own scans: read"   on public.scans;
drop policy if exists "own scans: insert" on public.scans;
drop policy if exists "own scans: update" on public.scans;
create policy "own scans: read"   on public.scans for select to authenticated using (user_id = auth.uid());
create policy "own scans: insert" on public.scans for insert to authenticated with check (user_id = auth.uid());
create policy "own scans: update" on public.scans for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Traction report (run in the SQL Editor; it is not exposed to the app):
--   select count(*)                                            as accounts from auth.users;
--   select count(distinct user_id)                             as users_who_uploaded from public.scans;
--   select count(distinct user_id)                             as users_with_finished_3d_car from public.scans where status = 'model_ready';
--   select u.email, s.car_name, s.status, s.created_at, s.completed_at
--     from public.scans s join auth.users u on u.id = s.user_id order by s.created_at desc;

-- Letters of intent from /loi. Anyone can sign one; nobody can read them through the API.
-- Read them in the Table Editor or with: select * from public.letters_of_intent order by created_at desc;
create table if not exists public.letters_of_intent (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  user_id        uuid default auth.uid() references auth.users (id) on delete set null,
  full_name      text not null check (length(full_name) between 2 and 120),
  role           text not null check (length(role) between 2 and 120),
  organisation   text check (length(organisation) <= 160),
  email          text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone          text check (length(phone) <= 30),
  customer_type  text not null check (customer_type in ('driver', 'garage', 'retailer', 'club', 'other')),
  intent         text not null check (intent in ('use', 'pay', 'partner', 'recommend')),
  price_gbp      numeric(10, 2) check (price_gbp >= 0),
  price_period   text check (price_period in ('month', 'build', 'year', 'once')),
  notes          text check (length(notes) <= 1000),
  signature      text not null check (lower(trim(signature)) = lower(trim(full_name))),
  agreed         boolean not null check (agreed),
  source         text check (length(source) <= 60)
);
alter table public.letters_of_intent enable row level security;
-- letters are saved by the site's server only (POST /api/loi), with the service key
revoke insert on public.letters_of_intent from anon, authenticated;
drop policy if exists "anyone can sign" on public.letters_of_intent;

-- ---- Builds (docs/BUILD_SCHEMA.md): a base car plus a small JSON record, never a new 3D file ----
-- Safe to run again: it only creates what is missing.

-- Base cars the 3D engine can load. ids match public/models/cars.json.
create table if not exists public.cars (
  id         text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name       text not null,
  supported  boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.cars (id, name) values
  ('vw-golf-mk6', 'VW Golf Mk6'),
  ('bmw-m5-f90', 'BMW M5 F90'),
  ('bmw-1-series-f20', 'BMW 1 Series (F20)')
on conflict (id) do nothing;
alter table public.cars enable row level security;
grant select on public.cars to anon, authenticated;
drop policy if exists "cars: anyone can read" on public.cars;
create policy "cars: anyone can read" on public.cars for select to anon, authenticated using (true);

-- One row per saved build. The server checks the record against the schema before saving (lib/scan/builds.mjs);
-- the database keeps the basics true as well.
create table if not exists public.builds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  car_id      text references public.cars (id),
  source      text not null check (source in ('scan', 'studio')),
  build       jsonb not null check (jsonb_typeof(build) = 'object' and build->>'schema' = '1' and pg_column_size(build) < 16000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists builds_user_idx on public.builds (user_id, created_at desc);
alter table public.builds enable row level security;
grant select, insert, update, delete on public.builds to authenticated;
revoke insert on public.builds from anon;
drop policy if exists "own builds: read"   on public.builds;
drop policy if exists "own builds: insert" on public.builds;
drop policy if exists "own builds: update" on public.builds;
drop policy if exists "own builds: delete" on public.builds;
create policy "own builds: read"   on public.builds for select to authenticated using (user_id = auth.uid());
create policy "own builds: insert" on public.builds for insert to authenticated with check (user_id = auth.uid());
create policy "own builds: update" on public.builds for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own builds: delete" on public.builds for delete to authenticated using (user_id = auth.uid());

-- Daily scan limit (step 6). Scans cost money per call, so each user gets a number per day (SCAN_DAILY_LIMIT on the
-- server, default 10). The count is changed only by use_scan(), which counts one scan for the calling user and
-- returns how many they have used today, or -1 when the limit is reached (nothing is counted then).
-- Users can read their own count; they cannot write it directly.
create table if not exists public.scan_usage (
  user_id  uuid not null references auth.users (id) on delete cascade,
  day      date not null default (now() at time zone 'utc')::date,
  count    integer not null default 0 check (count >= 0),
  primary key (user_id, day)
);
alter table public.scan_usage enable row level security;
grant select on public.scan_usage to authenticated;
drop policy if exists "own scan usage: read" on public.scan_usage;
create policy "own scan usage: read" on public.scan_usage for select to authenticated using (user_id = auth.uid());

create or replace function public.use_scan(day_limit integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  used integer;
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  insert into public.scan_usage (user_id, day, count) values (uid, today, 0) on conflict (user_id, day) do nothing;
  update public.scan_usage set count = count + 1
    where user_id = uid and day = today and count < greatest(day_limit, 0)
    returning count into used;
  return coalesce(used, -1);
end;
$$;
revoke all on function public.use_scan(integer) from public, anon;
grant execute on function public.use_scan(integer) to authenticated;

-- Car requests from signed-in users and from scans of unsupported cars now share public.car_requests with the public
-- form: see the "Request my car" block below and docs/CAR_REQUESTS.md. (This used to create public.scan_car_requests.)
-- =====================================================================================================
-- Site tables (site-polish session). Run this block once in the SQL Editor. It is safe to run again.
-- The server (server.mjs) needs SUPABASE_SERVICE_ROLE_KEY to use most of these. That key is secret: set it only
-- in the Vercel project / your shell, never in a page or in git. Also set OWNER_EMAILS to the owner's login email.
-- =====================================================================================================

-- ---- Rate limits (one helper for every route: lib/site/ratelimit.mjs) ----
-- Fixed windows. rate_limit_hit('loi-ip:abc', 5, 3600) counts a hit and says whether it is still allowed.
create table if not exists public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;  -- no policies: only the service role can touch it

create or replace function public.rate_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns table (ok boolean, n int, retry_after int)
language plpgsql security definer set search_path = public as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  h int;
begin
  insert into public.rate_limits as r (key, window_start, hits) values (p_key, w, 1)
    on conflict (key, window_start) do update set hits = r.hits + 1
    returning r.hits into h;
  if random() < 0.02 then delete from public.rate_limits
    where window_start < now() - case when key like 'report:%' then interval '31 days' else interval '2 days' end; end if;
  return query select h <= p_limit, h,
    greatest(1, ceil(extract(epoch from (w + make_interval(secs => p_window_seconds) - now())))::int);
end $$;
revoke all on function public.rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, int, int) to service_role;

-- ---- Letters of intent: a second brake, in the database ----
-- (The website posts through /api/loi, which also rate-limits by connection.)
create or replace function public.loi_brake() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.letters_of_intent where lower(email) = lower(new.email) and created_at > now() - interval '1 day') >= 2 then
    raise exception 'Too many letters from this email today.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists loi_brake on public.letters_of_intent;
create trigger loi_brake before insert on public.letters_of_intent for each row execute function public.loi_brake();

-- ---- "Request my car": the public /request-car form, the form on /scan and scans of unsupported cars ----
-- One table for all three (docs/CAR_REQUESTS.md). The same steps as
-- supabase/migrations/2026-12-08-one-car-requests-table.sql, so this file brings an older database up to date too.
-- 1. The table, if this database never had the site's version.
create table if not exists public.car_requests (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  make        text not null check (length(make) between 2 and 40),
  model       text not null check (length(model) between 1 and 60),
  year        smallint check (year between 1950 and 2100),
  email       text check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  car_key     text not null,                       -- lower(make|model|year), year empty when unknown
  unique (car_key, email)
);

-- 2. The scan's columns, and year and email made optional (a signed-in request has no email; a scan rarely knows the
--    year). The public form still requires both: lib/site/validate.mjs checks them.
alter table public.car_requests alter column year drop not null;
alter table public.car_requests alter column email drop not null;
alter table public.car_requests add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete cascade;
alter table public.car_requests add column if not exists generation text check (char_length(generation) <= 40);
alter table public.car_requests add column if not exists body_shape text not null default 'other'
  check (body_shape in ('hatchback','saloon','estate','coupe','convertible','suv','mpv','pickup','van','other'));
alter table public.car_requests add column if not exists source text not null default 'form'
  check (source in ('form', 'request', 'scan'));

do $$
begin
  -- every request names someone: an email (public form) or an account (signed in)
  if not exists (select 1 from pg_constraint where conname = 'car_requests_names_someone' and conrelid = 'public.car_requests'::regclass) then
    alter table public.car_requests add constraint car_requests_names_someone check (email is not null or user_id is not null);
  end if;
  -- one signed-in person counts once per car, as one email already does
  if not exists (select 1 from pg_constraint where conname = 'car_requests_car_key_user_id_key' and conrelid = 'public.car_requests'::regclass) then
    alter table public.car_requests add constraint car_requests_car_key_user_id_key unique (car_key, user_id);
  end if;
end $$;
create index if not exists car_requests_model_idx on public.car_requests (lower(make), lower(model));

-- 3. Copy the scan's rows across. A row already copied (same person, same car) is skipped, so running this again adds
--    nothing. Makes shorter than 2 letters are left behind: the shared table does not accept them.
do $$
begin
  if to_regclass('public.scan_car_requests') is not null then
    insert into public.car_requests (created_at, make, model, year, generation, body_shape, source, user_id, car_key)
    select s.created_at, s.make, s.model, s.year, s.generation, s.body_shape, s.source, s.user_id,
           lower(s.make || '|' || s.model || '|' || coalesce(s.year::text, ''))
    from public.scan_car_requests s
    where char_length(s.make) between 2 and 40
    order by s.created_at
    on conflict (car_key, user_id) do nothing;
  end if;
end $$;

-- 4. Who may do what. A signed-in user may add and read their own requests; the public form is saved by the site's
--    server, with the service key.
alter table public.car_requests enable row level security;
revoke insert on public.car_requests from anon;
grant insert, select on public.car_requests to authenticated;
drop policy if exists "anyone can request a car" on public.car_requests;
drop policy if exists "own car requests: insert" on public.car_requests;
create policy "own car requests: insert" on public.car_requests for insert to authenticated
  with check (user_id = auth.uid() and email is null and source in ('request', 'scan')
    and car_key = lower(make || '|' || model || '|' || coalesce(year::text, '')));
drop policy if exists "own car requests: read" on public.car_requests;
create policy "own car requests: read" on public.car_requests for select to authenticated using (user_id = auth.uid());

-- 5. Reading it back. Counts only: no emails or user ids leave the database.
-- Public top list (/request-car), now over every source.
create or replace function public.top_car_requests(p_limit int default 10)
returns table (make text, model text, year smallint, requests bigint)
language sql security definer set search_path = public stable as $$
  select min(make), min(model), min(year), count(*) from public.car_requests
  group by car_key order by count(*) desc, min(created_at) asc limit least(greatest(p_limit, 1), 50);
$$;
grant execute on function public.top_car_requests(int) to anon, authenticated, service_role;

-- Demand per make and model for signed-in users (GET /api/car-requests/counts). Replaces scan_car_request_counts().
create or replace function public.car_request_counts()
returns table (make text, model text, people bigint, requests bigint, last_at timestamptz)
language sql security definer set search_path = public stable as $$
  select initcap(lower(make)), initcap(lower(model)),
         count(distinct coalesce(user_id::text, lower(email))), count(*), max(created_at)
  from public.car_requests
  group by lower(make), lower(model), initcap(lower(make)), initcap(lower(model))
  order by count(distinct coalesce(user_id::text, lower(email))) desc, max(created_at) desc
  limit 200;
$$;
revoke all on function public.car_request_counts() from public, anon;
grant execute on function public.car_request_counts() to authenticated;

-- ---- Deletion and data-access requests from the privacy page ----
create table if not exists public.data_requests (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  kind        text not null check (kind in ('delete', 'export', 'other')),
  details     text check (length(details) <= 1000),
  status      text not null default 'open' check (status in ('open', 'done'))
);
alter table public.data_requests enable row level security;
-- saved by the site's server only (POST /api/data-requests), with the service key
revoke insert on public.data_requests from anon, authenticated;
drop policy if exists "anyone can ask about their data" on public.data_requests;

-- ---- Limits on what one account can keep ----
-- How much one person can keep. The rows are their own; this stops one account from filling the database. Works on the
-- pages' own writes too, so the numbers are far above real use. The server (no user of its own) is not limited.
create or replace function public.own_rows_cap() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare n bigint;
begin
  if auth.uid() is null then return new; end if;
  new.created_at := now();
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name) into n using auth.uid();
  if n >= tg_argv[0]::int then
    raise exception 'You have reached the limit of % saved here. Delete one you no longer need first.', tg_argv[0] using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.own_rows_cap() from public, anon, authenticated;
drop trigger if exists own_rows_cap on public.scans;
create trigger own_rows_cap before insert on public.scans for each row execute function public.own_rows_cap(500);
drop trigger if exists own_rows_cap on public.builds;
create trigger own_rows_cap before insert on public.builds for each row execute function public.own_rows_cap(200);
drop trigger if exists own_rows_cap on public.car_requests;
create trigger own_rows_cap before insert on public.car_requests for each row execute function public.own_rows_cap(100);

-- "not valid": checked for every new or changed row, without failing on an old one
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'scans_short_text' and conrelid = 'public.scans'::regclass) then
    alter table public.scans add constraint scans_short_text check (length(scan_id) <= 80 and length(car_name) <= 80) not valid;
  end if;
end $$;

-- ---- Privacy-friendly event counts (no cookies, no IP stored, visitor id is a daily salted hash) ----
create table if not exists public.site_events (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  day         date not null default current_date,
  name        text not null check (name in ('visit','build_started','build_saved','scan_started','scan_finished','letter_signed','car_requested','parts_opened','part_clicked','build_published','build_liked','price_watch_added','price_alert_sent','reg_looked_up','build_priced','build_shared','share_opened','legal_checked','quote_opened','quote_requested','repair_viewed','repair_parts_opened','video_made','video_shared','fitter_signed_up','lead_matched','insurance_clicked')),
  path        text check (length(path) <= 80),
  ref         text check (length(ref) <= 40),
  visitor     text
);
create index if not exists site_events_day_idx on public.site_events (day, name);
-- a database made before the funnel events were added gets the wider list too (migrations/2026-12-09-funnel-events.sql,
-- then migrations/2026-12-09-share-cost-events.sql and migrations/2026-12-09-quote-requests.sql)
alter table public.site_events drop constraint if exists site_events_name_check;
alter table public.site_events add constraint site_events_name_check
  check (name in ('visit','build_started','build_saved','scan_started','scan_finished','letter_signed','car_requested','parts_opened','part_clicked','build_published','build_liked','price_watch_added','price_alert_sent','reg_looked_up','build_priced','build_shared','share_opened','legal_checked','quote_opened','quote_requested','repair_viewed','repair_parts_opened','video_made','video_shared','fitter_signed_up','lead_matched','insurance_clicked'));
alter table public.site_events enable row level security;  -- no policies: written and read by the server with the service role

create or replace function public.site_stats(p_from date)
returns table (day date, name text, events bigint, visitors bigint)
language sql security definer set search_path = public stable as $$
  select day, name, count(*), count(distinct visitor) from public.site_events where day >= p_from group by day, name order by day;
$$;
revoke all on function public.site_stats(date) from public, anon, authenticated;
grant execute on function public.site_stats(date) to service_role;

-- visits and events by source (?ref=tiktok, ?ref=insta...), for /stats: where people come from
create or replace function public.site_ref_stats(p_from date)
returns table (ref text, name text, events bigint, visitors bigint)
language sql security definer set search_path = public stable as $$
  select ref, name, count(*), count(distinct visitor) from public.site_events where day >= p_from and ref is not null group by ref, name;
$$;
revoke all on function public.site_ref_stats(date) from public, anon, authenticated;
grant execute on function public.site_ref_stats(date) to service_role;

-- Letters of intent report (also at /stats and /api/loi/export.csv for the owner):
--   select customer_type, count(*) from public.letters_of_intent group by 1 order by 2 desc;
--   select coalesce(source, '(none)') as source, count(*) from public.letters_of_intent group by 1 order by 2 desc;

-- ==============================================================================================-- Community builds feed and price-drop alerts (lib/community.mjs, lib/price-watch.mjs). Safe to run again.
-- Also in supabase/migrations/2026-12-09-community-price-alerts.sql, for a database that already has the rest.
-- =====================================================================================================

-- ---- Community builds: a studio build someone chose to make public. No name, email or plate is stored with it. ----
create table if not exists public.community_builds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,   -- never sent to the browser
  car_name    text not null check (length(car_name) between 2 and 60),
  car_key     text not null check (length(car_key) <= 60),                   -- lower-case name, for the car filter
  title       text check (length(title) <= 60),
  picks       jsonb not null check (jsonb_typeof(picks) = 'object' and pg_column_size(picks) < 4000),
  image       text check (image is null or (length(image) <= 300000 and image like 'data:image/jpeg;base64,%')),
  has_image   boolean generated always as (image is not null) stored,
  hidden      boolean not null default false,
  hidden_by   text check (hidden_by in ('owner', 'moderator')),
  like_count  integer not null default 0 check (like_count >= 0),
  created_at  timestamptz not null default now()
);
create index if not exists community_builds_feed_idx on public.community_builds (hidden, created_at desc);
create index if not exists community_builds_car_idx on public.community_builds (car_key, created_at desc);
create index if not exists community_builds_user_idx on public.community_builds (user_id, created_at desc);
alter table public.community_builds enable row level security;

create table if not exists public.community_likes (
  build_id    uuid not null references public.community_builds (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (build_id, user_id)
);
create index if not exists community_likes_user_idx on public.community_likes (user_id);
alter table public.community_likes enable row level security;

-- keeps community_builds.like_count in step with community_likes
create or replace function public.community_like_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then update public.community_builds set like_count = like_count + 1 where id = new.build_id;
  elsif tg_op = 'DELETE' then update public.community_builds set like_count = greatest(like_count - 1, 0) where id = old.build_id;
  end if;
  return null;
end;
$$;
drop trigger if exists community_likes_count on public.community_likes;
create trigger community_likes_count after insert or delete on public.community_likes
  for each row execute function public.community_like_count();

-- cars that have visible posts, for the feed's filter
create or replace function public.community_cars(p_limit integer default 40)
returns table (car_key text, car_name text, posts bigint)
language sql security definer set search_path = public stable as $$
  select car_key, min(car_name), count(*) from public.community_builds where not hidden
  group by car_key order by count(*) desc, car_key limit least(greatest(p_limit, 1), 100);
$$;
revoke all on function public.community_cars(integer) from public, anon, authenticated;
grant execute on function public.community_cars(integer) to service_role;

-- ---- Price-drop alerts: one row per part a signed-in user watches ----
create table if not exists public.price_watches (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  email              text not null check (length(email) <= 320),            -- copied from the login, for the alert email
  product_id         text not null check (product_id ~ '^[a-f0-9]{32}$'),
  product_name       text check (length(product_name) <= 200),
  retailer           text check (length(retailer) <= 80),
  url                text not null check (url ~ '^https?://' and length(url) <= 2000),
  car                text not null check (length(car) <= 180),
  mod                text not null check (length(mod) <= 180),
  search_key         text not null check (length(search_key) <= 400),
  start_pence        integer not null check (start_pence > 0),
  last_pence         integer not null check (last_pence > 0),              -- the price we last told them about
  active             boolean not null default true,
  unsubscribe_token  uuid not null default gen_random_uuid() unique,
  last_checked_at    timestamptz,
  last_alert_at      timestamptz,
  last_alert_pence   integer,
  last_alert_url     text check (length(last_alert_url) <= 2000),
  last_alert_name    text check (length(last_alert_name) <= 200),
  created_at         timestamptz not null default now(),
  unique (user_id, product_id)
);
create index if not exists price_watches_due_idx on public.price_watches (active, last_checked_at nulls first);
alter table public.price_watches enable row level security;
-- ---- Fitting quote requests from the studio ("Get fitting quotes", docs/QUOTES.md) ----
-- Anyone can send one; nobody can read them through the API. The server saves them with the service key and the owner
-- reads them on /stats. Safe to run again: it only creates what is missing.
create table if not exists public.quote_requests (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid default auth.uid() references auth.users (id) on delete set null,
  name        text not null check (length(name) between 2 and 120),
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone       text check (length(phone) <= 30),
  postcode    text not null check (postcode ~ '^[A-Z]{1,2}[0-9][A-Z0-9]? [0-9][A-Z]{2}$'),
  car         text not null check (length(car) between 2 and 80),
  mods        jsonb not null check (jsonb_typeof(mods) = 'array' and jsonb_array_length(mods) between 1 and 25),
  timing      text not null default 'later' check (timing in ('asap', 'month', 'later')),
  notes       text check (length(notes) <= 1000),
  contact_ok  boolean not null check (contact_ok),
  source      text check (length(source) <= 60),
  status      text not null default 'new' check (status in ('new', 'contacted', 'quoted', 'booked', 'closed')),
  owner_note  text check (length(owner_note) <= 1000)
);
create index if not exists quote_requests_created_idx on public.quote_requests (created_at desc);
alter table public.quote_requests enable row level security;
-- saved by the site's server only (POST /api/quotes), with the service key
revoke insert on public.quote_requests from anon, authenticated;
drop policy if exists "anyone can ask for quotes" on public.quote_requests;

-- ---- Mod fitters and the leads passed to them ("Get this fitted near me", docs/FITTERS.md) ----
-- Shops sign up on /fitters and start as 'pending'; the owner checks them and switches them on at /stats. Leads link a
-- request to a shop. Nobody can read either table through the API: the server uses the service key. Nothing here
-- charges anyone; billed_at is the owner's own note that a lead was invoiced by hand. Safe to run again.
alter table public.quote_requests add column if not exists share_ok boolean not null default false;

create table if not exists public.fitters (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  business_name  text not null check (length(business_name) between 2 and 120),
  contact_name   text not null check (length(contact_name) between 2 and 120),
  email          text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone          text check (length(phone) <= 30),
  link           text check (length(link) <= 200),
  postcode       text not null check (postcode ~ '^[A-Z]{1,2}[0-9][A-Z0-9]? [0-9][A-Z]{2}$'),
  areas          text[] not null default '{}' check (cardinality(areas) <= 40),
  trades         text[] not null check (cardinality(trades) between 1 and 9 and trades <@ array['wrap','tint','wheels','suspension','bodykit','lighting','interior','audio','tuning']),
  notes          text check (length(notes) <= 1000),
  agreed         boolean not null check (agreed),
  status         text not null default 'pending' check (status in ('pending', 'active', 'paused')),
  owner_note     text check (length(owner_note) <= 1000)
);
create index if not exists fitters_status_idx on public.fitters (status);
alter table public.fitters enable row level security;  -- no policies: written and read by the server with the service role

create table if not exists public.fitter_leads (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  quote_id    uuid not null references public.quote_requests (id) on delete cascade,
  fitter_id   uuid not null references public.fitters (id) on delete cascade,
  trades      text[] not null default '{}',
  sent_via    text check (sent_via in ('email', 'manual')),
  sent_at     timestamptz,
  billed_at   timestamptz,
  unique (quote_id, fitter_id)
);
create index if not exists fitter_leads_fitter_idx on public.fitter_leads (fitter_id, created_at desc);
alter table public.fitter_leads enable row level security;  -- no policies: server only

-- ---- Public shop pages for mod fitters: profile, prices, finished builds and driver reviews (docs/SHOP_PAGES.md) ----
-- An active, listed shop gets a page at /shops/<slug>. The shop edits it at /my-shop after logging in with the email it
-- signed up with. Reviews come from signed-in drivers with a confirmed email, one per driver per shop; reports hide a
-- review until the owner looks at it on /stats. Server only (service key), like fitters. Safe to run again.
alter table public.fitters add column if not exists slug text;
alter table public.fitters add column if not exists about text check (length(about) <= 800);
alter table public.fitters add column if not exists prices jsonb not null default '{}';
alter table public.fitters add column if not exists show_phone boolean not null default false;
alter table public.fitters add column if not exists listed boolean not null default true;
update public.fitters set slug = trim(both '-' from regexp_replace(lower(business_name), '[^a-z0-9]+', '-', 'g')) || '-' || left(id::text, 4)
  where slug is null;
create unique index if not exists fitters_slug_idx on public.fitters (slug);

create table if not exists public.fitter_builds (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  fitter_id   uuid not null references public.fitters (id) on delete cascade,
  title       text not null check (length(title) between 2 and 80),
  car         text check (length(car) <= 60),
  trades      text[] not null default '{}',
  image       text not null check (length(image) <= 400000),
  hidden      boolean not null default false
);
create index if not exists fitter_builds_fitter_idx on public.fitter_builds (fitter_id, created_at desc);
alter table public.fitter_builds enable row level security;  -- no policies: server only

create table if not exists public.fitter_reviews (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  fitter_id      uuid not null references public.fitters (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  reviewer_name  text check (length(reviewer_name) <= 40),
  rating         int not null check (rating between 1 and 5),
  body           text not null check (length(body) between 20 and 1000),
  car            text check (length(car) <= 60),
  verified       boolean not null default false,
  reports        int not null default 0,
  hidden         boolean not null default false,
  hidden_by      text check (hidden_by in ('reports', 'owner', 'cleared')),
  reply          text check (length(reply) <= 600),
  replied_at     timestamptz,
  unique (fitter_id, user_id)
);
create index if not exists fitter_reviews_fitter_idx on public.fitter_reviews (fitter_id, created_at desc);
alter table public.fitter_reviews enable row level security;  -- no policies: server only
grant select, insert, update, delete on public.fitter_builds, public.fitter_reviews to service_role;

-- =====================================================================================================
-- Build diaries (lib/diary.mjs, docs/DIARY.md). Safe to run again.
-- Also in supabase/migrations/2026-12-15-build-diaries.sql, for a database that already has the rest.
-- =====================================================================================================

-- ---- One diary per car. Private until its owner makes it public. No name, email or plate is stored with it. ----
create table if not exists public.build_diaries (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,   -- never sent to the browser
  car_name      text not null check (length(car_name) between 2 and 60),
  car_key       text not null check (length(car_key) <= 60),
  title         text check (length(title) <= 60),
  is_public     boolean not null default false,
  plan          text check (length(plan) <= 1500),                              -- a /b share link's query string
  community_id  uuid references public.community_builds (id) on delete set null,
  entry_count   integer not null default 0 check (entry_count >= 0),          -- kept in step by a trigger
  total_pence   bigint not null default 0 check (total_pence >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists build_diaries_user_idx on public.build_diaries (user_id, updated_at desc);
create index if not exists build_diaries_community_idx on public.build_diaries (community_id) where is_public;
alter table public.build_diaries enable row level security;  -- no policies: written and read by the server with the service role

-- ---- Each mod logged in a diary. The photo was checked for plates in the browser before upload. ----
create table if not exists public.diary_entries (
  id          uuid primary key default gen_random_uuid(),
  diary_id    uuid not null references public.build_diaries (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  title       text not null check (length(title) between 2 and 80),
  category    text check (length(category) <= 30),
  note        text check (length(note) <= 1000),
  cost_pence  integer check (cost_pence between 0 and 10000000),
  done_on     date not null,
  photo       text check (photo is null or (length(photo) <= 400000 and photo like 'data:image/jpeg;base64,%')),
  has_photo   boolean generated always as (photo is not null) stored,
  created_at  timestamptz not null default now()
);
create index if not exists diary_entries_diary_idx on public.diary_entries (diary_id, done_on, created_at);
alter table public.diary_entries enable row level security;  -- no policies: server only

-- keeps build_diaries.entry_count, total_pence and updated_at in step with diary_entries
create or replace function public.diary_totals() returns trigger
language plpgsql security definer set search_path = public as $$
declare d uuid := coalesce(new.diary_id, old.diary_id);
begin
  update public.build_diaries b set
    entry_count = (select count(*) from public.diary_entries e where e.diary_id = d),
    total_pence = (select coalesce(sum(cost_pence), 0) from public.diary_entries e where e.diary_id = d),
    updated_at  = now()
  where b.id = d;
  return null;
end $$;
drop trigger if exists diary_entries_totals on public.diary_entries;
create trigger diary_entries_totals after insert or update or delete on public.diary_entries
  for each row execute function public.diary_totals();
revoke all on function public.diary_totals() from public, anon, authenticated;

-- =====================================================================================================
-- Refer a friend: invite links (also supabase/migrations/2026-12-15-referrals.sql). Adds no event names. Safe to run again.
-- ==============================================================================================
-- =====================================================================================================
-- ---- Refer a friend (lib/referrals.mjs, docs/REFERRALS.md): one random invite code per driver, and which driver's link
-- brought each new account in. Server only (service key), like the diaries. Deleting an account removes both. ----
create table if not exists public.referral_codes (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  code        text not null unique check (code ~ '^[a-z0-9]{8}$'),
  created_at  timestamptz not null default now()
);
alter table public.referral_codes enable row level security;  -- no policies: server only

create table if not exists public.referrals (
  referred_id uuid primary key references auth.users (id) on delete cascade,   -- one credit per new account
  referrer_id uuid not null references auth.users (id) on delete cascade,
  code        text not null check (code ~ '^[a-z0-9]{8}$'),
  created_at  timestamptz not null default now(),
  check (referred_id <> referrer_id)
);
create index if not exists referrals_referrer_idx on public.referrals (referrer_id);
alter table public.referrals enable row level security;  -- no policies: server only

-- =====================================================================================================
-- Email me this build (supabase/migrations/2026-12-15-build-emails.sql)
-- =====================================================================================================
create table if not exists public.build_emails (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  email           text not null check (length(email) between 5 and 200),
  car             text check (length(car) <= 80),
  mods            jsonb not null default '[]'::jsonb,
  share_query     text check (length(share_query) <= 1500),
  parts_query     text check (length(parts_query) <= 1500),
  cost_pence      integer check (cost_pence between 0 and 10000000),
  marketing_ok    boolean not null default false,
  source          text check (length(source) <= 60),
  token           uuid not null unique default gen_random_uuid(),
  emailed_at      timestamptz,
  unsubscribed_at timestamptz
);
create index if not exists build_emails_created_idx on public.build_emails (created_at desc);
create index if not exists build_emails_email_idx on public.build_emails (lower(email));
alter table public.build_emails enable row level security;  -- no policies: server only (service role)
grant select, insert, update, delete on public.build_emails to service_role;

-- =====================================================================================================
-- Finder cache (also supabase/finder-cache.sql): saved search results, product records and guides that must survive
-- Vercel cold starts. Server only (service-role key); row-level security on with no policies.
create table if not exists public.finder_cache (
  kind        text        not null,
  id          text        not null check (id ~ '^[a-f0-9]{32}$'),
  value       jsonb       not null,
  expires_at  timestamptz not null,
  updated_at  timestamptz not null default now(),
  primary key (kind, id)
);
alter table public.finder_cache enable row level security;
create index if not exists finder_cache_expires_idx on public.finder_cache (expires_at);

-- =====================================================================================================
-- Car library off switch (lib/cars.mjs, docs/CAR_LIBRARY.md): a car the owner has taken down has a row with enabled = false.
-- No row means the car is on. Server only: row-level security is on with no policies.
create table if not exists public.car_flags (
  slug        text        primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  enabled     boolean     not null default true,
  updated_at  timestamptz not null default now()
);
alter table public.car_flags enable row level security;
grant select, insert, update, delete on public.car_flags to service_role;

-- =====================================================================================================
-- ---- Car pages: a public profile for a car. Row-level security is on with no policies, so only the server reaches these ----
create table if not exists public.car_pages (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,   -- never sent to the browser
  handle          text not null unique check (handle ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(handle) between 3 and 30),
  name            text not null check (length(name) between 2 and 40),
  car_name        text not null check (length(car_name) between 2 and 60),
  car_key         text not null check (length(car_key) <= 60),
  bio             text check (length(bio) <= 300),
  year            integer check (year between 1900 and 2100),
  bhp             integer check (bhp between 1 and 3000),
  engine          text check (length(engine) <= 40),
  colour          text check (length(colour) <= 30),
  diary_id        uuid references public.build_diaries (id) on delete set null,
  status          text not null default 'public' check (status in ('public', 'hidden', 'removed')),   -- hidden by its owner, removed by ModDIY
  follower_count  integer not null default 0,                                    -- both counts are kept in step by triggers
  post_count      integer not null default 0,
  created_at      timestamptz not null default now()
);
create index if not exists car_pages_user_idx on public.car_pages (user_id);
create index if not exists car_pages_top_idx on public.car_pages (follower_count desc, created_at desc) where status = 'public';
alter table public.car_pages enable row level security;

create table if not exists public.car_posts (
  id             uuid primary key default gen_random_uuid(),
  page_id        uuid not null references public.car_pages (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  body           text check (length(body) <= 1000),
  mod_title      text check (length(mod_title) <= 80),
  mod_pence      integer check (mod_pence between 0 and 10000000),
  hidden         boolean not null default false,                                  -- reported by three people, waiting for a check
  like_count     integer not null default 0,
  comment_count  integer not null default 0,
  created_at     timestamptz not null default now()
);
create index if not exists car_posts_page_idx on public.car_posts (page_id, created_at desc);
create index if not exists car_posts_new_idx on public.car_posts (created_at desc) where not hidden;
alter table public.car_posts enable row level security;

create table if not exists public.car_photos (
  id          uuid primary key default gen_random_uuid(),
  page_id     uuid not null references public.car_pages (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('cover', 'avatar', 'post')),
  post_id     uuid references public.car_posts (id) on delete cascade,
  data        text not null check (length(data) <= 400000 and data like 'data:image/jpeg;base64,%'),
  state       text not null default 'waiting' check (state in ('waiting', 'ok')),   -- nobody else sees it until the site owner has
  created_at  timestamptz not null default now(),
  check ((kind = 'post') = (post_id is not null))
);
create index if not exists car_photos_page_idx on public.car_photos (page_id, created_at desc);
create index if not exists car_photos_post_idx on public.car_photos (post_id);
create index if not exists car_photos_waiting_idx on public.car_photos (created_at) where state = 'waiting';
alter table public.car_photos enable row level security;

create table if not exists public.car_post_likes (
  post_id     uuid not null references public.car_posts (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.car_post_likes enable row level security;

create table if not exists public.car_follows (
  page_id     uuid not null references public.car_pages (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (page_id, user_id)
);
create index if not exists car_follows_user_idx on public.car_follows (user_id);
alter table public.car_follows enable row level security;

create table if not exists public.car_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.car_posts (id) on delete cascade,
  page_id     uuid not null references public.car_pages (id) on delete cascade,   -- the car that wrote it
  user_id     uuid not null references auth.users (id) on delete cascade,
  body        text not null check (length(body) between 1 and 500),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists car_comments_post_idx on public.car_comments (post_id, created_at);
alter table public.car_comments enable row level security;

create table if not exists public.car_reports (
  kind        text not null check (kind in ('page', 'post', 'comment')),
  target_id   uuid not null,
  user_id     uuid not null references auth.users (id) on delete cascade,
  reason      text check (length(reason) <= 200),
  created_at  timestamptz not null default now(),
  primary key (kind, target_id, user_id)
);
alter table public.car_reports enable row level security;

-- keeps follower_count, post_count, like_count and comment_count in step
create or replace function public.car_page_counts() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'car_follows' then
    update public.car_pages p set follower_count = (select count(*) from public.car_follows f where f.page_id = p.id) where p.id = coalesce(new.page_id, old.page_id);
  elsif tg_table_name = 'car_posts' then
    update public.car_pages p set post_count = (select count(*) from public.car_posts t where t.page_id = p.id and not t.hidden) where p.id = coalesce(new.page_id, old.page_id);
  elsif tg_table_name = 'car_post_likes' then
    update public.car_posts t set like_count = (select count(*) from public.car_post_likes l where l.post_id = t.id) where t.id = coalesce(new.post_id, old.post_id);
  else
    update public.car_posts t set comment_count = (select count(*) from public.car_comments c where c.post_id = t.id and not c.hidden) where t.id = coalesce(new.post_id, old.post_id);
  end if;
  return null;
end $$;
drop trigger if exists car_follows_count on public.car_follows;
create trigger car_follows_count after insert or delete on public.car_follows for each row execute function public.car_page_counts();
drop trigger if exists car_posts_count on public.car_posts;
create trigger car_posts_count after insert or delete or update of hidden on public.car_posts for each row execute function public.car_page_counts();
drop trigger if exists car_post_likes_count on public.car_post_likes;
create trigger car_post_likes_count after insert or delete on public.car_post_likes for each row execute function public.car_page_counts();
drop trigger if exists car_comments_count on public.car_comments;
create trigger car_comments_count after insert or delete or update of hidden on public.car_comments for each row execute function public.car_page_counts();
revoke all on function public.car_page_counts() from public, anon, authenticated;

-- posts, newest first: one car's, the cars someone follows (and their own), or everybody's
create or replace function public.car_feed(p_page uuid default null, p_follower uuid default null, p_before timestamptz default null, p_limit integer default 15)
returns setof public.car_posts language sql stable security definer set search_path = public, pg_temp as $$
  select t.* from public.car_posts t join public.car_pages p on p.id = t.page_id
  where not t.hidden
    and case when p_page is null then p.status = 'public' else t.page_id = p_page end
    and (p_follower is null or p.user_id = p_follower or exists (select 1 from public.car_follows f where f.page_id = p.id and f.user_id = p_follower))
    and (p_before is null or t.created_at < p_before)
  order by t.created_at desc limit least(greatest(p_limit, 1), 50);
$$;
revoke all on function public.car_feed(uuid, uuid, timestamptz, integer) from public, anon, authenticated;

grant select, insert, update, delete on public.car_pages, public.car_posts, public.car_photos, public.car_post_likes, public.car_follows, public.car_comments, public.car_reports to service_role;
grant execute on function public.car_page_counts(), public.car_feed(uuid, uuid, timestamptz, integer) to service_role;

-- Rights for the server's service role key (supabase/migrations/2026-12-14-service-role-grants.sql). Keep this last.
-- =====================================================================================================
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- ---- Old data goes when the privacy page says it does (docs/OLD_DATA.md) ----
-- This only adds the function. The nightly job is turned on by supabase/migrations/2026-12-28-old-data-2-daily.sql.
-- delete_old_data()      counts only
-- delete_old_data(true)  deletes for good. A quote request takes its rows in fitter_leads with it.
-- A table this database does not have yet is left out of the answer.
create or replace function public.delete_old_data(p_really boolean default false)
returns table (what text, older_than timestamptz, kept bigint, too_old bigint, deleted bigint)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record;
begin
  for r in select * from (values
    ('quote_requests',    interval '1 year'),
    ('letters_of_intent', interval '2 years'),
    ('car_requests',      interval '2 years'),
    ('build_emails',      interval '1 year')
  ) as rules (tbl, keep) loop
    continue when to_regclass('public.' || r.tbl) is null;
    what := r.tbl; older_than := now() - r.keep; deleted := 0;
    execute format('select count(*) filter (where created_at >= $1), count(*) filter (where created_at < $1) from public.%I', r.tbl)
      into kept, too_old using older_than;
    if p_really is true and too_old > 0 then
      execute format('delete from public.%I where created_at < $1', r.tbl) using older_than;
      get diagnostics deleted = row_count;
    end if;
    return next;
  end loop;
end $$;
revoke all on function public.delete_old_data(boolean) from public, anon, authenticated;
grant execute on function public.delete_old_data(boolean) to service_role;

