import { decodeImageToBitmap } from './imageDecode'
import { encodeCanvasToWebp } from './webpEncode'
import type { EncodedPhoto } from './encodePhoto'

function blobFromCanvas(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality)
  })
}

/**
 * Create a heavily blurred preview photo.
 * Uses multi-pass downscale→upscale instead of canvas `filter: blur()`, which
 * Safari/iOS often ignore — leaving a sharp (just smaller) image in storage.
 */
export async function createBlurredPhoto(file: File, maxSize = 280): Promise<EncodedPhoto> {
  const bitmap = await decodeImageToBitmap(file)
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))

  const tinyW = Math.max(6, Math.round(w / 24))
  const tinyH = Math.max(6, Math.round(h / 24))

  try {
    const tiny = document.createElement('canvas')
    tiny.width = tinyW
    tiny.height = tinyH
    const tctx = tiny.getContext('2d')
    if (!tctx) throw new Error('Canvas not supported')
    tctx.imageSmoothingEnabled = true
    tctx.imageSmoothingQuality = 'low'
    tctx.drawImage(bitmap, 0, 0, tinyW, tinyH)

    const midW = Math.max(4, Math.round(tinyW / 2))
    const midH = Math.max(4, Math.round(tinyH / 2))
    const mid = document.createElement('canvas')
    mid.width = midW
    mid.height = midH
    const mctx = mid.getContext('2d')
    if (!mctx) throw new Error('Canvas not supported')
    mctx.imageSmoothingEnabled = true
    mctx.imageSmoothingQuality = 'low'
    mctx.drawImage(tiny, 0, 0, midW, midH)

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas not supported')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(mid, 0, 0, w, h)

    ctx.fillStyle = 'rgba(255, 246, 240, 0.18)'
    ctx.fillRect(0, 0, w, h)

    try {
      const webp = await encodeCanvasToWebp(canvas, 0.55)
      return { blob: webp, contentType: 'image/webp', extension: 'webp' }
    } catch {
      const jpeg = await blobFromCanvas(canvas, 'image/jpeg', 0.62)
      if (!jpeg) throw new Error('Could not create blurred preview')
      return {
        blob: new Blob([await jpeg.arrayBuffer()], { type: 'image/jpeg' }),
        contentType: 'image/jpeg',
        extension: 'jpg',
      }
    }
  } finally {
    bitmap.close()
  }
}
