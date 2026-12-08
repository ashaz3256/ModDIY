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
grant insert on public.letters_of_intent to anon, authenticated;
drop policy if exists "anyone can sign" on public.letters_of_intent;
create policy "anyone can sign" on public.letters_of_intent for insert to anon, authenticated with check (agreed and (user_id is null or user_id = auth.uid()));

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

-- Car requests (backlog 8 and 13): cars scanned or asked for that have no base model yet. source 'scan' is logged
-- automatically when a scan finds an unsupported car; 'request' comes from the "Request my car" form.
create table if not exists public.scan_car_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  make        text not null check (char_length(make) between 1 and 40),
  model       text not null check (char_length(model) between 1 and 60),
  generation  text check (char_length(generation) <= 40),
  body_shape  text not null default 'other' check (body_shape in ('hatchback','saloon','estate','coupe','convertible','suv','mpv','pickup','van','other')),
  year        smallint check (year between 1950 and 2100),
  source      text not null default 'request' check (source in ('scan', 'request')),
  created_at  timestamptz not null default now()
);
create index if not exists scan_car_requests_model_idx on public.scan_car_requests (lower(make), lower(model));
alter table public.scan_car_requests enable row level security;
grant select, insert on public.scan_car_requests to authenticated;
drop policy if exists "own car requests: read"   on public.scan_car_requests;
drop policy if exists "own car requests: insert" on public.scan_car_requests;
create policy "own car requests: read"   on public.scan_car_requests for select to authenticated using (user_id = auth.uid());
create policy "own car requests: insert" on public.scan_car_requests for insert to authenticated with check (user_id = auth.uid());

-- Demand per model, counting each person once (no user ids or names leave the database). Anyone signed in may read it.
create or replace function public.scan_car_request_counts()
returns table (make text, model text, people bigint, requests bigint, last_at timestamptz)
language sql
security definer
set search_path = public
stable
as $$
  select initcap(lower(make)), initcap(lower(model)), count(distinct user_id), count(*), max(created_at)
  from public.scan_car_requests
  group by lower(make), lower(model), initcap(lower(make)), initcap(lower(model))
  order by count(distinct user_id) desc, max(created_at) desc
  limit 200;
$$;
revoke all on function public.scan_car_request_counts() from public, anon;
grant execute on function public.scan_car_request_counts() to authenticated;
