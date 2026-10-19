import { sendEmail, type MailEnv } from './email'
import type { MatchEnv } from './daily-match'
import { buildConfirmEmail, generateConfirmLink } from './confirm-nudge'
import { sleep } from './mail-chunk'

type AuthUser = {
  id: string
  email?: string | null
  email_confirmed_at?: string | null
  deleted_at?: string | null
}

type ProfileRow = {
  id: string
  email: string | null
  first_name: string | null
  display_name: string | null
  status: string
  profile_complete: boolean
  in_pool: boolean
  gender: string | null
  genders_interested: string[] | null
  relationship_intent: string | null
  class_year: string | null
  bio: string | null
  race: string | null
  preferred_contact: string | null
  dating_prefs: Record<string, unknown> | null
  photos: { id: string }[] | null
}

export type NudgeStage = 'confirm' | 'start' | 'continue' | 'photos' | 'finish' | 'pool'

type Target = {
  id: string
  email: string
  firstName: string
  stage: NudgeStage
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function firstNameOf(p: ProfileRow | undefined) {
  const raw = (p?.first_name || p?.display_name || 'there').trim().split(/\s+/)[0]
  return raw || 'there'
}

function step1(p: ProfileRow) {
  return Boolean(
    p.first_name &&
      p.first_name.trim() &&
      p.gender &&
      p.genders_interested &&
      p.genders_interested.length > 0 &&
      p.relationship_intent &&
      p.class_year,
  )
}

function step3(p: ProfileRow) {
  const prefs = p.dating_prefs
  if (!prefs || typeof prefs !== 'object') return false
  const drinking = prefs.drinking
  return typeof drinking === 'string' && drinking.length > 0
}

export function classifyStage(
  confirmed: boolean,
  profile: ProfileRow | undefined,
): NudgeStage | 'skip' {
  if (!confirmed) return 'confirm'
  if (!profile || profile.status !== 'active') return 'start'
  if (profile.profile_complete && profile.in_pool) return 'skip'
  if (profile.profile_complete && !profile.in_pool) return 'pool'
  const photoCount = profile.photos?.length ?? 0
  if (photoCount > 0) return 'finish'
  if (step3(profile)) return 'photos'
  if (step1(profile) || (profile.first_name && profile.first_name.trim())) return 'continue'
  return 'start'
}

async function listAuthUsers(env: MatchEnv): Promise<AuthUser[]> {
  const users: AuthUser[] = []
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
    if (!res.ok) throw new Error(`list auth users failed (${res.status}): ${await res.text()}`)
    const body = (await res.json()) as { users?: AuthUser[] }
    const batch = body.users ?? []
    users.push(...batch)
    if (batch.length < perPage) break
    page += 1
  }
  return users
}

async function listProfiles(env: MatchEnv): Promise<ProfileRow[]> {
  const rows: ProfileRow[] = []
  const pageSize = 200
  let offset = 0
  for (;;) {
    const url = new URL(`${env.SUPABASE_URL}/rest/v1/profiles`)
    url.searchParams.set(
      'select',
      'id,email,first_name,display_name,status,profile_complete,in_pool,gender,genders_interested,relationship_intent,class_year,bio,race,preferred_contact,dating_prefs,photos(id)',
    )
    url.searchParams.set('order', 'created_at.asc')
    url.searchParams.set('offset', String(offset))
    url.searchParams.set('limit', String(pageSize))
    const res = await fetch(url.toString(), {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        Range: `${offset}-${offset + pageSize - 1}`,
      },
    })
    if (!res.ok) throw new Error(`list profiles failed (${res.status}): ${await res.text()}`)
    const batch = (await res.json()) as ProfileRow[]
    rows.push(...batch)
    if (batch.length < pageSize) break
    offset += pageSize
  }
  return rows
}

function shell(first: string, lead: string, ctaLabel: string, ctaUrl: string) {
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
  return { html, text }
}

