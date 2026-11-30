import { config } from '../config'

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' })

/** YYYY-MM-DD in the business timezone (IST). */
export const dateInTz = (d: Date = new Date()) => fmt.format(d)
export const todayISO = () => dateInTz()

export function addDaysISO(dateOnly: string, days: number): string {
  const [y, m, d] = dateOnly.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return t.toISOString().slice(0, 10)
}
/** Same day-of-month, n months later (clamped to the end of a short month). */
export function addMonthsISO(dateOnly: string, months: number): string {
  const [y, m, d] = dateOnly.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10)
}
export const isDateOnly = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

/** "24 Oct 2026" — date-only strings are shown as-is; timestamps are shown in IST. */
export function formatDateIN(s: string | Date | null | undefined): string {
  if (!s) return '—'
  const dateOnly = typeof s === 'string' && s.length <= 10
  const d = dateOnly ? new Date(`${s}T00:00:00Z`) : new Date(s)
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: dateOnly ? 'UTC' : config.timezone })
}
