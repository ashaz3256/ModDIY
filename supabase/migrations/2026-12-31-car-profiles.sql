-- Car profiles (lib/car-profile.mjs, docs/CAR_PROFILES.md). Safe to run again. Needs the build diary tables.
-- Also in supabase/schema.sql.

-- ---- What a build diary's owner says about the car, and whether it is on the public list ----
create table if not exists public.car_profiles (
  diary_id     uuid primary key references public.build_diaries (id) on delete cascade,
  about        text check (length(about) <= 300),
  details      jsonb not null default '{}'::jsonb check (pg_column_size(details) <= 1000),
  cover_entry  uuid references public.diary_entries (id) on delete set null,
  listing      text not null default 'off' check (listing in ('off', 'waiting', 'shown', 'removed')),
  listed_at    timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists car_profiles_listed_idx on public.car_profiles (listing, listed_at desc);
alter table public.car_profiles enable row level security;  -- no policies: server only

create table if not exists public.car_follows (
  diary_id    uuid not null references public.build_diaries (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (diary_id, user_id)
);
create index if not exists car_follows_user_idx on public.car_follows (user_id, created_at desc);
alter table public.car_follows enable row level security;  -- no policies: server only

create table if not exists public.car_post_likes (
  entry_id    uuid not null references public.diary_entries (id) on delete cascade,
  diary_id    uuid not null references public.build_diaries (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (entry_id, user_id)
);
create index if not exists car_post_likes_diary_idx on public.car_post_likes (diary_id);
create index if not exists car_post_likes_user_idx on public.car_post_likes (user_id);
alter table public.car_post_likes enable row level security;  -- no policies: server only

-- how many, never who
create or replace view public.car_follow_counts with (security_invoker = true) as
  select diary_id, count(*) as n from public.car_follows group by diary_id;
create or replace view public.car_like_counts with (security_invoker = true) as
  select diary_id, entry_id, count(*) as n from public.car_post_likes group by diary_id, entry_id;

revoke all on public.car_profiles, public.car_follows, public.car_post_likes, public.car_follow_counts, public.car_like_counts from public, anon, authenticated;
grant select, insert, update, delete on public.car_profiles, public.car_follows, public.car_post_likes to service_role;
grant select on public.car_follow_counts, public.car_like_counts to service_role;
