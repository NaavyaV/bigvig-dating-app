-- Admin profile sheet: interests + algorithm compatibility vs logged-in admin.

drop policy if exists interests_select_admin on public.interests;
create policy interests_select_admin on public.interests
  for select to authenticated
  using (public.is_current_user_admin());

create or replace function public.admin_compatibility_with_user(p_other_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v public.profiles;
  o public.profiles;
  gender_ok boolean := false;
  sc numeric;
  elig boolean;
begin
  perform public.require_admin();

  select * into v from public.profiles where id = auth.uid();
  select * into o from public.profiles where id = p_other_id and status = 'active';

  if o.id is null then
    raise exception 'User not found';
  end if;

  gender_ok := v.gender is not null
    and o.gender is not null
    and o.gender = any (coalesce(v.genders_interested, '{}'))
    and v.gender = any (coalesce(o.genders_interested, '{}'));

  if not gender_ok then
    return jsonb_build_object(
      'gender_match', false,
      'score', null,
      'pair_eligible', null,
      'shared_interests', '[]'::jsonb
    );
  end if;

  sc := public.score_pair(v, o);
  elig := public.pair_eligible(v, o);

  return jsonb_build_object(
    'gender_match', true,
    'score', sc,
    'score_pct', round((sc * 100)::numeric, 1),
    'pair_eligible', elig,
    'shared_interests', coalesce(
      (
        select jsonb_agg(distinct ia.label order by ia.label)
        from public.interests ia
        join public.interests ib on lower(ia.label) = lower(ib.label)
        where ia.user_id = v.id and ib.user_id = o.id
      ),
      '[]'::jsonb
    )
  );
end;
$$;

revoke all on function public.admin_compatibility_with_user(uuid) from public;
grant execute on function public.admin_compatibility_with_user(uuid) to authenticated;
