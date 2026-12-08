-- Two more event names for the 20-user funnel: parts_opened (the studio handed a build to the parts finder) and
-- part_clicked (someone clicked through to a retailer's listing). Safe to run again. supabase/schema.sql has the same
-- end state, so a database built from that file needs nothing more.
begin;
alter table public.site_events drop constraint if exists site_events_name_check;
alter table public.site_events add constraint site_events_name_check
  check (name in ('visit','build_started','build_saved','scan_started','scan_finished','letter_signed','car_requested','parts_opened','part_clicked'));
commit;
