-- Holistic matching: consider all eligible pairs, take highest scores first
-- (global greedy by weight). Replaces UUID-order one-sided claiming.

create or replace function public.run_daily_match_cycle()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  cycle date := (timezone('America/Chicago', now()))::date;
  min_score constant numeric := 0.28;
  pool uuid[];
  used uuid[] := '{}';
  edge record;
  low_id uuid;
  high_id uuid;
  new_match public.matches;
  created jsonb := '[]'::jsonb;
  low_email text;
  high_email text;
  low_name text;
  high_name text;
  edges_considered int := 0;
begin
  if coalesce(auth.jwt() ->> 'role', '') is distinct from 'service_role' then
    raise exception 'service_role required';
  end if;

  perform public.expire_stale_matches();

  select coalesce(array_agg(p.id order by p.id), '{}') into pool
  from public.profiles p
  where p.status = 'active'
    and p.profile_complete = true
    and p.in_pool = true
    and not exists (
      select 1 from public.matches m
      where m.status in ('PENDING', 'MATCHED')
        and (m.user_low_id = p.id or m.user_high_id = p.id)
    )
    and not exists (
      select 1 from public.matches m
      where m.cycle_date = cycle
        and (m.user_low_id = p.id or m.user_high_id = p.id)
    );

  -- Rank every eligible unordered pair by compatibility (highest first).
  -- Tie-break with a stable per-day hash so order isn't UUID-biased.
  for edge in
    select s.a_id, s.b_id, s.score
    from (
      select
        a.id as a_id,
        b.id as b_id,
        public.score_pair(a, b) as score
      from public.profiles a
      join public.profiles b
        on a.id < b.id
       and a.id = any (pool)
       and b.id = any (pool)
      where public.pair_eligible(a, b)
    ) s
    where s.score >= min_score
    order by
      s.score desc,
      abs(hashtext(s.a_id::text || s.b_id::text || cycle::text))
  loop
    edges_considered := edges_considered + 1;

    if edge.a_id = any (used) or edge.b_id = any (used) then
      continue;
    end if;

    low_id := edge.a_id;
    high_id := edge.b_id;

    begin
      insert into public.matches (user_low_id, user_high_id, cycle_date, compatibility_score)
      values (low_id, high_id, cycle, edge.score)
      returning * into new_match;
    exception when unique_violation then
      continue;
    end;

    used := used || low_id || high_id;

    select u.email into low_email from auth.users u where u.id = low_id;
    select u.email into high_email from auth.users u where u.id = high_id;
    select coalesce(nullif(trim(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, '')), ''), pr.display_name, 'there')
      into low_name from public.profiles pr where pr.id = low_id;
    select coalesce(nullif(trim(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, '')), ''), pr.display_name, 'there')
      into high_name from public.profiles pr where pr.id = high_id;

    created := created || jsonb_build_array(
      jsonb_build_object(
        'match_id', new_match.id,
        'score', new_match.compatibility_score,
        'users', jsonb_build_array(
          jsonb_build_object('id', low_id, 'email', low_email, 'name', low_name),
          jsonb_build_object('id', high_id, 'email', high_email, 'name', high_name)
        )
      )
    );
  end loop;

  return jsonb_build_object(
    'cycle_date', cycle,
    'pool_size', coalesce(cardinality(pool), 0),
    'edges_considered', edges_considered,
    'matches_created', jsonb_array_length(created),
    'matches', created
  );
end;
$function$;

comment on function public.run_daily_match_cycle() is
  'Daily pairing: global highest-score-first greedy over all eligible pairs (not UUID order).';
