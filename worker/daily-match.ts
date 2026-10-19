import { assertMailEnv, sendEmail } from './email'

export type MatchEnv = {
  ASSETS: Fetcher
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
  RESEND_API_KEY?: string
  RESEND_FROM: string
  /** Brevo transactional API key (xkeysib-…). Used when Resend hits rate/quota limits. */
  BREVO_API_KEY?: string
  EMAIL_FROM?: string
  APP_URL: string
  CRON_SECRET?: string
}

type MatchUser = {
  id: string
  email: string | null
  name: string
}

type CreatedMatch = {
  match_id: string
  score: number
  users: MatchUser[]
}

type DailyMatchResult = {
  cycle_date: string
  pool_size?: number
  scored_pairs?: number
  matches_created: number
  matches: CreatedMatch[]
}

type MutualMatch = {
  match_id: string
  users: MatchUser[]
}

async function supabaseRpc<T>(
  env: MatchEnv,
  fn: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`${fn} failed (${res.status}): ${text}`)
  }
  const text = await res.text()
  if (!text.trim()) return undefined as T
  return JSON.parse(text) as T
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

async function sendBlindMatchEmail(env: MatchEnv, to: string, name: string): Promise<void> {
  const appUrl = env.APP_URL.replace(/\/$/, '')
  const first = name.trim().split(/\s+/)[0] || 'there'
  await sendEmail(env, {
    to,
    subject: "You've got today's match — BigVig's Big Dating App",
    html: `
      <div style="font-family:Georgia,serif;line-height:1.5;color:#1a1a1a;max-width:520px;margin:0 auto;padding:24px">
        <p style="font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#c45c7a;margin:0 0 12px">BigVig's Big Dating App</p>
        <h1 style="font-size:28px;font-weight:600;margin:0 0 12px">Hey ${escapeHtml(first)},</h1>
        <p style="font-size:16px;margin:0 0 20px">
          We found someone for you today. Open the app to see your match and choose Interested or Pass.
        </p>
        <p style="margin:0 0 28px">
          <a href="${appUrl}/app" style="display:inline-block;background:#e85d8a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">
            See today's match
          </a>
        </p>
        <p style="font-size:13px;color:#666;margin:0">
          One potential match a day. You both have 24 hours to say yes. If either of you passes, you won't be shown each other again.
        </p>
      </div>
    `,
    text: `Hey ${first},\n\nWe found someone for you today on BigVig's Big Dating App.\nOpen ${appUrl}/app to see your match.\n\nYou both have 24 hours to say yes. If either of you passes, you won't be shown each other again.`,
  })
}

async function sendMutualAcceptEmail(env: MatchEnv, to: string, name: string): Promise<void> {
  const appUrl = env.APP_URL.replace(/\/$/, '')
  const first = name.trim().split(/\s+/)[0] || 'there'
  await sendEmail(env, {
    to,
    subject: "It's mutual — BigVig's Big Dating App",
    html: `
      <div style="font-family:Georgia,serif;line-height:1.5;color:#1a1a1a;max-width:520px;margin:0 auto;padding:24px">
        <p style="font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#c45c7a;margin:0 0 12px">BigVig's Big Dating App</p>
        <h1 style="font-size:28px;font-weight:600;margin:0 0 12px">Hey ${escapeHtml(first)},</h1>
        <p style="font-size:16px;margin:0 0 20px">
          You both said yes. Profiles and contact details are unlocked — open the app and say hi.
        </p>
        <p style="margin:0 0 28px">
          <a href="${appUrl}/app" style="display:inline-block;background:#e85d8a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">
            See your mutual match
          </a>
        </p>
      </div>
    `,
    text: `Hey ${first},\n\nYou both said yes on BigVig's Big Dating App.\nOpen ${appUrl}/app to see their profile and message them.`,
  })
}

function assertJobEnv(env: MatchEnv) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Missing Supabase service credentials')
  }
  assertMailEnv(env)
}

async function emailBlindMatches(
  env: MatchEnv,
  matches: CreatedMatch[],
): Promise<{ notified: string[]; errors: string[]; emails_attempted: number }> {
  const notified: string[] = []
  const errors: string[] = []
  let emails_attempted = 0

  for (const match of matches) {
    let matchOk = true
    for (const user of match.users) {
      if (!user.email) {
        errors.push(`No email for user ${user.id} on match ${match.match_id}`)
        matchOk = false
        continue
      }
      emails_attempted += 1
      try {
        await sendBlindMatchEmail(env, user.email, user.name)
      } catch (err) {
        matchOk = false
        errors.push(err instanceof Error ? err.message : String(err))
      }
    }
    if (matchOk) notified.push(match.match_id)
  }

  if (notified.length) {
    await supabaseRpc(env, 'mark_match_notified', { p_match_ids: notified })
  }

  return { notified, errors, emails_attempted }
}

/** Email any PENDING matches that never got a blind notification (catch-up). */
export async function notifyUnnotifiedBlindMatches(env: MatchEnv) {
  assertJobEnv(env)
  const rows = await supabaseRpc<CreatedMatch[]>(env, 'list_unnotified_blind_matches')
  const result = await emailBlindMatches(env, rows ?? [])
  return {
    blind_matches: (rows ?? []).length,
    emails_attempted: result.emails_attempted,
    notified_match_ids: result.notified,
    errors: result.errors,
  }
}

