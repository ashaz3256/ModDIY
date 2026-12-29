-- Old data, step 1 of 2: count what is past its date. THIS FILE DELETES NOTHING.
-- The privacy page says fitting quote requests, build emails and waitlist sign-ups go after one year, and letters of intent
-- and car requests after two. The waitlist is kept in build_emails, so the build_emails line counts both.
-- This adds the function that does it and shows what it would delete today. When the counts look right, run step 2
-- (2026-12-28-old-data-2-daily.sql), which does it every night. See docs/OLD_DATA.md. Safe to run again.

-- delete_old_data()      counts only
-- delete_old_data(true)  deletes for good. A quote request takes its rows in fitter_leads with it.
-- A table this database does not have yet is left out of the answer.
create or replace function public.delete_old_data(p_really boolean default false)
returns table (what text, older_than timestamptz, kept bigint, too_old bigint, deleted bigint)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record;
begin
  for r in select * from (values
    ('quote_requests',    interval '1 year'),
    ('letters_of_intent', interval '2 years'),
    ('car_requests',      interval '2 years'),
    ('build_emails',      interval '1 year')
  ) as rules (tbl, keep) loop
    continue when to_regclass('public.' || r.tbl) is null;
    what := r.tbl; older_than := now() - r.keep; deleted := 0;
    execute format('select count(*) filter (where created_at >= $1), count(*) filter (where created_at < $1) from public.%I', r.tbl)
      into kept, too_old using older_than;
    if p_really is true and too_old > 0 then
      execute format('delete from public.%I where created_at < $1', r.tbl) using older_than;
      get diagnostics deleted = row_count;
    end if;
    return next;
  end loop;
end $$;
revoke all on function public.delete_old_data(boolean) from public, anon, authenticated;
grant execute on function public.delete_old_data(boolean) to service_role;

-- The dry run: "too_old" is how many rows step 2 would delete tonight.
select * from public.delete_old_data();
