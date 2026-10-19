import { supabase } from './supabase'

/**
 * Confirm links are redirected to the site root with the session in the URL hash
 * when /auth/callback is not on the allow list. The client ignores that hash
 * unless we apply it ourselves.
 */
export async function consumeAuthUrl() {
  const url = new URL(window.location.href)
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''))
  const accessToken = hash.get('access_token')
  const refreshToken = hash.get('refresh_token')
  if (!accessToken || !refreshToken) return false

  const { error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  })

  url.hash = ''
  window.history.replaceState({}, '', `${url.pathname}${url.search}`)
  if (error) {
    await supabase.auth.signOut({ scope: 'local' })
    return false
  }
  return true
}
