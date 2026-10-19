-- Auth user deletion must succeed even though storage.objects blocks raw DELETEs.
-- 1) Detach storage ownership so auth.users can be removed.
-- 2) Ask the purge-user-storage Edge Function to remove files via the Storage API.
-- App tables already CASCADE from profiles, and profiles CASCADE from auth.users.

create schema if not exists extensions;
create extension if not exists pg_net with schema extensions;

create or replace function public.handle_auth_user_deleted()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'storage'
as $function$
begin
  update storage.objects
  set owner = null,
      owner_id = null
  where bucket_id = 'photos'
    and (
      owner = old.id
      or owner_id = old.id::text
      or split_part(name, '/', 1) = old.id::text
    );
  return old;
end;
$function$;

create or replace function public.request_purge_user_storage()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'net'
as $function$
begin
  perform net.http_post(
    url := 'https://kbohzyzqgknqhnuclpms.supabase.co/functions/v1/purge-user-storage',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtib2h6eXpxZ2tucWhudWNscG1zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg1NzY5MDEsImV4cCI6MjEwNDE1MjkwMX0.8clauuFI8Pzk7OifG5F2ifTWfYHXJM3Sw34NdxHrZh0'
    ),
    body := jsonb_build_object(
      'type', 'DELETE',
      'table', 'users',
      'schema', 'auth',
      'old_record', jsonb_build_object('id', old.id)
    ),
    timeout_milliseconds := 5000
  );
  return old;
exception
  when others then
    return old;
end;
$function$;

drop trigger if exists on_auth_user_deleted_purge_storage on auth.users;
create trigger on_auth_user_deleted_purge_storage
  after delete on auth.users
  for each row
  execute function public.request_purge_user_storage();

revoke all on function public.handle_auth_user_deleted() from public, anon, authenticated;
revoke all on function public.request_purge_user_storage() from public, anon, authenticated;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
