export type Gender = 'woman' | 'man' | 'nonbinary' | 'other'
export type ContactMethod = 'instagram' | 'phone'
export type RelationshipIntent = 'casual' | 'serious' | 'open_to_both'
export type ClassYear = 'freshman' | 'sophomore' | 'junior' | 'senior'
export type MatchResponse = 'interested' | 'pass'
export type ReportReason =
  | 'fake_profile'
  | 'harassment'
  | 'underage'
  | 'inappropriate_content'
  | 'impersonation'
  | 'spam'
  | 'other'

export type ImportanceLevel = 'not_important' | 'somewhat' | 'important' | 'must_match'

export type Race =
  | 'indian'
  | 'east_asian'
  | 'southeast_asian'
  | 'middle_eastern'
  | 'black'
  | 'white'
  | 'hispanic_latino'
  | 'mixed'
  | 'other'
  | 'prefer_not'

export type PreferredRace = Race | 'no_preference'

export type DatingPrefs = {
  drinking: string
  smoking: string
  exercise: string
  pets: string
  religion: string
  politics: string
  love_language: string[]
  first_date: string
  communication: string
  partner_importance: Partial<Record<PartnerFeatureKey, ImportanceLevel>>
}

export type PartnerFeatureKey =
  | 'drinking'
  | 'smoking'
  | 'exercise'
  | 'pets'
  | 'religion'
  | 'politics'
  | 'love_language'
  | 'first_date'
  | 'communication'

export type Profile = {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
  display_name: string | null
  date_of_birth: string
  gender: Gender | null
  genders_interested: Gender[] | null
  age_pref_min: number | null
  age_pref_max: number | null
  bio: string | null
  relationship_intent: RelationshipIntent | null
  preferred_contact: ContactMethod | null
  instagram_username: string | null
  phone_number: string | null
  is_utd: boolean | null
  utd_only: boolean
  school_company: string | null
  major_job: string | null
  class_year: ClassYear | null
  dating_prefs: Partial<DatingPrefs> | null
  race: Race | null
  preferred_race: PreferredRace | null
  race_importance: ImportanceLevel | null
  city: string | null
  profile_complete: boolean
  in_pool: boolean
  status: 'active' | 'suspended' | 'banned' | 'deleted'
  is_admin: boolean
  created_at: string
  updated_at: string
}

export type Photo = {
  id: string
  user_id: string
  storage_path: string
  blurred_path: string
  media_bucket: 'photos' | 'photos_webp'
  sort_order: number
}

export type MatchPreviewPartner = {
  age: number
  bio: string | null
  major_job: string | null
  class_year: ClassYear | null
  school_company: string | null
  city: string | null
  is_utd: boolean | null
  relationship_intent: RelationshipIntent | null
  shared_interests: string[]
  interests: string[]
  blurred_photo: string | null
  photo_bucket?: 'photos' | 'photos_webp' | string | null
}

export type MatchRevealPartner = {
  id: string
  first_name: string | null
  last_name: string | null
  display_name: string | null
  age: number
  bio: string | null
  relationship_intent: RelationshipIntent | null
  school_company: string | null
  major_job: string | null
  class_year: ClassYear | null
  city: string | null
  is_utd: boolean | null
  preferred_contact: ContactMethod | null
  instagram_username: string | null
  phone_number: string | null
  interests: string[]
  dating_prefs: Partial<DatingPrefs> | null
  photos: string[]
  photo_bucket?: 'photos' | 'photos_webp' | string | null
}

export type MatchView =
  | { state: 'none' }
  | {
      state: 'you_passed' | 'they_passed' | 'expired'
      match_id: string
      my_response: MatchResponse | null
      their_response: MatchResponse | null
      expires_at: string
    }
  | {
      state: 'preview' | 'waiting_them'
      match_id: string
      my_response: MatchResponse | null
      their_response: MatchResponse | null
      expires_at: string
      partner: MatchPreviewPartner
    }
  | {
      state: 'matched'
      match_id: string
      my_response: MatchResponse | null
      their_response: MatchResponse | null
      expires_at: string
      partner: MatchRevealPartner
    }

