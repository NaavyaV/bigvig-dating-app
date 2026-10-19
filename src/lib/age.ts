export function ageFromDob(dob: string | Date): number {
  const d = typeof dob === 'string' ? new Date(dob + 'T00:00:00') : dob
  const today = new Date()
  let age = today.getFullYear() - d.getFullYear()
  const m = today.getMonth() - d.getMonth()
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age -= 1
  return age
}

export function isAtLeast18(dob: string): boolean {
  return ageFromDob(dob) >= 18
}

export const AGE_PREF_FLOOR = 18
export const AGE_PREF_CEILING = 99

/** Keep partner age prefs inside the profiles check constraint (18–99). */
export function normalizeAgePref(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(AGE_PREF_CEILING, Math.max(AGE_PREF_FLOOR, Math.round(n)))
}

export function maxDobFor18(): string {
  const d = new Date()
  d.setFullYear(d.getFullYear() - 18)
  return d.toISOString().slice(0, 10)
}
