import {
  isFivePmCentral,
  notifyMutualMatches,
  purgeOrphanPhotoObjects,
  runDailyMatchJob,
  storageUsageSnapshot,
  type MatchEnv,
} from './daily-match'
import {
  countOutOfPoolProfiles,
  notifyOutOfPoolCompleteProfileChunk,
} from './profile-nudge'
import { countUnconfirmedEmails, notifyUnconfirmedEmailsChunk } from './confirm-nudge'
import { notifyContinueSignupChunk, notifyRecoveryEmails } from './continue-signup'
import { chainNextChunk, parseChunkParams } from './mail-chunk'

function unauthorized() {
  return Response.json({ error: 'Unauthorized' }, { status: 401 })
}

function cronAuthorized(request: Request, env: MatchEnv, url: URL) {
  const secret = env.CRON_SECRET
  if (!secret) return false
  const header = request.headers.get('authorization')
  const query = url.searchParams.get('secret')
  return header === `Bearer ${secret}` || query === secret
}

export default {
  async fetch(request: Request, env: MatchEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/api/notify-mutual') {
      if (request.method !== 'POST' && request.method !== 'GET') {
        return new Response('Method not allowed', { status: 405 })
      }
      try {
        const mutual = await notifyMutualMatches(env)
        return Response.json({ ok: true, ...mutual })
      } catch (err) {
        return Response.json(
          { ok: false, error: err instanceof Error ? err.message : String(err) },
          { status: 500 },
        )
      }
    }

    if (url.pathname === '/api/storage-stats') {
      if (request.method !== 'GET' && request.method !== 'POST') {
        return new Response('Method not allowed', { status: 405 })
      }
      if (!cronAuthorized(request, env, url)) return unauthorized()
      try {
        const stats = await storageUsageSnapshot(env)
        return Response.json({ ok: true, stats })
      } catch (err) {
        return Response.json(
          { ok: false, error: err instanceof Error ? err.message : String(err) },
          { status: 500 },
        )
      }
    }

    if (url.pathname === '/api/health') {
      if (request.method !== 'GET' && request.method !== 'POST') {
        return new Response('Method not allowed', { status: 405 })
      }
      if (!cronAuthorized(request, env, url)) return unauthorized()
      try {
        const started = Date.now()
        const [storage, unconfirmed, outOfPool] = await Promise.all([
          storageUsageSnapshot(env).catch((err) => ({
            error: err instanceof Error ? err.message : String(err),
          })),
          countUnconfirmedEmails(env).catch(() => null),
          countOutOfPoolProfiles(env).catch(() => null),
        ])
        return Response.json({
          ok: true,
          worker: 'bigvig-dating',
          app_url: env.APP_URL,
          latency_ms: Date.now() - started,
          secrets: {
            cron: Boolean(env.CRON_SECRET),
            resend: Boolean(env.RESEND_API_KEY),
            brevo: Boolean(env.BREVO_API_KEY),
            supabase: Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY),
          },
          mail: {
            chunk_size: 12,
            chaining: 'self-fetch next offset after each chunk',
            note: 'Free Workers: 50 subrequests + short CPU. Chunks of 12 stay under the cap; upgrade to Paid for headroom.',
          },
          counts: { unconfirmed_auth_emails: unconfirmed, out_of_pool_profiles: outOfPool },
          storage,
        })
      } catch (err) {
        return Response.json(
          { ok: false, error: err instanceof Error ? err.message : String(err) },
          { status: 500 },
        )
      }
    }

    if (url.pathname === '/api/notify-complete-profiles') {
      if (request.method !== 'POST' && request.method !== 'GET') {
        return new Response('Method not allowed', { status: 405 })
      }
      if (!cronAuthorized(request, env, url)) return unauthorized()
      const { offset, limit, hop } = parseChunkParams(url)
      const wait = url.searchParams.get('wait') === '1'
      try {
        if (wait) {
          const summary = await notifyOutOfPoolCompleteProfileChunk(env, { offset, limit, hop })
          if (summary.hasMore) {
            ctx.waitUntil(
              chainNextChunk(request, env, summary).catch((err) =>
                console.error('notify-complete-profiles chain failed', err),
              ),
            )
          }
          return Response.json({ ok: true, ...summary })
        }

        // Default: process this chunk in waitUntil, then chain. Respond immediately.
        if (hop === 0 && offset === 0) {
          const candidates = await countOutOfPoolProfiles(env)
          ctx.waitUntil(
            (async () => {
              const summary = await notifyOutOfPoolCompleteProfileChunk(env, {
                offset,
                limit,
                hop,
              })
              console.log('notify-complete-profiles', JSON.stringify(summary))
              await chainNextChunk(request, env, summary)
            })().catch((err) => console.error('notify-complete-profiles failed', err)),
          )
          return Response.json({
            ok: true,
            status: 'started',
            candidates,
            chunk_size: limit,
            chaining: true,
          })
        }

        // Chained hops: do the work in this request (still short), then chain onward.
        const summary = await notifyOutOfPoolCompleteProfileChunk(env, { offset, limit, hop })
        console.log('notify-complete-profiles', JSON.stringify(summary))
        if (summary.hasMore) {
          ctx.waitUntil(
            chainNextChunk(request, env, summary).catch((err) =>
              console.error('notify-complete-profiles chain failed', err),
            ),
          )
        }
        return Response.json({ ok: true, ...summary })
      } catch (err) {
        return Response.json(
          { ok: false, error: err instanceof Error ? err.message : String(err) },
          { status: 500 },
        )
      }
    }

    if (url.pathname === '/api/notify-continue-signup') {
      if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
      if (!cronAuthorized(request, env, url)) return unauthorized()
      const { offset, limit, hop } = parseChunkParams(url)
      let skip: string[] = []
      let only: string[] = []
      let recovery: string[] = []
      let force: 'brevo' | undefined
      try {
        const body = (await request.json()) as {
          skip?: string[]
          only?: string[]
          recovery?: string[]
          force?: string
        }
        if (Array.isArray(body.skip)) skip = body.skip.filter((e) => typeof e === 'string')
        if (Array.isArray(body.only)) only = body.only.filter((e) => typeof e === 'string')
        if (Array.isArray(body.recovery)) recovery = body.recovery.filter((e) => typeof e === 'string')
        if (body.force === 'brevo') force = 'brevo'
      } catch {
        skip = []
      }
      try {
        if (recovery.length) {
          const summary = await notifyRecoveryEmails(env, recovery)
          return Response.json({ ok: summary.errors.length === 0, ...summary })
        }
        const summary = await notifyContinueSignupChunk(env, { offset, limit, hop, skip, only, force })
        return Response.json({ ok: summary.errors.length === 0, ...summary })
      } catch (err) {
        return Response.json(
          { ok: false, error: err instanceof Error ? err.message : String(err) },
          { status: 500 },
        )
      }
    }

    if (url.pathname === '/api/notify-unconfirmed-emails') {
      if (request.method !== 'POST' && request.method !== 'GET') {
        return new Response('Method not allowed', { status: 405 })
      }
      if (!cronAuthorized(request, env, url)) return unauthorized()
      const { offset, limit, hop } = parseChunkParams(url)
      const wait = url.searchParams.get('wait') === '1'
      try {
        if (wait) {
          const summary = await notifyUnconfirmedEmailsChunk(env, { offset, limit, hop })
          if (summary.hasMore) {
            ctx.waitUntil(
              chainNextChunk(request, env, summary).catch((err) =>
                console.error('notify-unconfirmed-emails chain failed', err),
              ),
            )
          }
          return Response.json({ ok: true, ...summary })
        }

        if (hop === 0 && offset === 0) {
          const candidates = await countUnconfirmedEmails(env)
          ctx.waitUntil(
            (async () => {
              const summary = await notifyUnconfirmedEmailsChunk(env, { offset, limit, hop })
              console.log('notify-unconfirmed-emails', JSON.stringify(summary))
              await chainNextChunk(request, env, summary)
            })().catch((err) => console.error('notify-unconfirmed-emails failed', err)),
          )
          return Response.json({
            ok: true,
            status: 'started',
            candidates,
            chunk_size: limit,
            chaining: true,
          })
        }

        const summary = await notifyUnconfirmedEmailsChunk(env, { offset, limit, hop })
        console.log('notify-unconfirmed-emails', JSON.stringify(summary))
        if (summary.hasMore) {
          ctx.waitUntil(
            chainNextChunk(request, env, summary).catch((err) =>
              console.error('notify-unconfirmed-emails chain failed', err),
            ),
          )
        }
        return Response.json({ ok: true, ...summary })
      } catch (err) {
        return Response.json(
          { ok: false, error: err instanceof Error ? err.message : String(err) },
          { status: 500 },
        )
      }
    }

    if (url.pathname === '/api/run-daily-matches') {
      if (request.method !== 'POST' && request.method !== 'GET') {
        return new Response('Method not allowed', { status: 405 })
      }
      if (!cronAuthorized(request, env, url)) return unauthorized()

      try {
        const force = url.searchParams.get('force') === '1'
        const mutual = await notifyMutualMatches(env)
        const orphans = await purgeOrphanPhotoObjects(env)
        let storage: Record<string, unknown> | null = null
        try {
          storage = await storageUsageSnapshot(env)
        } catch (err) {
          console.warn('storage snapshot failed', err)
        }
        const daily =
          force || isFivePmCentral()
            ? await runDailyMatchJob(env)
            : {
                skipped: true,
                reason: 'Outside 5:17 PM America/Chicago — pass ?force=1 to override',
              }
        return Response.json({ ok: true, mutual, orphans, storage, daily })
      } catch (err) {
        return Response.json(
          { ok: false, error: err instanceof Error ? err.message : String(err) },
          { status: 500 },
        )
      }
    }

    return env.ASSETS.fetch(request)
  },

  async scheduled(_controller: ScheduledController, env: MatchEnv, ctx: ExecutionContext) {
    // Keep cron work sequential but bounded — match emails + light housekeeping only.
    // Heavy bulk mail blasts are NOT on cron; they self-chain via /api/notify-*.
    ctx.waitUntil(
      (async () => {
        const mutual = await notifyMutualMatches(env)
        console.log('mutual notify', JSON.stringify(mutual))

        const orphans = await purgeOrphanPhotoObjects(env)
        console.log('orphan photos', JSON.stringify(orphans))

        try {
          const storage = await storageUsageSnapshot(env)
          console.log('storage usage', JSON.stringify(storage))
        } catch (err) {
          console.warn('storage snapshot failed', err)
        }

        if (isFivePmCentral()) {
          const summary = await runDailyMatchJob(env)
          console.log('daily match job', JSON.stringify(summary))
        } else {
          console.log('skipped daily match — not 5:17 PM America/Chicago')
        }
      })().catch((err) => {
        console.error('scheduled job failed', err)
      }),
    )
  },
}
