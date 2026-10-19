-- Remove Spotify / music matching.
drop function if exists public.music_compatibility(jsonb, jsonb);
drop function if exists public.shared_music_genres(jsonb, jsonb);

alter table public.profiles drop constraint if exists music_importance_check;
alter table public.profiles drop column if exists music_prefs;
alter table public.profiles drop column if exists music_importance;
