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

const ig = 'https://instagram.com/navy_v_05'
const html = `
  <div style="font-family:Georgia,serif;line-height:1.5;color:#1a1a1a;max-width:520px;margin:0 auto;padding:24px">
    <p style="font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#c45c7a;margin:0 0 12px">BigVig's Big Dating App</p>
    <h1 style="font-size:28px;font-weight:600;margin:0 0 12px">Hey Jasmine,</h1>
    <p style="font-size:16px;margin:0 0 20px">You and Naavya both said yes on today's match. DM him on Instagram: <strong>@navy_v_05</strong>.</p>
    <p style="margin:0 0 28px">
      <a href="${ig}" style="display:inline-block;background:#e85d8a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">DM @navy_v_05</a>
    </p>
  </div>
`
const text = `Hey Jasmine,\n\nYou and Naavya both said yes on today's match. DM him on Instagram: @navy_v_05\n\n${ig}`

const result = await sendEmail(loadDevVars() as MailEnv, {
  to: 'neha87897@gmail.com',
  subject: 'DM Naavya — you both said yes',
  html,
  text,
})
console.log(JSON.stringify(result))
