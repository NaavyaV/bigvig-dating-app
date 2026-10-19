import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, Navigate } from 'react-router-dom'
import {
  Button,
  Card,
  ErrorBanner,
  LoadingScreen,
  Shell,
  TopBar,
} from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import type { MatchView } from '../lib/database.types'
import {
  DATING_PREF_QUESTIONS,
  IMPORTANCE_OPTIONS,
  INTENT_OPTIONS,
  PARTNER_IMPORTANCE_FEATURES,
  classYearLabel,
  fullName,
  normalizeDatingPrefs,
} from '../lib/database.types'
import { formatNextMatchWaitMessage } from '../lib/nextMatch'
import { smsHref } from '../lib/phone'
import {
  MATCH_PHOTO_TRANSFORM,
  MATCH_THUMB_TRANSFORM,
  PREVIEW_PHOTO_TRANSFORM,
  loadPhotoBlob,
  signedPhotoUrl,
  signedPhotoUrls,
} from '../lib/photos'
import { supabase } from '../lib/supabase'

function intentLabel(value: string | null | undefined) {
  return INTENT_OPTIONS.find((o) => o.value === value)?.label ?? 'Open'
}

function approxLocation(city: string | null, isUtd: boolean | null) {
  if (city) return city
  if (isUtd) return 'Near UTD'
  return 'DFW area'
}

function Chip({ children, tone = 'blush' }: { children: ReactNode; tone?: 'blush' | 'peach' | 'cream' }) {
  const tones = {
    blush: 'bg-[var(--blush)]',
    peach: 'bg-[var(--peach)]',
    cream: 'bg-[#fff0e8]',
  }
  return (
    <span className={`rounded-full px-3 py-1.5 text-sm font-medium ${tones[tone]}`}>{children}</span>
  )
}

