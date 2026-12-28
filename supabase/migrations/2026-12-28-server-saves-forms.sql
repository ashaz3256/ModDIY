-- The site's own server saves the forms (letters of intent, quote requests, data requests, the public car request form), and
-- one account can keep a set number of scans, builds and car requests. Nothing is deleted. Safe to run again.
--
-- BEFORE RUNNING: SUPABASE_SERVICE_ROLE_KEY must be set in Vercel, because the server uses it to save the forms. It is set if
-- moddiy.co.uk/stats opens for you when you are logged in. If that page says the key is missing, set it first.
-- Run supabase/schema.sql or the earlier migrations before this one if the tables do not exist yet.

begin;

-- 1. The forms
-- letters are saved by the site's server only (POST /api/loi), with the service key
revoke insert on public.letters_of_intent from anon, authenticated;
drop policy if exists "anyone can sign" on public.letters_of_intent;
-- saved by the site's server only (POST /api/data-requests), with the service key
revoke insert on public.data_requests from anon, authenticated;
drop policy if exists "anyone can ask about their data" on public.data_requests;
-- saved by the site's server only (POST /api/quotes), with the service key
revoke insert on public.quote_requests from anon, authenticated;
drop policy if exists "anyone can ask for quotes" on public.quote_requests;

-- 2. Car requests: a signed-in user adds their own, once per car, under the car's own key
alter table public.car_requests enable row level security;
revoke insert on public.car_requests from anon;
grant insert, select on public.car_requests to authenticated;
drop policy if exists "anyone can request a car" on public.car_requests;
drop policy if exists "own car requests: insert" on public.car_requests;
create policy "own car requests: insert" on public.car_requests for insert to authenticated
  with check (user_id = auth.uid() and email is null and source in ('request', 'scan')
    and car_key = lower(make || '|' || model || '|' || coalesce(year::text, '')));

-- 3. Limits on what one account can keep. Scans and builds need a login
revoke insert on public.scans, public.builds from anon;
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

-- 4. A report on a shop review counts once a month per connection, so its counter is kept for a month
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

commit;

-- What visitors (anon) and signed-in people may still add rows to. Expected: car_requests, scans and builds, for
-- "authenticated" only.
select table_name, grantee from information_schema.role_table_grants
where table_schema = 'public' and privilege_type = 'INSERT' and grantee in ('anon', 'authenticated')
  and table_name in ('letters_of_intent', 'quote_requests', 'data_requests', 'car_requests', 'scans', 'builds')
order by 1, 2;
