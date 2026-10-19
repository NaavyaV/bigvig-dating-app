-- Photos are the last onboarding step. Saving at least one photo enters the pool,
-- including people who uploaded and never hit "Enter the pool".

create or replace function public.mark_profile_complete()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  me public.profiles;
  photo_count int;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  select * into me from public.profiles where id = uid;
  if me.status <> 'active' then raise exception 'Account is not active'; end if;

  select count(*) into photo_count from public.photos where user_id = uid;
  if photo_count < 1 or photo_count > 4 then
    raise exception 'Add 1–4 photos before entering the pool';
  end if;

  update public.profiles
  set profile_complete = true,
      in_pool = true,
      display_name = coalesce(
        nullif(trim(concat_ws(' ', nullif(trim(me.first_name), ''), nullif(trim(me.last_name), ''))), ''),
        me.display_name
      ),
      school_company = case when me.is_utd then 'UT Dallas' else me.school_company end,
      updated_at = now()
  where id = uid;

  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.sync_pool_from_photos()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  update public.profiles p
  set profile_complete = true,
      in_pool = true,
      display_name = coalesce(
        nullif(trim(concat_ws(' ', nullif(trim(p.first_name), ''), nullif(trim(p.last_name), ''))), ''),
        p.display_name
      ),
      school_company = case when p.is_utd then 'UT Dallas' else p.school_company end,
      updated_at = now()
  where p.id in (select distinct user_id from inserted)
    and p.status = 'active'
    and not p.profile_complete
    and (select count(*) from public.photos ph where ph.user_id = p.id) between 1 and 4;

  return null;
end;
$function$;

revoke all on function public.sync_pool_from_photos() from public, anon, authenticated;

drop trigger if exists photos_enter_pool on public.photos;
create trigger photos_enter_pool
after insert on public.photos
referencing new table as inserted
for each statement
execute function public.sync_pool_from_photos();

-- Anyone who already has photos but never finished the last tap.
update public.profiles p
set profile_complete = true,
    in_pool = true,
    display_name = coalesce(
      nullif(trim(concat_ws(' ', nullif(trim(p.first_name), ''), nullif(trim(p.last_name), ''))), ''),
      p.display_name
    ),
    school_company = case when p.is_utd then 'UT Dallas' else p.school_company end,
    updated_at = now()
where p.status = 'active'
  and not p.in_pool
  and (select count(*) from public.photos ph where ph.user_id = p.id) between 1 and 4;
