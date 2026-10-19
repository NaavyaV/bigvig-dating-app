/**
 * One-off: rebuild every photos.blurred_path from the clear original using sharp.
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/reblur-photos.mjs
 */
import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Need SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
})

async function blurBuffer(input) {
  return sharp(input)
    .rotate()
    .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
    .blur(28)
    .modulate({ brightness: 1.05, saturation: 1.1 })
    .jpeg({ quality: 55, mozjpeg: true })
    .toBuffer()
}

const { data: rows, error } = await supabase
  .from('photos')
  .select('id, storage_path, blurred_path')
  .order('created_at', { ascending: true })

if (error) {
  console.error('Failed to list photos:', error.message)
  process.exit(1)
}

console.log(`Reblurring ${rows.length} photo(s)…`)

let ok = 0
let fail = 0

for (const row of rows) {
  try {
    const { data: file, error: dlErr } = await supabase.storage
      .from('photos')
      .download(row.storage_path)
    if (dlErr || !file) throw new Error(dlErr?.message || 'download failed')

    const clearBuf = Buffer.from(await file.arrayBuffer())
    const blurredBuf = await blurBuffer(clearBuf)

    const { error: upErr } = await supabase.storage.from('photos').upload(row.blurred_path, blurredBuf, {
      contentType: 'image/jpeg',
      upsert: true,
      cacheControl: '3600',
    })
    if (upErr) throw new Error(upErr.message)

    ok += 1
    console.log(`✓ ${row.blurred_path} (${blurredBuf.length} bytes)`)
  } catch (e) {
    fail += 1
    console.error(`✗ ${row.blurred_path}: ${e.message}`)
  }
}

console.log(`Done. ok=${ok} fail=${fail}`)
if (fail) process.exit(1)
