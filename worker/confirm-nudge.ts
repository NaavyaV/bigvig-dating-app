import { sendEmail, type MailEnv } from './email'
import type { MatchEnv } from './daily-match'
import { MAIL_CHUNK_SIZE, sleep, type ChunkSummary } from './mail-chunk'

type AuthUser = {
  id: string
  email?: string | null
  email_confirmed_at?: string | null
  deleted_at?: string | null
}

export async function listUnconfirmedEmails(env: MatchEnv): Promise<string[]> {
  const emails: string[] = []
  let page = 1
  const perPage = 200

  for (;;) {
    const url = new URL(`${env.SUPABASE_URL}/auth/v1/admin/users`)
    url.searchParams.set('page', String(page))
    url.searchParams.set('per_page', String(perPage))

    const res = await fetch(url.toString(), {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    })
    if (!res.ok) {
      throw new Error(`list auth users failed (${res.status}): ${await res.text()}`)
    }

    const body = (await res.json()) as { users?: AuthUser[] }
    const users = body.users ?? []
    for (const u of users) {
      if (u.deleted_at) continue
      if (u.email_confirmed_at) continue
      const email = (u.email || '').trim()
      if (email.includes('@')) emails.push(email)
    }

    if (users.length < perPage) break
    page += 1
  }

  return [...new Set(emails.map((e) => e.toLowerCase()))]
}

export async function generateConfirmLink(env: MatchEnv, email: string): Promise<string> {
  const redirectTo = `${env.APP_URL.replace(/\/$/, '')}/auth/callback`
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'magiclink',
      email,
      options: { redirect_to: redirectTo },
    }),
  })
  if (!res.ok) {
    throw new Error(`generate_link failed (${res.status}): ${await res.text()}`)
  }
  const data = (await res.json()) as {
    action_link?: string
    properties?: { action_link?: string }
  }
  const link = data.action_link || data.properties?.action_link
  if (!link) throw new Error('generate_link returned no action_link')
  return link
}

export function buildConfirmEmail(email: string, confirmUrl: string) {
  const html = `
    <div style="font-family:Georgia,serif;line-height:1.5;color:#1a1a1a;max-width:520px;margin:0 auto;padding:24px">
      <p style="font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#c45c7a;margin:0 0 12px">BigVig's Big Dating App</p>
      <h1 style="font-size:28px;font-weight:600;margin:0 0 12px">Confirm your email</h1>
      <p style="font-size:16px;margin:0 0 20px">
        You started signing up, but your email still needs a quick confirm before you can finish onboarding and join the daily match pool.
      </p>
      <p style="margin:0 0 28px">
        <a href="${confirmUrl}" style="display:inline-block;background:#e85d8a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">Confirm email &amp; continue</a>
      </p>
      <p style="font-size:13px;color:#666;margin:0">If you didn’t sign up for BigVig’s Big Dating App, you can ignore this.</p>
    </div>
  `
  const text = `Confirm your email to continue BigVig's Big Dating App onboarding:\n\n${confirmUrl}\n\nIf you didn't sign up, ignore this message.`

  return {
    to: email,
    subject: 'Confirm your email to finish onboarding',
    html,
    text,
  }
}

/** Process one chunk of unconfirmed users (safe for Worker CPU / waitUntil). */
export async function notifyUnconfirmedEmailsChunk(
  env: MatchEnv & MailEnv,
  opts: { offset?: number; limit?: number; hop?: number } = {},
): Promise<ChunkSummary> {
  const offset = opts.offset ?? 0
  const limit = opts.limit ?? MAIL_CHUNK_SIZE
  const hop = opts.hop ?? 0
  const emails = await listUnconfirmedEmails(env)
  const chunk = emails.slice(offset, offset + limit)

  const sent: string[] = []
  const errors: string[] = []
  const providers: Record<string, number> = { resend: 0, brevo: 0 }

  for (const email of chunk) {
    try {
      const link = await generateConfirmLink(env, email)
      const result = await sendEmail(env, buildConfirmEmail(email, link))
      providers[result.provider] = (providers[result.provider] ?? 0) + 1
      sent.push(email)
      await sleep(100)
    } catch (err) {
      errors.push(`${email}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const nextOffset = offset + chunk.length
  const hasMore = nextOffset < emails.length

  return {
    candidates: emails.length,
    offset,
    limit,
    hop,
    processed: chunk.length,
    sent: sent.length,
    providers,
    errors,
    hasMore,
    nextOffset: hasMore ? nextOffset : null,
    done: !hasMore,
  }
}

export async function countUnconfirmedEmails(env: MatchEnv) {
  return (await listUnconfirmedEmails(env)).length
}