export const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: 'woman', label: 'Woman' },
  { value: 'man', label: 'Man' },
  { value: 'nonbinary', label: 'Non-binary' },
  { value: 'other', label: 'Other' },
]

export type InterestedIn = 'women' | 'men' | 'both'

export const INTENT_OPTIONS: { value: RelationshipIntent; label: string; shortLabel?: string }[] = [
  { value: 'serious', label: 'Serious' },
  { value: 'casual', label: 'Casual' },
  { value: 'open_to_both', label: 'Open to both', shortLabel: 'Either' },
]

export const INTERESTED_IN_OPTIONS: { value: InterestedIn; label: string }[] = [
  { value: 'women', label: 'Women' },
  { value: 'men', label: 'Men' },
  { value: 'both', label: 'Both' },
]

export const CONTACT_METHOD_OPTIONS: { value: ContactMethod; label: string; shortLabel?: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'phone', label: 'Phone number', shortLabel: 'Phone' },
]

export function interestedInToGenders(value: InterestedIn): Gender[] {
  if (value === 'women') return ['woman']
  if (value === 'men') return ['man']
  return ['woman', 'man']
}

export function gendersToInterestedIn(genders: Gender[] | null | undefined): InterestedIn | '' {
  if (!genders?.length) return ''
  const hasWoman = genders.includes('woman')
  const hasMan = genders.includes('man')
  if (hasWoman && hasMan) return 'both'
  if (hasWoman) return 'women'
  if (hasMan) return 'men'
  return ''
}

export const CLASS_YEAR_OPTIONS: { value: ClassYear; label: string }[] = [
  { value: 'freshman', label: 'Freshman' },
  { value: 'sophomore', label: 'Sophomore' },
  { value: 'junior', label: 'Junior' },
  { value: 'senior', label: 'Senior' },
]

export const RACE_OPTIONS: { value: Race; label: string }[] = [
  { value: 'indian', label: 'Indian' },
  { value: 'east_asian', label: 'East Asian' },
  { value: 'southeast_asian', label: 'Southeast Asian' },
  { value: 'middle_eastern', label: 'Middle Eastern' },
  { value: 'black', label: 'Black / African American' },
  { value: 'white', label: 'White' },
  { value: 'hispanic_latino', label: 'Hispanic / Latino' },
  { value: 'mixed', label: 'Mixed / Multiracial' },
  { value: 'other', label: 'Other' },
  { value: 'prefer_not', label: 'Prefer not to say' },
]

export const PREFERRED_RACE_OPTIONS: { value: PreferredRace; label: string }[] = [
  { value: 'no_preference', label: 'No preference' },
  ...RACE_OPTIONS.filter((o) => o.value !== 'prefer_not'),
]

export const INTEREST_SUGGESTIONS = [
  'Coffee',
  'Gym',
  'Hiking',
  'Music',
  'Cooking',
  'Art',
  'Gaming',
  'Travel',
  'Photography',
  'Movies',
  'Reading',
  'Dancing',
  'Sports',
  'Startups',
  'Anime',
  'Dogs',
  'Cats',
  'Concerts',
  'Fashion',
  'Tech',
]

export const LOVE_LANGUAGE_OPTIONS = [
  'Words of affirmation',
  'Quality time',
  'Acts of service',
  'Gifts',
  'Physical touch',
  'Deep conversation',
  'Shared humor',
  'Thoughtful check-ins',
  'Emotional support',
  'Doing life together',
  'Giving space',
  'Playfulness',
  'Loyalty / reliability',
  'Cooking / sharing food',
] as const

