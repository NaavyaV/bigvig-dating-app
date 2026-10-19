-- Parallel WebP bucket; original `photos` bucket stays untouched as rollback.
-- (Applied remotely; kept here for repo history.)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'photos_webp',
  'photos_webp',
  false,
  5242880,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

alter table public.photos
  add column if not exists media_bucket text not null default 'photos';

-- See remote migrations for policies, photo_webp_migration, get_match_view photo_bucket,
-- and storage_usage_snapshot().
