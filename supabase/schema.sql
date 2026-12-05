-- ModDIY database. Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Accounts themselves live in Supabase Auth (auth.users). This table records each photo scan a user starts
-- and whether it reached a finished 3D car, which is the product's main action.

create table if not exists public.scans (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scan_id       text not null,                      -- id returned by /api/scan
  car_name      text,
  photo_count   smallint check (photo_count between 1 and 10),
  status        text not null default 'uploaded' check (status in ('uploaded', 'model_ready', 'failed')),
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,
  unique (user_id, scan_id)
);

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
