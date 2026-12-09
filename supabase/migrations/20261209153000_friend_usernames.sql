alter table public.profiles add column if not exists username text;

do $$
declare
  item record;
  base_name text;
  candidate text;
  suffix integer;
begin
  for item in
    select p.id, p.display_name, u.email
    from public.profiles p
    left join auth.users u on u.id = p.id
    where p.username is null or btrim(p.username) = ''
    order by p.created_at, p.id
  loop
    base_name := lower(regexp_replace(coalesce(nullif(split_part(item.email, '@', 1), ''), item.display_name, 'usuario'), '[^a-z0-9_]', '', 'g'));
    if length(base_name) < 3 then base_name := 'usuario'; end if;
    base_name := left(base_name, 18);
    candidate := base_name;
    suffix := 1;
    while exists (select 1 from public.profiles p where p.username = candidate and p.id <> item.id) loop
      candidate := left(base_name, 24 - length(suffix::text)) || suffix::text;
      suffix := suffix + 1;
    end loop;
    update public.profiles set username = candidate where id = item.id;
  end loop;
end;
$$;

alter table public.profiles alter column username set not null;
alter table public.profiles
  add constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,24}$');
create unique index if not exists profiles_username_unique on public.profiles (username);

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_username text;
  base_name text;
  candidate text;
  suffix integer := 1;
begin
  requested_username := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  if requested_username !~ '^[a-z0-9_]{3,24}$' then
    base_name := lower(regexp_replace(coalesce(nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'usuario'), '[^a-z0-9_]', '', 'g'));
    if length(base_name) < 3 then base_name := 'usuario'; end if;
    base_name := left(base_name, 18);
    candidate := base_name;
    while exists (select 1 from public.profiles p where p.username = candidate) loop
      candidate := left(base_name, 24 - length(suffix::text)) || suffix::text;
      suffix := suffix + 1;
    end loop;
    requested_username := candidate;
  end if;

  insert into public.profiles (id, display_name, username)
  values (
    new.id,
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'Usuario Nutra'), 60),
    requested_username
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_auth_user() from public, anon, authenticated;
grant execute on function private.handle_new_auth_user() to supabase_auth_admin;