function buildStageEmail(env: MatchEnv, target: Target) {
  const appUrl = env.APP_URL.replace(/\/$/, '')
  const onboarding = `${appUrl}/onboarding`
  const settings = `${appUrl}/settings`
  const first = target.firstName

  if (target.stage === 'start') {
    const { html, text } = shell(
      first,
      "You confirmed your email, but onboarding hasn't been started — so you're not in today's match pool.",
      'Finish your profile',
      onboarding,
    )
    return { to: target.email, subject: "Finish your profile — join today's match pool", html, text }
  }

  if (target.stage === 'continue') {
    const { html, text } = shell(
      first,
      "You started your dating profile but didn't finish it — so you're not in today's match pool.",
      'Continue onboarding',
      onboarding,
    )
    return { to: target.email, subject: "Finish your profile — join today's match pool", html, text }
  }

  if (target.stage === 'photos') {
    const { html, text } = shell(
      first,
      'Your profile is filled in, but you still need at least one photo before you can join the daily match pool.',
      'Add your photos',
      onboarding,
    )
    return { to: target.email, subject: 'Add your photos to join the match pool', html, text }
  }

  if (target.stage === 'finish') {
    const { html, text } = shell(
      first,
      "Your photos are saved, but you haven't entered the pool yet — tap through the last step so you can get a daily match.",
      'Enter the pool',
      onboarding,
    )
    return { to: target.email, subject: 'One last step — enter the match pool', html, text }
  }

  const { html, text } = shell(
    first,
    "Your profile looks complete, but matching is turned off — so you won't get a daily pairing.",
    'Turn on matching',
    settings,
  )
  return { to: target.email, subject: "Turn matching on — join today's pool", html, text }
}

export async function collectStageTargets(env: MatchEnv): Promise<Target[]> {
  const [authUsers, profiles] = await Promise.all([listAuthUsers(env), listProfiles(env)])
  const byId = new Map(profiles.map((p) => [p.id, p]))
  const targets: Target[] = []

  for (const user of authUsers) {
    if (user.deleted_at) continue
    const email = (user.email || '').trim()
    if (!email.includes('@')) continue
    const profile = byId.get(user.id)
    const stage = classifyStage(Boolean(user.email_confirmed_at), profile)
    if (stage === 'skip') continue
    targets.push({
      id: user.id,
      email,
      firstName: firstNameOf(profile),
      stage,
    })
  }

  return targets
}

export async function notifyByStage(
  env: MatchEnv & MailEnv,
  opts: { dryRun?: boolean; only?: NudgeStage[] } = {},
) {
  const targets = await collectStageTargets(env)
  const filtered = opts.only?.length
    ? targets.filter((t) => opts.only!.includes(t.stage))
    : targets

  const counts: Record<string, number> = {}
  for (const t of filtered) counts[t.stage] = (counts[t.stage] ?? 0) + 1

  const sent: Record<string, number> = {}
  const providers: Record<string, number> = { resend: 0, brevo: 0 }
  const errors: string[] = []

  if (opts.dryRun) {
    return { dryRun: true, candidates: filtered.length, counts, sent, providers, errors }
  }

  for (const target of filtered) {
    try {
      if (target.stage === 'confirm') {
        const link = await generateConfirmLink(env, target.email)
        const result = await sendEmail(env, buildConfirmEmail(target.email, link))
        providers[result.provider] = (providers[result.provider] ?? 0) + 1
      } else {
        const result = await sendEmail(env, buildStageEmail(env, target))
        providers[result.provider] = (providers[result.provider] ?? 0) + 1
      }
      sent[target.stage] = (sent[target.stage] ?? 0) + 1
      await sleep(150)
    } catch (err) {
      errors.push(`${target.stage} ${target.email}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return {
    dryRun: false,
    candidates: filtered.length,
    counts,
    sent,
    providers,
    errors,
  }
}