/** Reserved frame + person silhouette loading bar; fades in only after full download. */
function PersonPhotoFrame({
  src,
  alt,
  className = '',
  privacyBlur = false,
  children,
}: {
  src: string | null
  alt: string
  className?: string
  /** Extra CSS blur for pre-match previews (defense in depth on top of baked blur). */
  privacyBlur?: boolean
  children?: ReactNode
}) {
  const [displaySrc, setDisplaySrc] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [phase, setPhase] = useState<'idle' | 'loading' | 'ready' | 'empty'>('idle')

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null

    if (!src) {
      setDisplaySrc(null)
      setProgress(0)
      setPhase('empty')
      return
    }

    setPhase('loading')
    setProgress(0.04)
    setDisplaySrc(null)

    void loadPhotoBlob(src, (ratio) => {
      if (!cancelled) setProgress(Math.max(0.04, ratio))
    })
      .then((blobUrl) => {
        if (cancelled) {
          URL.revokeObjectURL(blobUrl)
          return
        }
        objectUrl = blobUrl
        setDisplaySrc(blobUrl)
        setProgress(1)
        setPhase('ready')
      })
      .catch(() => {
        if (cancelled) return
        // CORS/cache miss — show signed URL directly (may progressive-paint)
        setDisplaySrc(src)
        setProgress(1)
        setPhase('ready')
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [src])

  const showLoader = phase === 'loading' || (phase === 'idle' && !!src)

  return (
    <div className={`relative overflow-hidden bg-[#2a1520] ${className}`}>
      {showLoader ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 bg-gradient-to-b from-[#3d2230] via-[#2a1520] to-[#1a0f14] px-8">
          <div className="relative h-32 w-28 opacity-90" aria-hidden>
            <div className="absolute left-1/2 top-1 h-14 w-14 -translate-x-1/2 rounded-full bg-white/18" />
            <div className="absolute inset-x-1 bottom-0 h-[4.5rem] rounded-t-[2.75rem] bg-white/12" />
          </div>
          <div
            className={`person-load-track w-full max-w-[11rem] ${
              progress < 0.1 ? 'person-load-indeterminate' : ''
            }`}
          >
            <div className="person-load-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">
            Loading photo
          </p>
        </div>
      ) : null}

      {displaySrc ? (
        <img
          src={displaySrc}
          alt={alt}
          decoding="async"
          className={`aspect-[3/4] max-h-[min(56dvh,520px)] w-full object-cover opacity-100 lg:max-h-[min(72dvh,640px)] ${
            privacyBlur ? 'scale-110 blur-[18px]' : ''
          }`}
        />
      ) : phase === 'empty' ? (
        <div className="flex aspect-[3/4] max-h-[min(56dvh,520px)] items-center justify-center bg-[var(--blush)] text-[var(--muted)] lg:max-h-[min(72dvh,640px)]">
          Photo coming soon
        </div>
      ) : (
        <div className="aspect-[3/4] max-h-[min(56dvh,520px)] w-full lg:max-h-[min(72dvh,640px)]" aria-hidden />
      )}
      {children}
    </div>
  )
}

function PhotoGalleryLightbox({
  photos,
  startIndex,
  onClose,
}: {
  photos: string[]
  startIndex: number
  onClose: () => void
}) {
  const [index, setIndex] = useState(startIndex)

  useEffect(() => {
    setIndex(startIndex)
  }, [startIndex])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') setIndex((i) => (i + 1) % photos.length)
      if (e.key === 'ArrowLeft') setIndex((i) => (i - 1 + photos.length) % photos.length)
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose, photos.length])

  if (!photos.length) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex flex-col bg-[#1a0f14]/88 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Photo gallery"
      onClick={onClose}
    >
      <div className="flex items-center justify-between px-4 py-3 text-white sm:px-6">
        <p className="text-sm font-medium text-white/80">
          {index + 1} / {photos.length}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold hover:bg-white/25"
        >
          Close
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4 sm:px-10"
        onClick={(e) => e.stopPropagation()}
      >
        {photos.length > 1 ? (
          <button
            type="button"
            aria-label="Previous photo"
            className="absolute left-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-xl text-white hover:bg-white/25 sm:left-4"
            onClick={() => setIndex((i) => (i - 1 + photos.length) % photos.length)}
          >
            ‹
          </button>
        ) : null}

        <img
          src={photos[index]}
          alt=""
          decoding="async"
          className="max-h-full max-w-full rounded-2xl object-contain media-shadow"
        />

        {photos.length > 1 ? (
          <button
            type="button"
            aria-label="Next photo"
            className="absolute right-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-xl text-white hover:bg-white/25 sm:right-4"
            onClick={() => setIndex((i) => (i + 1) % photos.length)}
          >
            ›
          </button>
        ) : null}
      </div>

      {photos.length > 1 ? (
        <div
          className="flex justify-center gap-2 overflow-x-auto px-4 pb-5"
          onClick={(e) => e.stopPropagation()}
        >
          {photos.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setIndex(i)}
              className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl ring-2 transition ${
                i === index ? 'ring-white' : 'ring-transparent opacity-70 hover:opacity-100'
              }`}
            >
              <img src={url} alt="" className="h-full w-full object-cover" decoding="async" />
            </button>
          ))}
        </div>
      ) : null}
    </div>,
    document.body,
  )
}

export function AppHomePage() {
  const { user, profile, loading } = useAuth()
  const [view, setView] = useState<MatchView | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [photoUrls, setPhotoUrls] = useState<string[]>([])
  const [thumbUrls, setThumbUrls] = useState<string[]>([])
  const [activePhoto, setActivePhoto] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [bootstrapping, setBootstrapping] = useState(true)
  const [showEndMatch, setShowEndMatch] = useState(false)
  const [neverAgain, setNeverAgain] = useState(true)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [waitMessage, setWaitMessage] = useState(() => formatNextMatchWaitMessage())

  const load = useCallback(async () => {
    setError(null)
    setWaitMessage(formatNextMatchWaitMessage())

    // Single RPC — request_match no longer creates pairs; skip the extra round-trip
    const { data, error: viewError } = await supabase.rpc('get_match_view')
    if (viewError) {
      setError(viewError.message)
      return
    }

    const matchView = data as MatchView
    setView(matchView)
    setActivePhoto(0)

    if (matchView.state === 'preview' || matchView.state === 'waiting_them') {
      setPhotoUrl(
        await signedPhotoUrl(
          matchView.partner.blurred_photo,
          PREVIEW_PHOTO_TRANSFORM,
          matchView.partner.photo_bucket ?? 'photos_webp',
        ),
      )
      setPhotoUrls([])
      setThumbUrls([])
    } else if (matchView.state === 'matched') {
      const paths = matchView.partner.photos ?? []
      const bucket = matchView.partner.photo_bucket ?? 'photos_webp'
      const [full, thumbs] = await Promise.all([
        signedPhotoUrls(paths, MATCH_PHOTO_TRANSFORM, bucket),
        signedPhotoUrls(paths, MATCH_THUMB_TRANSFORM, bucket),
      ])
      setPhotoUrls(full)
      setThumbUrls(thumbs.length === full.length ? thumbs : full)
      setPhotoUrl(null)
    } else {
      setPhotoUrl(null)
      setPhotoUrls([])
      setThumbUrls([])
    }
  }, [])

  useEffect(() => {
    if (loading) return
    if (!user || !profile?.profile_complete) {
      setBootstrapping(false)
      return
    }
    let cancelled = false
    setBootstrapping(true)
    void load().finally(() => {
      if (!cancelled) setBootstrapping(false)
    })
    return () => {
      cancelled = true
    }
  }, [loading, user?.id, profile?.profile_complete, load])

  async function respond(response: 'interested' | 'pass') {
    if (!view || view.state !== 'preview') return
    setBusy(true)
    setError(null)
    const { error: respError } = await supabase.rpc('respond_to_match', {
      p_match_id: view.match_id,
      p_response: response,
    })
    setBusy(false)
    if (respError) {
      setError(respError.message)
      return
    }
    // Kick mutual-accept emails without waiting for the hourly cron
    void fetch('/api/notify-mutual', { method: 'POST' }).catch(() => {})
    await load()
  }

  async function endMatch() {
    if (!view || view.state !== 'matched') return
    const matchId = view.match_id
    setBusy(true)
    setError(null)
    try {
      const { error: endError } = await supabase.rpc('end_match', {
        p_match_id: matchId,
        p_never_again: neverAgain,
      })
      if (endError) {
        setError(endError.message)
        return
      }
      // Optimistic closed state so the dock doesn't flash the old mutual UI if reload is slow
      setShowEndMatch(false)
      setView({
        state: neverAgain ? 'you_passed' : 'expired',
        match_id: matchId,
        my_response: 'pass',
        their_response: view.their_response,
        expires_at: view.expires_at,
      })
      setPhotoUrl(null)
      setPhotoUrls([])
      setThumbUrls([])
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove match')
    } finally {
      setBusy(false)
    }
  }

  const matchedFirstName =
    view?.state === 'matched'
      ? (view.partner.first_name?.trim() ||
          view.partner.display_name?.trim().split(/\s+/)[0] ||
          'them')
      : 'them'

  const messageHref =
    view?.state === 'matched'
      ? view.partner.preferred_contact === 'phone' && view.partner.phone_number
        ? smsHref(view.partner.phone_number)
        : view.partner.instagram_username
          ? `https://instagram.com/${view.partner.instagram_username}`
          : null
      : null

  const messageLabel =
    view?.state === 'matched'
      ? view.partner.preferred_contact === 'phone' && view.partner.phone_number
        ? `Message ${matchedFirstName}`
        : view.partner.instagram_username
          ? `Message ${matchedFirstName}`
          : null
      : null

  if (loading) return <LoadingScreen label="Finding your pace…" />
  if (!user) return <Navigate to="/login" replace />
  if (!profile?.profile_complete) return <Navigate to="/onboarding" replace />
  if (bootstrapping) return <LoadingScreen label="Finding your pace…" />
  if (profile.status === 'banned' || profile.status === 'suspended') {
    return (
      <Shell wide>
        <Card>
          <h1 className="display text-2xl font-semibold">Account restricted</h1>
          <p className="mt-2 text-[var(--ink-soft)]">
            This account can&apos;t use matching right now. Contact support if you think this is a mistake.
          </p>
        </Card>
      </Shell>
    )
  }

  const previewPartner =
    view && (view.state === 'preview' || view.state === 'waiting_them') ? view.partner : null
  const matchedPartner = view?.state === 'matched' ? view.partner : null
  const closedCopy =
    view?.state === 'you_passed'
      ? {
          kicker: 'Match ended',
          title: 'This match is closed',
          body: 'You removed this pairing. Your next match drops at the usual time.',
        }
      : view?.state === 'they_passed'
        ? {
            kicker: 'They passed',
            title: 'They decided to move on',
            body: 'This one didn’t go both ways. Your next pairing is already on the clock.',
          }
        : view?.state === 'expired'
          ? {
              kicker: 'Timed out',
              title: 'This match expired',
              body: 'You both had 24 hours. A new pairing will be made at the next drop.',
            }
          : null

  return (
    <Shell wide className="max-w-6xl py-6 lg:py-8">
      <TopBar />
      <ErrorBanner message={error} />

      {!view || view.state === 'none' ? (
        <div className="match-stage animate-rise relative mt-6">
          <Card className="relative z-10 mx-auto max-w-xl text-center">
            <div className="mx-auto mb-5 h-16 w-16 rounded-full bg-gradient-to-br from-[var(--pink)] to-[var(--orange)] opacity-90 animate-pulse-soft" />
            <h1 className="display text-2xl font-semibold lg:text-3xl">Waiting for your match</h1>
            <p className="mx-auto mt-3 max-w-md text-lg text-[var(--ink)]">{waitMessage}</p>
            <p className="mx-auto mt-3 max-w-sm text-sm text-[var(--ink-soft)]">
              New matches drop once a day at 5:17 PM Central. There&apos;s no reroll — hang tight until then.
            </p>
          </Card>
        </div>
      ) : null}

      {closedCopy ? (
        <div className="match-stage animate-rise relative mt-6">
          <Card className="relative z-10 mx-auto max-w-xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--orange)]">
              {closedCopy.kicker}
            </p>
            <h1 className="display mt-2 text-2xl font-semibold lg:text-3xl">{closedCopy.title}</h1>
            <p className="mx-auto mt-3 max-w-md text-[var(--ink-soft)]">{closedCopy.body}</p>
            <p className="mx-auto mt-5 max-w-md text-lg text-[var(--ink)]">{waitMessage}</p>
          </Card>
        </div>
      ) : null}

      {previewPartner && view ? (
        <div className="match-stage animate-rise relative mt-4">
          <div className="relative z-10 grid items-stretch gap-6 lg:grid-cols-[minmax(280px,0.95fr)_minmax(0,1.05fr)] lg:gap-10">
            <div className="animate-rise relative">
              <div className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-[var(--pink)]/30 via-[var(--orange)]/20 to-transparent blur-2xl animate-glow" />
              <div className="media-shadow overflow-hidden rounded-[1.75rem]">
                <div className="overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#ff8fab] via-[#ff7a45] to-[#ffb07a] p-[1px]">
                  <PersonPhotoFrame
                    src={photoUrl}
                    alt="Blurred match preview"
                    privacyBlur
                    className="rounded-[1.68rem]"
                  >
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2a1520]/75 via-transparent to-[#2a1520]/15" />
                    <div className="absolute bottom-0 left-0 right-0 p-5 text-white">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/70">
                        Today&apos;s potential
                      </p>
                      <p className="display mt-1 text-3xl font-semibold">
                        {previewPartner.age}
                        <span className="text-xl font-medium text-white/75"> · mystery for now</span>
                      </p>
                    </div>
                  </PersonPhotoFrame>
                </div>
              </div>
            </div>

            <div className="animate-rise-delay-1 flex flex-col justify-center">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--orange)]">
                {view.state === 'waiting_them' ? 'Your yes is in' : 'Someone new'}
              </p>
              <h1 className="display mt-2 text-[clamp(2rem,4vw,3.25rem)] font-semibold leading-[1.05]">
                {view.state === 'waiting_them' ? 'Waiting on them' : 'Could this be your person?'}
              </h1>
              <p className="mt-2 text-[var(--ink-soft)]">
                {view.state === 'waiting_them'
                  ? 'If they say yes too, you’ll unlock each other here. You both have 24 hours.'
                  : 'Take a look. Name and clear photos unlock only if you both say Interested. You both have 24 hours.'}
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                <Chip tone="blush">{previewPartner.age}</Chip>
                <Chip tone="peach">{intentLabel(previewPartner.relationship_intent)}</Chip>
                <Chip tone="cream">{approxLocation(previewPartner.city, previewPartner.is_utd)}</Chip>
                {previewPartner.major_job ? <Chip>{previewPartner.major_job}</Chip> : null}
                {classYearLabel(previewPartner.class_year) ? (
                  <Chip tone="cream">{classYearLabel(previewPartner.class_year)}</Chip>
                ) : null}
                {previewPartner.school_company ? (
                  <Chip tone="peach">{previewPartner.school_company}</Chip>
                ) : null}
              </div>

              {previewPartner.bio ? (
                <blockquote className="mt-6 border-l-2 border-[var(--pink)]/40 pl-4">
                  <p className="display text-xl leading-snug text-[var(--ink)]">&ldquo;{previewPartner.bio}&rdquo;</p>
                </blockquote>
              ) : null}

              {previewPartner.shared_interests?.length ? (
                <div className="mt-6">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                    You both like
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {previewPartner.shared_interests.map((i) => (
                      <Chip key={i} tone="peach">
                        {i}
                      </Chip>
                    ))}
                  </div>
                </div>
              ) : previewPartner.interests?.length ? (
                <div className="mt-6">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Into
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {previewPartner.interests.slice(0, 7).map((i) => (
                      <Chip key={i}>{i}</Chip>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="mt-8 space-y-3">
                {view.state === 'preview' ? (
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button
                      variant="pass"
                      className="min-h-14 flex-1 text-base"
                      disabled={busy}
                      onClick={() => void respond('pass')}
                    >
                      Pass
                    </Button>
                    <Button
                      className="min-h-14 flex-1 text-base"
                      disabled={busy}
                      onClick={() => void respond('interested')}
                    >
                      Interested
                    </Button>
                  </div>
                ) : null}

                {view.state === 'waiting_them' ? (
                  <div className="rounded-2xl bg-white/80 px-5 py-4 text-[var(--ink-soft)] ring-1 ring-black/[0.04] backdrop-blur">
                    You said interested. We&apos;ll unlock the full reveal if they feel the same.
                  </div>
                ) : null}

                <p className="text-xs text-[var(--muted)]">
                  Name, clear photos, and contact stay hidden until it&apos;s mutual.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {matchedPartner && view?.state === 'matched' ? (
        <>
          <div className="match-stage relative mt-2 lg:mt-4 lg:h-[calc(100dvh-9.5rem)]">
            <div className="relative z-10 grid h-full gap-6 lg:grid-cols-2 lg:gap-8 lg:overflow-hidden">
              {/* Left — photo */}
              <div className="flex min-h-0 flex-col gap-4 lg:overflow-y-auto lg:pr-1">
                <div className="relative shrink-0">
                  <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-br from-[var(--pink)]/30 via-[var(--orange)]/20 to-transparent blur-2xl" />
                  <button
                    type="button"
                    onClick={() => {
                      if (photoUrls.length) setGalleryOpen(true)
                    }}
                    className="group media-shadow block w-full cursor-zoom-in overflow-hidden rounded-[1.75rem] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pink)]"
                    aria-label="View all photos"
                  >
                    <div className="overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#ff8fab] via-[#ff7a45] to-[#ffb07a] p-[1px]">
                      <PersonPhotoFrame
                        src={photoUrls[activePhoto] ?? null}
                        alt=""
                        className="rounded-[1.68rem] transition duration-500 group-hover:scale-[1.01]"
                      >
                        {photoUrls.length > 1 ? (
                          <span className="absolute bottom-3 right-3 z-20 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                            {activePhoto + 1}/{photoUrls.length} · View all
                          </span>
                        ) : photoUrls.length === 1 ? (
                          <span className="absolute bottom-3 right-3 z-20 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                            Expand
                          </span>
                        ) : null}
                      </PersonPhotoFrame>
                    </div>
                  </button>
                  {photoUrls.length > 1 ? (
                    <div className="mt-3 grid grid-cols-4 gap-2">
                      {(thumbUrls.length ? thumbUrls : photoUrls).map((url, idx) => (
                        <button
                          key={`${url}-${idx}`}
                          type="button"
                          onClick={() => {
                            setActivePhoto(idx)
                            setGalleryOpen(true)
                          }}
                          className={`media-shadow-sm overflow-hidden rounded-xl ring-2 transition ${
                            idx === activePhoto
                              ? 'ring-[var(--pink)]'
                              : 'ring-transparent opacity-80 hover:opacity-100'
                          }`}
                        >
                          <img src={url} alt="" className="aspect-square w-full object-cover" decoding="async" />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="mt-auto hidden gap-5 pb-2 text-sm lg:flex lg:justify-start">
                  <Link
                    to={`/report/${matchedPartner.id}?match=${view.match_id}`}
                    className="font-medium text-[var(--ink-soft)] underline-offset-2 hover:underline"
                  >
                    Report
                  </Link>
                  <button
                    type="button"
                    className="font-medium text-[var(--ink-soft)] underline-offset-2 hover:underline"
                    onClick={async () => {
                      await supabase.rpc('block_user', { p_blocked_id: matchedPartner.id })
                      await load()
                    }}
                  >
                    Block
                  </button>
                </div>
              </div>

              {/* Right — identity + lifestyle */}
              <div className="flex min-h-0 min-w-0 flex-col lg:overflow-y-auto lg:pr-1 lg:pb-4">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--pink)]">
                  It&apos;s mutual
                </p>
                <h1 className="display mt-2 text-[clamp(2rem,3.8vw,3.1rem)] font-semibold leading-[1.05]">
                  {fullName(matchedPartner.first_name, matchedPartner.last_name, matchedPartner.display_name)}
                  <span className="text-[var(--ink-soft)]">, {matchedPartner.age}</span>
                </h1>
                <p className="mt-2 text-[var(--ink-soft)]">
                  You both said yes — reach out and take it offline.
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Chip tone="peach">{intentLabel(matchedPartner.relationship_intent)}</Chip>
                  {matchedPartner.major_job ? <Chip>{matchedPartner.major_job}</Chip> : null}
                  {classYearLabel(matchedPartner.class_year) ? (
                    <Chip tone="cream">{classYearLabel(matchedPartner.class_year)}</Chip>
                  ) : null}
                  {matchedPartner.school_company ? (
                    <Chip tone="peach">{matchedPartner.school_company}</Chip>
                  ) : null}
                  <Chip tone="cream">{approxLocation(matchedPartner.city, matchedPartner.is_utd)}</Chip>
                </div>

                {matchedPartner.interests?.length ? (
                  <div className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                      Interests
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {matchedPartner.interests.map((i) => (
                        <Chip key={i}>{i}</Chip>
                      ))}
                    </div>
                  </div>
                ) : null}

                {matchedPartner.bio ? (
                  <blockquote className="mt-5 border-l-2 border-[var(--pink)]/40 pl-4">
                    <p className="display text-lg leading-snug lg:text-xl">&ldquo;{matchedPartner.bio}&rdquo;</p>
                  </blockquote>
                ) : null}

                {matchedPartner.dating_prefs ? (
                  <div className="mt-5 media-shadow-sm rounded-2xl">
                    <div className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/[0.04]">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                        Lifestyle &amp; vibe
                      </p>
                      <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                        {DATING_PREF_QUESTIONS.map((q) => {
                          const prefs = normalizeDatingPrefs(matchedPartner.dating_prefs)
                          const answer = prefs[q.key]
                          if (!answer) return null
                          return (
                            <p key={q.key} className="text-sm text-[var(--ink-soft)]">
                              <span className="font-medium text-[var(--ink)]">{q.theyLabel}</span>
                              <br />
                              {answer}
                            </p>
                          )
                        })}
                        {normalizeDatingPrefs(matchedPartner.dating_prefs).love_language.length ? (
                          <p className="text-sm text-[var(--ink-soft)] sm:col-span-2">
                            <span className="font-medium text-[var(--ink)]">Love languages</span>
                            <br />
                            {normalizeDatingPrefs(matchedPartner.dating_prefs).love_language.join(' · ')}
                          </p>
                        ) : null}
                      </div>
                      <div className="overflow-hidden rounded-xl ring-1 ring-black/[0.05]">
                        {PARTNER_IMPORTANCE_FEATURES.map((feat, idx) => {
                          const level = normalizeDatingPrefs(matchedPartner.dating_prefs).partner_importance[
                            feat.key
                          ]
                          if (!level) return null
                          const label =
                            IMPORTANCE_OPTIONS.find((o) => o.value === level)?.label ?? level
                          return (
                            <div
                              key={feat.key}
                              className={`flex items-center justify-between px-3 py-1.5 text-sm ${
                                idx % 2 === 0 ? 'bg-[#fffbfa]' : 'bg-white'
                              }`}
                            >
                              <span className="font-medium text-[var(--ink)]">{feat.label}</span>
                              <span className="text-[var(--ink-soft)]">{label}</span>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="mt-6 flex justify-center gap-5 pb-28 text-sm lg:hidden">
                  <Link
                    to={`/report/${matchedPartner.id}?match=${view.match_id}`}
                    className="font-medium text-[var(--ink-soft)] underline-offset-2 hover:underline"
                  >
                    Report
                  </Link>
                  <button
                    type="button"
                    className="font-medium text-[var(--ink-soft)] underline-offset-2 hover:underline"
                    onClick={async () => {
                      await supabase.rpc('block_user', { p_blocked_id: matchedPartner.id })
                      await load()
                    }}
                  >
                    Block
                  </button>
                </div>
              </div>
            </div>
          </div>

          {createPortal(
            <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              <div className="pointer-events-none mx-auto w-full max-w-6xl px-4 sm:px-6">
                <div className="pointer-events-none grid gap-6 lg:grid-cols-2 lg:gap-8">
                  <div className="hidden lg:block" aria-hidden />
                  <div className="pointer-events-auto media-shadow-sm w-full rounded-[1.75rem] bg-white/95 p-3 ring-1 ring-black/[0.05] backdrop-blur-sm">
                    {showEndMatch ? (
                      <div className="space-y-3 px-1 py-1">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-[var(--ink)]">Remove this match?</p>
                            <p className="mt-0.5 text-sm text-[var(--ink-soft)]">
                              This ends the mutual unlock for both of you.
                            </p>
                          </div>
                          <button
                            type="button"
                            className="text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)]"
                            disabled={busy}
                            onClick={() => {
                              setShowEndMatch(false)
                              setError(null)
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                        {error ? (
                          <p className="rounded-xl bg-[#ffe8e8] px-3 py-2 text-sm text-[#b42318]" role="alert">
                            {error}
                          </p>
                        ) : null}
                        <label className="flex items-start gap-3 rounded-xl bg-[var(--blush)]/60 px-3 py-2.5 text-sm text-[var(--ink)]">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={neverAgain}
                            disabled={busy}
                            onChange={(e) => setNeverAgain(e.target.checked)}
                          />
                          <span>
                            Don&apos;t show {matchedFirstName} again
                            <span className="mt-0.5 block text-xs text-[var(--ink-soft)]">
                              You won&apos;t be paired with each other in the future.
                            </span>
                          </span>
                        </label>
                        <Button
                          variant="danger"
                          className="min-h-12 w-full"
                          disabled={busy}
                          onClick={() => void endMatch()}
                        >
                          {busy ? 'Removing…' : 'Confirm remove'}
                        </Button>
                      </div>
                    ) : (
                      <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
                        {messageHref && messageLabel ? (
                          <a
                            href={messageHref}
                            target={messageHref.startsWith('http') ? '_blank' : undefined}
                            rel={messageHref.startsWith('http') ? 'noreferrer' : undefined}
                            className="inline-flex min-h-12 w-full flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[var(--pink)] to-[var(--orange)] px-5 text-[15px] font-semibold text-white shadow-[0_8px_22px_rgba(255,92,138,0.22)]"
                          >
                            {messageLabel}
                            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-sm">
                              ↗
                            </span>
                          </a>
                        ) : (
                          <div className="flex min-h-12 flex-1 items-center justify-center rounded-full bg-[var(--blush)] px-4 text-sm font-medium text-[var(--ink-soft)]">
                            No contact method on file
                          </div>
                        )}
                        <Button
                          variant="secondary"
                          className="min-h-12 w-full shrink-0 sm:w-auto sm:min-w-[9.5rem]"
                          disabled={busy}
                          onClick={() => {
                            setNeverAgain(true)
                            setShowEndMatch(true)
                          }}
                        >
                          Remove match
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )}

          {galleryOpen && photoUrls.length > 0 ? (
            <PhotoGalleryLightbox
              photos={photoUrls}
              startIndex={activePhoto}
              onClose={() => setGalleryOpen(false)}
            />
          ) : null}
        </>
      ) : null}
    </Shell>
  )
}
