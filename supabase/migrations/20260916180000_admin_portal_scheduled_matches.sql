-- Admin portal: directory access + scheduled matches that release at the daily drop.
-- Does not change algorithmic pairing except people already matched by admin for that cycle
-- are excluded from the pool (same as any other same-day match).

create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

revoke all on function public.is_current_user_admin() from public;
grant execute on function public.is_current_user_admin() to authenticated;

create or replace function public.require_admin()
returns void
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if not public.is_current_user_admin() then
    raise exception 'Admin only';
  end if;
end;
$$;

revoke all on function public.require_admin() from public;
grant execute on function public.require_admin() to authenticated;

-- Directory: admins can read all profiles + photos (RLS).
drop policy if exists profiles_select_admin on public.profiles;
create policy profiles_select_admin on public.profiles
  for select to authenticated
  using (public.is_current_user_admin());

drop policy if exists photos_select_admin on public.photos;
create policy photos_select_admin on public.photos
  for select to authenticated
  using (public.is_current_user_admin());

-- Storage: admins can sign/read any object in photo buckets.
drop policy if exists photos_storage_admin_select on storage.objects;
create policy photos_storage_admin_select on storage.objects
  for select to authenticated
  using (
    bucket_id in ('photos', 'photos_webp')
    and public.is_current_user_admin()
  );

drop policy if exists photos_webp_storage_admin_select on storage.objects;
create policy photos_webp_storage_admin_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'photos_webp'
    and public.is_current_user_admin()
  );

-- Queue of admin-forced pairs released by run_daily_match_cycle.
create table if not exists public.admin_scheduled_matches (
  id uuid primary key default gen_random_uuid(),
  user_low_id uuid not null references public.profiles(id) on delete cascade,
  user_high_id uuid not null references public.profiles(id) on delete cascade,
  release_cycle_date date not null,
  note text,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  consumed_at timestamptz,
  consumed_match_id uuid references public.matches(id) on delete set null,
  skip_reason text,
  constraint admin_scheduled_ordered check (user_low_id < user_high_id),
  constraint admin_scheduled_not_self check (user_low_id <> user_high_id)
);

create unique index if not exists admin_scheduled_active_pair_cycle_uidx
  on public.admin_scheduled_matches (user_low_id, user_high_id, release_cycle_date)
  where cancelled_at is null and consumed_at is null;

create index if not exists admin_scheduled_release_idx
  on public.admin_scheduled_matches (release_cycle_date)
  where cancelled_at is null and consumed_at is null;

alter table public.admin_scheduled_matches enable row level security;

drop policy if exists admin_scheduled_select on public.admin_scheduled_matches;
create policy admin_scheduled_select on public.admin_scheduled_matches
  for select to authenticated
  using (public.is_current_user_admin());

-- Next Chicago cycle date for admin scheduling (5:17 PM America/Chicago drop).
create or replace function public.next_match_cycle_date()
returns date
language plpgsql
stable
set search_path to 'public'
as $$
declare
  chicago_now timestamp := timezone('America/Chicago', now());
  cycle date := chicago_now::date;
  mins int := extract(hour from chicago_now)::int * 60 + extract(minute from chicago_now)::int;
begin
  -- Drop is 17:17 Chicago; after that, schedule for tomorrow.
  if mins >= (17 * 60 + 17) then
    return cycle + 1;
  end if;
  return cycle;
end;
$$;

revoke all on function public.next_match_cycle_date() from public;
grant execute on function public.next_match_cycle_date() to authenticated;

