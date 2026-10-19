import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import {
  Button,
  Chip,
  ErrorBanner,
  LoadingScreen,
  Shell,
  TopBar,
} from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import type { Gender, Photo, Profile } from '../lib/database.types'
import { nextMatchAt } from '../lib/nextMatch'
import { AdminProfileSheet } from '../components/AdminProfileSheet'
import { PHOTO_DEFAULT_BUCKET, signedPhotoUrlMapByPath } from '../lib/photos'
import { supabase } from '../lib/supabase'

type GenderFilter = 'all' | 'man' | 'woman' | 'nonbinary'

type ScheduledRow = {
  id: string
  release_cycle_date: string
  note: string | null
  person_a: string
  person_b: string
  user_low_id: string
  user_high_id: string
}

type DirectoryPerson = Profile & {
  primaryPhoto: Photo | null
  photoUrl: string | null
}

function displayName(p: Pick<Profile, 'first_name' | 'last_name' | 'display_name' | 'email'>) {
  const full = `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim()
  return full || p.display_name || p.email || 'Unknown'
}

function genderLabel(g: Gender | null) {
  if (g === 'man') return 'Man'
  if (g === 'woman') return 'Woman'
  if (g === 'nonbinary') return 'Nonbinary'
  if (g === 'other') return 'Other'
  return '—'
}

export function AdminPage() {
  const { profile, loading: authLoading } = useAuth()
  const [people, setPeople] = useState<DirectoryPerson[]>([])
  const [scheduled, setScheduled] = useState<ScheduledRow[]>([])
  const [filter, setFilter] = useState<GenderFilter>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [releaseDate, setReleaseDate] = useState<string>('')
  const [detailId, setDetailId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)

  const dropLabel = useMemo(
    () =>
      nextMatchAt().toLocaleString('en-US', {
        timeZone: 'America/Chicago',
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
      }),
    [],
  )

  async function loadDirectory() {
    setLoading(true)
    setError(null)

    const [profilesRes, schedRes, cycleRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('*')
        .eq('status', 'active')
        .eq('profile_complete', true)
        .eq('in_pool', true)
        .order('created_at', { ascending: false }),
      supabase.rpc('admin_list_scheduled_matches'),
      supabase.rpc('next_match_cycle_date'),
    ])

    if (profilesRes.error) {
      setError(profilesRes.error.message)
      setLoading(false)
      return
    }

    if (schedRes.error) {
      setError(schedRes.error.message)
    } else {
      const raw = schedRes.data
      const rows = (Array.isArray(raw) ? raw : typeof raw === 'string' ? JSON.parse(raw) : []) as ScheduledRow[]
      setScheduled(Array.isArray(rows) ? rows : [])
    }

    if (!cycleRes.error && cycleRes.data) {
      setReleaseDate(String(cycleRes.data))
    }

    const poolProfiles = (profilesRes.data ?? []) as Profile[]
    const ids = poolProfiles.map((p) => p.id)

    const byUser = new Map<string, Photo>()
    if (ids.length) {
      const { data: photos, error: phErr } = await supabase
        .from('photos')
        .select('id,user_id,storage_path,blurred_path,media_bucket,sort_order')
        .in('user_id', ids)
        .order('sort_order', { ascending: true })

      if (phErr) {
        setError(phErr.message)
        setLoading(false)
        return
      }
      for (const photo of (photos ?? []) as Photo[]) {
        if (!byUser.has(photo.user_id)) byUser.set(photo.user_id, photo)
      }
    }

    const signItems: { path: string; bucket: string }[] = []
    for (const photo of byUser.values()) {
      signItems.push({
        path: photo.storage_path,
        bucket: photo.media_bucket || PHOTO_DEFAULT_BUCKET,
      })
    }
    const urlByPath = await signedPhotoUrlMapByPath(signItems)

    const list: DirectoryPerson[] = poolProfiles.map((p) => {
      const primary = byUser.get(p.id) ?? null
      const bucket = primary?.media_bucket || PHOTO_DEFAULT_BUCKET
      const url = primary
        ? urlByPath.get(`${bucket}:${primary.storage_path}`) ?? null
        : null
      return { ...p, primaryPhoto: primary, photoUrl: url }
    })

    setPeople(list)
    setLoading(false)
  }

  useEffect(() => {
    if (!profile?.is_admin) return
    void loadDirectory()
  }, [profile?.is_admin])

  const stats = useMemo(() => {
    const total = people.length || 1
    const men = people.filter((p) => p.gender === 'man').length
    const women = people.filter((p) => p.gender === 'woman').length
    const nonbinary = people.filter((p) => p.gender === 'nonbinary').length
    return {
      total: people.length,
      men,
      women,
      nonbinary,
      menPct: Math.round((men / total) * 100),
      womenPct: Math.round((women / total) * 100),
    }
  }, [people])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return people.filter((p) => {
      if (filter !== 'all' && p.gender !== filter) return false
      if (!q) return true
      const hay = `${displayName(p)} ${p.email} ${p.city ?? ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [people, filter, query])

  function toggleSelect(id: string) {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (prev.length >= 2) return [prev[1], id]
      return [...prev, id]
    })
    setToast(null)
  }

  const selectedPeople = selected
    .map((id) => people.find((p) => p.id === id))
    .filter(Boolean) as DirectoryPerson[]

  const detailPerson = detailId ? people.find((p) => p.id === detailId) : null

  async function removePerson(person: DirectoryPerson) {
    if (!profile || person.id === profile.id) {
      setError('You cannot remove your own account.')
      return
    }
    const name = displayName(person)
    if (!window.confirm(`Remove ${name} from the app? They will not be emailed.`)) return
    setRemovingId(person.id)
    setError(null)
    const { error: removeError } = await supabase.rpc('admin_remove_user', { p_user_id: person.id })
    setRemovingId(null)
    if (removeError) {
      setError(removeError.message)
      return
    }
    setPeople((prev) => prev.filter((p) => p.id !== person.id))
    setSelected((prev) => prev.filter((id) => id !== person.id))
    if (detailId === person.id) setDetailId(null)
    setToast(`${name} was removed. No email was sent.`)
    void refreshScheduled()
  }

  async function refreshScheduled() {
    const { data: sched, error: schedError } = await supabase.rpc('admin_list_scheduled_matches')
    if (schedError) {
      setError(schedError.message)
      return
    }
    const rows = (
      Array.isArray(sched) ? sched : typeof sched === 'string' ? JSON.parse(sched) : []
    ) as ScheduledRow[]
    setScheduled(Array.isArray(rows) ? rows : [])
  }

  async function scheduleMatch() {
    if (selected.length !== 2) {
      setError('Select exactly two people to schedule a match.')
      return
    }
    setBusy(true)
    setError(null)
    setToast(null)
    try {
      const { data, error: rpcError } = await supabase.rpc('admin_schedule_match', {
        p_user_a: selected[0],
        p_user_b: selected[1],
        p_note: null,
        p_release_cycle_date: releaseDate || null,
      })
      if (rpcError) {
        setError(rpcError.message)
        return
      }
      const row = data as { person_a?: string; person_b?: string; release_cycle_date?: string }
      setToast(
        `Scheduled ${row.person_a} × ${row.person_b} for ${row.release_cycle_date} (releases at ${dropLabel}).`,
      )
      setSelected([])
      await refreshScheduled()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not schedule match')
    } finally {
      setBusy(false)
    }
  }

  async function cancelScheduled(id: string) {
    setBusy(true)
    setError(null)
    setToast(null)
    // Optimistically hide so a slow/failed response can't leave a stuck disabled button + ghost row
    setScheduled((prev) => prev.filter((s) => s.id !== id))
    try {
      const { error: rpcError } = await supabase.rpc('admin_cancel_scheduled_match', {
        p_id: id,
      })
      if (rpcError) {
        setError(rpcError.message)
        await refreshScheduled()
        return
      }
      setToast('Removed from the release queue.')
      await refreshScheduled()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove scheduled match')
      await refreshScheduled()
    } finally {
      setBusy(false)
    }
  }

  if (authLoading) return <LoadingScreen label="Opening admin…" />
  if (!profile) return <Navigate to="/login" replace />
  if (!profile.is_admin) return <Navigate to="/app" replace />

  return (
    <Shell wide className="max-w-7xl py-6 lg:py-8">
      <TopBar />

      <div className="mb-6 flex flex-col gap-4 lg:mb-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--orange)]">Admin</p>
          <h1 className="display mt-1 text-3xl font-semibold tracking-tight text-[var(--ink)] lg:text-4xl">
            Match room
          </h1>
          <p className="mt-2 max-w-xl text-[var(--ink-soft)]">
            People currently in the match pool — filter by gender and queue a pair for the next daily drop
            ({dropLabel}). Algorithmic matching still runs for everyone else.
          </p>
        </div>
        <Link
          to="/app"
          className="inline-flex min-h-11 items-center self-start rounded-full bg-white/70 px-4 py-2 text-sm font-medium text-[var(--ink-soft)] ring-1 ring-black/[0.05] backdrop-blur-md transition hover:text-[var(--ink)]"
        >
          Back to app
        </Link>
      </div>

      <ErrorBanner message={error} />
      {toast ? (
        <div className="mb-4 rounded-2xl bg-[var(--blush)] px-4 py-3 text-sm text-[var(--ink)] ring-1 ring-[var(--pink)]/20">
          {toast}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="In pool" value={String(stats.total)} hint="Complete profiles, matching on" />
        <StatCard label="Men" value={`${stats.menPct}%`} hint={`${stats.men} people`} />
        <StatCard label="Women" value={`${stats.womenPct}%`} hint={`${stats.women} people`} />
        <StatCard
          label="Nonbinary"
          value={String(stats.nonbinary)}
          hint={stats.total ? `${Math.round((stats.nonbinary / stats.total) * 100)}%` : '0%'}
        />
      </div>

      <div className="mt-6 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#fff7f9] via-white to-[#fff3eb] p-[1px] ring-1 ring-black/[0.04]">
        <div className="rounded-[1.7rem] bg-white/80 p-4 backdrop-blur-md lg:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
                Schedule a match
              </p>
              <p className="mt-1 text-sm text-[var(--ink-soft)]">
                {selectedPeople.length === 0
                  ? 'Tap two people below.'
                  : selectedPeople.length === 1
                    ? `Selected ${displayName(selectedPeople[0])} — pick one more.`
                    : `${displayName(selectedPeople[0])} × ${displayName(selectedPeople[1])}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm text-[var(--ink-soft)]">
                Release
                <input
                  type="date"
                  value={releaseDate}
                  onChange={(e) => setReleaseDate(e.target.value)}
                  className="rounded-full border-0 bg-[var(--blush)]/70 px-3 py-2 text-sm text-[var(--ink)] ring-1 ring-black/[0.04]"
                />
              </label>
              <Button
                type="button"
                disabled={busy || selected.length !== 2}
                onClick={() => void scheduleMatch()}
              >
                Queue for drop
              </Button>
              {selected.length ? (
                <Button type="button" variant="ghost" onClick={() => setSelected([])}>
                  Clear
                </Button>
              ) : null}
            </div>
          </div>

          {selectedPeople.length === 2 ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {selectedPeople.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-3 rounded-2xl bg-[var(--blush)]/50 p-3 ring-1 ring-[var(--pink)]/15"
                >
                  <Thumb url={p.photoUrl} name={displayName(p)} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--ink)]">{displayName(p)}</p>
                    <p className="text-sm text-[var(--ink-soft)]">{genderLabel(p.gender)}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {scheduled.length ? (
        <div className="mt-6">
          <h2 className="display text-xl font-semibold text-[var(--ink)]">Queued for release</h2>
          <ul className="mt-3 space-y-2">
            {scheduled.map((s) => (
              <li
                key={s.id}
                className="flex flex-col gap-2 rounded-2xl bg-white/70 px-4 py-3 ring-1 ring-black/[0.04] sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-medium text-[var(--ink)]">
                    {s.person_a} <span className="text-[var(--muted)]">×</span> {s.person_b}
                  </p>
                  <p className="text-sm text-[var(--ink-soft)]">Cycle {s.release_cycle_date}</p>
                </div>
                <Button
                  type="button"
                  variant="danger"
                  disabled={busy}
                  onClick={() => void cancelScheduled(s.id)}
                >
                  {busy ? 'Removing…' : 'Remove'}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', 'All'],
              ['woman', 'Women'],
              ['man', 'Men'],
              ['nonbinary', 'Nonbinary'],
            ] as const
          ).map(([value, label]) => (
            <Chip key={value} active={filter === value} onClick={() => setFilter(value)}>
              {label}
            </Chip>
          ))}
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name or email"
          className="min-h-11 w-full rounded-full border-0 bg-white/80 px-4 text-sm text-[var(--ink)] ring-1 ring-black/[0.05] placeholder:text-[var(--muted)] sm:max-w-xs"
        />
      </div>

      {loading ? (
        <LoadingScreen label="Loading directory…" />
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 lg:gap-4">
          {filtered.map((p) => {
            const isSelected = selected.includes(p.id)
            return (
              <div
                key={p.id}
                className={`group relative overflow-hidden rounded-[1.25rem] transition duration-300 ease-[var(--ease)] ${
                  isSelected
                    ? 'ring-2 ring-[var(--pink)] ring-offset-2 ring-offset-[#fff8f5]'
                    : 'ring-1 ring-black/[0.04] hover:-translate-y-0.5'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setDetailId(p.id)}
                  className="block w-full text-left"
                >
                  <div className="aspect-[3/4] bg-[var(--blush)]">
                    {p.photoUrl ? (
                      <img
                        src={p.photoUrl}
                        alt=""
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-[var(--muted)]">
                        No photo
                      </div>
                    )}
                  </div>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#2a1520]/85 via-[#2a1520]/35 to-transparent p-3 pt-10 text-white">
                    <p className="truncate text-sm font-semibold">{displayName(p)}</p>
                    <p className="truncate text-xs text-white/75">{genderLabel(p.gender)}</p>
                    <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/60">
                      View profile
                    </p>
                  </div>
                </button>
              </div>
            )
          })}
        </div>
      )}

      {!loading && filtered.length === 0 ? (
        <p className="mt-8 text-center text-[var(--ink-soft)]">No people match this filter.</p>
      ) : null}

      {detailPerson && profile ? (
        <AdminProfileSheet
          person={detailPerson}
          viewer={profile}
          isSelected={selected.includes(detailPerson.id)}
          onClose={() => setDetailId(null)}
          onToggleSelect={() => toggleSelect(detailPerson.id)}
          onRemove={() => void removePerson(detailPerson)}
          removing={removingId === detailPerson.id}
        />
      ) : null}
    </Shell>
  )
}

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-[1.25rem] bg-white/75 px-4 py-4 ring-1 ring-black/[0.04] backdrop-blur-md">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">{label}</p>
      <p className="display mt-1 text-3xl font-semibold text-[var(--ink)]">{value}</p>
      <p className="mt-1 text-sm text-[var(--ink-soft)]">{hint}</p>
    </div>
  )
}

function Thumb({ url, name }: { url: string | null; name: string }) {
  return (
    <div className="h-14 w-11 shrink-0 overflow-hidden rounded-xl bg-[var(--blush)]">
      {url ? <img src={url} alt={name} className="h-full w-full object-cover" /> : null}
    </div>
  )
}
