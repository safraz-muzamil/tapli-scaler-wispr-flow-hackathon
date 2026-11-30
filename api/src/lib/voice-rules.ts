// AI Receptionist rules: which calls get a callback, and what every call ended as.
// Pure functions (no database, no clock of their own) so each rule can be tested on its own.
//
// What the toggles follow (research, not invention):
//  - scope of who gets answered (all callers / only numbers not saved as contacts) is how AI receptionists such as Beside
//    and Google Call Screen work: saved contacts are left alone;
//  - working hours, so the agent is not calling at 2 AM;
//  - India limits automated commercial calls to 9 AM - 9 PM (Exotel and other providers summarise the TRAI rule; check the
//    current regulation before relying on it), so "No night calls" is on by default.

export const MODES = ['missed', 'all'] as const
export const LANGUAGES = ['auto', 'en', 'hi', 'ta'] as const
export const WAIT_MINUTES = [0, 5, 15, 30] as const
export const RETRIES = [0, 1, 2] as const
export const DAILY_LIMITS = [10, 25, 50, 100] as const

export interface AutoVoiceSettings {
  /** Master switch. Off means no callbacks at all. */
  enabled: boolean
  /** missed = call back people you did not reach. all = also follow up calls you answered. */
  mode: (typeof MODES)[number]
  /** Skip numbers that are already in My Customers. */
  only_unknown: boolean
  /** Skip people who said Not Interested before. */
  skip_not_interested: boolean
  /** Skip numbers that are not mobile phones: toll-free, the 140 series and most landlines. */
  mobile_only: boolean
  working_hours_only: boolean
  hours_from: number
  hours_to: number
  /** No calls from 9 PM to 9 AM. */
  no_night: boolean
  skip_sundays: boolean
  /** Minutes to wait before calling back. */
  wait_minutes: (typeof WAIT_MINUTES)[number]
  /** Extra tries when nobody picks up. */
  retries: (typeof RETRIES)[number]
  /** At most one callback per number per day. */
  once_a_day: boolean
  daily_limit: (typeof DAILY_LIMITS)[number]
  /** Add the caller as a New Customer when they give their details. */
  auto_add_customer: boolean
  language: (typeof LANGUAGES)[number]
}

export const DEFAULT_SETTINGS: AutoVoiceSettings = {
  enabled: true, mode: 'missed', only_unknown: true, skip_not_interested: true, mobile_only: true,
  working_hours_only: true, hours_from: 9, hours_to: 19, no_night: true, skip_sundays: false,
  wait_minutes: 5, retries: 1, once_a_day: true, daily_limit: 25, auto_add_customer: true, language: 'auto',
}

const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
const oneOf = <T extends readonly (string | number)[]>(list: T, v: unknown, d: T[number]): T[number] => (list.includes(v as never) ? (v as T[number]) : d)
const hour = (v: unknown, d: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 24 ? (v as number) : d)

/** Take whatever was stored or sent and return a complete, valid settings object. Unknown keys are dropped. */
export function normalizeSettings(raw: unknown): AutoVoiceSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_SETTINGS
  const s: AutoVoiceSettings = {
    enabled: bool(r.enabled, d.enabled), mode: oneOf(MODES, r.mode, d.mode),
    only_unknown: bool(r.only_unknown, d.only_unknown), skip_not_interested: bool(r.skip_not_interested, d.skip_not_interested),
    mobile_only: bool(r.mobile_only, d.mobile_only), working_hours_only: bool(r.working_hours_only, d.working_hours_only),
    hours_from: hour(r.hours_from, d.hours_from), hours_to: hour(r.hours_to, d.hours_to),
    no_night: bool(r.no_night, d.no_night), skip_sundays: bool(r.skip_sundays, d.skip_sundays),
    wait_minutes: oneOf(WAIT_MINUTES, r.wait_minutes, d.wait_minutes), retries: oneOf(RETRIES, r.retries, d.retries),
    once_a_day: bool(r.once_a_day, d.once_a_day), daily_limit: oneOf(DAILY_LIMITS, r.daily_limit, d.daily_limit),
    auto_add_customer: bool(r.auto_add_customer, d.auto_add_customer), language: oneOf(LANGUAGES, r.language, d.language),
  }
  // edge case: "from" must be before "to", otherwise the window is empty and nobody is ever called
  if (s.hours_from >= s.hours_to) { s.hours_from = d.hours_from; s.hours_to = d.hours_to }
  return s
}

// ---------------------------------------------------------------------------------------------- results

