import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button, Card, ErrorBanner, Field, Select, Shell, TextArea, TopBar } from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { REPORT_REASONS, type ReportReason } from '../lib/database.types'
import { supabase } from '../lib/supabase'

export function ReportPage() {
  const { user, loading } = useAuth()
  const { userId } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [reason, setReason] = useState<ReportReason>('fake_profile')
  const [details, setDetails] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  if (!userId) return <Navigate to="/app" replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error: repError } = await supabase.rpc('report_user', {
      p_reported_id: userId!,
      p_reason: reason,
      p_details: details.trim() || null,
      p_match_id: params.get('match'),
    })
    setBusy(false)
    if (repError) {
      setError(repError.message)
      return
    }
    setDone(true)
  }

  async function onBlock() {
    setBusy(true)
    await supabase.rpc('block_user', { p_blocked_id: userId! })
    setBusy(false)
    navigate('/app')
  }

  return (
    <Shell>
      <TopBar />
      <h1 className="display mb-4 text-3xl font-semibold">Report</h1>
      <Card>
        {done ? (
          <div className="space-y-4">
            <p className="text-[var(--ink-soft)]">
              Report submitted. Thanks for helping keep BigVig&apos;s Big Dating App safer.
            </p>
            <Button className="w-full" onClick={() => void onBlock()}>
              Also block this user
            </Button>
            <Link to="/app" className="block text-center text-sm font-medium text-[var(--pink-deep)]">
              Back to app
            </Link>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={onSubmit}>
            <ErrorBanner message={error} />
            <Field label="Reason">
              <Select value={reason} onChange={(e) => setReason(e.target.value as ReportReason)}>
                {REPORT_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Details (optional)">
              <TextArea value={details} maxLength={1000} onChange={(e) => setDetails(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" disabled={busy}>
              Submit report
            </Button>
          </form>
        )}
      </Card>
    </Shell>
  )
}
