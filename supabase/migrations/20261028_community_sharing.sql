-- Enable moderated, cross-account recipe sharing and public recipe images.
alter table public.recipe_comments
  add column if not exists author_name text not null default 'Usuario Nutra';

alter table public.recipe_comments
  drop constraint if exists recipe_comments_author_name_check;
alter table public.recipe_comments
  add constraint recipe_comments_author_name_check
  check (char_length(author_name) between 1 and 60);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-images', 'recipe-images', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Reads are public because recipe images are attached only after server review.
-- Writes/deletes use the trusted community API's server-only secret key.
drop policy if exists "read approved recipe images" on storage.objects;
create policy "read approved recipe images" on storage.objects
  for select to public
  using (bucket_id = 'recipe-images');

grant select on public.recipe_comments to anon, authenticated;

-- Show aggregate engagement without exposing stable account IDs for every liker.
revoke select on public.recipe_likes from anon, authenticated;
grant insert, delete on public.recipe_likes to authenticated;
drop policy if exists "read likes on approved recipes" on public.recipe_likes;
create policy "read own likes on approved recipes" on public.recipe_likes
  for select to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.recipes r
    where r.id = recipe_id and r.is_public and r.moderation_status = 'approved'
  ));

create or replace function public.get_recipe_like_counts(recipe_ids uuid[])
returns table (recipe_id uuid, like_count bigint, liked_by_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id,
         (select count(*) from public.recipe_likes l where l.recipe_id = r.id),
         exists (select 1 from public.recipe_likes l where l.recipe_id = r.id and l.user_id = (select auth.uid()))
  from public.recipes r
  where r.id = any(coalesce(recipe_ids, '{}'::uuid[]))
    and r.is_public and r.moderation_status = 'approved';
$$;
revoke all on function public.get_recipe_like_counts(uuid[]) from public;
grant execute on function public.get_recipe_like_counts(uuid[]) to anon, authenticated;
