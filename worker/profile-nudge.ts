import { sendEmail, type MailEnv } from './email'
import type { MatchEnv } from './daily-match'
import { MAIL_CHUNK_SIZE, sleep, type ChunkSummary } from './mail-chunk'

type OutOfPoolProfile = {
  id: string
  email: string | null
  first_name: string | null
  display_name: string | null
  profile_complete: boolean
  in_pool: boolean
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function displayName(p: OutOfPoolProfile) {
  const first = (p.first_name || p.display_name || 'there').trim().split(/\s+/)[0]
  return first || 'there'
}

export async function fetchOutOfPoolProfiles(
  env: MatchEnv,
  opts: { offset?: number; limit?: number } = {},
): Promise<{ rows: OutOfPoolProfile[]; totalHint: number | null }> {
  const offset = opts.offset ?? 0
  const limit = opts.limit ?? 1000

  const url = new URL(`${env.SUPABASE_URL}/rest/v1/profiles`)
  url.searchParams.set(
    'select',
    'id,email,first_name,display_name,profile_complete,in_pool',
  )
  url.searchParams.set('status', 'eq.active')
  url.searchParams.set('in_pool', 'eq.false')
  url.searchParams.set('email', 'not.is.null')
  url.searchParams.set('order', 'created_at.asc')
  url.searchParams.set('offset', String(offset))
  url.searchParams.set('limit', String(limit))

  const res = await fetch(url.toString(), {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      Prefer: 'count=exact',
      Range: `${offset}-${offset + limit - 1}`,
    },
  })
  if (!res.ok) {
    throw new Error(`list out-of-pool profiles failed (${res.status}): ${await res.text()}`)
  }

  const rows = (await res.json()) as OutOfPoolProfile[]
  const contentRange = res.headers.get('content-range') // e.g. 0-19/176
  let totalHint: number | null = null
  if (contentRange && contentRange.includes('/')) {
    const totalPart = contentRange.split('/')[1]
    const n = Number(totalPart)
    if (Number.isFinite(n)) totalHint = n
  }
  return { rows, totalHint }
}

function buildCompleteProfileEmail(env: MatchEnv, p: OutOfPoolProfile) {
  const appUrl = env.APP_URL.replace(/\/$/, '')
  const first = displayName(p)
  const needsOnboarding = !p.profile_complete
  const ctaUrl = needsOnboarding ? `${appUrl}/onboarding` : `${appUrl}/settings`
  const ctaLabel = needsOnboarding ? 'Finish your profile' : 'Turn on matching'
  const lead = needsOnboarding
    ? "You're signed up, but your dating profile isn't finished yet — so you're not in today's match pool."
    : "Your profile looks complete, but matching is turned off — so you won't get a daily pairing."

  const html = `
    <div style="font-family:Georgia,serif;line-height:1.5;color:#1a1a1a;max-width:520px;margin:0 auto;padding:24px">
      <p style="font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#c45c7a;margin:0 0 12px">BigVig's Big Dating App</p>
      <h1 style="font-size:28px;font-weight:600;margin:0 0 12px">Hey ${escapeHtml(first)},</h1>
      <p style="font-size:16px;margin:0 0 20px">${lead}</p>
      <p style="font-size:16px;margin:0 0 20px">Finish up and join the pool — we drop one potential match every day at 5:17 PM Central.</p>
      <p style="margin:0 0 28px">
        <a href="${ctaUrl}" style="display:inline-block;background:#e85d8a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">${ctaLabel}</a>
      </p>
    </div>
  `
  const text = `Hey ${first},\n\n${lead}\n\n${ctaLabel}: ${ctaUrl}\n\nWe drop one potential match every day at 5:17 PM Central.`

  return {
    to: p.email!,
    subject: "Finish your profile — join today's match pool",
    html,
    text,
  }
}

/** Process one chunk of out-of-pool profiles. */
export async function notifyOutOfPoolCompleteProfileChunk(
  env: MatchEnv & MailEnv,
  opts: { offset?: number; limit?: number; hop?: number } = {},
): Promise<ChunkSummary> {
  const offset = opts.offset ?? 0
  const limit = opts.limit ?? MAIL_CHUNK_SIZE
  const hop = opts.hop ?? 0

  const { rows, totalHint } = await fetchOutOfPoolProfiles(env, { offset, limit })
  const targets = rows.filter((p) => p.email && p.email.includes('@'))

  const sent: string[] = []
  const errors: string[] = []
  const providers: Record<string, number> = { resend: 0, brevo: 0 }

  for (const p of targets) {
    try {
      const result = await sendEmail(env, buildCompleteProfileEmail(env, p))
      providers[result.provider] = (providers[result.provider] ?? 0) + 1
      sent.push(p.email!)
      await sleep(100)
    } catch (err) {
      errors.push(`${p.email}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const candidates = totalHint ?? offset + rows.length + (rows.length === limit ? limit : 0)
  const hasMore = rows.length === limit
  const nextOffset = offset + rows.length

  return {
    candidates,
    offset,
    limit,
    hop,
    processed: targets.length,
    sent: sent.length,
    providers,
    errors,
    hasMore,
    nextOffset: hasMore ? nextOffset : null,
    done: !hasMore,
  }
}

export async function countOutOfPoolProfiles(env: MatchEnv) {
  const { totalHint, rows } = await fetchOutOfPoolProfiles(env, { offset: 0, limit: 1 })
  if (totalHint != null) return totalHint
  // Fallback if Prefer count isn't honored
  let offset = 0
  let total = 0
  for (;;) {
    const page = await fetchOutOfPoolProfiles(env, { offset, limit: 200 })
    total += page.rows.length
    if (page.rows.length < 200) break
    offset += 200
  }
  return total || rows.length
}
