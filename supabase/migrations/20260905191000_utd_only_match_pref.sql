-- Affiliated users can require UTD-only pairing.
alter table public.profiles
  add column if not exists utd_only boolean not null default false;
