// AI Receptionist at work: decides each callback from the vendor's settings, starts it (now or after the wait), retries, and
// writes a one-line result on every call. The rules themselves live in lib/voice-rules.ts.
import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import type { DB } from '../db/client'
import { calls, clients, leads, vendors } from '../db/schema'
import { elevenLabsReady } from '../config'
import { startOutboundCall } from './elevenlabs'
import { decide, normalizeSettings, type AutoVoiceSettings, type CallContext, type CallResult } from '../lib/voice-rules'

type VendorRow = typeof vendors.$inferSelect

const IST_MS = 5.5 * 3_600_000
/** Midnight in India, as a moment in time. */
export const istDayStart = (now: Date) => { const t = new Date(now.getTime() + IST_MS); t.setUTCHours(0, 0, 0, 0); return new Date(t.getTime() - IST_MS) }

export const settingsOf = (v: Pick<VendorRow, 'settings'>): AutoVoiceSettings => normalizeSettings((v.settings as Record<string, unknown> | null)?.auto_voice)

/** Wait this long before trying a number again when nobody picked up. */
export const RETRY_GAP_MINUTES = 60

/** Everything decide() needs to know about this caller and today's callbacks. */
export async function contextFor(db: DB, vendor: VendorRow, phone: string, answered: boolean, opts: { now?: Date; excludeCallId?: string } = {}): Promise<CallContext> {
  const now = opts.now ?? new Date()
  const [client] = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.vendor_id, vendor.id), eq(clients.phone, phone))).limit(1)
  const [lost] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.vendor_id, vendor.id), eq(leads.phone, phone), eq(leads.status, 'lost'), isNull(leads.deleted_at))).limit(1)
  const today = await db.select({ id: calls.id, to: calls.to_number }).from(calls)
    .where(and(eq(calls.vendor_id, vendor.id), eq(calls.direction, 'outbound'), gte(calls.created_at, istDayStart(now)), inArray(calls.status, ['scheduled', 'pending', 'completed', 'declined', 'failed'])))
  const mine = today.filter((c) => c.id !== opts.excludeCallId)
  return {
    phone, now, answered, isCustomer: !!client, saidNotInterested: !!lost,
    callbacksToday: mine.filter((c) => c.to === phone).length, totalCallsToday: mine.length,
  }
}

/** A call that was not made still gets a row, so the call log can say why. */
export async function recordSkip(db: DB, vendor: VendorRow, phone: string, result: CallResult) {
  await db.insert(calls).values({ vendor_id: vendor.id, direction: 'outbound', from_number: vendor.phone, to_number: phone, status: 'skipped', duration_seconds: 0, extracted_data: { result } })
}

/** Ring the number now, on an existing call row. */
export async function startCallback(db: DB, vendor: VendorRow, callId: string, phone: string, s: AutoVoiceSettings, extra: Record<string, unknown> = {}) {
  try {
    const res = await startOutboundCall({
      toPhone: phone,
      // referenced in the agent prompt as {{business_name}} etc.
      dynamicVariables: { business_name: vendor.business_name, vendor_slug: vendor.slug, vendor_id: vendor.id, customer_phone: phone, language: s.language },
    })
    await db.update(calls).set({ elevenlabs_id: res.conversation_id, status: 'pending', extracted_data: extra }).where(eq(calls.id, callId))
    return { started: true as const, conversationId: res.conversation_id }
  } catch (e) {
    await db.update(calls).set({ status: 'failed', extracted_data: { ...extra, result: 'no_answer', error: e instanceof Error ? e.message : 'unknown' } }).where(eq(calls.id, callId))
    return { started: false as const }
  }
}

/** Queue a callback for later (the wait before calling, or a retry). */
export async function scheduleCallback(db: DB, vendor: VendorRow, phone: string, minutes: number, tries: number) {
  const run_at = new Date(Date.now() + minutes * 60_000).toISOString()
  const [row] = await db.insert(calls).values({ vendor_id: vendor.id, direction: 'outbound', from_number: vendor.phone, to_number: phone, status: 'scheduled', extracted_data: { run_at, tries } }).returning()
  return row
}

/** Start every callback whose time has come. The rules are checked again first: it may be night by now, or the limit reached. */
export async function runDueCallbacks(db: DB, now = new Date()) {
  if (!elevenLabsReady()) return 0
  const due = await db.select().from(calls).where(and(eq(calls.status, 'scheduled'), sql`(${calls.extracted_data}->>'run_at')::timestamptz <= ${now.toISOString()}::timestamptz`))
  let started = 0
  for (const row of due) {
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, row.vendor_id))
    const phone = row.to_number
    if (!vendor || !phone) { await db.update(calls).set({ status: 'skipped', extracted_data: { result: 'skipped_off' } }).where(eq(calls.id, row.id)); continue }
    const s = settingsOf(vendor)
    const tries = Number((row.extracted_data as Record<string, unknown> | null)?.tries ?? 0)
    const d = decide(s, { ...(await contextFor(db, vendor, phone, false, { now, excludeCallId: row.id })), answered: false })
    // a retry is allowed to be the second call to the same number today
    if (!d.call && !(tries > 0 && d.result === 'skipped_duplicate')) { await db.update(calls).set({ status: 'skipped', extracted_data: { result: d.result } }).where(eq(calls.id, row.id)); continue }
    const r = await startCallback(db, vendor, row.id, phone, s, { tries })
    if (r.started) started++
  }
  return started
}

export function startVoiceScheduler(db: DB, everyMs = 30_000) {
  const id = setInterval(() => { runDueCallbacks(db).catch((e) => console.error('AI Receptionist scheduler', e)) }, everyMs)
  return () => clearInterval(id)
}
