/** Digits only, US numbers. Drops a leading country-code 1. */
export function usPhoneDigits(value: string) {
  let digits = value.replace(/\D/g, '')
  if (digits.startsWith('1') && digits.length > 10) digits = digits.slice(1)
  return digits.slice(0, 10)
}

/** Formats as 555 123 4567 while typing. */
export function formatUsPhone(value: string) {
  const digits = usPhoneDigits(value)
  const area = digits.slice(0, 3)
  const mid = digits.slice(3, 6)
  const last = digits.slice(6, 10)
  if (digits.length <= 3) return area
  if (digits.length <= 6) return `${area} ${mid}`
  return `${area} ${mid} ${last}`
}

export function isValidUsPhone(value: string) {
  return usPhoneDigits(value).length === 10
}

/** sms: link for a stored U.S. number. */
export function smsHref(value: string) {
  const digits = usPhoneDigits(value)
  if (!digits) return null
  return `sms:+1${digits}`
}
