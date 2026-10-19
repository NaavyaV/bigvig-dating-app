-- Future uploads to photos_webp must be real WebP. PNG/JPEG were slipping
-- through canvas toBlob (spec fallback) with .webp filenames.
update storage.buckets
set
  allowed_mime_types = array['image/webp'],
  file_size_limit = 262144
where id = 'photos_webp';
