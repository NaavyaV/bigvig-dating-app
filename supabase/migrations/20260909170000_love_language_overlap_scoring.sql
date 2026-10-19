-- Love language: never a hard must-match; score by overlap.
-- Other dating prefs: soft score; scalar must_match still hard-filters in pair_eligible.

create or replace function public.importance_weight(p_level text)
returns numeric
language sql
immutable
as $$
  select case coalesce(p_level, 'somewhat')
    when 'not_important' then 0.2
    when 'somewhat' then 0.5
    when 'important' then 0.75
    when 'must_match' then 1.0
    else 0.5
  end;
$$;

create or replace function public.love_language_overlap(a_prefs jsonb, b_prefs jsonb)
returns numeric
language plpgsql
stable
set search_path to 'public'
as $$
declare
  a_ll text[];
  b_ll text[];
  shared int := 0;
  label text;
begin
  select coalesce(array_agg(lower(x)), '{}')
    into a_ll
  from jsonb_array_elements_text(coalesce(a_prefs->'love_language', '[]'::jsonb)) as t(x)
  where nullif(trim(x), '') is not null;

  select coalesce(array_agg(lower(x)), '{}')
    into b_ll
  from jsonb_array_elements_text(coalesce(b_prefs->'love_language', '[]'::jsonb)) as t(x)
  where nullif(trim(x), '') is not null;

  if coalesce(cardinality(a_ll), 0) = 0 or coalesce(cardinality(b_ll), 0) = 0 then
    return 0.5;
  end if;

  foreach label in array a_ll loop
    if label = any (b_ll) then
      shared := shared + 1;
    end if;
  end loop;

  -- Prioritize when many overlap; identical sets score 1, partial overlap scales up.
  return shared::numeric / greatest(cardinality(a_ll), cardinality(b_ll));
end;
$$;

create or replace function public.dating_prefs_lifestyle_score(a profiles, b profiles)
returns numeric
language plpgsql
stable
set search_path to 'public'
as $$
declare
  keys text[] := array[
    'drinking','smoking','exercise','pets','religion','politics','first_date','communication'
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

  -- Love languages: overlap share, never treated as exact-only.
  ll_score := public.love_language_overlap(a.dating_prefs, b.dating_prefs);
  a_imp := coalesce(a.dating_prefs->'partner_importance'->>'love_language', 'somewhat');
  b_imp := coalesce(b.dating_prefs->'partner_importance'->>'love_language', 'somewhat');
  w := (public.importance_weight(a_imp) + public.importance_weight(b_imp)) / 2.0;
  total := total + ll_score * w * 1.15;
  weight := weight + w * 1.15;

  if weight <= 0 then return 0.5; end if;
  return least(1, total / weight);
end;
$$;
