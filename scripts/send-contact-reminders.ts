import { readFileSync } from 'node:fs'
import { sendEmail, type MailEnv } from '../worker/email'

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

function mail(opts: {
  to: string
  first: string
  partner: string
  pronoun: string
  handle: string
}) {
  const ig = `https://instagram.com/${opts.handle}`
  const html = `
    <div style="font-family:Georgia,serif;line-height:1.5;color:#1a1a1a;max-width:520px;margin:0 auto;padding:24px">
      <p style="font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#c45c7a;margin:0 0 12px">BigVig's Big Dating App</p>
      <h1 style="font-size:28px;font-weight:600;margin:0 0 12px">Hey ${opts.first},</h1>
      <p style="font-size:16px;margin:0 0 20px">You and ${opts.partner} both said yes. DM ${opts.pronoun} on Instagram: <strong>@${opts.handle}</strong>.</p>
      <p style="margin:0 0 28px">
        <a href="${ig}" style="display:inline-block;background:#e85d8a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">DM @${opts.handle}</a>
      </p>
    </div>
  `
  const text = `Hey ${opts.first},\n\nYou and ${opts.partner} both said yes. DM ${opts.pronoun} on Instagram: @${opts.handle}\n\n${ig}`
  return {
    to: opts.to,
    subject: `Say hi to ${opts.partner} — you both said yes`,
    html,
    text,
  }
}

const env = loadDevVars() as MailEnv
const messages = [
  mail({
    to: 'tejika.devabhaktuni4@gmail.com',
    first: 'Tejika Sai',
    partner: 'Naavya',
    pronoun: 'him',
    handle: 'navy_v_05',
  }),
  mail({
    to: 'naavya.vig@gmail.com',
    first: 'Naavya',
    partner: 'Tejika Sai',
    pronoun: 'her',
    handle: 'tejika_d',
  }),
]

const results = []
for (const message of messages) {
  const result = await sendEmail(env, message)
  results.push({ to: message.to, ...result })
}
console.log(JSON.stringify(results))
