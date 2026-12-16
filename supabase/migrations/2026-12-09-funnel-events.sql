-- Funnel events: adds parts_opened (the studio handed a build to the parts finder) and part_clicked (a click through to
-- a retailer's listing). Self-contained: creates public.site_events and site_stats() if this database never had them,
-- then widens the list of event names. Safe to run again. supabase/schema.sql has the same end state.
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

commit;
