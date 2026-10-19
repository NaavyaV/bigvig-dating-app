/** Next daily match drop: 5:17 PM America/Chicago. */

function chicagoParts(d: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? '0')
  let hour = get('hour')
  // Some engines report midnight as 24
  if (hour === 24) hour = 0
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour,
    minute: get('minute'),
  }
}

function chicagoLocalToUtc(year: number, month: number, day: number, hour: number, minute = 0) {
  // Probe CST/CDT offsets until Chicago wall time matches.
  for (const offsetHours of [5, 6]) {
    const utc = new Date(Date.UTC(year, month - 1, day, hour + offsetHours, minute, 0))
    const p = chicagoParts(utc)
    if (p.year === year && p.month === month && p.day === day && p.hour === hour && p.minute === minute) {
      return utc
    }
  }
  // Fallback assume CDT (UTC-5)
  return new Date(Date.UTC(year, month - 1, day, hour + 5, minute, 0))
}

function addChicagoDays(year: number, month: number, day: number, days: number) {
  // Noon Chicago → safe calendar day arithmetic
  const noon = chicagoLocalToUtc(year, month, day, 12, 0)
  noon.setUTCDate(noon.getUTCDate() + days)
  const p = chicagoParts(noon)
  return { year: p.year, month: p.month, day: p.day }
}

export function nextMatchAt(): Date {
  const now = new Date()
  const p = chicagoParts(now)
  let target = chicagoLocalToUtc(p.year, p.month, p.day, 17, 17)
  if (now.getTime() >= target.getTime()) {
    const next = addChicagoDays(p.year, p.month, p.day, 1)
    target = chicagoLocalToUtc(next.year, next.month, next.day, 17, 17)
  }
  return target
}

export function formatNextMatchLabel(): string {
  return nextMatchAt().toLocaleString('en-US', {
    timeZone: 'America/Chicago',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
}

export function formatNextMatchWaitMessage(_now = new Date()): string {
  void _now
  return `Wait till ${formatNextMatchLabel()} for your next match!`
}

export function isFivePmCentralHour(now = new Date()): boolean {
  const p = chicagoParts(now)
  return p.hour === 17 && p.minute === 17
}
