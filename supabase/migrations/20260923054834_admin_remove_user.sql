-- Admins can delete an account. This does not send email.

create or replace function public.admin_remove_user(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
begin
  perform public.require_admin();

  if p_user_id is null then
    raise exception 'User is required';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot remove your own account';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'User not found';
  end if;

  delete from auth.users where id = p_user_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_remove_user(uuid) from public, anon;
grant execute on function public.admin_remove_user(uuid) to authenticated;
