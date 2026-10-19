import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button, Chip } from './ui'
import { ageFromDob } from '../lib/age'
import type { Profile } from '../lib/database.types'
import {
  DATING_PREF_QUESTIONS,
  GENDER_OPTIONS,
  IMPORTANCE_OPTIONS,
  INTENT_OPTIONS,
  PREFERRED_RACE_OPTIONS,
  RACE_OPTIONS,
  classYearLabel,
  gendersToInterestedIn,
  normalizeDatingPrefs,
} from '../lib/database.types'
import { PHOTO_DEFAULT_BUCKET, signedPhotoUrlMapByPath } from '../lib/photos'
import { supabase } from '../lib/supabase'

type CompatPreview = {
  gender_match: boolean
  score: number | null
  score_pct: number | null
  pair_eligible: boolean | null
  shared_interests: string[]
}

type SheetPerson = Profile & {
  photoUrl: string | null
}

function displayName(p: Pick<Profile, 'first_name' | 'last_name' | 'display_name' | 'email'>) {
  const full = `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim()
  return full || p.display_name || p.email || 'Unknown'
}

function genderLabel(g: Profile['gender']) {
  return GENDER_OPTIONS.find((o) => o.value === g)?.label ?? '—'
}

function intentLabel(value: Profile['relationship_intent']) {
  return INTENT_OPTIONS.find((o) => o.value === value)?.label ?? '—'
}

function raceLabel(value: Profile['race']) {
  if (!value) return '—'
  return RACE_OPTIONS.find((o) => o.value === value)?.label ?? value
}

function preferredRaceLabel(value: Profile['preferred_race']) {
  if (!value) return '—'
  return PREFERRED_RACE_OPTIONS.find((o) => o.value === value)?.label ?? value
}

function importanceLabel(value: Profile['race_importance']) {
  if (!value) return null
  return IMPORTANCE_OPTIONS.find((o) => o.value === value)?.label ?? value
}

function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="flex flex-col gap-0.5 border-b border-black/[0.04] py-2.5 last:border-0 sm:flex-row sm:justify-between sm:gap-4">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">{label}</dt>
      <dd className="text-sm text-[var(--ink)] sm:text-right">{value}</dd>
    </div>
  )
}

export function AdminProfileSheet({
  person,
  viewer,
  isSelected,
  onClose,
  onToggleSelect,
  onRemove,
  removing,
}: {
  person: SheetPerson
  viewer: Profile
  isSelected: boolean
  onClose: () => void
  onToggleSelect: () => void
  onRemove: () => void
  removing: boolean
}) {
  const [interests, setInterests] = useState<string[]>([])
  const [photoUrls, setPhotoUrls] = useState<string[]>([])
  const [compat, setCompat] = useState<CompatPreview | null>(null)
  const [compatError, setCompatError] = useState<string | null>(null)
  const [loadingExtra, setLoadingExtra] = useState(true)

  const prefs = useMemo(() => normalizeDatingPrefs(person.dating_prefs), [person.dating_prefs])
  const age = ageFromDob(person.date_of_birth)
  const interestedIn = gendersToInterestedIn(person.genders_interested)
  const interestedLabel =
    interestedIn === 'women' ? 'Women' : interestedIn === 'men' ? 'Men' : interestedIn === 'both' ? 'Both' : '—'

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoadingExtra(true)
      setCompatError(null)

      const [intRes, photoRes, compatRes] = await Promise.all([
        supabase.from('interests').select('label').eq('user_id', person.id).order('label'),
        supabase
          .from('photos')
          .select('storage_path,media_bucket,sort_order')
          .eq('user_id', person.id)
          .order('sort_order', { ascending: true }),
        person.id === viewer.id
          ? Promise.resolve({ data: null, error: null })
          : supabase.rpc('admin_compatibility_with_user', { p_other_id: person.id }),
      ])

      if (cancelled) return

      setInterests((intRes.data ?? []).map((r) => r.label))

      const photos = photoRes.data ?? []
      if (photos.length) {
        const map = await signedPhotoUrlMapByPath(
          photos.map((ph) => ({
            path: ph.storage_path,
            bucket: ph.media_bucket || PHOTO_DEFAULT_BUCKET,
          })),
        )
        const urls = photos
          .map((ph) => map.get(`${ph.media_bucket || PHOTO_DEFAULT_BUCKET}:${ph.storage_path}`))
          .filter(Boolean) as string[]
        setPhotoUrls(urls.length ? urls : person.photoUrl ? [person.photoUrl] : [])
      } else {
        setPhotoUrls(person.photoUrl ? [person.photoUrl] : [])
      }

      if (person.id === viewer.id) {
        setCompat(null)
      } else if (compatRes.error) {
        setCompatError(compatRes.error.message)
        setCompat(null)
      } else {
        const raw = compatRes.data as CompatPreview | null
        setCompat(
          raw
            ? {
                ...raw,
                shared_interests: Array.isArray(raw.shared_interests) ? raw.shared_interests : [],
              }
            : null,
        )
      }

      setLoadingExtra(false)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [person.id, person.photoUrl, viewer.id])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end justify-center bg-[#1a0f14]/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-profile-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[min(92dvh,880px)] w-full max-w-2xl flex-col overflow-hidden rounded-t-[1.75rem] bg-[#fff8f5] shadow-2xl ring-1 ring-black/[0.08] sm:rounded-[1.75rem]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.05] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--orange)]">Profile</p>
            <h2 id="admin-profile-title" className="display truncate text-xl font-semibold text-[var(--ink)]">
              {displayName(person)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/80 text-[var(--ink-soft)] ring-1 ring-black/[0.06] hover:text-[var(--ink)]"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {photoUrls.length ? (
            <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
              {photoUrls.map((url, i) => (
                <div
                  key={url}
                  className="h-44 w-32 shrink-0 overflow-hidden rounded-2xl bg-[var(--blush)] ring-1 ring-black/[0.04]"
                >
                  <img src={url} alt={i === 0 ? displayName(person) : ''} className="h-full w-full object-cover" />
                </div>
              ))}
            </div>
          ) : null}

          {person.id !== viewer.id ? (
            <section className="mb-5 rounded-2xl bg-white/80 p-4 ring-1 ring-black/[0.04]">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                Compatibility with you
              </p>
              {loadingExtra ? (
                <p className="mt-2 text-sm text-[var(--ink-soft)]">Calculating…</p>
              ) : compatError ? (
                <p className="mt-2 text-sm text-red-700">{compatError}</p>
              ) : compat && !compat.gender_match ? (
                <p className="mt-2 text-sm text-[var(--ink-soft)]">
                  Not shown — your genders and &ldquo;interested in&rdquo; prefs don&apos;t match both ways (same rule as
                  the daily matcher).
                </p>
              ) : compat?.gender_match ? (
                <div className="mt-3 space-y-2">
                  <p className="display text-4xl font-semibold tabular-nums text-[var(--ink)]">
                    {compat.score_pct ?? Math.round((compat.score ?? 0) * 100)}%
                  </p>
                  <p className="text-sm text-[var(--ink-soft)]">
                    Same compatibility score the daily matcher uses.
                    {compat.pair_eligible === false
                      ? ' Lifestyle must-match prefs would block this pair even though the score is shown.'
                      : compat.pair_eligible
                        ? ' Passes lifestyle must-match filters.'
                        : null}
                  </p>
                  {compat.shared_interests.length ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {compat.shared_interests.map((label) => (
                        <Chip key={label} active>
                          {label}
                        </Chip>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--muted)]">No shared interest tags.</p>
                  )}
                </div>
              ) : null}
            </section>
          ) : null}

          <section className="rounded-2xl bg-white/80 px-4 ring-1 ring-black/[0.04]">
            <dl>
              <InfoRow label="Email" value={person.email} />
              <InfoRow label="Age" value={`${age}`} />
              <InfoRow label="Gender" value={genderLabel(person.gender)} />
              <InfoRow label="Interested in" value={interestedLabel} />
              <InfoRow
                label="Age range"
                value={`${person.age_pref_min ?? 18}–${person.age_pref_max ?? 99}`}
              />
              <InfoRow label="Intent" value={intentLabel(person.relationship_intent)} />
              <InfoRow label="City" value={person.city} />
              <InfoRow
                label="School / work"
                value={
                  person.is_utd
                    ? `UTD${person.utd_only ? ' · UTD-only matches' : ''}${classYearLabel(person.class_year) ? ` · ${classYearLabel(person.class_year)}` : ''}`
                    : person.school_company
                }
              />
              <InfoRow label="Major / role" value={person.major_job} />
              <InfoRow label="Race" value={raceLabel(person.race)} />
              <InfoRow
                label="Race preference"
                value={
                  preferredRaceLabel(person.preferred_race) +
                  (importanceLabel(person.race_importance)
                    ? ` (${importanceLabel(person.race_importance)})`
                    : '')
                }
              />
              <InfoRow label="Preferred contact" value={person.preferred_contact ?? '—'} />
              <InfoRow label="Instagram" value={person.instagram_username ? `@${person.instagram_username}` : null} />
              <InfoRow label="Phone" value={person.phone_number} />
            </dl>
          </section>

          {person.bio ? (
            <section className="mt-4 rounded-2xl bg-white/80 p-4 ring-1 ring-black/[0.04]">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Bio</p>
              <p className="display mt-2 text-lg leading-snug text-[var(--ink)]">&ldquo;{person.bio}&rdquo;</p>
            </section>
          ) : null}

          {interests.length ? (
            <section className="mt-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Interests</p>
              <div className="flex flex-wrap gap-1.5">
                {interests.map((label) => (
                  <Chip key={label}>{label}</Chip>
                ))}
              </div>
            </section>
          ) : null}

          <section className="mt-4 rounded-2xl bg-white/80 p-4 ring-1 ring-black/[0.04]">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Dating prefs</p>
            <dl>
              {DATING_PREF_QUESTIONS.map((q) => (
                <InfoRow key={q.key} label={q.theyLabel} value={prefs[q.key] || null} />
              ))}
              <InfoRow
                label="Love languages"
                value={prefs.love_language?.length ? prefs.love_language.join(', ') : null}
              />
              <InfoRow label="Communication" value={prefs.communication || null} />
            </dl>
          </section>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-black/[0.05] bg-white/90 px-4 py-3 sm:px-5">
          <Button type="button" variant={isSelected ? 'ghost' : 'primary'} onClick={onToggleSelect}>
            {isSelected ? 'Remove from queue' : 'Add to match queue'}
          </Button>
          {person.id !== viewer.id ? (
            <Button type="button" variant="danger" disabled={removing} onClick={onRemove}>
              {removing ? 'Removing…' : 'Remove from app'}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}
