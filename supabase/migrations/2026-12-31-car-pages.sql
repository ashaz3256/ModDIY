-- Car pages (lib/car-pages.mjs, docs/CAR_PAGES.md), 2026-12-31. Needs the build diary tables (2026-12-15-build-diaries.sql)
-- first. supabase/schema.sql has the same SQL; running either is enough, and both are safe to run again.

-- ---- Car pages: a public profile for a car. Row-level security is on with no policies, so only the server reaches these ----
create table if not exists public.car_pages (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,   -- never sent to the browser
  handle          text not null unique check (handle ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(handle) between 3 and 30),
  name            text not null check (length(name) between 2 and 40),
  car_name        text not null check (length(car_name) between 2 and 60),
  car_key         text not null check (length(car_key) <= 60),
  bio             text check (length(bio) <= 300),
  year            integer check (year between 1900 and 2100),
  bhp             integer check (bhp between 1 and 3000),
  engine          text check (length(engine) <= 40),
  colour          text check (length(colour) <= 30),
  diary_id        uuid references public.build_diaries (id) on delete set null,
  status          text not null default 'public' check (status in ('public', 'hidden', 'removed')),   -- hidden by its owner, removed by ModDIY
  follower_count  integer not null default 0,                                    -- both counts are kept in step by triggers
  post_count      integer not null default 0,
  created_at      timestamptz not null default now()
);
create index if not exists car_pages_user_idx on public.car_pages (user_id);
create index if not exists car_pages_top_idx on public.car_pages (follower_count desc, created_at desc) where status = 'public';
alter table public.car_pages enable row level security;

create table if not exists public.car_posts (
  id             uuid primary key default gen_random_uuid(),
  page_id        uuid not null references public.car_pages (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  body           text check (length(body) <= 1000),
  mod_title      text check (length(mod_title) <= 80),
  mod_pence      integer check (mod_pence between 0 and 10000000),
  hidden         boolean not null default false,                                  -- reported by three people, waiting for a check
  like_count     integer not null default 0,
  comment_count  integer not null default 0,
  created_at     timestamptz not null default now()
);
create index if not exists car_posts_page_idx on public.car_posts (page_id, created_at desc);
create index if not exists car_posts_new_idx on public.car_posts (created_at desc) where not hidden;
alter table public.car_posts enable row level security;

create table if not exists public.car_photos (
  id          uuid primary key default gen_random_uuid(),
  page_id     uuid not null references public.car_pages (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('cover', 'avatar', 'post')),
  post_id     uuid references public.car_posts (id) on delete cascade,
  data        text not null check (length(data) <= 400000 and data like 'data:image/jpeg;base64,%'),
  state       text not null default 'waiting' check (state in ('waiting', 'ok')),   -- nobody else sees it until the site owner has
  created_at  timestamptz not null default now(),
  check ((kind = 'post') = (post_id is not null))
);
create index if not exists car_photos_page_idx on public.car_photos (page_id, created_at desc);
create index if not exists car_photos_post_idx on public.car_photos (post_id);
create index if not exists car_photos_waiting_idx on public.car_photos (created_at) where state = 'waiting';
alter table public.car_photos enable row level security;

create table if not exists public.car_post_likes (
  post_id     uuid not null references public.car_posts (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.car_post_likes enable row level security;

create table if not exists public.car_follows (
  page_id     uuid not null references public.car_pages (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (page_id, user_id)
);
create index if not exists car_follows_user_idx on public.car_follows (user_id);
alter table public.car_follows enable row level security;

create table if not exists public.car_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.car_posts (id) on delete cascade,
  page_id     uuid not null references public.car_pages (id) on delete cascade,   -- the car that wrote it
  user_id     uuid not null references auth.users (id) on delete cascade,
  body        text not null check (length(body) between 1 and 500),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists car_comments_post_idx on public.car_comments (post_id, created_at);
alter table public.car_comments enable row level security;

create table if not exists public.car_reports (
  kind        text not null check (kind in ('page', 'post', 'comment')),
  target_id   uuid not null,
  user_id     uuid not null references auth.users (id) on delete cascade,
  reason      text check (length(reason) <= 200),
  created_at  timestamptz not null default now(),
  primary key (kind, target_id, user_id)
);
alter table public.car_reports enable row level security;

-- keeps follower_count, post_count, like_count and comment_count in step
create or replace function public.car_page_counts() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'car_follows' then
    update public.car_pages p set follower_count = (select count(*) from public.car_follows f where f.page_id = p.id) where p.id = coalesce(new.page_id, old.page_id);
  elsif tg_table_name = 'car_posts' then
    update public.car_pages p set post_count = (select count(*) from public.car_posts t where t.page_id = p.id and not t.hidden) where p.id = coalesce(new.page_id, old.page_id);
  elsif tg_table_name = 'car_post_likes' then
    update public.car_posts t set like_count = (select count(*) from public.car_post_likes l where l.post_id = t.id) where t.id = coalesce(new.post_id, old.post_id);
  else
    update public.car_posts t set comment_count = (select count(*) from public.car_comments c where c.post_id = t.id and not c.hidden) where t.id = coalesce(new.post_id, old.post_id);
  end if;
  return null;
end $$;
drop trigger if exists car_follows_count on public.car_follows;
create trigger car_follows_count after insert or delete on public.car_follows for each row execute function public.car_page_counts();
drop trigger if exists car_posts_count on public.car_posts;
create trigger car_posts_count after insert or delete or update of hidden on public.car_posts for each row execute function public.car_page_counts();
drop trigger if exists car_post_likes_count on public.car_post_likes;
create trigger car_post_likes_count after insert or delete on public.car_post_likes for each row execute function public.car_page_counts();
drop trigger if exists car_comments_count on public.car_comments;
create trigger car_comments_count after insert or delete or update of hidden on public.car_comments for each row execute function public.car_page_counts();
revoke all on function public.car_page_counts() from public, anon, authenticated;

-- posts, newest first: one car's, the cars someone follows (and their own), or everybody's
create or replace function public.car_feed(p_page uuid default null, p_follower uuid default null, p_before timestamptz default null, p_limit integer default 15)
returns setof public.car_posts language sql stable security definer set search_path = public, pg_temp as $$
  select t.* from public.car_posts t join public.car_pages p on p.id = t.page_id
  where not t.hidden
    and case when p_page is null then p.status = 'public' else t.page_id = p_page end
    and (p_follower is null or p.user_id = p_follower or exists (select 1 from public.car_follows f where f.page_id = p.id and f.user_id = p_follower))
    and (p_before is null or t.created_at < p_before)
  order by t.created_at desc limit least(greatest(p_limit, 1), 50);
$$;
revoke all on function public.car_feed(uuid, uuid, timestamptz, integer) from public, anon, authenticated;

grant select, insert, update, delete on public.car_pages, public.car_posts, public.car_photos, public.car_post_likes, public.car_follows, public.car_comments, public.car_reports to service_role;
grant execute on function public.car_page_counts(), public.car_feed(uuid, uuid, timestamptz, integer) to service_role;
