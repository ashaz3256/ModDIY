-- ModDIY database. Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Accounts themselves live in Supabase Auth (auth.users). This table records each photo scan a user starts
-- and whether it reached a finished 3D car, which is the product's main action.

create table if not exists public.scans (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scan_id       text not null,                      -- id returned by /api/scan
  car_name      text,
  photo_count   smallint check (photo_count between 1 and 10),
  status        text not null default 'uploaded' check (status in ('uploaded', 'model_ready', 'failed', 'sample_shown')),
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,
  unique (user_id, scan_id)
);

-- 'sample_shown': the user uploaded photos and was shown the sample 3D car (no real scan ran).
-- For a project created before that status existed:
--   alter table public.scans drop constraint if exists scans_status_check;
--   alter table public.scans add constraint scans_status_check check (status in ('uploaded', 'model_ready', 'failed', 'sample_shown'));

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
  if random() < 0.02 then delete from public.rate_limits where window_start < now() - interval '2 days'; end if;
  return query select h <= p_limit, h,
    greatest(1, ceil(extract(epoch from (w + make_interval(secs => p_window_seconds) - now())))::int);
end $$;
revoke all on function public.rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, int, int) to service_role;

-- ---- Letters of intent: database-side spam brake for anyone who calls the API directly ----
-- (The website posts through /api/loi, which also rate-limits by IP. Once SUPABASE_SERVICE_ROLE_KEY is set you can
--  close the direct door completely:  revoke insert on public.letters_of_intent from anon, authenticated; )
create or replace function public.loi_brake() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.letters_of_intent where lower(email) = lower(new.email) and created_at > now() - interval '1 day') >= 2 then
    raise exception 'Too many letters from this email today.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists loi_brake on public.letters_of_intent;
create trigger loi_brake before insert on public.letters_of_intent for each row execute function public.loi_brake();

-- ---- "Request my car" (/request-car) ----
create table if not exists public.car_requests (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  make        text not null check (length(make) between 2 and 40),
  model       text not null check (length(model) between 1 and 60),
  year        smallint not null check (year between 1950 and 2100),
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  car_key     text not null,                       -- lower(make|model|year): one request per person per car
  unique (car_key, email)
);
alter table public.car_requests enable row level security;
grant insert on public.car_requests to anon, authenticated;
drop policy if exists "anyone can request a car" on public.car_requests;
create policy "anyone can request a car" on public.car_requests for insert to anon, authenticated with check (true);

-- Public list of the most requested cars. Counts only, never emails.
create or replace function public.top_car_requests(p_limit int default 10)
returns table (make text, model text, year smallint, requests bigint)
language sql security definer set search_path = public stable as $$
  select min(make), min(model), min(year), count(*) from public.car_requests
  group by car_key order by count(*) desc, min(created_at) asc limit least(greatest(p_limit, 1), 50);
$$;
grant execute on function public.top_car_requests(int) to anon, authenticated, service_role;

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
grant insert on public.data_requests to anon, authenticated;
drop policy if exists "anyone can ask about their data" on public.data_requests;
create policy "anyone can ask about their data" on public.data_requests for insert to anon, authenticated with check (status = 'open');

-- ---- Privacy-friendly event counts (no cookies, no IP stored, visitor id is a daily salted hash) ----
create table if not exists public.site_events (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  day         date not null default current_date,
  name        text not null check (name in ('visit','build_started','build_saved','scan_started','scan_finished','letter_signed','car_requested')),
  path        text check (length(path) <= 80),
  ref         text check (length(ref) <= 40),
  visitor     text
);
create index if not exists site_events_day_idx on public.site_events (day, name);
alter table public.site_events enable row level security;  -- no policies: written and read by the server with the service role

create or replace function public.site_stats(p_from date)
returns table (day date, name text, events bigint, visitors bigint)
language sql security definer set search_path = public stable as $$
  select day, name, count(*), count(distinct visitor) from public.site_events where day >= p_from group by day, name order by day;
$$;
revoke all on function public.site_stats(date) from public, anon, authenticated;
grant execute on function public.site_stats(date) to service_role;

-- Letters of intent report (also at /stats and /api/loi/export.csv for the owner):
--   select customer_type, count(*) from public.letters_of_intent group by 1 order by 2 desc;
--   select coalesce(source, '(none)') as source, count(*) from public.letters_of_intent group by 1 order by 2 desc;
