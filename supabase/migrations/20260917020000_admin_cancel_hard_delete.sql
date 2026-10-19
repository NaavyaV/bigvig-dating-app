-- Cancel removes the queue row entirely (no soft-deleted leftovers in the table).

delete from public.admin_scheduled_matches where cancelled_at is not null;

create or replace function public.admin_cancel_scheduled_match(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  deleted int;
begin
  perform public.require_admin();
  delete from public.admin_scheduled_matches
  where id = p_id
    and cancelled_at is null
    and consumed_at is null;
  get diagnostics deleted = row_count;
  if deleted = 0 then
    raise exception 'Schedule not found or already released/cancelled';
  end if;
  return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;

revoke all on function public.admin_cancel_scheduled_match(uuid) from public;
grant execute on function public.admin_cancel_scheduled_match(uuid) to authenticated;
