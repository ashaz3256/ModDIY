-- Mod fitters: the fitters and fitter_leads tables, a share_ok column on quote_requests, and two funnel events
-- (fitter_signed_up: a shop signed up on /fitters; lead_matched: a request was passed to a shop). See docs/FITTERS.md.
-- Needs 2026-12-09-quote-requests.sql first (it makes quote_requests). Self-contained for site_events like the other
-- migrations. Safe to run again. supabase/schema.sql has the same end state, so running that whole file also works.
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

-- ---- Mod fitters and the leads passed to them ("Get this fitted near me", docs/FITTERS.md) ----
-- Shops sign up on /fitters and start as 'pending'; the owner checks them and switches them on at /stats. Leads link a
-- request to a shop. Nobody can read either table through the API: the server uses the service key. Nothing here
-- charges anyone; billed_at is the owner's own note that a lead was invoiced by hand. Safe to run again.
alter table public.quote_requests add column if not exists share_ok boolean not null default false;

create table if not exists public.fitters (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  business_name  text not null check (length(business_name) between 2 and 120),
  contact_name   text not null check (length(contact_name) between 2 and 120),
  email          text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone          text check (length(phone) <= 30),
  link           text check (length(link) <= 200),
  postcode       text not null check (postcode ~ '^[A-Z]{1,2}[0-9][A-Z0-9]? [0-9][A-Z]{2}$'),
  areas          text[] not null default '{}' check (cardinality(areas) <= 40),
  trades         text[] not null check (cardinality(trades) between 1 and 9 and trades <@ array['wrap','tint','wheels','suspension','bodykit','lighting','interior','audio','tuning']),
  notes          text check (length(notes) <= 1000),
  agreed         boolean not null check (agreed),
  status         text not null default 'pending' check (status in ('pending', 'active', 'paused')),
  owner_note     text check (length(owner_note) <= 1000)
);
create index if not exists fitters_status_idx on public.fitters (status);
alter table public.fitters enable row level security;  -- no policies: written and read by the server with the service role

create table if not exists public.fitter_leads (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  quote_id    uuid not null references public.quote_requests (id) on delete cascade,
  fitter_id   uuid not null references public.fitters (id) on delete cascade,
  trades      text[] not null default '{}',
  sent_via    text check (sent_via in ('email', 'manual')),
  sent_at     timestamptz,
  billed_at   timestamptz,
  unique (quote_id, fitter_id)
);
create index if not exists fitter_leads_fitter_idx on public.fitter_leads (fitter_id, created_at desc);
alter table public.fitter_leads enable row level security;  -- no policies: server only

commit;
