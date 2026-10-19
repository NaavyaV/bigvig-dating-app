/** Shared mailer: Resend first. Any Resend error falls back to Brevo. */

export type MailEnv = {
  RESEND_API_KEY?: string
  RESEND_FROM: string
  BREVO_API_KEY?: string
  /** Optional override; defaults to RESEND_FROM */
  EMAIL_FROM?: string
}

export type SendEmailInput = {
  to: string
  subject: string
  html: string
  text: string
}

export type SendEmailResult = {
  provider: 'resend' | 'brevo'
}

function fromAddress(env: MailEnv): string {
  return (env.EMAIL_FROM || env.RESEND_FROM || '').trim()
}

/** Parse `Name <email@x>` or bare email into Brevo sender fields. */
function parseFrom(from: string): { name?: string; email: string } {
  const match = from.match(/^(.*?)\s*<([^>]+)>$/)
  if (match) {
    const name = match[1].trim().replace(/^["']|["']$/g, '')
    return { name: name || undefined, email: match[2].trim() }
  }
  return { email: from }
}

const RESEND_DEAD = new Set(['failed', 'bounced', 'complained', 'suppressed'])

async function sendViaResend(
  env: MailEnv,
  input: SendEmailInput,
): Promise<{ ok: true; id?: string } | { ok: false; status: number; body: string }> {
  const key = env.RESEND_API_KEY
  if (!key) return { ok: false, status: 0, body: 'RESEND_API_KEY missing' }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddress(env),
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
    }),
  })

  const body = await res.text()
  if (!res.ok) return { ok: false, status: res.status, body }

  let id: string | undefined
  try {
    const parsed = JSON.parse(body) as { id?: string }
    id = parsed.id
  } catch {
    id = undefined
  }
  return { ok: true, id }
}

/** Resend sometimes accepts a send, then marks it failed with no message id. */
async function resendAlreadyFailed(env: MailEnv, id: string): Promise<boolean> {
  const key = env.RESEND_API_KEY
  if (!key) return false
  const res = await fetch(`https://api.resend.com/emails/${id}`, {
    headers: { Authorization: `Bearer ${key}` },
  })
  if (!res.ok) return false
  const data = (await res.json()) as { last_event?: string | null }
  return RESEND_DEAD.has((data.last_event || '').toLowerCase())
}

async function sendViaBrevo(env: MailEnv, input: SendEmailInput): Promise<void> {
  const key = env.BREVO_API_KEY
  if (!key) throw new Error('BREVO_API_KEY missing')

  const sender = parseFrom(fromAddress(env))
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': key,
    },
    body: JSON.stringify({
      sender: {
        email: sender.email,
        ...(sender.name ? { name: sender.name } : {}),
      },
      to: [{ email: input.to }],
      subject: input.subject,
      htmlContent: input.html,
      textContent: input.text,
    }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Brevo failed for ${input.to} (${res.status}): ${body}`)
  }
}

export function assertMailEnv(env: MailEnv) {
  if (!fromAddress(env)) {
    throw new Error('Missing EMAIL_FROM / RESEND_FROM')
  }
  if (!env.RESEND_API_KEY && !env.BREVO_API_KEY) {
    throw new Error('Missing mail credentials (need RESEND_API_KEY and/or BREVO_API_KEY)')
  }
}

/**
 * Prefer Resend. Any Resend error — HTTP failure, throw, or an already-failed
 * delivery — is sent through Brevo instead.
 */
export async function sendEmail(
  env: MailEnv,
  input: SendEmailInput,
  opts: { force?: 'brevo' } = {},
): Promise<SendEmailResult> {
  assertMailEnv(env)

  if (opts.force === 'brevo') {
    await sendViaBrevo(env, input)
    return { provider: 'brevo' }
  }

  if (!env.RESEND_API_KEY) {
    await sendViaBrevo(env, input)
    return { provider: 'brevo' }
  }

  let resendError = 'Resend failed'
  try {
    const resend = await sendViaResend(env, input)
    if (resend.ok) {
      if (resend.id && env.BREVO_API_KEY && (await resendAlreadyFailed(env, resend.id))) {
        console.warn(`Resend marked ${input.to} failed; falling back to Brevo`)
        await sendViaBrevo(env, input)
        return { provider: 'brevo' }
      }
      return { provider: 'resend' }
    }
    resendError = `Resend failed for ${input.to} (${resend.status}): ${resend.body}`
  } catch (err) {
    resendError = `Resend failed for ${input.to}: ${err instanceof Error ? err.message : String(err)}`
  }

  if (!env.BREVO_API_KEY) throw new Error(resendError)

  console.warn(`${resendError}; falling back to Brevo`)
  await sendViaBrevo(env, input)
  return { provider: 'brevo' }
}
