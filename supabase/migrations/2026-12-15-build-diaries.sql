-- Build diaries (lib/diary.mjs, docs/DIARY.md), 2026-12-15. Needs the community tables
-- (2026-12-09-community-price-alerts.sql) first. supabase/schema.sql has the same SQL; running either is enough.


-- ---- One diary per car. Private until its owner makes it public. No name, email or plate is stored with it. ----
create table if not exists public.build_diaries (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,   -- never sent to the browser
  car_name      text not null check (length(car_name) between 2 and 60),
  car_key       text not null check (length(car_key) <= 60),
  title         text check (length(title) <= 60),
  is_public     boolean not null default false,
  plan          text check (length(plan) <= 1500),                              -- a /b share link's query string
  community_id  uuid references public.community_builds (id) on delete set null,
  entry_count   integer not null default 0 check (entry_count >= 0),          -- kept in step by a trigger
  total_pence   bigint not null default 0 check (total_pence >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists build_diaries_user_idx on public.build_diaries (user_id, updated_at desc);
create index if not exists build_diaries_community_idx on public.build_diaries (community_id) where is_public;
alter table public.build_diaries enable row level security;  -- no policies: written and read by the server with the service role

-- ---- Each mod logged in a diary. The photo was checked for plates in the browser before upload. ----
create table if not exists public.diary_entries (
  id          uuid primary key default gen_random_uuid(),
  diary_id    uuid not null references public.build_diaries (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  title       text not null check (length(title) between 2 and 80),
  category    text check (length(category) <= 30),
  note        text check (length(note) <= 1000),
  cost_pence  integer check (cost_pence between 0 and 10000000),
  done_on     date not null,
  photo       text check (photo is null or (length(photo) <= 400000 and photo like 'data:image/jpeg;base64,%')),
  has_photo   boolean generated always as (photo is not null) stored,
  created_at  timestamptz not null default now()
);
create index if not exists diary_entries_diary_idx on public.diary_entries (diary_id, done_on, created_at);
alter table public.diary_entries enable row level security;  -- no policies: server only

-- keeps build_diaries.entry_count, total_pence and updated_at in step with diary_entries
create or replace function public.diary_totals() returns trigger
language plpgsql security definer set search_path = public as $$
declare d uuid := coalesce(new.diary_id, old.diary_id);
begin
  update public.build_diaries b set
    entry_count = (select count(*) from public.diary_entries e where e.diary_id = d),
    total_pence = (select coalesce(sum(cost_pence), 0) from public.diary_entries e where e.diary_id = d),
    updated_at  = now()
  where b.id = d;
  return null;
end $$;
drop trigger if exists diary_entries_totals on public.diary_entries;
create trigger diary_entries_totals after insert or update or delete on public.diary_entries
  for each row execute function public.diary_totals();
revoke all on function public.diary_totals() from public, anon, authenticated;

-- the server's service role key reads and writes these (see 2026-12-14-service-role-grants.sql)
grant select, insert, update, delete on public.build_diaries, public.diary_entries to service_role;
grant execute on function public.diary_totals() to service_role;
