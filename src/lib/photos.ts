import { supabase } from './supabase'

export {
  createOptimizedPhoto,
  MAX_UPLOAD_BYTES,
  PHOTO_MAX_EDGE,
  PHOTO_CONTENT_TYPE_WEBP as PHOTO_CONTENT_TYPE,
  type EncodedPhoto,
} from './encodePhoto'

/** Active upload + serve target. Legacy `photos` JPEG bucket is retired. */
export const PHOTO_UPLOAD_BUCKET = 'photos_webp' as const
/** @deprecated Kept only for reading any stray pre-migration rows. */
export const PHOTO_LEGACY_BUCKET = 'photos' as const
export type PhotoBucket = typeof PHOTO_UPLOAD_BUCKET | typeof PHOTO_LEGACY_BUCKET

/** Default bucket when media_bucket is missing. */
export const PHOTO_DEFAULT_BUCKET = PHOTO_UPLOAD_BUCKET

export type PhotoTransform = {
  width?: number
  height?: number
  quality?: number
  resize?: 'cover' | 'contain' | 'fill'
}

type CacheEntry = { url: string; expiresAt: number }

const urlCache = new Map<string, CacheEntry>()
const SIGNED_TTL_SEC = 60 * 60 * 12 // 12h — fewer resign + storage hits

function cacheKey(bucket: string, path: string, transform?: PhotoTransform) {
  if (!transform) return `${bucket}:${path}`
  return `${bucket}:${path}|w${transform.width ?? ''}|h${transform.height ?? ''}|q${transform.quality ?? ''}|${transform.resize ?? ''}`
}

function readCache(key: string) {
  const hit = urlCache.get(key)
  if (!hit) return null
  if (Date.now() > hit.expiresAt) {
    urlCache.delete(key)
    return null
  }
  return hit.url
}

function writeCache(key: string, url: string, ttlSec = SIGNED_TTL_SEC) {
  urlCache.set(key, { url, expiresAt: Date.now() + (ttlSec - 120) * 1000 })
}

async function createSigned(
  path: string,
  transform?: PhotoTransform,
  bucket: PhotoBucket | string = PHOTO_DEFAULT_BUCKET,
): Promise<string | null> {
  const key = cacheKey(bucket, path, transform)
  const cached = readCache(key)
  if (cached) return cached

  const options = transform
    ? {
        transform: {
          width: transform.width,
          height: transform.height,
          quality: transform.quality ?? 70,
          resize: transform.resize ?? 'cover',
        },
      }
    : undefined

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, SIGNED_TTL_SEC, options)

  if (!error && data?.signedUrl) {
    writeCache(key, data.signedUrl)
    return data.signedUrl
  }

  if (transform) {
    const { data: raw, error: rawError } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, SIGNED_TTL_SEC)
    if (rawError || !raw?.signedUrl) {
      console.error(rawError ?? error)
      return null
    }
    writeCache(key, raw.signedUrl)
    writeCache(cacheKey(bucket, path), raw.signedUrl)
    return raw.signedUrl
  }

  console.error(error)
  return null
}

export async function signedPhotoUrl(
  path: string | null | undefined,
  transform?: PhotoTransform,
  bucket: PhotoBucket | string = PHOTO_DEFAULT_BUCKET,
) {
  if (!path) return null
  return createSigned(path, transform, bucket)
}

export async function removeUserPhotoObjects(userId: string) {
  const { data: rows } = await supabase
    .from('photos')
    .select('storage_path, blurred_path, media_bucket')
    .eq('user_id', userId)

  const byBucket = new Map<string, string[]>()
  for (const row of rows ?? []) {
    const bucket = row.media_bucket || PHOTO_DEFAULT_BUCKET
    const list = byBucket.get(bucket) ?? []
    list.push(row.storage_path, row.blurred_path)
    byBucket.set(bucket, list)
  }

  for (const bucket of [PHOTO_UPLOAD_BUCKET, PHOTO_LEGACY_BUCKET] as const) {
    const fromFolders: string[] = []
    for (const folder of [`${userId}/clear`, `${userId}/blurred`]) {
      const { data } = await supabase.storage.from(bucket).list(folder, { limit: 100 })
      for (const item of data ?? []) {
        if (item.id) fromFolders.push(`${folder}/${item.name}`)
      }
    }
    const fromRows = byBucket.get(bucket) ?? []
    const paths = [...new Set([...fromRows, ...fromFolders].filter(Boolean))]
    if (paths.length) await supabase.storage.from(bucket).remove(paths)
  }
}

export async function signedPhotoUrls(
  paths: string[],
  transform?: PhotoTransform,
  bucket: PhotoBucket | string = PHOTO_DEFAULT_BUCKET,
) {
  if (!paths.length) return []
  return Promise.all(paths.map((p) => createSigned(p, transform, bucket))).then(
    (urls) => urls.filter(Boolean) as string[],
  )
}

const ADMIN_THUMB_TRANSFORM: PhotoTransform = {
  width: 320,
  height: 400,
  quality: 65,
  resize: 'cover',
}

/** Batch sign many paths for admin directory (parallel chunks; bulk API has no transform). */
export async function signedPhotoUrlMapByPath(
  items: { path: string; bucket: PhotoBucket | string }[],
  transform: PhotoTransform = ADMIN_THUMB_TRANSFORM,
): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!items.length) return out

  const uniqueItems = [
    ...new Map(
      items.map((item) => {
        const bucket = item.bucket || PHOTO_DEFAULT_BUCKET
        return [`${bucket}:${item.path}`, { path: item.path, bucket }] as const
      }),
    ).values(),
  ]

  const CONCURRENCY = 24
  for (let i = 0; i < uniqueItems.length; i += CONCURRENCY) {
    const chunk = uniqueItems.slice(i, i + CONCURRENCY)
    const signed = await Promise.all(
      chunk.map(({ path, bucket }) => signedPhotoUrl(path, transform, bucket)),
    )
    chunk.forEach(({ path, bucket }, idx) => {
      const url = signed[idx]
      if (url) out.set(`${bucket}:${path}`, url)
    })
  }

  return out
}

/** Display-sized match photo (cuts cached egress vs full originals). */
export const MATCH_PHOTO_TRANSFORM: PhotoTransform = {
  width: 800,
  height: 1067,
  quality: 68,
  resize: 'cover',
}

export const MATCH_THUMB_TRANSFORM: PhotoTransform = {
  width: 144,
  height: 144,
  quality: 58,
  resize: 'cover',
}

export const PREVIEW_PHOTO_TRANSFORM: PhotoTransform = {
  width: 640,
  height: 853,
  quality: 62,
  resize: 'cover',
}

/**
 * Fetch a photo with a determinate progress callback (0–1).
 * Uses blob URLs so decode happens after full download — no progressive left-to-right paint.
 */
export async function loadPhotoBlob(
  url: string,
  onProgress?: (ratio: number) => void,
): Promise<string> {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'force-cache' })
  if (!res.ok) throw new Error(`Photo fetch failed (${res.status})`)

  const total = Number(res.headers.get('content-length') || 0)
  if (!res.body || !total) {
    const blob = await res.blob()
    onProgress?.(1)
    return URL.createObjectURL(blob)
  }

  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    received += value.byteLength
    onProgress?.(Math.min(0.98, received / total))
  }
  const blob = new Blob(chunks as BlobPart[], {
    type: res.headers.get('content-type') || 'image/webp',
  })
  onProgress?.(1)
  return URL.createObjectURL(blob)
}