create or replace function public.admin_schedule_match(
  p_user_a uuid,
  p_user_b uuid,
  p_note text default null,
  p_release_cycle_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  low_id uuid := least(p_user_a, p_user_b);
  high_id uuid := greatest(p_user_a, p_user_b);
  release date := coalesce(p_release_cycle_date, public.next_match_cycle_date());
  row public.admin_scheduled_matches;
  a_name text;
  b_name text;
begin
  perform public.require_admin();

  if p_user_a is null or p_user_b is null or p_user_a = p_user_b then
    raise exception 'Pick two different people';
  end if;

  if not exists (select 1 from public.profiles where id = low_id and status = 'active') then
    raise exception 'First user is missing or inactive';
  end if;
  if not exists (select 1 from public.profiles where id = high_id and status = 'active') then
    raise exception 'Second user is missing or inactive';
  end if;

  insert into public.admin_scheduled_matches (
    user_low_id, user_high_id, release_cycle_date, note, created_by
  ) values (
    low_id, high_id, release, nullif(trim(coalesce(p_note, '')), ''), auth.uid()
  )
  returning * into row;

  select coalesce(nullif(trim(coalesce(first_name,'') || ' ' || coalesce(last_name,'')), ''), display_name, email)
    into a_name from public.profiles where id = low_id;
  select coalesce(nullif(trim(coalesce(first_name,'') || ' ' || coalesce(last_name,'')), ''), display_name, email)
    into b_name from public.profiles where id = high_id;

  return jsonb_build_object(
    'id', row.id,
    'release_cycle_date', row.release_cycle_date,
    'person_a', a_name,
    'person_b', b_name,
    'note', row.note
  );
exception when unique_violation then
  raise exception 'That pair is already scheduled for %', release;
end;
$$;

revoke all on function public.admin_schedule_match(uuid, uuid, text, date) from public;
grant execute on function public.admin_schedule_match(uuid, uuid, text, date) to authenticated;

create or replace function public.admin_cancel_scheduled_match(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  updated int;
begin
  perform public.require_admin();
  update public.admin_scheduled_matches
  set cancelled_at = now()
  where id = p_id
    and cancelled_at is null
    and consumed_at is null;
  get diagnostics updated = row_count;
  if updated = 0 then
    raise exception 'Schedule not found or already released/cancelled';
  end if;
  return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;

revoke all on function public.admin_cancel_scheduled_match(uuid) from public;
grant execute on function public.admin_cancel_scheduled_match(uuid) to authenticated;

create or replace function public.admin_list_scheduled_matches()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  rows jsonb;
begin
  perform public.require_admin();
  select coalesce(jsonb_agg(item order by release_cycle_date, created_at), '[]'::jsonb)
  into rows
  from (
    select jsonb_build_object(
      'id', s.id,
      'release_cycle_date', s.release_cycle_date,
      'note', s.note,
      'created_at', s.created_at,
      'user_low_id', s.user_low_id,
      'user_high_id', s.user_high_id,
      'person_a', coalesce(nullif(trim(coalesce(a.first_name,'') || ' ' || coalesce(a.last_name,'')), ''), a.display_name, a.email),
      'person_b', coalesce(nullif(trim(coalesce(b.first_name,'') || ' ' || coalesce(b.last_name,'')), ''), b.display_name, b.email),
      'gender_a', a.gender,
      'gender_b', b.gender
    ) as item,
    s.release_cycle_date,
    s.created_at
    from public.admin_scheduled_matches s
    join public.profiles a on a.id = s.user_low_id
    join public.profiles b on b.id = s.user_high_id
    where s.cancelled_at is null
      and s.consumed_at is null
      and s.release_cycle_date >= public.next_match_cycle_date() - 1
  ) q;
  return rows;
end;
$$;

revoke all on function public.admin_list_scheduled_matches() from public;
grant execute on function public.admin_list_scheduled_matches() to authenticated;

-- Apply queued admin pairs at the start of a cycle (service_role only via daily job).
create or replace function public.apply_admin_scheduled_matches(p_cycle date)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  item record;
  low_id uuid;
  high_id uuid;
  new_match public.matches;
  created jsonb := '[]'::jsonb;
  low_email text;
  high_email text;
  low_name text;
  high_name text;
  score numeric;
  reason text;
begin
  for item in
    select *
    from public.admin_scheduled_matches s
    where s.cancelled_at is null
      and s.consumed_at is null
      and s.release_cycle_date = p_cycle
    order by s.created_at
  loop
    low_id := item.user_low_id;
    high_id := item.user_high_id;
    reason := null;

    if exists (
      select 1 from public.matches m
      where m.cycle_date = p_cycle
        and (m.user_low_id in (low_id, high_id) or m.user_high_id in (low_id, high_id))
    ) then
      reason := 'already_matched_today';
    elsif exists (
      select 1 from public.matches m
      where m.status in ('PENDING', 'MATCHED')
        and (m.user_low_id in (low_id, high_id) or m.user_high_id in (low_id, high_id))
    ) then
      reason := 'open_match_exists';
    end if;

    if reason is not null then
      update public.admin_scheduled_matches
      set consumed_at = now(), skip_reason = reason
      where id = item.id;
      continue;
    end if;

    begin
      select public.score_pair(a, b) into score
      from public.profiles a, public.profiles b
      where a.id = low_id and b.id = high_id;

      insert into public.matches (user_low_id, user_high_id, cycle_date, compatibility_score)
      values (low_id, high_id, p_cycle, coalesce(score, 0.5))
      returning * into new_match;
    exception when unique_violation then
      update public.admin_scheduled_matches
      set consumed_at = now(), skip_reason = 'unique_violation'
      where id = item.id;
      continue;
    end;

    update public.admin_scheduled_matches
    set consumed_at = now(), consumed_match_id = new_match.id
    where id = item.id;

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
        'source', 'admin',
        'users', jsonb_build_array(
          jsonb_build_object('id', low_id, 'email', low_email, 'name', low_name),
          jsonb_build_object('id', high_id, 'email', high_email, 'name', high_name)
        )
      )
    );
  end loop;

  return created;
