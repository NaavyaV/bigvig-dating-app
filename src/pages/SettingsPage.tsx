import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  AffixedInput,
  AgePrefInput,
  Button,
  Card,
  Chip,
  ErrorBanner,
  Field,
  ImportanceSlider,
  Input,
  SegmentedPicker,
  Select,
  Shell,
  TextArea,
} from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import {
  CLASS_YEAR_OPTIONS,
  CONTACT_METHOD_OPTIONS,
  DATING_PREF_QUESTIONS,
  GENDER_OPTIONS,
  IMPORTANCE_OPTIONS,
  INTENT_OPTIONS,
  INTERESTED_IN_OPTIONS,
  LOVE_LANGUAGE_OPTIONS,
  PARTNER_IMPORTANCE_FEATURES,
  PREFERRED_RACE_OPTIONS,
  RACE_OPTIONS,
  emptyDatingPrefs,
  gendersToInterestedIn,
  interestedInToGenders,
  normalizeDatingPrefs,
  type ClassYear,
  type ContactMethod,
  type DatingPrefs,
  type Gender,
  type ImportanceLevel,
  type InterestedIn,
  type PartnerFeatureKey,
  type PreferredRace,
  type Race,
  type RelationshipIntent,
} from '../lib/database.types'
import { normalizeAgePref } from '../lib/age'
import { formatUsPhone, isValidUsPhone } from '../lib/phone'
import {
  PHOTO_INPUT_ACCEPT,
  persistPhotoDrafts,
  preparePhotoDraft,
  type PhotoDraft,
} from '../lib/persistPhotos'
import { PHOTO_DEFAULT_BUCKET, removeUserPhotoObjects, signedPhotoUrl } from '../lib/photos'
import { supabase } from '../lib/supabase'

function Section({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: React.ReactNode
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold tracking-tight text-[var(--ink)]">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-[var(--muted)]">{subtitle}</p> : null}
      </div>
      {children}
    </section>
  )
}

