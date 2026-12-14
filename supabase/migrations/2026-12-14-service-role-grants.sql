-- The site's server talks to these tables with the service role key (server only, never sent to a browser).
-- Newer Supabase projects no longer grant table rights to service_role automatically, which showed up as
-- "permission denied for table community_builds" (42501). Safe to run again. Also at the end of schema.sql.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
