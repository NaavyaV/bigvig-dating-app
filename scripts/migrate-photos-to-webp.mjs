/**
 * Safe WebP migration:
 * 1) Copy every photos row's clear+blur into `photos_webp` as WebP (original `photos` untouched)
 * 2) Record results in photo_webp_migration
 * 3) With --cutover, point DB rows at the new paths/bucket (still leaves JPEG originals in place)
 *
 * Usage:
 *   node --env-file=.dev.vars scripts/migrate-photos-to-webp.mjs
 *   node --env-file=.dev.vars scripts/migrate-photos-to-webp.mjs --cutover
 */
import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const CUTOVER = process.argv.includes('--cutover')
const SOURCE_BUCKET = 'photos'
const TARGET_BUCKET = 'photos_webp'

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

async function toWebp(input, { maxEdge, quality, blur }) {
  let pipeline = sharp(input, { failOn: 'none' }).rotate()
  const meta = await pipeline.metadata()
  const w = meta.width || maxEdge
  const h = meta.height || maxEdge
  const scale = Math.min(1, maxEdge / Math.max(w, h))
  const width = Math.max(1, Math.round(w * scale))
  const height = Math.max(1, Math.round(h * scale))

  pipeline = sharp(input, { failOn: 'none' }).rotate().resize(width, height, { fit: 'inside' })

  if (blur) {
    // Approximate client multi-pass soft blur
    const tinyW = Math.max(6, Math.round(width / 24))
    const tinyH = Math.max(6, Math.round(height / 24))
    pipeline = sharp(input, { failOn: 'none' })
      .rotate()
      .resize(tinyW, tinyH, { fit: 'fill' })
      .blur(1.2)
      .resize(width, height, { fit: 'fill' })
  }

  return pipeline.webp({ quality, effort: 4 }).toBuffer()
}

async function download(bucket, path) {
  const { data, error } = await supabase.storage.from(bucket).download(path)
  if (error || !data) throw error ?? new Error(`download failed: ${path}`)
  return Buffer.from(await data.arrayBuffer())
}

async function upload(path, buffer) {
  const { error } = await supabase.storage.from(TARGET_BUCKET).upload(path, buffer, {
    upsert: true,
    contentType: 'image/webp',
    cacheControl: '31536000',
  })
  if (error) throw error
}

async function main() {
  const { data: rows, error } = await supabase
    .from('photos')
    .select('id, user_id, storage_path, blurred_path, media_bucket, sort_order')
    .order('created_at', { ascending: true })
  if (error) throw error

  console.log(`Migrating ${rows?.length ?? 0} photo rows → ${TARGET_BUCKET}`)
  let copied = 0
  let failed = 0
  let skipped = 0
  let savedBytes = 0

  for (const row of rows ?? []) {
    if (row.media_bucket === TARGET_BUCKET) {
      skipped += 1
      continue
    }

    const newClear = `${row.user_id}/clear/${row.id}.webp`
    const newBlur = `${row.user_id}/blurred/${row.id}.webp`

    try {
      const clearBuf = await download(SOURCE_BUCKET, row.storage_path)
      const blurBuf = await download(SOURCE_BUCKET, row.blurred_path)

      const clearWebp = await toWebp(clearBuf, { maxEdge: 900, quality: 72, blur: false })
      const blurWebp = await toWebp(blurBuf, { maxEdge: 280, quality: 55, blur: true })

      await upload(newClear, clearWebp)
      await upload(newBlur, blurWebp)

      savedBytes += clearBuf.length + blurBuf.length - clearWebp.length - blurWebp.length

      const { error: upErr } = await supabase.from('photo_webp_migration').upsert(
        {
          photo_id: row.id,
          old_bucket: SOURCE_BUCKET,
          old_clear_path: row.storage_path,
          old_blur_path: row.blurred_path,
          new_clear_path: newClear,
          new_blur_path: newBlur,
          old_clear_bytes: clearBuf.length,
          new_clear_bytes: clearWebp.length,
          old_blur_bytes: blurBuf.length,
          new_blur_bytes: blurWebp.length,
          status: 'copied',
          error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'photo_id' },
      )
      if (upErr) throw upErr

      copied += 1
      if (copied % 25 === 0) console.log(`  copied ${copied}…`)
    } catch (err) {
      failed += 1
      console.error(`FAIL ${row.id}:`, err instanceof Error ? err.message : err)
      await supabase.from('photo_webp_migration').upsert(
        {
          photo_id: row.id,
          old_bucket: SOURCE_BUCKET,
          old_clear_path: row.storage_path,
          old_blur_path: row.blurred_path,
          status: 'failed',
          error: err instanceof Error ? err.message : String(err),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'photo_id' },
      )
    }
  }

  console.log(
    JSON.stringify(
      {
        copied,
        failed,
        skipped_already_webp: skipped,
        approx_bytes_saved_on_copy: savedBytes,
        cutover_requested: CUTOVER,
      },
      null,
      2,
    ),
  )

  if (!CUTOVER) {
    console.log('\nOriginal `photos` bucket unchanged. Review copies, then re-run with --cutover.')
    return
  }

  if (failed > 0) {
    console.error('Refusing cutover while failures remain.')
    process.exit(2)
  }

  const { data: ready, error: readyErr } = await supabase
    .from('photo_webp_migration')
    .select('*')
    .eq('status', 'copied')
  if (readyErr) throw readyErr

  let cut = 0
  for (const m of ready ?? []) {
    const { error: updErr } = await supabase
      .from('photos')
      .update({
        storage_path: m.new_clear_path,
        blurred_path: m.new_blur_path,
        media_bucket: TARGET_BUCKET,
      })
      .eq('id', m.photo_id)
    if (updErr) throw updErr

    await supabase
      .from('photo_webp_migration')
      .update({ status: 'cutover', updated_at: new Date().toISOString() })
      .eq('photo_id', m.photo_id)
    cut += 1
  }

  console.log(`Cut over ${cut} rows to ${TARGET_BUCKET}. Legacy JPEG files still in \`${SOURCE_BUCKET}\` for rollback.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
