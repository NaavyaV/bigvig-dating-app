import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BrandMark, Card, ErrorBanner, LoadingScreen, Shell } from '../components/ui'
import { dropInvalidSession, supabase } from '../lib/supabase'

type OtpType = 'signup' | 'email' | 'recovery' | 'invite' | 'magiclink' | 'email_change'

async function liveUserId() {
  const user = await dropInvalidSession()
  return user?.id ?? null
}

async function goAfterAuth(uid: string, navigate: ReturnType<typeof useNavigate>) {
  const { data: profile } = await supabase
    .from('profiles')
    .select('profile_complete')
    .eq('id', uid)
    .maybeSingle()
  window.history.replaceState({}, '', '/auth/callback')
  navigate(profile?.profile_complete ? '/app' : '/onboarding?confirmed=1', { replace: true })
}

export function AuthCallbackPage() {
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const ran = useRef(false)

  useEffect(() => {
    if (ran.current) return
    ran.current = true

    let cancelled = false

    async function finish() {
      const url = new URL(window.location.href)
      const hash = new URLSearchParams(url.hash.replace(/^#/, ''))
      const code = url.searchParams.get('code')
      const tokenHash = url.searchParams.get('token_hash') || hash.get('token_hash')
      const otpType = (url.searchParams.get('type') || hash.get('type')) as OtpType | null
      const authError = url.searchParams.get('error_description') || url.searchParams.get('error')

      if (authError) {
        if (!cancelled) setError(authError)
        return
      }

      if (tokenHash && otpType) {
        const { error: otpError } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: otpType,
        })
        if (otpError) {
          const uid = await liveUserId()
          if (uid) {
            if (!cancelled) await goAfterAuth(uid, navigate)
            return
          }
          if (!cancelled) setError(otpError.message)
          return
        }
      } else if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
        if (exchangeError) {
          const uid = await liveUserId()
          if (uid) {
            if (!cancelled) await goAfterAuth(uid, navigate)
            return
          }
          if (!cancelled) {
            setError(
              exchangeError.message.includes('code verifier')
                ? 'Open this confirmation link in the same browser you used to sign up, or request a new link from the login page.'
                : exchangeError.message,
            )
          }
          return
        }
      } else {
        const uid = await liveUserId()
        if (!uid) {
          if (!cancelled) {
            setError('This confirmation link is invalid or already used. Try logging in, or request a new link.')
          }
          return
        }
        if (!cancelled) await goAfterAuth(uid, navigate)
        return
      }

      const { data: userData } = await supabase.auth.getUser()
      if (!userData.user) {
        if (!cancelled) setError('Could not finish sign-in. Try logging in.')
        return
      }
      if (!cancelled) await goAfterAuth(userData.user.id, navigate)
    }

    void finish()
    return () => {
      cancelled = true
    }
  }, [navigate])

  if (error) {
    return (
      <Shell>
        <BrandMark size="sm" />
        <Card className="mt-8">
          <h1 className="display text-2xl font-semibold">Couldn’t confirm email</h1>
          <div className="mt-4">
            <ErrorBanner message={error} />
          </div>
          <p className="mt-4 text-sm">
            <Link to="/login" className="font-semibold text-[var(--pink-deep)]">
              Back to log in
            </Link>
          </p>
        </Card>
      </Shell>
    )
  }

  return <LoadingScreen label="Confirming your email…" />
}