end;
$$;

revoke all on function public.apply_admin_scheduled_matches(date) from public;
-- Only callable from security definer daily cycle (service role JWT).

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
  admin_created jsonb := '[]'::jsonb;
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

  -- Admin-forced pairs first (same emails path as algorithmic matches).
  admin_created := public.apply_admin_scheduled_matches(cycle);
  created := admin_created;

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
      cross join lateral (
        select
          public.age_from_dob(a.date_of_birth) as age_a,
          public.age_from_dob(b.date_of_birth) as age_b
      ) ages
      where
        a.gender is not null
        and b.gender is not null
        and b.gender = any (a.genders_interested)
        and a.gender = any (b.genders_interested)
        and ages.age_a >= 18
        and ages.age_b >= 18
        and ages.age_b between coalesce(a.age_pref_min, 18) and coalesce(a.age_pref_max, 99)
        and ages.age_a between coalesce(b.age_pref_min, 18) and coalesce(b.age_pref_max, 99)
        and not (a.is_utd is true and coalesce(a.utd_only, false) and b.is_utd is not true)
        and not (b.is_utd is true and coalesce(b.utd_only, false) and a.is_utd is not true)
        and not (
          a.preferred_race is not null
          and a.preferred_race <> 'no_preference'
          and a.race_importance = 'must_match'
          and coalesce(b.race, '') is distinct from a.preferred_race
        )
        and not (
          b.preferred_race is not null
          and b.preferred_race <> 'no_preference'
          and b.race_importance = 'must_match'
          and coalesce(a.race, '') is distinct from b.preferred_race
        )
        and not exists (
          select 1 from public.blocks blk
          where (blk.blocker_id = a.id and blk.blocked_id = b.id)
             or (blk.blocker_id = b.id and blk.blocked_id = a.id)
        )
        and not public.pair_previously_rejected(a.id, b.id)
        and public.pair_eligible(a, b)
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
        'source', 'algorithm',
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
    'scored_pairs', edges_considered,
    'admin_matches_created', jsonb_array_length(admin_created),
    'matches_created', jsonb_array_length(created),
    'matches', created
  );
end;
$function$;

comment on function public.run_daily_match_cycle() is
  'Daily pairing: expire prior-cycle PENDING, apply admin scheduled matches, then hard-filter + score-first greedy.';
