-- Allow common phone camera formats on photos_webp so uploads don't fail when
-- a browser briefly sends PNG/JPEG before/instead of converted WebP.
-- Client still prefers real WebP encoding.

update storage.buckets
set
  allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png', 'image/heic', 'image/heif'],
  file_size_limit = 524288
where id = 'photos_webp';
