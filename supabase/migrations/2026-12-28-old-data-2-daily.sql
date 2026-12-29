-- Old data, step 2 of 2: delete it every night. Run step 1 (2026-12-28-old-data-1-check.sql) first and look at its counts.
-- From the next 03:23 UTC this deletes, for good, quote requests, build emails and waitlist sign-ups over a year old, and
-- letters of intent and car requests over two years old. Running it again changes nothing: the job has a name, so there is only ever one.
--   See how it went:  select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
--   Turn it off:      select cron.unschedule('delete-old-data');
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
select cron.schedule('delete-old-data', '23 3 * * *', $$select public.delete_old_data(true)$$);
select jobname, schedule, command, active from cron.job where jobname = 'delete-old-data';
