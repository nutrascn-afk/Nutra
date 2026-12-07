-- Nutra community foundation. Public posts remain pending until reviewed by a trusted server.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) between 1 and 60),
  avatar_path text,
  is_private boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Private cross-device backup for user-owned app data. Never expose this row publicly.
create table if not exists public.user_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now()
);

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 60),
  title text not null check (char_length(title) between 2 and 100),
  ingredients text not null check (char_length(ingredients) between 2 and 5000),
  instructions text not null default '' check (char_length(instructions) <= 10000),
  meal_slot text check (meal_slot in ('Desayuno', 'Almuerzo', 'Comida', 'Merienda', 'Cena')),
  image_path text,
  is_public boolean not null default true,
  comments_enabled boolean not null default true,
  nutrition jsonb not null default '{}'::jsonb,
  nutrition_is_estimated boolean not null default true,
  possible_allergens text[] not null default '{}',
  moderation_status text not null default 'pending' check (moderation_status in ('pending', 'approved', 'rejected', 'removed')),
  moderation_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recipe_comments (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  moderation_status text not null default 'pending' check (moderation_status in ('pending', 'approved', 'rejected', 'removed')),
  created_at timestamptz not null default now()
);

create table if not exists public.recipe_likes (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (recipe_id, user_id)
);

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  recipe_id uuid references public.recipes (id) on delete cascade,
  comment_id uuid references public.recipe_comments (id) on delete cascade,
  reported_user_id uuid references public.profiles (id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  check (num_nonnulls(recipe_id, comment_id, reported_user_id) = 1)
);

create index if not exists recipes_public_feed_idx on public.recipes (created_at desc) where is_public and moderation_status = 'approved';
create index if not exists recipe_comments_feed_idx on public.recipe_comments (recipe_id, created_at) where moderation_status = 'approved';
create index if not exists content_reports_open_idx on public.content_reports (created_at) where status = 'open';

alter table public.profiles enable row level security;
alter table public.user_data enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_comments enable row level security;
alter table public.recipe_likes enable row level security;
alter table public.user_blocks enable row level security;
alter table public.content_reports enable row level security;

-- Keep Data API access explicit because new-table auto-exposure may be disabled.
-- RLS policies below still restrict every granted operation to its intended rows.
grant usage on schema public to anon, authenticated;
grant select on public.recipes, public.recipe_comments, public.recipe_likes, public.user_blocks to anon;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.user_data to authenticated;
grant select, insert, update, delete on public.recipes to authenticated;
grant select, insert, delete on public.recipe_comments to authenticated;
grant select, insert, delete on public.recipe_likes to authenticated;
grant select, insert, update, delete on public.user_blocks to authenticated;
grant select, insert on public.content_reports to authenticated;

drop policy if exists "profiles owner read" on public.profiles;
create policy "profiles owner read" on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists "profiles owner insert" on public.profiles;
create policy "profiles owner insert" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
drop policy if exists "profiles owner update" on public.profiles;
create policy "profiles owner update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "user data owner read" on public.user_data;
create policy "user data owner read" on public.user_data for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "user data owner insert" on public.user_data;
create policy "user data owner insert" on public.user_data for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "user data owner update" on public.user_data;
create policy "user data owner update" on public.user_data for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- The caller can delete only their own Auth account. Cascades remove its private data.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.users where id = (select auth.uid());
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

drop policy if exists "read approved public recipes" on public.recipes;
create policy "read approved public recipes" on public.recipes for select to anon, authenticated using (
  (is_public and moderation_status = 'approved')
  and not exists (select 1 from public.user_blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = recipes.author_id)
  or author_id = (select auth.uid())
);
drop policy if exists "create own pending recipes" on public.recipes;
create policy "create own pending recipes" on public.recipes for insert to authenticated with check (author_id = (select auth.uid()) and moderation_status = 'pending');
drop policy if exists "edit own recipes as pending" on public.recipes;
create policy "edit own recipes as pending" on public.recipes for update to authenticated using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()) and moderation_status = 'pending');
drop policy if exists "delete own recipes" on public.recipes;
create policy "delete own recipes" on public.recipes for delete to authenticated using (author_id = (select auth.uid()));

drop policy if exists "read approved comments" on public.recipe_comments;
create policy "read approved comments" on public.recipe_comments for select to anon, authenticated using (
  moderation_status = 'approved'
  and exists (select 1 from public.recipes r where r.id = recipe_id and r.is_public and r.moderation_status = 'approved')
  or author_id = (select auth.uid())
);
drop policy if exists "create pending comments on open recipes" on public.recipe_comments;
create policy "create pending comments on open recipes" on public.recipe_comments for insert to authenticated with check (
  author_id = (select auth.uid())
  and moderation_status = 'pending'
  and exists (
    select 1 from public.recipes r
    where r.id = recipe_id and r.is_public and r.moderation_status = 'approved' and r.comments_enabled
      and not exists (select 1 from public.user_blocks b where b.blocker_id = r.author_id and b.blocked_id = (select auth.uid()))
  )
);
drop policy if exists "comment authors delete own comments" on public.recipe_comments;
create policy "comment authors delete own comments" on public.recipe_comments for delete to authenticated using (author_id = (select auth.uid()));

drop policy if exists "read likes on approved recipes" on public.recipe_likes;
create policy "read likes on approved recipes" on public.recipe_likes for select to anon, authenticated using (exists (select 1 from public.recipes r where r.id = recipe_id and r.is_public and r.moderation_status = 'approved'));
drop policy if exists "like approved recipes" on public.recipe_likes;
create policy "like approved recipes" on public.recipe_likes for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.recipes r where r.id = recipe_id and r.is_public and r.moderation_status = 'approved'));
drop policy if exists "remove own likes" on public.recipe_likes;
create policy "remove own likes" on public.recipe_likes for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "manage own blocks" on public.user_blocks;
create policy "manage own blocks" on public.user_blocks for all to authenticated using (blocker_id = (select auth.uid())) with check (blocker_id = (select auth.uid()));

drop policy if exists "submit own reports" on public.content_reports;
create policy "submit own reports" on public.content_reports for insert to authenticated with check (reporter_id = (select auth.uid()) and status = 'open');
drop policy if exists "read own reports" on public.content_reports;
create policy "read own reports" on public.content_reports for select to authenticated using (reporter_id = (select auth.uid()));

-- Do not grant public reads of profiles or Storage objects. A trusted server must
-- moderate the text and image, then use its server-only key to approve a post.
