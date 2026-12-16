-- Community builds feed, price-drop alerts and their funnel events (lib/community.mjs, lib/price-watch.mjs).
-- Self-contained and safe to run again: paste it into Supabase -> SQL Editor -> New query -> Run.
-- The same SQL is in supabase/schema.sql. The server reaches these tables with SUPABASE_SERVICE_ROLE_KEY only:
-- row-level security is on with no policies, so the browser (anon or signed-in keys) cannot read or write them.

-- ---- Community builds: a studio build someone chose to make public. No name, email or plate is stored with it. ----
create table if not exists public.community_builds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,   -- never sent to the browser
  car_name    text not null check (length(car_name) between 2 and 60),
  car_key     text not null check (length(car_key) <= 60),                   -- lower-case name, for the car filter
  title       text check (length(title) <= 60),
  picks       jsonb not null check (jsonb_typeof(picks) = 'object' and pg_column_size(picks) < 4000),
  image       text check (image is null or (length(image) <= 300000 and image like 'data:image/jpeg;base64,%')),
  has_image   boolean generated always as (image is not null) stored,
  hidden      boolean not null default false,
  hidden_by   text check (hidden_by in ('owner', 'moderator')),
  like_count  integer not null default 0 check (like_count >= 0),
  created_at  timestamptz not null default now()
);
create index if not exists community_builds_feed_idx on public.community_builds (hidden, created_at desc);
create index if not exists community_builds_car_idx on public.community_builds (car_key, created_at desc);
create index if not exists community_builds_user_idx on public.community_builds (user_id, created_at desc);
alter table public.community_builds enable row level security;

create table if not exists public.community_likes (
  build_id    uuid not null references public.community_builds (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (build_id, user_id)
);
create index if not exists community_likes_user_idx on public.community_likes (user_id);
alter table public.community_likes enable row level security;

-- keeps community_builds.like_count in step with community_likes
create or replace function public.community_like_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then update public.community_builds set like_count = like_count + 1 where id = new.build_id;
  elsif tg_op = 'DELETE' then update public.community_builds set like_count = greatest(like_count - 1, 0) where id = old.build_id;
  end if;
  return null;
end;
$$;
drop trigger if exists community_likes_count on public.community_likes;
create trigger community_likes_count after insert or delete on public.community_likes
  for each row execute function public.community_like_count();

-- cars that have visible posts, for the feed's filter
create or replace function public.community_cars(p_limit integer default 40)
returns table (car_key text, car_name text, posts bigint)
language sql security definer set search_path = public stable as $$
  select car_key, min(car_name), count(*) from public.community_builds where not hidden
  group by car_key order by count(*) desc, car_key limit least(greatest(p_limit, 1), 100);
$$;
revoke all on function public.community_cars(integer) from public, anon, authenticated;
grant execute on function public.community_cars(integer) to service_role;

-- ---- Price-drop alerts: one row per part a signed-in user watches ----
create table if not exists public.price_watches (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  email              text not null check (length(email) <= 320),            -- copied from the login, for the alert email
  product_id         text not null check (product_id ~ '^[a-f0-9]{32}$'),
  product_name       text check (length(product_name) <= 200),
  retailer           text check (length(retailer) <= 80),
  url                text not null check (url ~ '^https?://' and length(url) <= 2000),
  car                text not null check (length(car) <= 180),
  mod                text not null check (length(mod) <= 180),
  search_key         text not null check (length(search_key) <= 400),
  start_pence        integer not null check (start_pence > 0),
  last_pence         integer not null check (last_pence > 0),              -- the price we last told them about
  active             boolean not null default true,
  unsubscribe_token  uuid not null default gen_random_uuid() unique,
  last_checked_at    timestamptz,
  last_alert_at      timestamptz,
  last_alert_pence   integer,
  last_alert_url     text check (length(last_alert_url) <= 2000),
  last_alert_name    text check (length(last_alert_name) <= 200),
  created_at         timestamptz not null default now(),
  unique (user_id, product_id)
);
create index if not exists price_watches_due_idx on public.price_watches (active, last_checked_at nulls first);
alter table public.price_watches enable row level security;

-- ---- funnel events: the four new names join the list (keep this list the same as EVENT_NAMES in lib/site/routes.mjs) ----
alter table public.site_events drop constraint if exists site_events_name_check;
alter table public.site_events add constraint site_events_name_check
  check (name in ('visit','build_started','build_saved','scan_started','scan_finished','letter_signed','car_requested','parts_opened','part_clicked','build_published','build_liked','price_watch_added','price_alert_sent','reg_looked_up','build_priced','build_shared','share_opened','legal_checked','quote_opened','quote_requested','repair_viewed','repair_parts_opened','video_made','video_shared','fitter_signed_up','lead_matched','insurance_clicked'));
