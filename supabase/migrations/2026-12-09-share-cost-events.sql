-- Share and cost events: adds reg_looked_up (a number plate lookup answered), build_priced (the finder priced a whole
-- build), build_shared (the owner shared a build: picture saved, shared or link copied) and share_opened (someone opened a
-- shared build link). Run after 2026-12-09-funnel-events.sql. Safe to run again. supabase/schema.sql has the same end state.
begin;
alter table public.site_events drop constraint if exists site_events_name_check;
alter table public.site_events add constraint site_events_name_check
  check (name in ('visit','build_started','build_saved','scan_started','scan_finished','letter_signed','car_requested','parts_opened','part_clicked','build_published','build_liked','price_watch_added','price_alert_sent','reg_looked_up','build_priced','build_shared','share_opened','legal_checked','quote_opened','quote_requested','repair_viewed','repair_parts_opened','video_made','video_shared','fitter_signed_up','lead_matched','insurance_clicked'));
commit;
