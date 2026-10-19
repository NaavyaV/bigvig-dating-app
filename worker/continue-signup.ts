import { sendEmail, type MailEnv } from './email'
import type { MatchEnv } from './daily-match'
import { generateConfirmLink } from './confirm-nudge'
import { MAIL_CHUNK_SIZE, sleep, type ChunkSummary } from './mail-chunk'

type AuthUser = {
  id: string
  email?: string | null
  email_confirmed_at?: string | null
  deleted_at?: string | null
}

function continueEmail(email: string, confirmUrl: string) {
  const html = `
    <div style="font-family:Georgia,serif;line-height:1.5;color:#1a1a1a;max-width:520px;margin:0 auto;padding:24px">
      <p style="font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#c45c7a;margin:0 0 12px">BigVig's Big Dating App</p>
      <h1 style="font-size:28px;font-weight:600;margin:0 0 12px">Continue signup</h1>
      <p style="font-size:16px;margin:0 0 20px">
        Your email is already confirmed. The last link opened the home page instead of signup — this one takes you straight into onboarding.
      </p>
      <p style="margin:0 0 28px">
        <a href="${confirmUrl}" style="display:inline-block;background:#e85d8a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">Continue signup</a>
      </p>
      <p style="font-size:13px;color:#666;margin:0">If you didn’t sign up for BigVig’s Big Dating App, you can ignore this.</p>
    </div>
  `
  const text = `Your email is confirmed. Continue signup here:\n\n${confirmUrl}\n\nIf you didn't sign up, ignore this message.`
  return {
    to: email,
    subject: 'Continue signup — finish creating your account',
    html,
    text,
  }
}

async function listTargets(env: MatchEnv, skip: Set<string>, only: Set<string>) {
  const users: AuthUser[] = []
  let page = 1
  for (;;) {
    const url = new URL(`${env.SUPABASE_URL}/auth/v1/admin/users`)
    url.searchParams.set('page', String(page))
    url.searchParams.set('per_page', '200')
    const res = await fetch(url, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    })
    if (!res.ok) throw new Error(`list auth users failed (${res.status})`)
    const body = (await res.json()) as { users?: AuthUser[] }
    const batch = body.users ?? []
    users.push(...batch)
    if (batch.length < 200) break
    page += 1
  }

  const profiles: { id: string; first_name: string | null; profile_complete: boolean; status: string }[] = []
  let offset = 0
  for (;;) {
    const url = new URL(`${env.SUPABASE_URL}/rest/v1/profiles`)
    url.searchParams.set('select', 'id,first_name,profile_complete,status')
    url.searchParams.set('limit', '200')
    url.searchParams.set('offset', String(offset))
    const res = await fetch(url, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        Range: `${offset}-${offset + 199}`,
      },
    })
    if (!res.ok) throw new Error(`list profiles failed (${res.status})`)
    const batch = (await res.json()) as typeof profiles
    profiles.push(...batch)
    if (batch.length < 200) break
    offset += 200
  }
  const byId = new Map(profiles.map((p) => [p.id, p]))

  return users
    .filter((u) => {
      if (u.deleted_at || !u.email_confirmed_at) return false
      const email = (u.email || '').trim().toLowerCase()
      if (!email.includes('@') || skip.has(email)) return false
      if (only.size > 0 && !only.has(email)) return false
      const profile = byId.get(u.id)
      if (!profile || profile.status !== 'active' || profile.profile_complete) return false
      return !(profile.first_name || '').trim()
    })
    .map((u) => (u.email || '').trim())
}

export async function notifyContinueSignupChunk(
  env: MatchEnv & MailEnv,
  opts: {
    offset?: number
    limit?: number
    hop?: number
    skip?: string[]
    only?: string[]
    force?: 'brevo'
  } = {},
): Promise<ChunkSummary> {
  const offset = opts.offset ?? 0
  const limit = opts.limit ?? MAIL_CHUNK_SIZE
  const hop = opts.hop ?? 0
  const skip = new Set((opts.skip ?? []).map((e) => e.toLowerCase()))
  const only = new Set((opts.only ?? []).map((e) => e.toLowerCase()))
  const emails = await listTargets(env, skip, only)
  const chunk = emails.slice(offset, offset + limit)

  const providers: Record<string, number> = { resend: 0, brevo: 0 }
  const errors: string[] = []
  let sent = 0

  for (const email of chunk) {
    try {
      const link = await generateConfirmLink(env, email)
      const result = await sendEmail(env, continueEmail(email, link), {
        force: opts.force,
      })
      providers[result.provider] = (providers[result.provider] ?? 0) + 1
      sent += 1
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
    sent,
    providers,
    errors,
    hasMore,
    nextOffset: hasMore ? nextOffset : null,
    done: !hasMore,
  }
}

async function generateRecoveryLink(env: MatchEnv, email: string): Promise<string> {
  const redirectTo = `${env.APP_URL.replace(/\/$/, '')}/auth/callback`
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'recovery',
      email,
      options: { redirect_to: redirectTo },
    }),
  })
  if (!res.ok) throw new Error(`generate_link failed (${res.status}): ${await res.text()}`)
  const data = (await res.json()) as { action_link?: string; properties?: { action_link?: string } }
  const link = data.action_link || data.properties?.action_link
  if (!link) throw new Error('generate_link returned no action_link')
  return link
}

function recoveryEmail(email: string, resetUrl: string) {
  const html = `
    <div style="font-family:Georgia,serif;line-height:1.5;color:#1a1a1a;max-width:520px;margin:0 auto;padding:24px">
      <p style="font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#c45c7a;margin:0 0 12px">BigVig's Big Dating App</p>
      <h1 style="font-size:28px;font-weight:600;margin:0 0 12px">Reset your password</h1>
      <p style="font-size:16px;margin:0 0 20px">The last reset email didn’t go out. Use this link to choose a new password.</p>
      <p style="margin:0 0 28px">
        <a href="${resetUrl}" style="display:inline-block;background:#e85d8a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">Reset password</a>
      </p>
    </div>
  `
  const text = `Reset your password:\n\n${resetUrl}`
  return { to: email, subject: 'Reset your password', html, text }
}

export async function notifyRecoveryEmails(
  env: MatchEnv & MailEnv,
  emails: string[],
): Promise<{ sent: number; errors: string[]; providers: Record<string, number> }> {
  const providers: Record<string, number> = { resend: 0, brevo: 0 }
  const errors: string[] = []
  let sent = 0
  for (const email of emails) {
    try {
      const link = await generateRecoveryLink(env, email)
      const result = await sendEmail(env, recoveryEmail(email, link), { force: 'brevo' })
      providers[result.provider] = (providers[result.provider] ?? 0) + 1
      sent += 1
      await sleep(100)
    } catch (err) {
      errors.push(`${email}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return { sent, errors, providers }
}
