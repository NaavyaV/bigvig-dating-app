import { createBlurredPhoto } from './blur'
import { assertImageDecodable } from './imageDecode'
import { createOptimizedPhoto, type EncodedPhoto } from './encodePhoto'
import { supabase } from './supabase'
import {
  PHOTO_DEFAULT_BUCKET,
  PHOTO_UPLOAD_BUCKET,
  type PhotoBucket,
} from './photos'

export type PhotoDraft = {
  id: string
  previewUrl: string
  file?: File
  existingClearPath?: string
  existingBlurredPath?: string
  existingBucket?: PhotoBucket | string
}

type ExistingPhotoRow = {
  id: string
  storage_path: string
  blurred_path: string
  media_bucket?: string | null
  sort_order: number
}

export const PHOTO_INPUT_ACCEPT =
  'image/*,image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif'

/** Validate a picked file early so users get a clear error before hitting Save. */
export async function preparePhotoDraft(file: File): Promise<PhotoDraft> {
  await assertImageDecodable(file)
  return {
    id: crypto.randomUUID(),
    file,
    previewUrl: URL.createObjectURL(file),
  }
}

function friendlyUploadError(err: unknown): Error {
  const raw =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message)
      : err instanceof Error
        ? err.message
        : String(err)

  const lower = raw.toLowerCase()
  if (lower.includes('mime') || lower.includes('not supported')) {
    return new Error('That photo format wasn’t accepted. Try a JPG or PNG from your camera roll.')
  }
  if (lower.includes('maximum allowed size') || lower.includes('payload') || lower.includes('too large')) {
    return new Error('That photo is too large. Try another shot or a smaller image.')
  }
  if (lower.includes('network') || lower.includes('fetch')) {
    return new Error('Upload failed due to the network. Check your connection and try again.')
  }
  return err instanceof Error ? err : new Error(raw || 'Could not save photos')
}

async function uploadEncoded(
  path: string,
  encoded: EncodedPhoto,
) {
  const bytes = await encoded.blob.arrayBuffer()
  const { error } = await supabase.storage.from(PHOTO_UPLOAD_BUCKET).upload(path, bytes, {
    upsert: true,
    contentType: encoded.contentType,
    cacheControl: '31536000',
  })
  if (error) throw friendlyUploadError(error)
}

/**
 * Persist the draft gallery without re-uploading unchanged photos.
 * New/replaced files go to `photos_webp` as WebP (JPEG fallback if needed).
 */
export async function persistPhotoDrafts(userId: string, drafts: PhotoDraft[]) {
  if (drafts.length < 1 || drafts.length > 4) {
    throw new Error('Keep 1–4 photos on your profile.')
  }

  const { data: oldRows, error: oldError } = await supabase
    .from('photos')
    .select('id, storage_path, blurred_path, media_bucket, sort_order')
    .eq('user_id', userId)
  if (oldError) throw friendlyUploadError(oldError)

  const oldByClear = new Map(
    ((oldRows ?? []) as ExistingPhotoRow[]).map((row) => [row.storage_path, row]),
  )

  type FinalRow = {
    storage_path: string
    blurred_path: string
    media_bucket: string
    sort_order: number
  }

  const finalRows: FinalRow[] = []
  const keptClearPaths = new Set<string>()

  for (let i = 0; i < drafts.length; i++) {
    const draft = drafts[i]
    if (!draft.file) {
      if (!draft.existingClearPath || !draft.existingBlurredPath) {
        throw new Error('Missing photo file')
      }
      const bucket =
        draft.existingBucket ||
        oldByClear.get(draft.existingClearPath)?.media_bucket ||
        PHOTO_DEFAULT_BUCKET
      finalRows.push({
        storage_path: draft.existingClearPath,
        blurred_path: draft.existingBlurredPath,
        media_bucket: bucket,
        sort_order: i,
      })
      keptClearPaths.add(draft.existingClearPath)
      continue
    }

    let optimized: EncodedPhoto
    let blurred: EncodedPhoto
    try {
      optimized = await createOptimizedPhoto(draft.file)
      blurred = await createBlurredPhoto(draft.file)
    } catch (err) {
      throw friendlyUploadError(err)
    }

    const stamp = `${Date.now()}-${i}`
    const clearPath = `${userId}/clear/${stamp}.${optimized.extension}`
    const blurPath = `${userId}/blurred/${stamp}.${blurred.extension}`

    await uploadEncoded(clearPath, optimized)
    await uploadEncoded(blurPath, blurred)

    finalRows.push({
      storage_path: clearPath,
      blurred_path: blurPath,
      media_bucket: PHOTO_UPLOAD_BUCKET,
      sort_order: i,
    })
  }

  const toRemoveByBucket = new Map<string, string[]>()
  for (const row of (oldRows ?? []) as ExistingPhotoRow[]) {
    if (keptClearPaths.has(row.storage_path)) continue
    const bucket = row.media_bucket || PHOTO_DEFAULT_BUCKET
    const list = toRemoveByBucket.get(bucket) ?? []
    list.push(row.storage_path, row.blurred_path)
    toRemoveByBucket.set(bucket, list)
  }
  for (const [bucket, paths] of toRemoveByBucket) {
    const unique = [...new Set(paths.filter(Boolean))]
    if (unique.length) await supabase.storage.from(bucket).remove(unique)
  }

  const { error: delError } = await supabase.from('photos').delete().eq('user_id', userId)
  if (delError) throw friendlyUploadError(delError)

  const { error: insError } = await supabase.from('photos').insert(
    finalRows.map((row) => ({
      user_id: userId,
      storage_path: row.storage_path,
      blurred_path: row.blurred_path,
      media_bucket: row.media_bucket,
      sort_order: row.sort_order,
    })),
  )
  if (insError) throw friendlyUploadError(insError)
}
