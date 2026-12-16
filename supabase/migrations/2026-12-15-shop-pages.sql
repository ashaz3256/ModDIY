-- Public shop pages (docs/SHOP_PAGES.md): slug, about, prices, show_phone and listed on fitters, plus the
-- fitter_builds and fitter_reviews tables. Needs 2026-12-14-mod-fitters.sql first. Adds no event names. Safe to run again.
-- supabase/schema.sql has the same end state.
begin;

-- ---- Public shop pages for mod fitters: profile, prices, finished builds and driver reviews (docs/SHOP_PAGES.md) ----
-- An active, listed shop gets a page at /shops/<slug>. The shop edits it at /my-shop after logging in with the email it
-- signed up with. Reviews come from signed-in drivers with a confirmed email, one per driver per shop; reports hide a
-- review until the owner looks at it on /stats. Server only (service key), like fitters. Safe to run again.
alter table public.fitters add column if not exists slug text;
alter table public.fitters add column if not exists about text check (length(about) <= 800);
alter table public.fitters add column if not exists prices jsonb not null default '{}';
alter table public.fitters add column if not exists show_phone boolean not null default false;
alter table public.fitters add column if not exists listed boolean not null default true;
update public.fitters set slug = trim(both '-' from regexp_replace(lower(business_name), '[^a-z0-9]+', '-', 'g')) || '-' || left(id::text, 4)
  where slug is null;
create unique index if not exists fitters_slug_idx on public.fitters (slug);

create table if not exists public.fitter_builds (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  fitter_id   uuid not null references public.fitters (id) on delete cascade,
  title       text not null check (length(title) between 2 and 80),
  car         text check (length(car) <= 60),
  trades      text[] not null default '{}',
  image       text not null check (length(image) <= 400000),
  hidden      boolean not null default false
);
create index if not exists fitter_builds_fitter_idx on public.fitter_builds (fitter_id, created_at desc);
alter table public.fitter_builds enable row level security;  -- no policies: server only

create table if not exists public.fitter_reviews (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  fitter_id      uuid not null references public.fitters (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  reviewer_name  text check (length(reviewer_name) <= 40),
  rating         int not null check (rating between 1 and 5),
  body           text not null check (length(body) between 20 and 1000),
  car            text check (length(car) <= 60),
  verified       boolean not null default false,
  reports        int not null default 0,
  hidden         boolean not null default false,
  hidden_by      text check (hidden_by in ('reports', 'owner', 'cleared')),
  reply          text check (length(reply) <= 600),
  replied_at     timestamptz,
  unique (fitter_id, user_id)
);
create index if not exists fitter_reviews_fitter_idx on public.fitter_reviews (fitter_id, created_at desc);
alter table public.fitter_reviews enable row level security;  -- no policies: server only
grant select, insert, update, delete on public.fitter_builds, public.fitter_reviews to service_role;

commit;
