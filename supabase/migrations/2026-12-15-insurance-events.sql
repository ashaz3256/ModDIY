-- Insurance quote links: one funnel event, insurance_clicked (someone clicked through from the MOT and legal check to
-- an insurer or comparison site, docs/INSURANCE.md). Self-contained for site_events like the other migrations.
-- Safe to run again. supabase/schema.sql has the same end state, so running that whole file also works.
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
alter table public.site_events drop constraint if exists site_events_name_check;
alter table public.site_events add constraint site_events_name_check
  check (name in ('visit','build_started','build_saved','scan_started','scan_finished','letter_signed','car_requested','parts_opened','part_clicked','build_published','build_liked','price_watch_added','price_alert_sent','reg_looked_up','build_priced','build_shared','share_opened','legal_checked','quote_opened','quote_requested','repair_viewed','repair_parts_opened','video_made','video_shared','fitter_signed_up','lead_matched','insurance_clicked'));
commit;