/** Why a call (or a call that was not made) ended the way it did. One line of text per code is shown in the call log. */
export const RESULTS = [
  // the person picked up
  'customer_added', 'needs_review', 'wrong_number', 'not_needed', 'other_service', 'other_date', 'asked_after', 'other_language', 'hung_up',
  // nobody picked up
  'declined', 'no_answer', 'voicemail', 'busy',
  // AI Receptionist chose not to call
  'skipped_off', 'skipped_known', 'skipped_not_interested', 'skipped_landline', 'skipped_hours', 'skipped_night', 'skipped_sunday', 'skipped_duplicate', 'skipped_limit',
] as const
export type CallResult = (typeof RESULTS)[number]
export type CallOutcome = 'picked_up' | 'declined' | 'no_answer' | 'skipped'

export const isResult = (v: unknown): v is CallResult => RESULTS.includes(v as CallResult)

/** The badge a result belongs under. A customer can only be added when the person picked up. */
export function outcomeOf(result: CallResult): CallOutcome {
  if (result.startsWith('skipped_')) return 'skipped'
  if (result === 'declined') return 'declined'
  if (result === 'no_answer' || result === 'voicemail' || result === 'busy') return 'no_answer'
  return 'picked_up'
}

// ---------------------------------------------------------------------------------------------- decisions

export interface CallContext {
  /** Digits only, 91XXXXXXXXXX */
  phone: string
  /** The moment the call came in (or is about to be made) */
  now: Date
  /** The vendor picked this call up themselves */
  answered: boolean
  /** The number is already in My Customers */
  isCustomer: boolean
  /** The number belongs to a customer who said Not Interested */
  saidNotInterested: boolean
  /** Callbacks already made to this number today */
  callbacksToday: number
  /** Callbacks already made to anyone today */
  totalCallsToday: number
}

export type Decision = { call: true; delayMinutes: number } | { call: false; result: CallResult }

const IST_MS = 5.5 * 3_600_000
/** Hour (0-23) and weekday (0 = Sunday) in India, whatever time zone the server runs in. */
export function istParts(d: Date) {
  const t = new Date(d.getTime() + IST_MS)
  return { hour: t.getUTCHours(), day: t.getUTCDay() }
}

/**
 * Indian mobile numbers are 10 digits starting with 6, 7, 8 or 9. Toll-free (1800), the 140 telemarketing series and landlines
 * with codes like 11, 22, 33, 40 and 44 start with something else. A few landline codes (79 Ahmedabad, 80 Bangalore) start
 * like a mobile, and cannot be told apart by the number alone.
 */
export const isMobile = (phone: string) => /^91[6-9]\d{9}$/.test(phone)

export function decide(s: AutoVoiceSettings, c: CallContext): Decision {
  if (!s.enabled) return { call: false, result: 'skipped_off' }
  if (c.answered && s.mode === 'missed') return { call: false, result: 'skipped_off' } // not a missed call; nothing to log
  if (s.only_unknown && c.isCustomer) return { call: false, result: 'skipped_known' }
  if (s.skip_not_interested && c.saidNotInterested) return { call: false, result: 'skipped_not_interested' }
  if (s.mobile_only && !isMobile(c.phone)) return { call: false, result: 'skipped_landline' }
  const { hour: h, day } = istParts(c.now)
  if (s.no_night && (h < 9 || h >= 21)) return { call: false, result: 'skipped_night' }
  if (s.working_hours_only && (h < s.hours_from || h >= s.hours_to)) return { call: false, result: 'skipped_hours' }
  if (s.skip_sundays && day === 0) return { call: false, result: 'skipped_sunday' }
  if (s.once_a_day && c.callbacksToday > 0) return { call: false, result: 'skipped_duplicate' }
  if (c.totalCallsToday >= s.daily_limit) return { call: false, result: 'skipped_limit' }
  return { call: true, delayMinutes: s.wait_minutes }
}

/** Map what the voice agent reported (a free word or sentence) onto a result code. Unknown text returns null. */
export function resultFromAgent(raw: unknown): CallResult | null {
  const t = String(raw ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_')
  if (isResult(t)) return t
  if (/wrong/.test(t)) return 'wrong_number'
  if (/voicemail|answering_machine/.test(t)) return 'voicemail'
  if (/busy/.test(t)) return 'busy'
  if (/declin|reject|cut|disconnect/.test(t)) return 'declined'
  if (/no_answer|not_answer|unanswered/.test(t)) return 'no_answer'
  if (/language/.test(t)) return 'other_language'
  if (/other_service|not_offered|unavailable_service|different_service/.test(t)) return 'other_service'
  if (/other_date|different_date|later|reschedule/.test(t)) return 'other_date'
  if (/not_needed|not_interested|no_need/.test(t)) return 'not_needed'
  if (/hung|dropped/.test(t)) return 'hung_up'
  return null
}
