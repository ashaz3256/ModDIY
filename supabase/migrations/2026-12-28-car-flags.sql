-- Car library off switch (lib/cars.mjs, docs/CAR_LIBRARY.md): a car the owner has taken down has a row with enabled = false.
-- No row means the car is on. Server only: row-level security is on with no policies.
create table if not exists public.car_flags (
  slug        text        primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  enabled     boolean     not null default true,
  updated_at  timestamptz not null default now()
);
alter table public.car_flags enable row level security;
grant select, insert, update, delete on public.car_flags to service_role;
