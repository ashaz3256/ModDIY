-- MOT check and fitting quotes: adds the quote_requests table and three funnel events (legal_checked: the MOT and
-- legal check was opened; quote_opened: the quote form was opened; quote_requested: a request was sent; repair_viewed: a repair job was opened on /repairs; repair_parts_opened: live part prices were opened from /repairs).
-- Self-contained like 2026-12-09-funnel-events.sql: creates public.site_events and site_stats() if this database never
-- had them. Safe to run again. supabase/schema.sql has the same end state, so running that whole file also works.
begin;

create table if not exists public.site_events (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  day         date not null default current_date,
  name        text not null,
  path        text check (length(path) <= 80),
  ref         text check (length(ref) <= 40),
  visitor     text
);
create index if not exists site_events_day_idx on public.site_events (day, name);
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
grant insert on public.quote_requests to anon, authenticated;
drop policy if exists "anyone can ask for quotes" on public.quote_requests;
create policy "anyone can ask for quotes" on public.quote_requests for insert to anon, authenticated
  with check (contact_ok and status = 'new' and owner_note is null and (user_id is null or user_id = auth.uid()));

commit;
