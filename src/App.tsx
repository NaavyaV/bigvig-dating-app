import { Link, Navigate, Route, Routes, useSearchParams } from 'react-router-dom'
import { BrandMark, Card, ErrorBanner, LoadingScreen, Shell } from './components/ui'
import { useAuth } from './contexts/AuthContext'
import { AppHomePage } from './pages/AppHomePage'
import { AuthCallbackPage } from './pages/AuthCallbackPage'
import { LoginPage, SignupPage } from './pages/AuthPages'
import { LandingPage } from './pages/LandingPage'
import { OnboardingPage } from './pages/OnboardingPage'
import { ReportPage } from './pages/ReportPage'
import { SettingsPage } from './pages/SettingsPage'
import { AdminPage } from './pages/AdminPage'

function Protected({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth()
  if (!session) {
    if (loading) return <LoadingScreen />
    return <Navigate to="/login" replace />
  }
  return children
}

function LandingGate() {
  const { session, profile, loading } = useAuth()
  const [params] = useSearchParams()
  if (loading) return <LoadingScreen />
  if (session) {
    return <Navigate to={profile?.profile_complete ? '/app' : '/onboarding?confirmed=1'} replace />
  }
  const authError = params.get('error_description') || params.get('error')
  if (authError) {
    return (
      <Shell>
        <BrandMark size="sm" />
        <Card className="mt-8">
          <h1 className="display text-2xl font-semibold">Couldn’t finish signup</h1>
          <div className="mt-4">
            <ErrorBanner message={authError} />
          </div>
          <p className="mt-4 text-sm">
            <Link to="/login" className="font-semibold text-[var(--pink-deep)]">
              Log in to continue
            </Link>
          </p>
        </Card>
      </Shell>
    )
  }
  return <LandingPage />
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingGate />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />
      <Route
        path="/onboarding"
        element={
          <Protected>
            <OnboardingPage />
          </Protected>
        }
      />
      <Route
        path="/app"
        element={
          <Protected>
            <AppHomePage />
          </Protected>
        }
      />
      <Route
        path="/settings"
        element={
          <Protected>
            <SettingsPage />
          </Protected>
        }
      />
      <Route
        path="/admin"
        element={
          <Protected>
            <AdminPage />
          </Protected>
        }
      />
      <Route
        path="/report/:userId"
        element={
          <Protected>
            <ReportPage />
          </Protected>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
