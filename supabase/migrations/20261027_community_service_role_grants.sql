-- Allow the server-only Supabase service role to manage community data.
-- Keep the service key exclusively in EAS Hosting; never expose it to the app.
grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.profiles,
  public.recipes,
  public.recipe_comments,
  public.recipe_likes,
  public.user_blocks,
  public.content_reports
to service_role;
