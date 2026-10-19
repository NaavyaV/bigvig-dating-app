import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const BUCKET = 'photos'

type StorageItem = { name: string; id?: string | null }

async function listPaths(
  supabase: ReturnType<typeof createClient>,
  prefix: string,
): Promise<string[]> {
  const { data, error } = await supabase.storage.from(BUCKET).list(prefix, { limit: 1000 })
  if (error || !data) return []

  const files: string[] = []
  for (const item of data as StorageItem[]) {
    const path = prefix ? `${prefix}/${item.name}` : item.name
    if (item.id) files.push(path)
    else files.push(...(await listPaths(supabase, path)))
  }
  return files
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  const body = (await req.json().catch(() => ({}))) as {
    user_id?: string
    old_record?: { id?: string }
    record?: { id?: string }
  }
  const userId = body.old_record?.id ?? body.record?.id ?? body.user_id
  if (!userId || typeof userId !== 'string') {
    return Response.json({ error: 'Missing user id' }, { status: 400 })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  )

  const paths = await listPaths(supabase, userId)
  if (paths.length) {
    const { error } = await supabase.storage.from(BUCKET).remove(paths)
    if (error) return Response.json({ error: error.message }, { status: 500 })
  }

  return Response.json({ ok: true, deleted: paths.length })
})
