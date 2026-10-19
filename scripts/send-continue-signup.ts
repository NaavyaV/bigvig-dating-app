import { readFileSync } from 'node:fs'
import { generateConfirmLink } from '../worker/confirm-nudge'
import { sendEmail, type MailEnv } from '../worker/email'
import type { MatchEnv } from '../worker/daily-match'
import { sleep } from '../worker/mail-chunk'

function loadDevVars() {
  const env: Record<string, string> = {}
  for (const line of readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue
    const idx = trimmed.indexOf('=')
    env[trimmed.slice(0, idx)] = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
  }
  return env
}

type AuthUser = {
  id: string
  email?: string | null
  email_confirmed_at?: string | null
  deleted_at?: string | null
}

async function listAuthUsers(env: MatchEnv) {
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
    if (!res.ok) throw new Error(await res.text())
    const body = (await res.json()) as { users?: AuthUser[] }
    const batch = body.users ?? []
    users.push(...batch)
    if (batch.length < 200) break
    page += 1
  }
  return users
}

async function listProfiles(env: MatchEnv) {
  const rows: { id: string; first_name: string | null; profile_complete: boolean; status: string }[] = []
  let offset = 0
  for (;;) {
    const url = new URL(`${env.SUPABASE_URL}/rest/v1/profiles`)
    url.searchParams.set('select', 'id,first_name,profile_complete,status')
    url.searchParams.set('offset', String(offset))
    url.searchParams.set('limit', '200')
    const res = await fetch(url, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        Range: `${offset}-${offset + 199}`,
      },
    })
    if (!res.ok) throw new Error(await res.text())
    const batch = (await res.json()) as typeof rows
    rows.push(...batch)
    if (batch.length < 200) break
    offset += 200
  }
  return rows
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

const env = loadDevVars() as MatchEnv & MailEnv
const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length).toLowerCase()
const [users, profiles] = await Promise.all([listAuthUsers(env), listProfiles(env)])
const byId = new Map(profiles.map((p) => [p.id, p]))

const targets = users.filter((u) => {
  if (u.deleted_at) return false
  if (!u.email_confirmed_at) return false
  const email = (u.email || '').trim()
  if (!email.includes('@')) return false
  if (only && email.toLowerCase() !== only) return false
  const profile = byId.get(u.id)
  if (!profile || profile.status !== 'active' || profile.profile_complete) return false
  const first = (profile.first_name || '').trim()
  return first.length === 0
})

const sent: string[] = []
const errors: string[] = []
for (const user of targets) {
  const email = user.email!.trim()
  try {
    const link = await generateConfirmLink(env, email)
    await sendEmail(env, continueEmail(email, link))
    sent.push(email)
    await sleep(150)
  } catch (err) {
    errors.push(`${email}: ${err instanceof Error ? err.message : String(err)}`)
  }
}

console.log(JSON.stringify({ candidates: targets.length, sent: sent.length, errors }, null, 2))
if (errors.length) process.exitCode = 1
