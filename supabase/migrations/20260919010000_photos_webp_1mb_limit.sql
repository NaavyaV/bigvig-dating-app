-- Give compressed camera photos more headroom (client targets ≤480KB).
update storage.buckets
set file_size_limit = 1048576
where id = 'photos_webp';
