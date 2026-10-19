import { decodeImageToBitmap } from './imageDecode'
import { encodeCanvasToWebp } from './webpEncode'

export type EncodedPhoto = {
  blob: Blob
  contentType: 'image/webp' | 'image/jpeg'
  extension: 'webp' | 'jpg'
}

/** Match storage bucket limit with a little headroom. */
export const MAX_UPLOAD_BYTES = 480 * 1024
export const PHOTO_MAX_EDGE = 1200
export const PHOTO_MIN_EDGE = 360
export const PHOTO_CONTENT_TYPE_WEBP = 'image/webp' as const
export const PHOTO_CONTENT_TYPE_JPEG = 'image/jpeg' as const

function blobFromCanvas(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality)
  })
}

async function encodeCanvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const blob = await blobFromCanvas(canvas, 'image/jpeg', quality)
  if (!blob || blob.size < 32) throw new Error('JPEG encode failed')
  return new Blob([await blob.arrayBuffer()], { type: PHOTO_CONTENT_TYPE_JPEG })
}

async function encodePreferWebp(canvas: HTMLCanvasElement, quality: number): Promise<EncodedPhoto> {
  try {
    const webp = await encodeCanvasToWebp(canvas, quality)
    return { blob: webp, contentType: 'image/webp', extension: 'webp' }
  } catch {
    const jpeg = await encodeCanvasToJpeg(canvas, Math.min(0.92, quality + 0.08))
    return { blob: jpeg, contentType: 'image/jpeg', extension: 'jpg' }
  }
}

/**
 * Downscale + compress a user photo for upload.
 * Tries WebP first, falls back to JPEG so Safari / older phones still succeed.
 */
export async function createOptimizedPhoto(
  file: File,
  maxSize = PHOTO_MAX_EDGE,
  startQuality = 0.78,
): Promise<EncodedPhoto> {
  const bitmap = await decodeImageToBitmap(file)
  try {
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
    let w = Math.max(1, Math.round(bitmap.width * scale))
    let h = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas not supported on this browser')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    let quality = startQuality
    let encoded: EncodedPhoto | null = null

    for (let attempt = 0; attempt < 12; attempt++) {
      canvas.width = w
      canvas.height = h
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(bitmap, 0, 0, w, h)
      encoded = await encodePreferWebp(canvas, quality)
      if (encoded.blob.size <= MAX_UPLOAD_BYTES) break

      if (quality > 0.48) {
        quality = Math.max(0.48, quality - 0.07)
      } else {
        w = Math.max(PHOTO_MIN_EDGE, Math.round(w * 0.85))
        h = Math.max(PHOTO_MIN_EDGE, Math.round(h * 0.85))
      }
    }

    if (!encoded || encoded.blob.size > MAX_UPLOAD_BYTES) {
      throw new Error('Photo is still too large after compressing. Try a different image.')
    }
    return encoded
  } finally {
    bitmap.close()
  }
}
