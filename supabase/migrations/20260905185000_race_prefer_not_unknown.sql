-- Prefer-not-to-say / missing race is unknown (0.5), not a hard mismatch,
-- except must_match which pair_eligible already blocks.
create or replace function public.score_pair(a profiles, b profiles)
returns numeric
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  shared int;
  a_count int;
  b_count int;
  interest_score numeric := 0;
  intent_score numeric := 0;
  location_score numeric := 0;
  age_score numeric := 0;
  race_score numeric := 0.5;
  rand_score numeric;
  age_a int;
  age_b int;
  weight numeric;
  side_score numeric;
begin
  select count(*) into shared
  from public.interests ia
  join public.interests ib on lower(ia.label) = lower(ib.label)
  where ia.user_id = a.id and ib.user_id = b.id;

  select count(*) into a_count from public.interests where user_id = a.id;
  select count(*) into b_count from public.interests where user_id = b.id;

  if greatest(a_count, b_count) > 0 then
    interest_score := shared::numeric / greatest(a_count, b_count);
  end if;

  if a.relationship_intent = b.relationship_intent then
    intent_score := 1;
  elsif a.relationship_intent = 'open_to_both' or b.relationship_intent = 'open_to_both' then
    intent_score := 0.85;
  elsif a.relationship_intent is not null and b.relationship_intent is not null then
    intent_score := 0.2;
  end if;

  if a.city is not null and b.city is not null and lower(a.city) = lower(b.city) then
    location_score := 1;
  elsif a.is_utd and b.is_utd then
    location_score := 0.85;
  elsif a.is_utd or b.is_utd then
    location_score := 0.4;
  else
    location_score := 0.25;
  end if;

  age_a := public.age_from_dob(a.date_of_birth);
  age_b := public.age_from_dob(b.date_of_birth);
  age_score := greatest(0, 1 - (abs(age_a - age_b)::numeric / 12));

  race_score := 0;
  weight := 0;
  if a.preferred_race is null or a.preferred_race = 'no_preference' then
    race_score := race_score + 0.5;
    weight := weight + 1;
  else
    side_score := case
      when b.race is null or b.race = 'prefer_not' then 0.5
      when b.race = a.preferred_race then 1
      else 0
    end;
    side_score := side_score * case coalesce(a.race_importance, 'somewhat')
      when 'not_important' then 0.25
      when 'somewhat' then 0.55
      when 'important' then 0.8
      when 'must_match' then 1
      else 0.55 end;
    race_score := race_score + side_score;
    weight := weight + 1;
  end if;
  if b.preferred_race is null or b.preferred_race = 'no_preference' then
    race_score := race_score + 0.5;
    weight := weight + 1;
  else
    side_score := case
      when a.race is null or a.race = 'prefer_not' then 0.5
      when a.race = b.preferred_race then 1
      else 0
    end;
    side_score := side_score * case coalesce(b.race_importance, 'somewhat')
      when 'not_important' then 0.25
      when 'somewhat' then 0.55
      when 'important' then 0.8
      when 'must_match' then 1
      else 0.55 end;
    race_score := race_score + side_score;
    weight := weight + 1;
  end if;
  if weight > 0 then race_score := race_score / weight; else race_score := 0.5; end if;

  rand_score := abs(hashtext(a.id::text || b.id::text || (timezone('America/Chicago', now()))::date::text) % 1000) / 1000.0;

  return least(1,
    0.34 * interest_score +
    0.20 * intent_score +
    0.16 * location_score +
    0.12 * race_score +
    0.10 * age_score +
    0.08 * rand_score
  );
end;
$function$;
