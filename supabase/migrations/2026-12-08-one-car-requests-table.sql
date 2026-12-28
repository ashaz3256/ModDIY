-- One table for every "request my car" (docs/CAR_REQUESTS.md).
-- Folds public.scan_car_requests (signed-in requests and scans of unsupported cars) into public.car_requests (the
-- public /request-car form). Safe to run on a database that has both tables, only one, or neither, and safe to run
-- again: every step checks before it changes anything. Run it in the Supabase SQL editor.
-- supabase/schema.sql already contains the same end state, so a database built from that file needs nothing more.

begin;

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

commit;

-- 6. Afterwards, by hand, once the copy has been checked (nothing reads or writes these any more):
--    select count(*) from public.scan_car_requests;
--    select count(*) from public.car_requests where source in ('scan', 'request');
--    drop function if exists public.scan_car_request_counts();
--    drop table if exists public.scan_car_requests;
