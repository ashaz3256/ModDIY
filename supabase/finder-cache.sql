-- Finder cache: product records, matched guides and recent listing URLs that must survive Vercel cold starts.
-- Run once in the Supabase SQL Editor. Nothing here is user data: it is public retailer information.
--
-- Access is from the server only, with the service-role key (SUPABASE_SERVICE_ROLE_KEY, never sent to a browser).
-- Row-level security is on and there are deliberately NO policies, so the anon and authenticated roles can read
-- and write nothing through the public API. The service role bypasses row-level security.

create table if not exists public.finder_cache (
  kind        text        not null,
  id          text        not null check (id ~ '^[a-f0-9]{32}$'),
  value       jsonb       not null,
  expires_at  timestamptz not null,
  updated_at  timestamptz not null default now(),
  primary key (kind, id)
);

alter table public.finder_cache enable row level security;

create index if not exists finder_cache_expires_idx on public.finder_cache (expires_at);

-- Optional housekeeping: run now and then (or from a Supabase scheduled job) to drop expired rows.
-- delete from public.finder_cache where expires_at < now();
