import i18n, { currentLocale } from '@/i18n'

export const todayISO = () => toDateOnly(new Date())

export function toDateOnly(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDays(date: Date | string, days: number): Date {
  const d = typeof date === 'string' ? parseDateOnly(date) : new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

export function parseDateOnly(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function daysFromToday(dateOnly: string): number {
  const t = parseDateOnly(todayISO()).getTime()
  return Math.round((parseDateOnly(dateOnly).getTime() - t) / 86_400_000)
}

const asDate = (s: string) => (s.length <= 10 ? parseDateOnly(s) : new Date(s))

export function formatDate(s: string | null | undefined): string {
  if (!s) return '—'
  return asDate(s).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateShort(s: string | null | undefined): string {
  if (!s) return '—'
  return asDate(s).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' })
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(currentLocale(), { hour: 'numeric', minute: '2-digit', hour12: true })
}

export function formatDateTime(iso: string): string {
  return `${formatDateShort(iso)}, ${formatTime(iso)}`
}

export function timeAgo(iso: string): string {
  const t = i18n.t.bind(i18n)
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)
  if (m < 1) return t('time.justNow')
  if (m < 60) return m === 1 ? t('time.minuteAgo') : t('time.minutesAgo', { count: m })
  const h = Math.floor(m / 60)
  if (h < 24) return h === 1 ? t('time.hourAgo') : t('time.hoursAgo', { count: h })
  const d = Math.floor(h / 24)
  if (d < 30) return d === 1 ? t('time.dayAgo') : t('time.daysAgo', { count: d })
  return formatDateShort(iso)
}

/** Relative label for a date-only value: Today / Tomorrow / Yesterday / 12 Nov */
export function relativeDay(dateOnly: string | null | undefined): string {
  if (!dateOnly) return '—'
  const n = daysFromToday(dateOnly)
  if (n === 0) return i18n.t('common.today')
  if (n === 1) return i18n.t('common.tomorrow')
  if (n === -1) return i18n.t('common.yesterday')
  return formatDateShort(dateOnly)
}

export function greeting(): string {
  const h = new Date().getHours()
  return i18n.t(h < 12 ? 'greeting.morning' : h < 17 ? 'greeting.afternoon' : 'greeting.evening')
}
