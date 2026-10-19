/** Shared helpers so bulk email jobs stay under Cloudflare Worker limits. */

/** Emails per invocation.
 * Free plan: 50 subrequests/request. Each confirm send ≈ 2 fetches (+ list).
 * Keep this low so a chunk + chain never trips the Free subrequest cap.
 */
export const MAIL_CHUNK_SIZE = 12

/** Max self-chain hops so a bad loop cannot run forever. */
export const MAIL_MAX_HOPS = 50

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

export function parseChunkParams(url: URL) {
  const offset = Math.max(0, Number(url.searchParams.get('offset') || 0) || 0)
  const rawLimit = Number(url.searchParams.get('limit') || MAIL_CHUNK_SIZE) || MAIL_CHUNK_SIZE
  const limit = Math.min(Math.max(1, rawLimit), MAIL_CHUNK_SIZE)
  const hop = Math.max(0, Number(url.searchParams.get('hop') || 0) || 0)
  return { offset, limit, hop }
}

export type ChunkSummary = {
  candidates: number
  offset: number
  limit: number
  hop: number
  processed: number
  sent: number
  providers: Record<string, number>
  errors: string[]
  hasMore: boolean
  nextOffset: number | null
  done: boolean
}

/** After finishing a chunk, kick the next offset on the same Worker (cron-auth). */
export async function chainNextChunk(
  request: Request,
  env: { APP_URL: string; CRON_SECRET?: string },
  summary: ChunkSummary,
) {
  if (!summary.hasMore || summary.nextOffset == null) return
  if (summary.hop + 1 >= MAIL_MAX_HOPS) {
    console.warn('mail chain stopped at max hops', summary)
    return
  }

  const next = new URL(request.url)
  // Prefer APP_URL so chaining always hits the deployed worker, not a stale preview host.
  const base = env.APP_URL.replace(/\/$/, '')
  next.protocol = new URL(base).protocol
  next.host = new URL(base).host
  next.searchParams.set('offset', String(summary.nextOffset))
  next.searchParams.set('limit', String(summary.limit))
  next.searchParams.set('hop', String(summary.hop + 1))

  const secret = env.CRON_SECRET
  const headers: Record<string, string> = { 'User-Agent': 'BigVigMailChain/1.0' }
  if (secret) headers.Authorization = `Bearer ${secret}`

  const res = await fetch(next.toString(), { method: 'POST', headers })
  if (!res.ok) {
    const body = await res.text()
    console.error('mail chain next failed', res.status, body.slice(0, 300))
  }
}
