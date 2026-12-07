-- Lets authenticated users report local catalogue entries and comments by reference.
-- Private report rows remain readable only by their reporter; moderators need a trusted server role.
alter table public.content_reports add column if not exists target_ref text;

alter table public.content_reports drop constraint if exists content_reports_check;
alter table public.content_reports drop constraint if exists content_reports_target_check;
alter table public.content_reports
  add constraint content_reports_target_check
  check (
    char_length(reason) between 3 and 500
    and (target_ref is null or char_length(target_ref) between 3 and 300)
    and num_nonnulls(recipe_id, comment_id, reported_user_id) + case when target_ref is null then 0 else 1 end = 1
  );

create index if not exists content_reports_open_idx on public.content_reports (created_at) where status = 'open';
