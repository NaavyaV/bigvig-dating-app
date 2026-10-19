-- Read-only directory of matches with display names (not raw UUIDs).
create or replace view public.matches_named
with (security_invoker = true)
as
select
  m.id as match_id,
  m.cycle_date,
  m.status,
  m.compatibility_score,
  m.created_at,
  m.expires_at,
  coalesce(
    nullif(trim(both from concat_ws(' ', pl.first_name, pl.last_name)), ''),
    pl.display_name,
    pl.email,
    m.user_low_id::text
  ) as person_a,
  pl.email as person_a_email,
  m.low_response as person_a_response,
  coalesce(
    nullif(trim(both from concat_ws(' ', ph.first_name, ph.last_name)), ''),
    ph.display_name,
    ph.email,
    m.user_high_id::text
  ) as person_b,
  ph.email as person_b_email,
  m.high_response as person_b_response,
  m.notification_sent_at,
  m.mutual_notified_at
from public.matches m
join public.profiles pl on pl.id = m.user_low_id
join public.profiles ph on ph.id = m.user_high_id
order by m.created_at desc;

comment on view public.matches_named is
  'Read-only match directory with names instead of user UUIDs. person_a/person_b follow user_low_id/user_high_id ordering.';

revoke all on public.matches_named from anon, authenticated;
grant select on public.matches_named to service_role;