/** Email both people when a blind (PENDING) match is created. */
export async function runDailyMatchJob(env: MatchEnv) {
  assertJobEnv(env)

  const result = await supabaseRpc<DailyMatchResult>(env, 'run_daily_match_cycle')
  const created = await emailBlindMatches(env, result.matches ?? [])

  // Catch-up: matches inserted outside this RPC return (manual/repair runs).
  const catchup = await notifyUnnotifiedBlindMatches(env)

  return {
    cycle_date: result.cycle_date,
    pool_size: result.pool_size,
    scored_pairs: result.scored_pairs,
    matches_created: result.matches_created,
    emails_attempted: created.emails_attempted + catchup.emails_attempted,
    notified_match_ids: [...created.notified, ...catchup.notified],
    errors: [...created.errors, ...catchup.errors],
    catchup,
  }
}

/** Email both people after mutual Interested (MATCHED). */
export async function notifyMutualMatches(env: MatchEnv) {
  assertJobEnv(env)

  const rows = await supabaseRpc<MutualMatch[]>(env, 'list_unnotified_mutual_matches')
  const notified: string[] = []
  const errors: string[] = []

  for (const match of rows ?? []) {
    for (const user of match.users) {
      if (!user.email) {
        errors.push(`No email for user ${user.id} on mutual match ${match.match_id}`)
        continue
      }
      try {
        await sendMutualAcceptEmail(env, user.email, user.name)
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err))
      }
    }
    notified.push(match.match_id)
  }

  if (notified.length) {
    await supabaseRpc(env, 'mark_mutual_notified', { p_match_ids: notified })
  }

  return {
    mutual_matches: (rows ?? []).length,
    emails_attempted: (rows ?? []).reduce((n, m) => n + m.users.length, 0),
    notified_match_ids: notified,
    errors,
  }
}

type StorageListItem = { name: string; id?: string | null }

const PHOTO_BUCKETS = ['photos', 'photos_webp'] as const

function storageHeaders(env: MatchEnv) {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  }
}

async function listPhotoPrefix(
  env: MatchEnv,
  bucket: string,
  prefix: string,
): Promise<StorageListItem[]> {
  const res = await fetch(`${env.SUPABASE_URL}/storage/v1/object/list/${bucket}`, {
    method: 'POST',
    headers: storageHeaders(env),
    body: JSON.stringify({ prefix, limit: 1000, offset: 0 }),
  })
  if (!res.ok) {
    throw new Error(`list ${bucket} failed (${res.status}): ${await res.text()}`)
  }
  const data = (await res.json()) as StorageListItem[] | null
  return data ?? []
}

async function purgeOrphansInBucket(env: MatchEnv, bucket: string, live: Set<string>) {
  const roots = await listPhotoPrefix(env, bucket, '')
  const folders = roots.filter((item) => !item.id).map((item) => item.name)
  const orphans = folders.filter((name) => !live.has(name))

  const toDelete: string[] = []
  for (const folder of orphans) {
    for (const sub of ['clear', 'blurred'] as const) {
      const files = await listPhotoPrefix(env, bucket, `${folder}/${sub}`)
      for (const file of files) {
        if (file.id) toDelete.push(`${folder}/${sub}/${file.name}`)
      }
    }
  }

  if (toDelete.length) {
    const delRes = await fetch(`${env.SUPABASE_URL}/storage/v1/object/${bucket}`, {
      method: 'DELETE',
      headers: storageHeaders(env),
      body: JSON.stringify({ prefixes: toDelete }),
    })
    if (!delRes.ok) {
      throw new Error(`delete orphan ${bucket} failed (${delRes.status}): ${await delRes.text()}`)
    }
  }

  return { bucket, orphan_folders: orphans.length, deleted_objects: toDelete.length }
}

/** Remove photo objects whose folder no longer belongs to an auth user. */
export async function purgeOrphanPhotoObjects(env: MatchEnv) {
  const usersRes = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=1000`, {
    headers: storageHeaders(env),
  })
  if (!usersRes.ok) {
    throw new Error(`list users failed (${usersRes.status}): ${await usersRes.text()}`)
  }
  const usersJson = (await usersRes.json()) as { users?: { id: string }[] }
  const live = new Set((usersJson.users ?? []).map((user) => user.id))

  const results = []
  for (const bucket of PHOTO_BUCKETS) {
    results.push(await purgeOrphansInBucket(env, bucket, live))
  }
  return {
    buckets: results,
    orphan_folders: results.reduce((n, r) => n + r.orphan_folders, 0),
    deleted_objects: results.reduce((n, r) => n + r.deleted_objects, 0),
  }
}

/** Lightweight storage usage snapshot for egress/capacity watching. */
export async function storageUsageSnapshot(env: MatchEnv) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/storage_usage_snapshot`, {
    method: 'POST',
    headers: {
      ...storageHeaders(env),
      Prefer: 'return=representation',
    },
    body: '{}',
  })
  if (!res.ok) {
    // Fallback inline query via PostgREST isn't available; compute via storage list metadata is heavy.
    // Prefer the SQL RPC — create it if missing.
    throw new Error(`storage_usage_snapshot failed (${res.status}): ${await res.text()}`)
  }
  return (await res.json()) as Record<string, unknown>
}

/** True during the daily drop minute: 5:17 PM America/Chicago. */
export function isFivePmCentral(now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(now)
  const num = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? '0')
  let hour = num('hour')
  if (hour === 24) hour = 0
  return hour === 17 && num('minute') === 17
}
