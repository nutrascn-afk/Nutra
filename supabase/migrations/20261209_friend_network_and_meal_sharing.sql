-- Friend requests are private; the trusted community API is the only writer/reader.
alter table public.profiles
  add column if not exists share_meals_with_friends boolean not null default false;

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  constraint friendships_no_self check (requester_id <> addressee_id)
);

create unique index if not exists friendships_unique_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists friendships_addressee_pending
  on public.friendships (addressee_id, created_at desc) where status = 'pending';
create index if not exists profiles_display_name_search
  on public.profiles (lower(display_name));

alter table public.friendships enable row level security;
revoke all on public.friendships from anon, authenticated;
grant all on public.friendships to service_role;
