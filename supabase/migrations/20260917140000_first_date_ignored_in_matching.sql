-- First-date style is profile color only: never a hard must-match, never scored.
-- "Matters a lot" on first_date had been blocking otherwise-good pairs.

create or replace function public.pair_eligible(a profiles, b profiles)
returns boolean
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  age_a int := public.age_from_dob(a.date_of_birth);
  age_b int := public.age_from_dob(b.date_of_birth);
  keys text[] := array[
    'drinking','smoking','exercise','pets','religion','politics','communication'
  ];
  k text;
  a_val text;
  b_val text;
  a_imp text;
  b_imp text;
begin
  if a.id = b.id then return false; end if;
  if a.status <> 'active' or b.status <> 'active' then return false; end if;
  if not a.profile_complete or not b.profile_complete then return false; end if;
  if not a.in_pool or not b.in_pool then return false; end if;
  if age_a < 18 or age_b < 18 then return false; end if;
  if a.gender is null or b.gender is null then return false; end if;
  if not (b.gender = any (a.genders_interested)) then return false; end if;
  if not (a.gender = any (b.genders_interested)) then return false; end if;
  if age_b < coalesce(a.age_pref_min, 18) or age_b > coalesce(a.age_pref_max, 99) then return false; end if;
  if age_a < coalesce(b.age_pref_min, 18) or age_a > coalesce(b.age_pref_max, 99) then return false; end if;
  if exists (
    select 1 from public.blocks
    where (blocker_id = a.id and blocked_id = b.id)
       or (blocker_id = b.id and blocked_id = a.id)
  ) then return false; end if;
  if public.pair_previously_rejected(a.id, b.id) then return false; end if;
  if exists (
    select 1 from public.matches m
    where m.user_low_id = least(a.id, b.id)
      and m.user_high_id = greatest(a.id, b.id)
      and m.status in ('PENDING', 'MATCHED')
  ) then return false; end if;

  if a.preferred_race is not null
    and a.preferred_race <> 'no_preference'
    and a.race_importance = 'must_match'
    and coalesce(b.race, '') is distinct from a.preferred_race
  then return false; end if;
  if b.preferred_race is not null
    and b.preferred_race <> 'no_preference'
    and b.race_importance = 'must_match'
    and coalesce(a.race, '') is distinct from b.preferred_race
  then return false; end if;

  if a.is_utd is true and coalesce(a.utd_only, false) and b.is_utd is not true then
    return false;
  end if;
  if b.is_utd is true and coalesce(b.utd_only, false) and a.is_utd is not true then
    return false;
  end if;

  -- Scalar dating prefs: must_match is a hard filter.
  -- Love language and first-date style are excluded (not used for pairing).
  foreach k in array keys loop
    a_val := nullif(trim(coalesce(a.dating_prefs->>k, '')), '');
    b_val := nullif(trim(coalesce(b.dating_prefs->>k, '')), '');
    a_imp := coalesce(a.dating_prefs->'partner_importance'->>k, '');
    b_imp := coalesce(b.dating_prefs->'partner_importance'->>k, '');

    if a_imp = 'must_match'
      and a_val is not null
      and lower(a_val) <> 'prefer not to say'
      and b_val is not null
      and lower(b_val) <> 'prefer not to say'
      and lower(a_val) is distinct from lower(b_val)
    then
      return false;
    end if;

    if b_imp = 'must_match'
      and b_val is not null
      and lower(b_val) <> 'prefer not to say'
      and a_val is not null
      and lower(a_val) <> 'prefer not to say'
      and lower(a_val) is distinct from lower(b_val)
    then
      return false;
    end if;
  end loop;

  return true;
end;
$function$;

create or replace function public.dating_prefs_lifestyle_score(a profiles, b profiles)
returns numeric
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  keys text[] := array[
    'drinking','smoking','exercise','pets','religion','politics','communication'
  ];
  k text;
  a_val text;
  b_val text;
  total numeric := 0;
  weight numeric := 0;
  w numeric;
  match_score numeric;
  ll_score numeric;
  a_imp text;
  b_imp text;
begin
  foreach k in array keys loop
    a_val := nullif(trim(coalesce(a.dating_prefs->>k, '')), '');
    b_val := nullif(trim(coalesce(b.dating_prefs->>k, '')), '');
    a_imp := coalesce(a.dating_prefs->'partner_importance'->>k, 'somewhat');
    b_imp := coalesce(b.dating_prefs->'partner_importance'->>k, 'somewhat');

    if a_val is null and b_val is null then
      match_score := 0.5;
    elsif a_val is null or b_val is null then
      match_score := 0.45;
    elsif lower(a_val) in ('prefer not to say') or lower(b_val) in ('prefer not to say') then
      match_score := 0.5;
    elsif lower(a_val) = lower(b_val) then
      match_score := 1;
    else
      match_score := 0;
    end if;

    w := (public.importance_weight(a_imp) + public.importance_weight(b_imp)) / 2.0;
    total := total + match_score * w;
    weight := weight + w;
  end loop;

  ll_score := public.love_language_overlap(a.dating_prefs, b.dating_prefs);
  a_imp := coalesce(a.dating_prefs->'partner_importance'->>'love_language', 'somewhat');
  b_imp := coalesce(b.dating_prefs->'partner_importance'->>'love_language', 'somewhat');
  w := (public.importance_weight(a_imp) + public.importance_weight(b_imp)) / 2.0;
  total := total + ll_score * w * 1.15;
  weight := weight + w * 1.15;

  if weight <= 0 then return 0.5; end if;
  return least(1, total / weight);
end;
$function$;
