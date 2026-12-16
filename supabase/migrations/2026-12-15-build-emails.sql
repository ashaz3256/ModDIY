-- "Email me this build" (lib/site/build-emails.mjs, docs/BUILD_EMAILS.md). Safe to re-run. Also in supabase/schema.sql.
create table if not exists public.build_emails (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  email           text not null check (length(email) between 5 and 200),
  car             text check (length(car) <= 80),
  mods            jsonb not null default '[]'::jsonb,
  share_query     text check (length(share_query) <= 1500),
  parts_query     text check (length(parts_query) <= 1500),
  cost_pence      integer check (cost_pence between 0 and 10000000),
  marketing_ok    boolean not null default false,
  source          text check (length(source) <= 60),
  token           uuid not null unique default gen_random_uuid(),
  emailed_at      timestamptz,
  unsubscribed_at timestamptz
);
create index if not exists build_emails_created_idx on public.build_emails (created_at desc);
create index if not exists build_emails_email_idx on public.build_emails (lower(email));
alter table public.build_emails enable row level security;  -- no policies: server only (service role)
grant select, insert, update, delete on public.build_emails to service_role;
