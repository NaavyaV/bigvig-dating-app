-- first_date importance is no longer collected or used for matching.
-- Requiring it here blocked "Enter the pool" after photos already uploaded.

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
  interest_count int;
  prefs jsonb;
  love_count int;
  feat text;
  contact_ok boolean := false;
  race_ok boolean := false;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  select * into me from public.profiles where id = uid;
  if me.status <> 'active' then raise exception 'Account is not active'; end if;

  select count(*) into photo_count from public.photos where user_id = uid;
  select count(*) into interest_count from public.interests where user_id = uid;
  prefs := coalesce(me.dating_prefs, '{}'::jsonb);

  if jsonb_typeof(prefs->'love_language') = 'array' then
    love_count := jsonb_array_length(prefs->'love_language');
  elsif prefs->>'love_language' is not null and prefs->>'love_language' <> '' then
    love_count := 1;
  else
    love_count := 0;
  end if;

  if me.preferred_contact = 'instagram'
    and me.instagram_username is not null
    and char_length(trim(me.instagram_username)) >= 1
  then contact_ok := true;
  elsif me.preferred_contact = 'phone'
    and me.phone_number is not null
    and char_length(trim(me.phone_number)) >= 7
  then contact_ok := true;
  end if;

  if me.race is not null and char_length(trim(me.race)) >= 1
    and me.preferred_race is not null and char_length(trim(me.preferred_race)) >= 1
  then
    if me.preferred_race = 'no_preference' then
      race_ok := true;
    elsif me.race_importance is not null and char_length(trim(me.race_importance)) >= 1 then
      race_ok := true;
    end if;
  end if;

  if me.first_name is null or char_length(trim(me.first_name)) < 1
    or me.last_name is null or char_length(trim(me.last_name)) < 1
    or me.gender is null
    or coalesce(array_length(me.genders_interested, 1), 0) < 1
    or me.age_pref_min is null or me.age_pref_max is null
    or me.bio is null or char_length(trim(me.bio)) < 10
    or me.relationship_intent is null
    or not contact_ok
    or not race_ok
    or me.is_utd is null
    or me.class_year is null
    or me.major_job is null or char_length(trim(me.major_job)) < 1
    or (me.is_utd = false and (me.school_company is null or char_length(trim(me.school_company)) < 1))
    or photo_count < 1 or photo_count > 4
    or interest_count < 3 or interest_count > 7
    or prefs->>'drinking' is null
    or prefs->>'smoking' is null
    or prefs->>'exercise' is null
    or prefs->>'pets' is null
    or prefs->>'religion' is null
    or prefs->>'politics' is null
    or love_count < 1
    or prefs->>'first_date' is null
    or prefs->>'communication' is null
  then
    raise exception 'Profile is incomplete';
  end if;

  foreach feat in array array['drinking','smoking','exercise','pets','religion','politics','love_language','communication']
  loop
    if prefs#>>array['partner_importance', feat] is null then
      raise exception 'Profile is incomplete';
    end if;
  end loop;

  update public.profiles
  set profile_complete = true,
      in_pool = true,
      display_name = trim(me.first_name) || ' ' || trim(me.last_name),
      school_company = case when me.is_utd then 'UT Dallas' else me.school_company end,
      updated_at = now()
  where id = uid;

  return jsonb_build_object('ok', true);
end;
$function$;
