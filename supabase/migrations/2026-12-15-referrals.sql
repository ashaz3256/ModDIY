-- Refer a friend (docs/REFERRALS.md): referral_codes and referrals. Adds no event names. Safe to run again.
-- supabase/schema.sql has the same end state.
begin;

-- ---- Refer a friend (lib/referrals.mjs, docs/REFERRALS.md): one random invite code per driver, and which driver's link
-- brought each new account in. Server only (service key), like the diaries. Deleting an account removes both. ----
create table if not exists public.referral_codes (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  code        text not null unique check (code ~ '^[a-z0-9]{8}$'),
  created_at  timestamptz not null default now()
);
alter table public.referral_codes enable row level security;  -- no policies: server only

create table if not exists public.referrals (
  referred_id uuid primary key references auth.users (id) on delete cascade,   -- one credit per new account
  referrer_id uuid not null references auth.users (id) on delete cascade,
  code        text not null check (code ~ '^[a-z0-9]{8}$'),
  created_at  timestamptz not null default now(),
  check (referred_id <> referrer_id)
);
create index if not exists referrals_referrer_idx on public.referrals (referrer_id);
alter table public.referrals enable row level security;  -- no policies: server only

grant select, insert, update, delete on public.referral_codes, public.referrals to service_role;

commit;
