import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AffixedInput,
  AgePrefInput,
  BrandMark,
  Button,
  Card,
  Chip,
  ErrorBanner,
  Field,
  ImportanceSlider,
  Input,
  LoadingScreen,
  SegmentedPicker,
  Select,
  Shell,
  TextArea,
} from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { ageFromDob, normalizeAgePref } from '../lib/age'
import { formatUsPhone, isValidUsPhone } from '../lib/phone'
import {
  CLASS_YEAR_OPTIONS,
  CONTACT_METHOD_OPTIONS,
  DATING_PREF_QUESTIONS,
  GENDER_OPTIONS,
  IMPORTANCE_OPTIONS,
  INTENT_OPTIONS,
  INTERESTED_IN_OPTIONS,
  INTEREST_SUGGESTIONS,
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
import {
  PHOTO_INPUT_ACCEPT,
  persistPhotoDrafts,
  preparePhotoDraft,
  type PhotoDraft,
} from '../lib/persistPhotos'
import { PHOTO_DEFAULT_BUCKET, signedPhotoUrl } from '../lib/photos'
import { supabase } from '../lib/supabase'

type Step = 1 | 2 | 3 | 4

export function OnboardingPage() {
  const { user, profile, loading, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [showConfirmedBanner, setShowConfirmedBanner] = useState(
    () => searchParams.get('confirmed') === '1',
  )
  const photoInputId = useId()
  const photoInputRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>(() => {
    const raw = Number(searchParams.get('step'))
    return raw >= 1 && raw <= 4 ? (raw as Step) : 1
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [gender, setGender] = useState<Gender | ''>('')
  const [gendersInterested, setGendersInterested] = useState<InterestedIn | ''>('')
  const [ageMin, setAgeMin] = useState(18)
  const [ageMax, setAgeMax] = useState(30)
  const [intent, setIntent] = useState<RelationshipIntent | ''>('')
  const [bio, setBio] = useState('')
  const [preferredContact, setPreferredContact] = useState<ContactMethod | ''>('')
  const [instagram, setInstagram] = useState('')
  const [phone, setPhone] = useState('')
  const [isUtd, setIsUtd] = useState<boolean | null>(null)
  const [utdOnly, setUtdOnly] = useState(false)
  const [classYear, setClassYear] = useState<ClassYear | ''>('')
  const [school, setSchool] = useState('')
  const [major, setMajor] = useState('')
  const [city, setCity] = useState('Richardson')
  const [interests, setInterests] = useState<string[]>([])
  const [customInterest, setCustomInterest] = useState('')
  const [photos, setPhotos] = useState<PhotoDraft[]>([])
  const [datingPrefs, setDatingPrefs] = useState<DatingPrefs>(emptyDatingPrefs)
  const [race, setRace] = useState<Race | ''>('')
  const [preferredRace, setPreferredRace] = useState<PreferredRace | ''>('')
  const [raceImportance, setRaceImportance] = useState<ImportanceLevel | ''>('')
  const [photosLoaded, setPhotosLoaded] = useState(false)
  const hydratedFor = useRef<string | null>(null)
  const firstNameRef = useRef<HTMLInputElement>(null)
  const lastNameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!profile) return
    if (hydratedFor.current === profile.id) return
    hydratedFor.current = profile.id
    setFirstName(profile.first_name ?? '')
    setLastName(profile.last_name ?? '')
    setGender(profile.gender ?? '')
    setGendersInterested(gendersToInterestedIn(profile.genders_interested))
    setAgeMin(normalizeAgePref(profile.age_pref_min, 18))
    setAgeMax(normalizeAgePref(profile.age_pref_max, 30))
    setIntent(
      profile.relationship_intent === 'casual' ||
        profile.relationship_intent === 'serious' ||
        profile.relationship_intent === 'open_to_both'
        ? profile.relationship_intent
        : profile.relationship_intent
          ? 'open_to_both'
          : '',
    )
    setBio(profile.bio ?? '')
    setPreferredContact(profile.preferred_contact ?? '')
    setInstagram(profile.instagram_username ?? '')
    setPhone(profile.phone_number ? formatUsPhone(profile.phone_number) : '')
    setIsUtd(profile.is_utd)
    setUtdOnly(Boolean(profile.is_utd && profile.utd_only))
    setClassYear(profile.class_year ?? '')
    setSchool(profile.is_utd ? '' : (profile.school_company ?? ''))
    setMajor(profile.major_job ?? '')
    setCity(profile.city ?? 'Richardson')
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
      if (cancelled || !data?.length) {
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

  if (!user && loading) return <LoadingScreen />
  if (!user) return <Navigate to="/signup" replace />
  if (profile?.profile_complete) return <Navigate to="/app" replace />

  const age = profile ? ageFromDob(profile.date_of_birth) : null

  function toggleInterest(label: string) {
    setInterests((prev) => {
      if (prev.includes(label)) return prev.filter((x) => x !== label)
      if (prev.length >= 7) return prev
      return [...prev, label]
    })
  }

  function addCustomInterest() {
    const label = customInterest.trim()
    if (!label) return
    toggleInterest(label)
    setCustomInterest('')
  }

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

  function openPhotoPicker() {
    photoInputRef.current?.click()
  }

  async function saveBasics() {
    if (!user) return
    setError(null)
    const first = (firstName || firstNameRef.current?.value || '').trim()
    const last = (lastName || lastNameRef.current?.value || '').trim()
    if (first && first !== firstName) setFirstName(first)
    if (last && last !== lastName) setLastName(last)
    if (!first) {
      setError('Enter your first name.')
      return
    }
    if (!last) {
      setError('Enter your last name.')
      return
    }
    if (!gender) {
      setError('Select your gender.')
      return
    }
    if (!gendersInterested) {
      setError('Select who you’re interested in.')
      return
    }
    if (!intent) {
      setError('Select your relationship intent.')
      return
    }
    if (isUtd === null) {
      setError('Tell us whether you’re affiliated with UTD.')
      return
    }
    if (!classYear) {
      setError('Select your year (freshman–senior).')
      return
    }
    if (!major.trim()) {
      setError('Major is required.')
      return
    }
    if (!isUtd && !school.trim()) {
      setError('School is required if you’re not affiliated with UTD.')
      return
    }
    const nextAgeMin = normalizeAgePref(ageMin, 18)
    const nextAgeMax = normalizeAgePref(ageMax, 30)
    if (nextAgeMin > nextAgeMax) {
      setError('Age preference range is invalid.')
      return
    }

    setBusy(true)
    const { error: upError } = await supabase
      .from('profiles')
      .update({
        first_name: first,
        last_name: last,
        display_name: `${first} ${last}`,
        gender,
        genders_interested: interestedInToGenders(gendersInterested),
        age_pref_min: nextAgeMin,
        age_pref_max: nextAgeMax,
        relationship_intent: intent,
        is_utd: isUtd,
        utd_only: isUtd === true && utdOnly,
        class_year: classYear,
        school_company: isUtd ? 'UT Dallas' : school.trim(),
        major_job: major.trim(),
        city: city.trim() || null,
      })
      .eq('id', user.id)
    setBusy(false)
    if (upError) {
      setError(upError.message)
      return
    }
    setStep(2)
  }

  async function saveAbout() {
    if (!user) return
    setError(null)
    if (bio.trim().length < 10) {
      setError('Bio needs at least 10 characters.')
      return
    }
    if (!preferredContact) {
      setError('Choose a preferred mode of contact.')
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
    if (interests.length < 3 || interests.length > 7) {
      setError('Pick 3–7 interests.')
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
    setBusy(true)
    const { error: upError } = await supabase
      .from('profiles')
      .update({
        bio: bio.trim(),
        preferred_contact: preferredContact,
        instagram_username:
          preferredContact === 'instagram' ? instagram.trim().replace(/^@/, '') : null,
        phone_number: preferredContact === 'phone' ? phone.trim() : null,
        race,
        preferred_race: preferredRace,
        race_importance: preferredRace === 'no_preference' ? null : raceImportance,
      })
      .eq('id', user.id)
    if (upError) {
      setBusy(false)
      setError(upError.message)
      return
    }
    await supabase.from('interests').delete().eq('user_id', user.id)
    const { error: intError } = await supabase.from('interests').insert(
      interests.map((label) => ({ user_id: user.id, label })),
    )
    setBusy(false)
    if (intError) {
      setError(intError.message)
      return
    }
    setStep(3)
  }

  async function saveDatingPrefs() {
    if (!user) return
    setError(null)
    const missing = DATING_PREF_QUESTIONS.find((q) => !datingPrefs[q.key])
    if (missing) {
      setError(`Answer: ${missing.label}`)
      return
    }
    if (datingPrefs.love_language.length < 1) {
      setError('Select at least one love language.')
      return
    }
    const missingImportance = PARTNER_IMPORTANCE_FEATURES.find(
      (f) => !datingPrefs.partner_importance[f.key],
    )
    if (missingImportance) {
      setError(`Rate importance: ${missingImportance.label}`)
      return
    }
    setBusy(true)
    const { error: upError } = await supabase
      .from('profiles')
      .update({ dating_prefs: datingPrefs })
      .eq('id', user.id)
    setBusy(false)
    if (upError) {
      setError(upError.message)
      return
    }
    setStep(4)
  }

  async function savePhotos(e: FormEvent) {
    e.preventDefault()
    if (!user) return
    setError(null)
    if (photos.length < 1 || photos.length > 4) {
      setError('Add 1–4 photos.')
      return
    }
    setBusy(true)
    try {
      await persistPhotoDrafts(user.id, photos)

      const { error: completeError } = await supabase.rpc('mark_profile_complete')
      if (completeError) {
        throw new Error(
          completeError.message === 'Profile is incomplete'
            ? 'Photos saved. Go back and finish any skipped profile questions, then try again.'
            : completeError.message,
        )
      }

      await refreshProfile()
      navigate('/app')
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
          ? (err as { message: string }).message
          : 'Could not save photos'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const stepTitle =
    step === 1
      ? 'Who you are'
      : step === 2
        ? "What you're about"
        : step === 3
          ? 'Dating preferences'
          : 'Your photos'

  return (
    <Shell wide fit>
      {showConfirmedBanner ? (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl bg-[var(--blush)] px-4 py-3 ring-1 ring-[var(--pink)]/20">
          <p className="text-sm leading-snug text-[var(--ink)]">
            <span className="font-semibold">Email confirmed.</span> You can close the other tab and finish
            onboarding here.
          </p>
          <button
            type="button"
            className="shrink-0 text-sm font-semibold text-[var(--pink-deep)] underline-offset-2 hover:underline"
            onClick={() => {
              setShowConfirmedBanner(false)
              searchParams.delete('confirmed')
              setSearchParams(searchParams, { replace: true })
            }}
          >
            Dismiss
          </button>
        </div>
      ) : null}
      <div className="mb-3 flex min-w-0 flex-wrap items-end justify-between gap-3 animate-rise">
        <div className="min-w-0">
          <BrandMark size="sm" />
          <div className="mt-2 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
            <h1 className="display text-[1.65rem] font-semibold tracking-tight lg:text-2xl">{stepTitle}</h1>
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--orange)]">
              Step {step} of 4
            </span>
          </div>
          <div className="mt-3 flex gap-1.5 sm:hidden" aria-hidden>
            {([1, 2, 3, 4] as const).map((n) => (
              <span
                key={n}
                className={`h-1.5 flex-1 rounded-full ${
                  n <= step
                    ? 'bg-gradient-to-r from-[var(--pink)] to-[var(--orange)]'
                    : 'bg-black/10'
                }`}
              />
            ))}
          </div>
          {age != null ? (
            <p className="mt-0.5 text-sm text-[var(--ink-soft)]">Age {age} · from your date of birth</p>
          ) : null}
        </div>
      </div>

      <Card className="animate-rise-delay-1" compact>
        <ErrorBanner message={error} />

        {step === 1 && (
          <div className="mt-1 space-y-4">
            <div className="grid min-w-0 gap-5 lg:grid-cols-2 lg:gap-8">
              <div className="min-w-0 space-y-3">
                <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <Field label="First name">
                    <Input
                      ref={firstNameRef}
                      name="given-name"
                      autoComplete="given-name"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      onInput={(e) => setFirstName(e.currentTarget.value)}
                      maxLength={40}
                    />
                  </Field>
                  <Field label="Last name">
                    <Input
                      ref={lastNameRef}
                      name="family-name"
                      autoComplete="family-name"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      onInput={(e) => setLastName(e.currentTarget.value)}
                      maxLength={40}
                    />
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

                <SegmentedPicker
                  label="Interested in"
                  options={INTERESTED_IN_OPTIONS}
                  value={gendersInterested}
                  onChange={setGendersInterested}
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <Field label="Min age">
                    <AgePrefInput value={ageMin} onChange={setAgeMin} />
                  </Field>
                  <Field label="Max age">
                    <AgePrefInput value={ageMax} onChange={setAgeMax} />
                  </Field>
                </div>

                <SegmentedPicker
                  label="Relationship intent"
                  options={INTENT_OPTIONS}
                  value={intent}
                  onChange={setIntent}
                />
              </div>

              <div className="min-w-0 space-y-3">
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
                  <div>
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

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                    <Input
                      value={major}
                      onChange={(e) => setMajor(e.target.value)}
                      placeholder="e.g. Computer Science"
                    />
                  </Field>
                  {isUtd === false ? (
                    <Field label="School" className="sm:col-span-2">
                      <Input value={school} onChange={(e) => setSchool(e.target.value)} placeholder="Your school" />
                    </Field>
                  ) : null}
                  <Field label="City (optional)" className={isUtd === false ? '' : 'sm:col-span-2'}>
                    <Input value={city} onChange={(e) => setCity(e.target.value)} />
                  </Field>
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-black/[0.05] pt-3">
              <Button className="min-h-12 w-full min-w-40 sm:w-auto" disabled={busy} onClick={() => void saveBasics()}>
                Continue
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-1 space-y-4">
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-8">
              <div className="space-y-3">
                <Field label="Short bio" hint="10–300 characters">
                  <TextArea value={bio} maxLength={300} onChange={(e) => setBio(e.target.value)} />
                </Field>
                <div className="rounded-2xl bg-[var(--blush)]/50 p-3 ring-1 ring-black/[0.04]">
                  <p className="text-[13px] font-semibold text-[var(--ink)]">Race &amp; preference</p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    Gender, age, and blocks come first. Race is a soft boost unless you set it to
                    Matters a lot — then we only pair you with that race. Prefer not to say keeps you
                    in the pool and is treated as unknown, not a mismatch, unless someone requires a
                    specific race.
                  </p>
                  <div className="mt-3 space-y-3">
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
                </div>
              </div>
              <div className="space-y-3">
                <div>
                  <p className="mb-1.5 text-[13px] font-medium">Interests ({interests.length}/7)</p>
                  <div className="flex flex-wrap gap-1.5">
                    {INTEREST_SUGGESTIONS.map((label) => (
                      <Chip
                        key={label}
                        active={interests.includes(label)}
                        onClick={() => toggleInterest(label)}
                      >
                        {label}
                      </Chip>
                    ))}
                  </div>
                </div>
                <div className="flex min-w-0 gap-2">
                  <Input
                    className="min-w-0 flex-1"
                    value={customInterest}
                    onChange={(e) => setCustomInterest(e.target.value)}
                    placeholder="Add your own"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        addCustomInterest()
                      }
                    }}
                  />
                  <Button type="button" variant="secondary" onClick={addCustomInterest}>
                    Add
                  </Button>
                </div>
                <SegmentedPicker
                  label="Preferred mode of contact"
                  options={CONTACT_METHOD_OPTIONS}
                  value={preferredContact}
                  onChange={setPreferredContact}
                />
                {preferredContact === 'instagram' ? (
                  <Field label="Instagram username" hint="Hidden until you both say Interested">
                    <AffixedInput
                      prefix="@"
                      value={instagram}
                      onChange={(e) => setInstagram(e.target.value.replace(/^@/, ''))}
                      placeholder="username"
                      autoComplete="username"
                      required
                    />
                  </Field>
                ) : null}
                {preferredContact === 'phone' ? (
                  <Field label="Phone number" hint="Hidden until you both say Interested">
                    <Input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      value={phone}
                      onChange={(e) => setPhone(formatUsPhone(e.target.value))}
                      placeholder="555 123 4567"
                      required
                    />
                  </Field>
                ) : null}
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-black/[0.05] pt-3 sm:flex-row sm:justify-between">
              <Button variant="ghost" className="min-h-12 w-full sm:w-auto" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button className="min-h-12 w-full min-w-40 sm:w-auto" disabled={busy} onClick={() => void saveAbout()}>
                Continue
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-1 space-y-4">
            <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
              <div className="space-y-3">
                <p className="text-[13px] font-semibold text-[var(--ink)]">About you</p>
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
                <div>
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
              </div>

              <div className="space-y-2">
                <div>
                  <p className="text-[13px] font-semibold text-[var(--ink)]">In a partner, how much does this matter?</p>
                  <div className="mt-1 flex justify-between text-[11px] text-[var(--muted)]">
                    <span>Doesn&apos;t matter</span>
                    <span>Matters a lot</span>
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl ring-1 ring-black/[0.05]">
                  {PARTNER_IMPORTANCE_FEATURES.map((feat, idx) => (
                    <div
                      key={feat.key}
                      className={`grid grid-cols-1 items-start gap-2 px-3 py-3 sm:grid-cols-[minmax(7.5rem,0.85fr)_minmax(0,1.15fr)] sm:items-center sm:gap-4 sm:py-2.5 ${
                        idx % 2 === 0 ? 'bg-[#fffbfa]' : 'bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-[13px] font-medium text-[var(--ink)]">{feat.label}</span>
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
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-black/[0.05] pt-3 sm:flex-row sm:justify-between">
              <Button variant="ghost" className="min-h-12 w-full sm:w-auto" onClick={() => setStep(2)}>
                Back
              </Button>
              <Button className="min-h-12 w-full min-w-40 sm:w-auto" disabled={busy} onClick={() => void saveDatingPrefs()}>
                Continue
              </Button>
            </div>
          </div>
        )}

        {step === 4 && (
          <form className="mt-1 space-y-4" onSubmit={savePhotos}>
            <div className="space-y-3">
              <p className="text-sm text-[var(--ink-soft)]">
                Add 1–4 photos from your camera roll (JPG or PNG work best). Remove any you don&apos;t
                want, then continue.
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {photos.map((photo) => (
                  <div key={photo.id} className="group relative aspect-[3/4] overflow-hidden rounded-xl bg-[var(--blush)]">
                    <img src={photo.previewUrl} alt="" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removePhoto(photo.id)}
                      className="absolute right-2 top-2 rounded-full bg-black/55 px-2.5 py-1 text-xs font-semibold text-white opacity-90 transition hover:bg-black/75"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                {photos.length < 4 ? (
                  <button
                    type="button"
                    onClick={openPhotoPicker}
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
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-black/[0.05] pt-3 sm:flex-row sm:justify-between">
              <Button type="button" variant="ghost" className="min-h-12 w-full sm:w-auto" onClick={() => setStep(3)}>
                Back
              </Button>
              <Button type="submit" className="min-h-12 w-full min-w-40 sm:w-auto" disabled={busy}>
                {busy ? 'Uploading…' : 'Enter the pool'}
              </Button>
            </div>
          </form>
        )}
      </Card>
    </Shell>
  )
}
