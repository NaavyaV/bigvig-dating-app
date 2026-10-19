import { readFileSync, writeFileSync } from 'node:fs'

const env: Record<string, string> = {}
for (const line of readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').split('\n')) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue
  const idx = trimmed.indexOf('=')
  env[trimmed.slice(0, idx)] = trimmed.slice(idx + 1).trim()
}

type AuthUser = { id: string; email?: string | null; email_confirmed_at?: string | null; deleted_at?: string | null }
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
  const body = (await res.json()) as { users?: AuthUser[] }
  const batch = body.users ?? []
  users.push(...batch)
  if (batch.length < 200) break
  page += 1
}

const pres = await fetch(
  `${env.SUPABASE_URL}/rest/v1/profiles?select=id,first_name,profile_complete,status&limit=1000`,
  {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
  },
)
const profiles = (await pres.json()) as {
  id: string
  first_name: string | null
  profile_complete: boolean
  status: string
}[]
const byId = new Map(profiles.map((p) => [p.id, p]))
const targets = users
  .filter((u) => {
    if (u.deleted_at || !u.email_confirmed_at) return false
    const email = (u.email || '').trim()
    if (!email.includes('@')) return false
    const profile = byId.get(u.id)
    if (!profile || profile.status !== 'active' || profile.profile_complete) return false
    return !(profile.first_name || '').trim()
  })
  .map((u) => (u.email || '').trim().toLowerCase())

const cut = targets.indexOf('ss.rajamouligaru@gmail.com')
const sent = cut === -1 ? [] : targets.slice(0, cut)
const watch = ['pranav.chakka@gmail.com', 'atharav.samant@utdallas.edu', 'nhc2626@gmail.com']
writeFileSync('/tmp/continue-sent.json', JSON.stringify(sent))
console.log(
  JSON.stringify(
    {
      targets: targets.length,
      assumedSent: sent.length,
      cut,
      watch: Object.fromEntries(
        watch.map((email) => [
          email,
          { index: targets.indexOf(email), sent: sent.includes(email) },
        ]),
      ),
    },
    null,
    2,
  ),
)
