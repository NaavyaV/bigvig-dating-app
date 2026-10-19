/** Verified WebP bytes ready for storage. Never JPEG/PNG. */
export type EncodedWebp = {
  blob: Blob
  contentType: 'image/webp'
  extension: 'webp'
}

export const WEBP_CONTENT_TYPE = 'image/webp' as const
export const WEBP_EXTENSION = 'webp' as const

const WEBP_RIFF = [0x52, 0x49, 0x46, 0x46] as const
const WEBP_TAG = [0x57, 0x45, 0x42, 0x50] as const

/**
 * Prefer WASM on browsers where canvas `toBlob('image/webp')` silently returns PNG
 * (HTML spec fallback — common on older Safari). Canvas is tried first only when
 * we already know it produces real WebP.
 */
let encoder: 'auto' | 'canvas' | 'wasm' = 'auto'

function blobFromCanvas(
  canvas: HTMLCanvasElement,
  quality: number,
  type: string,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality)
  })
}

function headerMatches(bytes: Uint8Array, offset: number, expected: readonly number[]) {
  return expected.every((value, i) => bytes[offset + i] === value)
}

/** True only if the bytes are RIFF/WEBP, regardless of filename or Blob.type. */
export async function isWebpBlob(blob: Blob): Promise<boolean> {
  if (blob.size < 12) return false
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer())
  return headerMatches(header, 0, WEBP_RIFF) && headerMatches(header, 8, WEBP_TAG)
}

export function asWebpBlob(source: Blob | ArrayBuffer): Blob {
  return new Blob([source], { type: WEBP_CONTENT_TYPE })
}

export async function toWebpFile(blob: Blob, filename: string): Promise<File> {
  if (!(await isWebpBlob(blob))) {
    throw new Error('Could not convert that photo. Try a JPG or another PNG.')
  }
  const bytes = await blob.arrayBuffer()
  const name = filename.toLowerCase().endsWith('.webp') ? filename : `${filename}.webp`
  return new File([bytes], name, { type: WEBP_CONTENT_TYPE, lastModified: Date.now() })
}

async function encodeWithWasm(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas not supported')
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const encode = (await import('@jsquash/webp/encode')).default
  const buffer = await encode(imageData, {
    quality: Math.round(Math.min(100, Math.max(1, quality * 100))),
  })
  const blob = asWebpBlob(buffer)
  if (!(await isWebpBlob(blob))) {
    throw new Error('WebP encoder produced invalid output')
  }
  return blob
}

/**
 * Encode the current canvas as real WebP.
 * Canvas `toBlob('image/webp')` is spec'd to silently emit PNG when WebP
 * encoding is missing — that is how this app stored 1MB "webp" files.
 */
export async function encodeCanvasToWebp(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  if (encoder === 'canvas' || encoder === 'auto') {
    const candidate = await blobFromCanvas(canvas, quality, 'image/webp')
    if (candidate && (await isWebpBlob(candidate))) {
      encoder = 'canvas'
      return asWebpBlob(candidate)
    }
    // Fall through to WASM (and remember so we don't keep emitting PNGs).
    encoder = 'wasm'
  }
  try {
    return await encodeWithWasm(canvas, quality)
  } catch (err) {
    // Last resort: try canvas once more in case WASM failed to load.
    const candidate = await blobFromCanvas(canvas, quality, 'image/webp')
    if (candidate && (await isWebpBlob(candidate))) {
      encoder = 'canvas'
      return asWebpBlob(candidate)
    }
    throw err instanceof Error
      ? err
      : new Error('Could not convert photo to WebP. Try another image.')
  }
}

export function encodedWebp(blob: Blob): EncodedWebp {
  return { blob: asWebpBlob(blob), contentType: WEBP_CONTENT_TYPE, extension: WEBP_EXTENSION }
}
