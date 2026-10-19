import { createClient, type Session } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY')
}

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // Callback page owns the URL — auto-detect would consume the PKCE verifier first
    // and make the second exchange fail with "code verifier not found".
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
})

export function authRedirectUrl(path = '/auth/callback') {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origin}${path}`
}

export function isConfirmedSession(session: Session | null | undefined) {
  return Boolean(session?.user.email_confirmed_at)
}

/** Drop JWTs that belong to deleted or revoked users. */
export async function dropInvalidSession() {
  const { data, error } = await supabase.auth.getUser()
  if (!error && data.user) return data.user
  await supabase.auth.signOut({ scope: 'local' })
  return null
}