export const DATING_PREF_QUESTIONS: {
  key: Exclude<keyof DatingPrefs, 'love_language' | 'partner_importance' | 'communication'>
  label: string
  /** Shown when viewing someone else's answers */
  theyLabel: string
  options: string[]
}[] = [
  {
    key: 'drinking',
    label: 'Do you drink?',
    theyLabel: 'Do they drink?',
    options: ['Yes', 'Sometimes', 'No', 'Prefer not to say'],
  },
  {
    key: 'smoking',
    label: 'Do you smoke?',
    theyLabel: 'Do they smoke?',
    options: ['Yes', 'Sometimes', 'No', 'Prefer not to say'],
  },
  {
    key: 'exercise',
    label: 'How often do you work out?',
    theyLabel: 'How often do they work out?',
    options: ['Every day', 'A few times a week', 'Sometimes', 'Almost never'],
  },
  {
    key: 'pets',
    label: 'How do you feel about pets?',
    theyLabel: 'How do they feel about pets?',
    options: ['Love pets', 'Have pets', 'Allergic / prefer none', 'Neutral'],
  },
  {
    key: 'religion',
    label: 'How important is religion / spirituality?',
    theyLabel: 'How important is religion / spirituality to them?',
    options: ['Very important', 'Somewhat important', 'Not important', 'Prefer not to say'],
  },
  {
    key: 'politics',
    label: 'How important are politics to you?',
    theyLabel: 'How important are politics to them?',
    options: ['Very important', 'Somewhat important', 'Not important', 'Prefer not to say'],
  },
  {
    key: 'first_date',
    label: 'Ideal first date?',
    theyLabel: 'Ideal first date?',
    options: ['Coffee / tea', 'Dinner', 'Walk / outdoors', 'Museum / show', 'Something spontaneous'],
  },
]

export const PARTNER_IMPORTANCE_FEATURES: {
  key: PartnerFeatureKey
  label: string
  /** Extra hint under the slider row */
  hint?: string
}[] = [
  { key: 'drinking', label: 'Drinking habits' },
  { key: 'smoking', label: 'Smoking habits' },
  { key: 'exercise', label: 'Fitness / exercise' },
  { key: 'pets', label: 'Pets' },
  { key: 'religion', label: 'Religion / spirituality' },
  { key: 'politics', label: 'Politics' },
  {
    key: 'love_language',
    label: 'Love language',
    hint: 'Matters a lot ranks shared languages higher — it doesn’t require an exact list match.',
  },
  { key: 'communication', label: 'Communication in general' },
]

export const IMPORTANCE_OPTIONS: { value: ImportanceLevel; label: string }[] = [
  { value: 'not_important', label: "Doesn't matter" },
  { value: 'somewhat', label: 'A little' },
  { value: 'important', label: 'Somewhat' },
  { value: 'must_match', label: 'Matters a lot' },
]

export const emptyDatingPrefs = (): DatingPrefs => ({
  drinking: '',
  smoking: '',
  exercise: '',
  pets: '',
  religion: '',
  politics: '',
  love_language: [],
  first_date: '',
  communication: '',
  partner_importance: {},
})

export function normalizeDatingPrefs(raw: Partial<DatingPrefs> | null | undefined): DatingPrefs {
  const base = emptyDatingPrefs()
  if (!raw) return base
  const love = raw.love_language
  return {
    ...base,
    ...raw,
    love_language: Array.isArray(love) ? love : typeof love === 'string' && love ? [love] : [],
    partner_importance: { ...base.partner_importance, ...(raw.partner_importance ?? {}) },
  }
}

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'fake_profile', label: 'Fake profile' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'underage', label: 'Underage' },
  { value: 'inappropriate_content', label: 'Inappropriate content' },
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'spam', label: 'Spam' },
  { value: 'other', label: 'Other' },
]

export function classYearLabel(value: ClassYear | null | undefined) {
  return CLASS_YEAR_OPTIONS.find((o) => o.value === value)?.label ?? null
}

export function fullName(first?: string | null, last?: string | null, fallback?: string | null) {
  const name = [first, last].map((p) => p?.trim()).filter(Boolean).join(' ')
  return name || fallback || null
}