export function SettingsPage() {
  const { user, profile, loading, refreshProfile, signOut } = useAuth()
  const navigate = useNavigate()
  const photoInputId = useId()
  const photoInputRef = useRef<HTMLInputElement>(null)

  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [bio, setBio] = useState('')
  const [preferredContact, setPreferredContact] = useState<ContactMethod | ''>('')
  const [instagram, setInstagram] = useState('')
  const [phone, setPhone] = useState('')
  const [gender, setGender] = useState<Gender | ''>('')
  const [interestedIn, setInterestedIn] = useState<InterestedIn | ''>('')
  const [intent, setIntent] = useState<RelationshipIntent | ''>('')
  const [ageMin, setAgeMin] = useState(18)
  const [ageMax, setAgeMax] = useState(35)
  const [inPool, setInPool] = useState(true)
  const [city, setCity] = useState('')
  const [major, setMajor] = useState('')
  const [school, setSchool] = useState('')
  const [isUtd, setIsUtd] = useState<boolean | null>(null)
  const [utdOnly, setUtdOnly] = useState(false)
  const [classYear, setClassYear] = useState<ClassYear | ''>('')
  const [datingPrefs, setDatingPrefs] = useState<DatingPrefs>(emptyDatingPrefs)
  const [race, setRace] = useState<Race | ''>('')
  const [preferredRace, setPreferredRace] = useState<PreferredRace | ''>('')
  const [raceImportance, setRaceImportance] = useState<ImportanceLevel | ''>('')
  const [photos, setPhotos] = useState<PhotoDraft[]>([])
  const [photosLoaded, setPhotosLoaded] = useState(false)
  const hydratedFor = useRef<string | null>(null)

  useEffect(() => {
    if (!profile) return
    if (hydratedFor.current === profile.id) return
    hydratedFor.current = profile.id
    setFirstName(profile.first_name ?? '')
    setLastName(profile.last_name ?? '')
    setBio(profile.bio ?? '')
    setPreferredContact(profile.preferred_contact ?? '')
    setInstagram(profile.instagram_username ?? '')
    setPhone(profile.phone_number ? formatUsPhone(profile.phone_number) : '')
    setGender(profile.gender ?? '')
    setInterestedIn(gendersToInterestedIn(profile.genders_interested))
    setIntent(
      profile.relationship_intent === 'casual' ||
        profile.relationship_intent === 'serious' ||
        profile.relationship_intent === 'open_to_both'
        ? profile.relationship_intent
        : profile.relationship_intent
          ? 'open_to_both'
          : '',
    )
    setAgeMin(normalizeAgePref(profile.age_pref_min, 18))
    setAgeMax(normalizeAgePref(profile.age_pref_max, 35))
    setInPool(profile.in_pool)
    setCity(profile.city ?? '')
    setMajor(profile.major_job ?? '')
    setSchool(profile.is_utd ? '' : (profile.school_company ?? ''))
    setIsUtd(profile.is_utd)
    setUtdOnly(Boolean(profile.is_utd && profile.utd_only))
    setClassYear(profile.class_year ?? '')
    setDatingPrefs(normalizeDatingPrefs(profile.dating_prefs))
    setRace(profile.race ?? '')
    setPreferredRace(profile.preferred_race ?? '')
    setRaceImportance(profile.race_importance ?? '')
  }, [profile])

  useEffect(() => {
    if (!user || photosLoaded) return
    let cancelled = false
    ;(async () => {
      const { data } = await supabase
        .from('photos')
        .select('*')
        .eq('user_id', user.id)
        .order('sort_order')
      if (cancelled) return
      if (!data?.length) {
        setPhotosLoaded(true)
        return
      }
      const drafts: PhotoDraft[] = []
      for (const row of data) {
        const bucket = row.media_bucket || PHOTO_DEFAULT_BUCKET
        const url = await signedPhotoUrl(row.storage_path, undefined, bucket)
        if (url) {
          drafts.push({
            id: row.id,
            previewUrl: url,
            existingClearPath: row.storage_path,
            existingBlurredPath: row.blurred_path,
            existingBucket: bucket,
          })
        }
      }
      if (!cancelled) {
        setPhotos(drafts)
        setPhotosLoaded(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [user, photosLoaded])

  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  function toggleLoveLanguage(label: string) {
    setDatingPrefs((prev) => {
      const current = prev.love_language
      const next = current.includes(label)
        ? current.filter((x) => x !== label)
        : [...current, label]
      return { ...prev, love_language: next }
    })
  }

  function setImportance(key: PartnerFeatureKey, value: ImportanceLevel) {
    setDatingPrefs((prev) => ({
      ...prev,
      partner_importance: { ...prev.partner_importance, [key]: value },
    }))
  }

  async function addPhotoFiles(list: FileList | null) {
    if (!list?.length) return
    const incoming = Array.from(list)
    const room = 4 - photos.length
    if (room <= 0) {
      if (photoInputRef.current) photoInputRef.current.value = ''
      return
    }
    setError(null)
    const prepared: PhotoDraft[] = []
    for (const file of incoming.slice(0, room)) {
      try {
        prepared.push(await preparePhotoDraft(file))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not use that photo')
      }
    }
    if (prepared.length) setPhotos((prev) => [...prev, ...prepared].slice(0, 4))
    if (photoInputRef.current) photoInputRef.current.value = ''
  }

  function removePhoto(id: string) {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id)
      if (target?.file) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((p) => p.id !== id)
    })
  }

  async function persistPhotos() {
    if (!user) return
    await persistPhotoDrafts(user.id, photos)
  }

  async function onSave(e: FormEvent) {
    e.preventDefault()
    if (!user) return
    if (!firstName.trim() || !lastName.trim()) {
      setError('First and last name are required.')
      return
    }
    if (isUtd === null) {
      setError('UTD affiliation is required.')
      return
    }
    if (!interestedIn || !intent) {
      setError('Interested in and relationship intent are required.')
      return
    }
    if (!preferredContact) {
      setError('Preferred mode of contact is required.')
      return
    }
    if (preferredContact === 'instagram' && !instagram.trim()) {
      setError('Instagram username is required.')
      return
    }
    if (preferredContact === 'phone' && !isValidUsPhone(phone)) {
      setError('Enter a 10-digit U.S. phone number.')
      return
    }
    if (!classYear || !major.trim()) {
      setError('Year and major are required.')
      return
    }
    if (!isUtd && !school.trim()) {
      setError('School is required if you’re not affiliated with UTD.')
      return
    }
    if (!race) {
      setError('Select your race / ethnicity.')
      return
    }
    if (!preferredRace) {
      setError('Select a race preference for partners (or No preference).')
      return
    }
    if (preferredRace !== 'no_preference' && !raceImportance) {
      setError('How important is your race preference?')
      return
    }
    if (photos.length < 1) {
      setError('Add at least one photo.')
      return
    }

    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      const { error: upError } = await supabase
        .from('profiles')
        .update({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          display_name: `${firstName.trim()} ${lastName.trim()}`,
          bio: bio.trim(),
          preferred_contact: preferredContact,
          instagram_username:
            preferredContact === 'instagram' ? instagram.trim().replace(/^@/, '') : null,
          phone_number: preferredContact === 'phone' ? phone.trim() : null,
          gender: gender || null,
          genders_interested: interestedInToGenders(interestedIn),
          relationship_intent: intent || null,
          age_pref_min: normalizeAgePref(ageMin, 18),
          age_pref_max: normalizeAgePref(ageMax, 35),
          in_pool: inPool && !!profile?.profile_complete,
          city: city.trim() || null,
          major_job: major.trim(),
          school_company: isUtd ? 'UT Dallas' : school.trim(),
          is_utd: isUtd,
          utd_only: isUtd === true && utdOnly,
          class_year: classYear,
          dating_prefs: datingPrefs,
          race,
          preferred_race: preferredRace,
          race_importance: preferredRace === 'no_preference' ? null : raceImportance,
        })
        .eq('id', user.id)
      if (upError) throw upError

      await persistPhotos()
      await refreshProfile()
      setPhotosLoaded(false)
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings')
    } finally {
      setBusy(false)
    }
  }

  async function onDelete() {
    if (!confirm('Delete your account permanently? This cannot be undone.')) return
    if (!user) return
    setBusy(true)
    try {
      await removeUserPhotoObjects(user.id)
      const { error: delError } = await supabase.rpc('delete_my_account')
      if (delError) throw delError
      await signOut()
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete account')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell wide fit={false} className="max-w-5xl py-6 pb-28 lg:py-8 lg:pb-8">
      <form onSubmit={onSave} className="min-w-0 space-y-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end lg:justify-between">
          <div>
            <Link to="/app" className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--pink-deep)]">
              ← Back to app
            </Link>
            <h1 className="display mt-1 text-2xl font-semibold lg:mt-2 lg:text-3xl">Settings</h1>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">Edit your profile, photos, and matching prefs.</p>
          </div>
          <Button type="submit" className="hidden min-w-36 lg:inline-flex" disabled={busy}>
            {busy ? 'Saving…' : 'Save changes'}
          </Button>
        </div>

        <ErrorBanner message={error} />
        {saved ? (
          <div className="rounded-xl bg-[var(--blush)] px-4 py-3 text-sm">Changes saved.</div>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="space-y-5">
            <Card compact>
              <Section title="Profile" subtitle="How you show up after a mutual match.">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <Field label="First name">
                    <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                  </Field>
                  <Field label="Last name">
                    <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
                  </Field>
                  <Field label="Gender">
                    <Select value={gender} onChange={(e) => setGender(e.target.value as Gender)}>
                      <option value="">Select</option>
                      {GENDER_OPTIONS.map((g) => (
                        <option key={g.value} value={g.value}>
                          {g.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <SegmentedPicker
                      label="Preferred mode of contact"
                      options={CONTACT_METHOD_OPTIONS}
                      value={preferredContact}
                      onChange={setPreferredContact}
                    />
                  </div>
                  {preferredContact === 'instagram' ? (
                    <Field label="Instagram" className="sm:col-span-2">
                      <AffixedInput
                        prefix="@"
                        value={instagram}
                        onChange={(e) => setInstagram(e.target.value.replace(/^@/, ''))}
                        placeholder="username"
                      />
                    </Field>
                  ) : null}
                  {preferredContact === 'phone' ? (
                    <Field label="Phone number" className="sm:col-span-2">
                      <Input
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        value={phone}
                        onChange={(e) => setPhone(formatUsPhone(e.target.value))}
                        placeholder="555 123 4567"
                      />
                    </Field>
                  ) : null}
                  <Field label="City" className="sm:col-span-2">
                    <Input value={city} onChange={(e) => setCity(e.target.value)} />
                  </Field>
                </div>
                <div className="mt-3">
                  <Field label="Bio">
                    <TextArea value={bio} maxLength={300} onChange={(e) => setBio(e.target.value)} />
                  </Field>
                </div>
              </Section>
            </Card>

            <Card compact>
              <Section title="Photos" subtitle="1–4 photos. JPG/PNG from camera roll work best.">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {photos.map((photo) => (
                    <div
                      key={photo.id}
                      className="relative aspect-[3/4] overflow-hidden rounded-xl bg-[var(--blush)]"
                    >
                      <img src={photo.previewUrl} alt="" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => removePhoto(photo.id)}
                        className="absolute right-2 top-2 rounded-full bg-black/55 px-2.5 py-1 text-xs font-semibold text-white hover:bg-black/75"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  {photos.length < 4 ? (
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--pink)]/40 bg-[#fff7f9] text-sm font-medium text-[var(--ink-soft)] transition hover:bg-[#ffeef3]"
                    >
                      <span className="text-2xl text-[var(--pink)]">+</span>
                      Add photo
                    </button>
                  ) : null}
                </div>
                <input
                  id={photoInputId}
                  ref={photoInputRef}
                  type="file"
                  accept={PHOTO_INPUT_ACCEPT}
                  multiple
                  className="sr-only"
                  onChange={(e) => void addPhotoFiles(e.target.files)}
                />
              </Section>
            </Card>

            <Card compact>
              <Section title="School" subtitle="Required for matching context.">
                <SegmentedPicker
                  label="UTD affiliation"
                  options={[
                    { value: 'yes', label: 'Yes' },
                    { value: 'no', label: 'No' },
                  ]}
                  value={isUtd === true ? 'yes' : isUtd === false ? 'no' : ''}
                  onChange={(v) => {
                    const next = v === 'yes'
                    setIsUtd(next)
                    if (!next) setUtdOnly(false)
                  }}
                />
                {isUtd === true ? (
                  <div className="mt-3">
                    <SegmentedPicker
                      label="Match pool"
                      options={[
                        { value: 'anyone', label: 'Anyone' },
                        { value: 'utd', label: 'UTD only' },
                      ]}
                      value={utdOnly ? 'utd' : 'anyone'}
                      onChange={(v) => setUtdOnly(v === 'utd')}
                    />
                    <p className="mt-1.5 text-xs text-[var(--muted)]">
                      UTD only means you will never be paired with someone outside UTD.
                    </p>
                  </div>
                ) : null}
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  <Field label="Year">
                    <Select value={classYear} onChange={(e) => setClassYear(e.target.value as ClassYear)}>
                      <option value="">Select</option>
                      {CLASS_YEAR_OPTIONS.map((y) => (
                        <option key={y.value} value={y.value}>
                          {y.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Major">
                    <Input value={major} onChange={(e) => setMajor(e.target.value)} />
                  </Field>
                  {isUtd === false ? (
                    <Field label="School" className="sm:col-span-2">
                      <Input value={school} onChange={(e) => setSchool(e.target.value)} />
                    </Field>
                  ) : null}
                </div>
              </Section>
            </Card>

            <Card compact>
              <Section
                title="Race & preference"
                subtitle="Soft boost unless you set Matters a lot. Prefer not to say stays in the pool and counts as unknown, not a mismatch."
              >
                <div className="space-y-3">
                  <Field label="Your race / ethnicity">
                    <Select value={race} onChange={(e) => setRace(e.target.value as Race)}>
                      <option value="">Select</option>
                      {RACE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Race preference in a partner">
                    <Select
                      value={preferredRace}
                      onChange={(e) => {
                        const next = e.target.value as PreferredRace
                        setPreferredRace(next)
                        if (next === 'no_preference') setRaceImportance('')
                      }}
                    >
                      <option value="">Select</option>
                      {PREFERRED_RACE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {preferredRace && preferredRace !== 'no_preference' ? (
                    <div>
                      <div className="mb-1 flex justify-between text-[13px]">
                        <span className="font-medium">How important is that?</span>
                        <span className="text-[var(--muted)]">
                          {IMPORTANCE_OPTIONS.find((o) => o.value === raceImportance)?.label ??
                            'Pick a level'}
                        </span>
                      </div>
                      <ImportanceSlider
                        fullWidth
                        value={raceImportance || undefined}
                        onChange={(v) => setRaceImportance(v as ImportanceLevel)}
                        options={IMPORTANCE_OPTIONS}
                      />
                    </div>
                  ) : null}
                </div>
              </Section>
            </Card>
          </div>

          <div className="space-y-5">
            <Card compact>
              <Section title="Matching" subtitle="Who you can be paired with.">
                <div className="space-y-3">
                  <SegmentedPicker
                    label="Interested in"
                    options={INTERESTED_IN_OPTIONS}
                    value={interestedIn}
                    onChange={setInterestedIn}
                  />
                  <SegmentedPicker
                    label="Relationship intent"
                    options={INTENT_OPTIONS}
                    value={intent}
                    onChange={setIntent}
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <Field label="Min age">
                      <AgePrefInput value={ageMin} onChange={setAgeMin} />
                    </Field>
                    <Field label="Max age">
                      <AgePrefInput value={ageMax} onChange={setAgeMax} />
                    </Field>
                  </div>
                  <label className="flex items-center gap-3 text-sm">
                    <input type="checkbox" checked={inPool} onChange={(e) => setInPool(e.target.checked)} />
                    Open to receiving matches
                  </label>
                </div>
              </Section>
            </Card>

            <Card compact>
              <Section title="Lifestyle" subtitle="Your answers — private until mutual.">
                <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                  {DATING_PREF_QUESTIONS.map((q) => (
                    <Field key={q.key} label={q.label}>
                      <Select
                        value={datingPrefs[q.key]}
                        onChange={(e) =>
                          setDatingPrefs((prev) => ({ ...prev, [q.key]: e.target.value }))
                        }
                      >
                        <option value="">Select</option>
                        {q.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ))}
                </div>
                <div className="mt-3">
                  <p className="mb-1.5 text-[13px] font-medium">Love languages (pick all that fit)</p>
                  <div className="flex flex-wrap gap-1.5">
                    {LOVE_LANGUAGE_OPTIONS.map((label) => (
                      <Chip
                        key={label}
                        active={datingPrefs.love_language.includes(label)}
                        onClick={() => toggleLoveLanguage(label)}
                      >
                        {label}
                      </Chip>
                    ))}
                  </div>
                </div>
              </Section>
            </Card>

            <Card compact>
              <Section title="Partner priorities" subtitle="Doesn't matter → Matters a lot.">
                <div className="mb-2 flex justify-between text-[11px] text-[var(--muted)]">
                  <span>Doesn&apos;t matter</span>
                  <span>Matters a lot</span>
                </div>
                <div className="overflow-hidden rounded-xl ring-1 ring-black/[0.05]">
                  {PARTNER_IMPORTANCE_FEATURES.map((feat, idx) => (
                    <div
                      key={feat.key}
                      className={`grid grid-cols-1 items-start gap-2 px-3 py-3 sm:grid-cols-[minmax(7.5rem,0.85fr)_minmax(0,1.15fr)] sm:items-center sm:gap-3 sm:py-2.5 ${
                        idx % 2 === 0 ? 'bg-[#fffbfa]' : 'bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-[13px] font-medium">{feat.label}</span>
                        {feat.hint ? (
                          <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">{feat.hint}</p>
                        ) : null}
                      </div>
                      <ImportanceSlider
                        fullWidth
                        value={datingPrefs.partner_importance[feat.key]}
                        options={IMPORTANCE_OPTIONS}
                        onChange={(v) => setImportance(feat.key, v as ImportanceLevel)}
                      />
                    </div>
                  ))}
                </div>
              </Section>
            </Card>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-black/[0.06] pt-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
          <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap">
            <Button
              type="button"
              variant="secondary"
              className="min-h-12 w-full lg:w-auto"
              onClick={() => void signOut().then(() => navigate('/'))}
            >
              Log out
            </Button>
            <Button
              type="button"
              variant="danger"
              className="min-h-12 w-full lg:w-auto"
              disabled={busy}
              onClick={() => void onDelete()}
            >
              Delete account
            </Button>
          </div>
          <Button type="submit" className="hidden min-w-36 lg:inline-flex" disabled={busy}>
            {busy ? 'Saving…' : 'Save changes'}
          </Button>
        </div>

        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
          <div className="pointer-events-auto mx-4">
            <Button type="submit" className="min-h-12 w-full" disabled={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </div>
      </form>
    </Shell>
  )
}
