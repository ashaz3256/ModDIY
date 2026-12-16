-- TikTok video events: video_made (the studio recorded a before/after video of a build) and video_shared (that video
-- was shared or saved). Also site_ref_stats(), which /stats uses to show where visitors came from (?ref=tiktok).
-- Run after the 2026-12-09 migrations. Safe to run again. supabase/schema.sql has the same end state.
begin;
alter table public.site_events drop constraint if exists site_events_name_check;
alter table public.site_events add constraint site_events_name_check
  check (name in ('visit','build_started','build_saved','scan_started','scan_finished','letter_signed','car_requested','parts_opened','part_clicked','build_published','build_liked','price_watch_added','price_alert_sent','reg_looked_up','build_priced','build_shared','share_opened','legal_checked','quote_opened','quote_requested','repair_viewed','repair_parts_opened','video_made','video_shared','fitter_signed_up','lead_matched','insurance_clicked'));

create or replace function public.site_ref_stats(p_from date)
returns table (ref text, name text, events bigint, visitors bigint)
language sql security definer set search_path = public stable as $$
  select ref, name, count(*), count(distinct visitor) from public.site_events where day >= p_from and ref is not null group by ref, name;
$$;
revoke all on function public.site_ref_stats(date) from public, anon, authenticated;
grant execute on function public.site_ref_stats(date) to service_role;
commit;
