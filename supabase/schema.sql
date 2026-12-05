-- ModDIY database. Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Accounts themselves live in Supabase Auth (auth.users). This table records each photo scan a user starts
-- and whether it reached a finished 3D car, which is the product's main action.

create table if not exists public.scans (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scan_id       text not null,                      -- id returned by /api/scan
  car_name      text,
  photo_count   smallint check (photo_count between 1 and 10),
  status        text not null default 'uploaded' check (status in ('uploaded', 'model_ready', 'failed', 'sample_shown')),
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,
  unique (user_id, scan_id)
);

-- 'sample_shown': the user uploaded photos and was shown the sample 3D car (no real scan ran).
-- For a project created before that status existed:
--   alter table public.scans drop constraint if exists scans_status_check;
--   alter table public.scans add constraint scans_status_check check (status in ('uploaded', 'model_ready', 'failed', 'sample_shown'));

create index if not exists scans_user_idx on public.scans (user_id, created_at desc);

alter table public.scans enable row level security;

-- Let signed-in users reach the table through the API (row-level security below still limits them to their own rows).
grant usage on schema public to authenticated;
grant select, insert, update on public.scans to authenticated;

-- Each signed-in user can only see and change their own scans.
drop policy if exists "own scans: read"   on public.scans;
drop policy if exists "own scans: insert" on public.scans;
drop policy if exists "own scans: update" on public.scans;
create policy "own scans: read"   on public.scans for select to authenticated using (user_id = auth.uid());
create policy "own scans: insert" on public.scans for insert to authenticated with check (user_id = auth.uid());
create policy "own scans: update" on public.scans for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Traction report (run in the SQL Editor; it is not exposed to the app):
--   select count(*)                                            as accounts from auth.users;
--   select count(distinct user_id)                             as users_who_uploaded from public.scans;
--   select count(distinct user_id)                             as users_with_finished_3d_car from public.scans where status = 'model_ready';
--   select u.email, s.car_name, s.status, s.created_at, s.completed_at
--     from public.scans s join auth.users u on u.id = s.user_id order by s.created_at desc;

-- Letters of intent from /loi. Anyone can sign one; nobody can read them through the API.
-- Read them in the Table Editor or with: select * from public.letters_of_intent order by created_at desc;
create table if not exists public.letters_of_intent (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  user_id        uuid default auth.uid() references auth.users (id) on delete set null,
  full_name      text not null check (length(full_name) between 2 and 120),
  role           text not null check (length(role) between 2 and 120),
  organisation   text check (length(organisation) <= 160),
  email          text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone          text check (length(phone) <= 30),
  customer_type  text not null check (customer_type in ('driver', 'garage', 'retailer', 'club', 'other')),
  intent         text not null check (intent in ('use', 'pay', 'partner', 'recommend')),
  price_gbp      numeric(10, 2) check (price_gbp >= 0),
  price_period   text check (price_period in ('month', 'build', 'year', 'once')),
  notes          text check (length(notes) <= 1000),
  signature      text not null check (lower(trim(signature)) = lower(trim(full_name))),
  agreed         boolean not null check (agreed),
  source         text check (length(source) <= 60)
);
alter table public.letters_of_intent enable row level security;
grant insert on public.letters_of_intent to anon, authenticated;
drop policy if exists "anyone can sign" on public.letters_of_intent;
create policy "anyone can sign" on public.letters_of_intent for insert to anon, authenticated with check (agreed and (user_id is null or user_id = auth.uid()));
