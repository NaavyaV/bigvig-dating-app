import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  BrandMark,
  Button,
  Card,
  ErrorBanner,
  Field,
  Input,
  PasswordInput,
  Shell,
} from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { isAtLeast18, maxDobFor18 } from '../lib/age'
import { authRedirectUrl, isConfirmedSession, supabase } from '../lib/supabase'

export function SignupPage() {
  const { session, loading, profile } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [dob, setDob] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [checkEmail, setCheckEmail] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (!agreed) {
      setError('Please agree to the terms and privacy policy.')
      return
    }
    if (!isAtLeast18(dob)) {
      setError('You must be 18 or older to join.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setBusy(true)
    // A deleted account still leaves a JWT in this browser. Drop it so signup
    // can show the confirmation screen instead of jumping to onboarding.
    await supabase.auth.signOut({ scope: 'local' })
    const { data, error: signError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { date_of_birth: dob },
        emailRedirectTo: authRedirectUrl(),
      },
    })
    setBusy(false)

    if (signError) {
      setError(signError.message)
      return
    }
    if (!isConfirmedSession(data.session)) {
      setCheckEmail(true)
      return
    }
    navigate('/onboarding')
  }

  if (checkEmail) {
    return (
      <Shell>
        <div className="mb-8 animate-rise">
          <Link to="/" className="no-underline">
            <BrandMark size="sm" />
          </Link>
          <h1 className="display mt-6 text-3xl font-semibold">Check your email</h1>
          <p className="mt-2 text-[var(--ink-soft)]">
            We sent a confirmation link to <span className="font-medium text-[var(--ink)]">{email.trim()}</span>.
            Open it to finish creating your account.
          </p>
        </div>
        <Card className="animate-rise-delay-1">
          <p className="text-sm text-[var(--ink-soft)]">
            After you confirm, you&apos;ll come back here signed in. Check spam if you don&apos;t see it in a
            minute.
          </p>
          <p className="mt-6 text-center text-sm text-[var(--muted)]">
            <Link to="/login" className="font-semibold text-[var(--pink-deep)]">
              Go to log in
            </Link>
          </p>
        </Card>
      </Shell>
    )
  }

  if (!loading && isConfirmedSession(session)) {
    return <Navigate to={profile?.profile_complete ? '/app' : '/onboarding'} replace />
  }

  return (
    <Shell>
      <div className="mb-8 animate-rise">
        <Link to="/" className="no-underline">
          <BrandMark size="sm" />
        </Link>
        <h1 className="display mt-6 text-3xl font-semibold">Create your account</h1>
        <p className="mt-1 text-[var(--ink-soft)]">Email, password, and proof you&apos;re 18+.</p>
      </div>

      <Card className="animate-rise-delay-1">
        <form className="space-y-4" onSubmit={onSubmit}>
          <ErrorBanner message={error} />
          <Field label="Email">
            <Input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Password" hint="At least 8 characters">
            <PasswordInput
              required
              autoComplete="new-password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Field label="Confirm password">
            <PasswordInput
              required
              autoComplete="new-password"
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </Field>
          <Field label="Date of birth">
            <Input
              type="date"
              required
              max={maxDobFor18()}
              value={dob}
              onChange={(e) => setDob(e.target.value)}
            />
          </Field>
          <label className="flex items-start gap-3 text-sm text-[var(--ink-soft)]">
            <input
              type="checkbox"
              className="mt-1"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
            />
            <span>
              I agree to the Terms and Privacy Policy. I confirm I am 18 or older. Email is not identity
              verification.
            </span>
          </label>
          <Button type="submit" className="min-h-12 w-full" disabled={busy}>
            {busy ? 'Creating…' : 'Continue'}
          </Button>
        </form>
      </Card>

      <p className="mt-6 text-center text-sm text-[var(--muted)]">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-[var(--pink-deep)]">
          Log in
        </Link>
      </p>
    </Shell>
  )
}

export function LoginPage() {
  const { session, loading, profile } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const [confirmResent, setConfirmResent] = useState(false)
  const [needsConfirm, setNeedsConfirm] = useState(false)

  if (!loading && isConfirmedSession(session)) {
    return <Navigate to={profile?.profile_complete ? '/app' : '/onboarding'} replace />
  }
  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const { error: loginError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    setBusy(false)
    if (loginError) {
      const unconfirmed = /confirm|not confirmed|email not confirmed/i.test(loginError.message)
      setNeedsConfirm(unconfirmed)
      setError(
        unconfirmed
          ? 'Confirm your email first — check your inbox for the link from us.'
          : loginError.message,
      )
      return
    }
    navigate('/app')
  }

  async function onResendConfirm() {
    setError(null)
    setConfirmResent(false)
    if (!email.trim()) {
      setError('Enter your email first, then resend the confirmation.')
      return
    }
    setBusy(true)
    const { error: resendError } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: authRedirectUrl() },
    })
    setBusy(false)
    if (resendError) {
      setError(resendError.message)
      return
    }
    setConfirmResent(true)
  }

  async function onReset() {
    setError(null)
    if (!email.trim()) {
      setError('Enter your email first, then request a reset.')
      return
    }
    setBusy(true)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: authRedirectUrl(),
    })
    setBusy(false)
    if (resetError) {
      setError(resetError.message)
      return
    }
    setResetSent(true)
  }

  return (
    <Shell>
      <div className="mb-8 animate-rise">
        <Link to="/" className="no-underline">
          <BrandMark size="sm" />
        </Link>
        <h1 className="display mt-6 text-3xl font-semibold">Welcome back</h1>
        <p className="mt-1 text-[var(--ink-soft)]">Log in to see today&apos;s match.</p>
      </div>

      <Card className="animate-rise-delay-1">
        <form className="space-y-4" onSubmit={onSubmit}>
          <ErrorBanner message={error} />
          {resetSent ? (
            <div className="rounded-2xl bg-[var(--blush)] px-4 py-3 text-sm text-[var(--ink)]">
              Password reset email sent if that account exists.
            </div>
          ) : null}
          {confirmResent ? (
            <div className="rounded-2xl bg-[var(--blush)] px-4 py-3 text-sm text-[var(--ink)]">
              Confirmation email sent. Check inbox and spam.
            </div>
          ) : null}
          <Field label="Email">
            <Input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Password">
            <PasswordInput
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Button type="submit" className="min-h-12 w-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Log in'}
          </Button>
          {needsConfirm ? (
            <button
              type="button"
              onClick={() => void onResendConfirm()}
              className="w-full text-sm font-medium text-[var(--pink-deep)] underline-offset-2 hover:underline"
            >
              Resend confirmation email
            </button>
          ) : null}
          <button
            type="button"
            onClick={onReset}
            className="w-full text-sm font-medium text-[var(--ink-soft)] underline-offset-2 hover:underline"
          >
            Forgot password?
          </button>
        </form>
      </Card>

      <p className="mt-6 text-center text-sm text-[var(--muted)]">
        New here?{' '}
        <Link to="/signup" className="font-semibold text-[var(--pink-deep)]">
          Sign up
        </Link>
      </p>
    </Shell>
  )
}
