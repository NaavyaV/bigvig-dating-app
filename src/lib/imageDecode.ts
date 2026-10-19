/**
 * Decode phone camera photos (JPEG/PNG/WebP/HEIC when the browser can) onto a canvas.
 * iOS HEIC often fails createImageBitmap but may load via <img>; we try both.
 */

export async function decodeImageToBitmap(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    // Fall through to HTMLImageElement path
  }

  const url = URL.createObjectURL(file)
  try {
    const img = await loadHtmlImage(url)
    try {
      return await createImageBitmap(img, { imageOrientation: 'from-image' })
    } catch {
      // Last resort: draw via canvas from the HTMLImageElement in the caller
      // by converting through a temporary canvas → ImageBitmap
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, img.naturalWidth || img.width)
      canvas.height = Math.max(1, img.naturalHeight || img.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas not supported')
      ctx.drawImage(img, 0, 0)
      return await createImageBitmap(canvas)
    }
  } catch {
    const name = (file.name || '').toLowerCase()
    const type = (file.type || '').toLowerCase()
    if (
      type.includes('heic') ||
      type.includes('heif') ||
      name.endsWith('.heic') ||
      name.endsWith('.heif')
    ) {
      throw new Error(
        'This phone photo format (HEIC) isn’t supported in your browser. In iPhone Settings → Camera → Formats, choose Most Compatible, or export the photo as JPG and try again.',
      )
    }
    throw new Error('Couldn’t read that photo. Try a JPG or PNG instead.')
  } finally {
    URL.revokeObjectURL(url)
  }
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Image load failed'))
    img.decoding = 'async'
    img.src = url
  })
}

/** Quick check used when the user picks a file — fail fast with a clear message. */
export async function assertImageDecodable(file: File): Promise<void> {
  if (!file || file.size <= 0) throw new Error('That file looks empty. Pick another photo.')
  // Allow up to 40MB source; we always compress before upload.
  if (file.size > 40 * 1024 * 1024) {
    throw new Error('That photo is too large. Pick a smaller one or take a new shot.')
  }
  const bitmap = await decodeImageToBitmap(file)
  bitmap.close()
}
