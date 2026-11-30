// AI Receptionist: the AI callback agent's settings, its call log (guest workspace), and its plan.
import { Hono } from 'hono'
import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import type { DB } from '../db/client'
import { calls, leads, vendors } from '../db/schema'
import { ApiError } from '../lib/errors'
import { jsonBody } from '../lib/body'
import type { AppEnv } from '../middleware/auth'
import { DEMO_EMAIL, ensureDemoCalls } from '../db/seed'
import { DAILY_LIMITS, isResult, normalizeSettings, outcomeOf, RETRIES, WAIT_MINUTES, type CallResult } from '../lib/voice-rules'
import { settingsOf } from '../services/voice'
import { upsertAiLead } from '../services/ai-leads'
import { randomUUID } from 'node:crypto'

/** AI Receptionist plan: 20 minutes of AI callbacks for 199 rupees. Payment is not open yet. */
export const VOICE_PLAN = { price: 19900, minutes: 20, currency: 'INR' } as const

/** What a call ended as. Rows written before results existed are worked out from their status. */
function resultOf(c: { status: string | null; extracted_data: Record<string, unknown> | null; lead_id: string | null }): CallResult {
  const r = c.extracted_data?.result
  if (isResult(r)) return r
  if (c.status === 'skipped') return 'skipped_off'
  if (c.status === 'declined') return 'declined'
  if (c.status === 'failed') return 'no_answer'
  return c.lead_id ? 'customer_added' : 'not_needed'
}

export function voiceRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  async function vendorOf(c: { get: (k: 'vendorId') => string }) {
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, c.get('vendorId')))
    if (!vendor) throw new ApiError(401, 'Account not found', 'unauthorized')
    return vendor
  }

  const options = { wait_minutes: WAIT_MINUTES, retries: RETRIES, daily_limit: DAILY_LIMITS }

  // GET /voice/settings: the toggles, and the choices the pickers offer.
  r.get('/voice/settings', async (c) => {
    const vendor = await vendorOf(c)
    return c.json({ settings: settingsOf(vendor), options })
  })

  // PUT /voice/settings: send any of the toggles; the rest keep their value. Anything invalid falls back to the default.
  r.put('/voice/settings', async (c) => {
    const vendor = await vendorOf(c)
    const b = await jsonBody(c)
    const next = normalizeSettings({ ...settingsOf(vendor), ...b })
    await db.update(vendors).set({ settings: { ...(vendor.settings ?? {}), auto_voice: next }, updated_at: new Date() }).where(eq(vendors.id, vendor.id))
    return c.json({ settings: next, options })
  })

  // POST /voice/simulated: the "Simulate a missed call" card (guest workspace only) saves what the receptionist heard
  // as a new customer (source ai_call) and one row in the call log.
  r.post('/voice/simulated', async (c) => {
    const vendor = await vendorOf(c)
    if (vendor.email !== DEMO_EMAIL) throw new ApiError(403, 'Only the guest workspace can simulate a call', 'forbidden')
    const b = await jsonBody(c)
    const made = await upsertAiLead(db, vendor, { conversationId: `sim-${randomUUID()}`, name: typeof b.name === 'string' ? b.name : null, phone: typeof b.phone === 'string' ? b.phone : null, service: typeof b.service === 'string' ? b.service : null, notes: typeof b.notes === 'string' ? b.notes : null })
    if (!made) throw new ApiError(400, 'Enter a valid 10-digit phone number', 'bad_request')
    const seconds = Math.min(180, Math.max(5, Number(b.seconds) || 45))
    await db.insert(calls).values({ vendor_id: vendor.id, lead_id: made.leadId, direction: 'outbound', status: 'completed', duration_seconds: seconds, extracted_data: { result: 'customer_added', simulated: true } })
    const [lead] = await db.select().from(leads).where(eq(leads.id, made.leadId))
    return c.json(lead, 201)
  })

  // GET /voice/stats: numbers and the call log for the guest workspace, the plan for everyone else.
  r.get('/voice/stats', async (c) => {
    const vendor = await vendorOf(c)
    if (vendor.email !== DEMO_EMAIL) return c.json({ guest: false, plan: VOICE_PLAN })

    await ensureDemoCalls(db, vendor.id)
    const cs = await db.select().from(calls).where(and(eq(calls.vendor_id, vendor.id), eq(calls.direction, 'outbound'), inArray(calls.status, ['completed', 'declined', 'failed', 'skipped']))).orderBy(desc(calls.created_at))
    const ls = await db.select().from(leads).where(and(eq(leads.vendor_id, vendor.id), isNull(leads.deleted_at)))
    const byId = new Map(ls.map((l) => [l.id, l]))
    const log = cs.map((x) => {
      const result = resultOf(x)
      const lead = x.lead_id ? byId.get(x.lead_id) : undefined
      const d = (x.extracted_data ?? {}) as Record<string, unknown>
      return {
        id: x.id, created_at: x.created_at, seconds: x.duration_seconds ?? 0, result, outcome: outcomeOf(result),
        customer_added: result === 'customer_added' && !!lead, // only a call somebody picked up can add a customer
        name: lead?.name ?? null, service: lead?.service ?? (typeof d.service === 'string' ? d.service : null), date: typeof d.date === 'string' ? d.date : null,
      }
    })
    const made = log.filter((x) => x.outcome !== 'skipped')
    return c.json({
      guest: true,
      plan: VOICE_PLAN,
      called: made.length,
      picked_up: made.filter((x) => x.outcome === 'picked_up').length,
      customers_added: log.filter((x) => x.customer_added).length,
      minutes: Math.round(made.reduce((s, x) => s + x.seconds, 0) / 60),
      log, // the whole call log, newest first, including calls AI Receptionist chose not to make
    })
  })
  return r
}
