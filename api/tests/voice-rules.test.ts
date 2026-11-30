import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, decide, isMobile, istParts, normalizeSettings, outcomeOf, resultFromAgent, RESULTS, type CallContext } from '../src/lib/voice-rules'

const ist = (h: number, day = 4) => new Date(Date.UTC(2026, 10, day, 0, 0) + (h * 60 - 330) * 60_000) // Wednesday 4 Nov 2026 at h:00 IST
const ctx = (over: Partial<CallContext> = {}): CallContext => ({ phone: '919845012345', now: ist(11), answered: false, isCustomer: false, saidNotInterested: false, callbacksToday: 0, totalCallsToday: 0, ...over })
const s = (over = {}) => ({ ...DEFAULT_SETTINGS, ...over })

describe('Call Assistant: who gets a callback', () => {
  it('calls back an unknown mobile number during working hours (after the wait)', () => {
    expect(decide(s(), ctx())).toEqual({ call: true, delayMinutes: 5 })
    expect(decide(s({ wait_minutes: 0 }), ctx())).toEqual({ call: true, delayMinutes: 0 })
  })
  it('does nothing when switched off, or for a call the vendor answered (missed-only mode)', () => {
    expect(decide(s({ enabled: false }), ctx())).toEqual({ call: false, result: 'skipped_off' })
    expect(decide(s(), ctx({ answered: true }))).toEqual({ call: false, result: 'skipped_off' })
    expect(decide(s({ mode: 'all' }), ctx({ answered: true })).call).toBe(true) // all calls: answered ones are followed up too
  })
  it('skips people already in My Customers unless that is turned off', () => {
    expect(decide(s(), ctx({ isCustomer: true }))).toEqual({ call: false, result: 'skipped_known' })
    expect(decide(s({ only_unknown: false }), ctx({ isCustomer: true })).call).toBe(true)
  })
  it('skips people who said Not Interested', () => {
    expect(decide(s(), ctx({ saidNotInterested: true }))).toEqual({ call: false, result: 'skipped_not_interested' })
    expect(decide(s({ skip_not_interested: false }), ctx({ saidNotInterested: true })).call).toBe(true)
  })
  it('skips landlines, toll-free and the 140 series', () => {
    expect(isMobile('919845012345')).toBe(true)
    for (const p of ['918012345678'.replace('8', '4'), '911412345678', '911800123456', '9114012345', '']) expect(isMobile(p)).toBe(false)
    expect(decide(s(), ctx({ phone: '914023456789' }))).toEqual({ call: false, result: 'skipped_landline' })
    expect(decide(s({ mobile_only: false }), ctx({ phone: '914023456789' })).call).toBe(true)
  })
})

describe('Call Assistant: when it calls', () => {
  it('reads the hour in India, not on the server', () => {
    expect(istParts(ist(11))).toEqual({ hour: 11, day: 3 })
    expect(istParts(ist(23, 8))).toEqual({ hour: 23, day: 0 }) // Sunday night
  })
  it('stays inside working hours', () => {
    expect(decide(s(), ctx({ now: ist(8) }))).toEqual({ call: false, result: 'skipped_night' }) // before 9 AM is night
    expect(decide(s({ no_night: false }), ctx({ now: ist(8) }))).toEqual({ call: false, result: 'skipped_hours' })
    expect(decide(s(), ctx({ now: ist(19) }))).toEqual({ call: false, result: 'skipped_hours' }) // 7 PM is the end, not inside
    expect(decide(s(), ctx({ now: ist(18) })).call).toBe(true)
    expect(decide(s({ working_hours_only: false }), ctx({ now: ist(20) })).call).toBe(true)
  })
  it('never calls at night while that guard is on, whatever the working hours say', () => {
    const open = s({ working_hours_only: false })
    for (const h of [0, 3, 8, 21, 22, 23]) expect(decide(open, ctx({ now: ist(h) }))).toEqual({ call: false, result: 'skipped_night' })
    expect(decide(s({ working_hours_only: false, no_night: false }), ctx({ now: ist(23) })).call).toBe(true)
  })
  it('can skip Sundays', () => {
    expect(decide(s({ skip_sundays: true }), ctx({ now: ist(11, 8) }))).toEqual({ call: false, result: 'skipped_sunday' }) // 8 Nov 2026 is a Sunday
    expect(decide(s(), ctx({ now: ist(11, 8) })).call).toBe(true)
  })
})

describe('Call Assistant: how often', () => {
  it('calls a number once a day, and stops at the daily limit', () => {
    expect(decide(s(), ctx({ callbacksToday: 1 }))).toEqual({ call: false, result: 'skipped_duplicate' })
    expect(decide(s({ once_a_day: false }), ctx({ callbacksToday: 3 })).call).toBe(true)
    expect(decide(s({ daily_limit: 10 }), ctx({ totalCallsToday: 10 }))).toEqual({ call: false, result: 'skipped_limit' })
    expect(decide(s({ daily_limit: 10 }), ctx({ totalCallsToday: 9 })).call).toBe(true)
  })
})

describe('Call Assistant: settings are always valid', () => {
  it('fills in the defaults and drops what it does not know', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings({ hack: true, enabled: false })).toEqual({ ...DEFAULT_SETTINGS, enabled: false })
  })
  it('rejects values the pickers never offer', () => {
    const n = normalizeSettings({ wait_minutes: 7, retries: 9, daily_limit: 3, mode: 'x', language: 'fr', enabled: 'yes' })
    expect(n).toEqual(DEFAULT_SETTINGS)
  })
  it('never saves an empty working-hours window', () => {
    const n = normalizeSettings({ hours_from: 18, hours_to: 9 })
    expect([n.hours_from, n.hours_to]).toEqual([DEFAULT_SETTINGS.hours_from, DEFAULT_SETTINGS.hours_to])
    expect(normalizeSettings({ hours_from: 10, hours_to: 17 })).toMatchObject({ hours_from: 10, hours_to: 17 })
  })
})

describe('Call Assistant: what a call ended as', () => {
  it('a customer can only be added by a call somebody picked up', () => {
    expect(outcomeOf('customer_added')).toBe('picked_up')
    for (const r of RESULTS) if (outcomeOf(r) !== 'picked_up') expect(r).not.toBe('customer_added')
    expect(outcomeOf('declined')).toBe('declined')
    expect(['no_answer', 'voicemail', 'busy'].map((r) => outcomeOf(r as never))).toEqual(['no_answer', 'no_answer', 'no_answer'])
    expect(RESULTS.filter((r) => r.startsWith('skipped_')).every((r) => outcomeOf(r) === 'skipped')).toBe(true)
  })
  it('understands what the voice agent reports', () => {
    expect(resultFromAgent('wrong number')).toBe('wrong_number')
    expect(resultFromAgent('Voicemail')).toBe('voicemail')
    expect(resultFromAgent('customer rejected the call')).toBe('declined')
    expect(resultFromAgent('other_service')).toBe('other_service')
    expect(resultFromAgent('wants to reschedule')).toBe('other_date')
    expect(resultFromAgent('spoke another language')).toBe('other_language')
    expect(resultFromAgent('')).toBeNull()
    expect(resultFromAgent('banana')).toBeNull()
  })
})
