// Inbound webhooks (no JWT — each is authenticated by its own secret/signature, and refuses to run unconfigured).
//   POST /webhooks/pine-labs            Pine Labs payment-link updates (HMAC)       → reconcile via API (never trusts the payload)
//   POST /webhooks/vobiz                missed-call notification (token)            → ElevenLabs outbound callback
//   POST /webhooks/elevenlabs           post-call transcript (HMAC)                 → lead from the call
//   POST /webhooks/elevenlabs/lead      the agent's save_lead tool (bearer secret)  → lead mid-call
import { Hono } from 'hono'
import { and, desc, eq, gte, or, sql } from 'drizzle-orm'
import type { DB } from '../db/client'
import { calls, vendors } from '../db/schema'
import { config, elevenLabsReady } from '../config'
import { ApiError, bad, isUuid } from '../lib/errors'
import { str } from '../lib/body'
import { normalizePhone } from '../lib/phone'
import { safeEqual, verifyElevenLabs, verifyPineLabs } from '../lib/signature'
import { rateLimit } from '../middleware/rateLimit'
import { reconcileLink } from '../services/payment-poller'
import { startOutboundCall } from '../services/elevenlabs'
import { upsertAiLead } from '../services/ai-leads'
import { contextFor, recordSkip, RETRY_GAP_MINUTES, scheduleCallback, settingsOf, startCallback } from '../services/voice'
import { decide, outcomeOf, resultFromAgent, type CallResult } from '../lib/voice-rules'

type VendorRow = typeof vendors.$inferSelect
const ok = (extra: Record<string, unknown> = {}) => ({ ok: true, ...extra })

/** First value found under any of these keys (webhook field names differ between providers/accounts). */
const pick = (o: Record<string, any>, keys: string[]) => { for (const k of keys) if (o?.[k] != null && o[k] !== '') return str(o[k]); return '' }

/** Depth-first search for a key anywhere in a parsed payload. */
function deepFind(o: unknown, key: string, depth = 0): string | null {
  if (!o || typeof o !== 'object' || depth > 6) return null
  const rec = o as Record<string, unknown>
  if (typeof rec[key] === 'string') return rec[key] as string
  for (const v of Object.values(rec)) { const f = deepFind(v, key, depth + 1); if (f) return f }
  return null
}

export function webhookRoutes(db: DB) {
  const r = new Hono()
  r.use('*', rateLimit('webhooks', 300))

  // ---------------------------------------------------------------------------------------------- Pine Labs
  r.post('/pine-labs', async (c) => {
    if (!config.pine.enabled) throw new ApiError(503, 'Pine Labs is not enabled', 'not_configured')
    if (!config.pine.webhookSecret) throw new ApiError(503, 'Pine Labs webhook secret is not configured', 'not_configured')
    const raw = await c.req.text()
    const good = verifyPineLabs(raw, { id: c.req.header('webhook-id'), timestamp: c.req.header('webhook-timestamp'), signature: c.req.header('webhook-signature') }, config.pine.webhookSecret)
    if (!good) throw new ApiError(401, 'Invalid signature', 'invalid_signature')
    let payload: unknown = {}
    try { payload = JSON.parse(raw) } catch { /* verified but not JSON: nothing to do */ }
    const linkId = deepFind(payload, 'payment_link_id')
    // Pine's payment-link event schema isn't documented, so use the payload only to find the link and ask the API for its true status.
    if (!linkId) return c.json(ok({ ignored: 'no_payment_link_id' }))
    return c.json(ok({ result: await reconcileLink(db, linkId) }))
  })

  // ---------------------------------------------------------------------------------------------- Vobiz → ElevenLabs
  r.post('/vobiz', async (c) => {
    if (!config.vobizToken) throw new ApiError(503, 'Vobiz webhook token is not configured', 'not_configured')
    const given = (c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, '') || c.req.header('x-vobiz-token') || c.req.query('token') || ''
    if (!safeEqual(given, config.vobizToken)) throw new ApiError(401, 'Invalid token', 'unauthorized')

    // Vobiz may post JSON or form-encoded; field names are matched leniently (see pick()).
    let body: Record<string, any> = {}
    const ct = c.req.header('content-type') ?? ''
    try { body = ct.includes('json') ? await c.req.json() : await c.req.parseBody() } catch { /* empty */ }
    const callerRaw = pick(body, ['from', 'caller', 'caller_id', 'from_number', 'calling_number', 'ani', 'cli', 'customer_number'])
    const calleeRaw = pick(body, ['to', 'called', 'called_number', 'to_number', 'did', 'destination', 'dialed_number'])
    const state = pick(body, ['call_status', 'status', 'event']).toLowerCase()
    const answered = /^(answered|connected|in-progress|completed)$/.test(state)

    const caller = normalizePhone(callerRaw)
    if (!caller) return c.json(ok({ ignored: 'invalid_caller_number' })) // 200: a retry cannot fix a bad number

    // Which vendor? explicit ?vendor=<slug> on the webhook URL → their registered Vobiz number → their own phone.
    const slug = c.req.query('vendor')
    const callee = normalizePhone(calleeRaw)
    const candidates = await db.select().from(vendors).where(slug ? eq(vendors.slug, slug) : callee ? or(sql`${vendors.settings}->>'vobiz_number' = ${callee}`, eq(vendors.phone, callee)) : sql`false`)
    const vendor: VendorRow | undefined = candidates[0]
    if (!vendor) return c.json(ok({ ignored: 'unknown_vendor' }))
    if (vendor.settings?.ai_callback_enabled === false) return c.json(ok({ skipped: 'ai_callback_disabled' }))
    if (caller === vendor.phone) return c.json(ok({ ignored: 'vendor_own_number' }))
    const settings = settingsOf(vendor)
    if (answered && settings.mode === 'missed') return c.json(ok({ ignored: 'call_was_answered' }))

    await db.insert(calls).values({ vendor_id: vendor.id, direction: 'inbound', from_number: caller, to_number: callee ?? vendor.phone, status: 'completed' })

    if (!elevenLabsReady()) return c.json(ok({ skipped: 'elevenlabs_not_configured' }))

    // The vendor's AI Receptionist settings decide whether, and when, to call back (see lib/voice-rules.ts).
    const decision = decide(settings, await contextFor(db, vendor, caller, answered))
    if (!decision.call) {
      await recordSkip(db, vendor, caller, decision.result)
      return c.json(ok({ skipped: decision.result }))
    }
    // one callback per customer per 10 minutes, even with "once a day" off (Vobiz can fire repeatedly while someone redials)
    const [recent] = await db.select({ id: calls.id }).from(calls).where(and(eq(calls.vendor_id, vendor.id), eq(calls.direction, 'outbound'), eq(calls.to_number, caller), gte(calls.created_at, new Date(Date.now() - 10 * 60_000)))).limit(1)
    if (recent) return c.json(ok({ skipped: 'duplicate' }))
    if (decision.delayMinutes > 0) {
      await scheduleCallback(db, vendor, caller, decision.delayMinutes, 0)
      return c.json(ok({ callback: 'scheduled', in_minutes: decision.delayMinutes }))
    }
    const [outbound] = await db.insert(calls).values({ vendor_id: vendor.id, direction: 'outbound', from_number: vendor.phone, to_number: caller, status: 'pending' }).returning()
    const r = await startCallback(db, vendor, outbound.id, caller, settings, { tries: 0 })
    return c.json(ok(r.started ? { callback: 'started', conversation_id: r.conversationId } : { callback: 'failed' })) // 200 so Vobiz doesn't retry-storm; the failure is on the calls row
  })

  // ---------------------------------------------------------------------------------------------- ElevenLabs post-call
  r.post('/elevenlabs', async (c) => {
    if (!config.elevenlabs.webhookSecret) throw new ApiError(503, 'ElevenLabs webhook secret is not configured', 'not_configured')
    const raw = await c.req.text()
    if (!verifyElevenLabs(raw, c.req.header('elevenlabs-signature'), config.elevenlabs.webhookSecret)) throw new ApiError(401, 'Invalid signature', 'invalid_signature')
    let evt: any
    try { evt = JSON.parse(raw) } catch { throw bad('Body must be JSON', 'invalid_json') }
    const data = evt?.data ?? {}
    const conversationId: string | undefined = data.conversation_id

    if (!conversationId) return c.json({ received: true, ignored: 'no_conversation_id' })
    const [call] = await db.select().from(calls).where(eq(calls.elevenlabs_id, conversationId)).orderBy(desc(calls.created_at)).limit(1)
    const dyn = data.conversation_initiation_client_data?.dynamic_variables ?? {}
    const vendorId = call?.vendor_id ?? (isUuid(dyn.vendor_id) ? dyn.vendor_id : null)
    const [vendor] = vendorId ? await db.select().from(vendors).where(eq(vendors.id, vendorId)) : []
    if (!vendor) return c.json({ received: true, ignored: 'unknown_vendor' })

    const settings = settingsOf(vendor)
    const triesSoFar = Number((call?.extracted_data as Record<string, unknown> | null)?.tries ?? 0)
    /** Nobody picked up: try again later if the vendor allowed retries. */
    const maybeRetry = async (result: CallResult, phone: string) => {
      if (outcomeOf(result) === 'no_answer' && phone && triesSoFar < settings.retries) await scheduleCallback(db, vendor, phone, RETRY_GAP_MINUTES, triesSoFar + 1)
    }

    if (evt.type === 'call_initiation_failure') {
      const result: CallResult = resultFromAgent(data.failure_reason) ?? 'no_answer'
      if (call) await db.update(calls).set({ status: 'failed', extracted_data: { failure_reason: data.failure_reason ?? 'unknown', result, tries: triesSoFar } }).where(eq(calls.id, call.id))
      await maybeRetry(result, call?.to_number ?? '')
      return c.json({ received: true })
    }
    if (evt.type !== 'post_call_transcription') return c.json({ received: true, ignored: evt.type })

    // data_collection_results values may be {value: ...} objects or plain values
    const collected: Record<string, any> = {}
    for (const [k, v] of Object.entries<any>(data.analysis?.data_collection_results ?? {})) collected[k.toLowerCase()] = v && typeof v === 'object' && 'value' in v ? v.value : v
    const phone = pick(collected, ['phone', 'phone_number', 'mobile']) || str(dyn.customer_phone) || str(data.metadata?.phone_call?.external_number) || call?.to_number || ''
    const summary = str(data.analysis?.transcript_summary)
    const transcript = (Array.isArray(data.transcript) ? data.transcript : [])
      .filter((t: any) => t?.message).map((t: any) => `${t.role === 'agent' ? 'Agent' : 'Customer'}: ${t.message}`).join('\n')

    const seconds = Number.isFinite(Number(data.metadata?.call_duration_secs)) ? Math.round(Number(data.metadata.call_duration_secs)) : null
    const name = pick(collected, ['name', 'customer_name'])
    const service = pick(collected, ['service', 'service_needed'])
    const eventDate = pick(collected, ['date', 'event_date', 'preferred_date'])
    // What the call ended as. The agent can say so in a data-collection field called call_result; otherwise it is worked out.
    const said = resultFromAgent(pick(collected, ['call_result', 'result', 'outcome', 'call_outcome']))
    const noAnswer = data.status === 'failed' || seconds === 0
    // Someone who picked up and the agent did not label (wrong number, other service ...) is a customer: a missed call is a lost job.
    const kept = settings.auto_add_customer ? 'customer_added' : 'needs_review'
    let result: CallResult = noAnswer ? said && outcomeOf(said) !== 'picked_up' ? said : 'no_answer'
      : said && said !== 'customer_added' && said !== 'needs_review' ? said
      : kept
    // a customer can only be added by a call somebody picked up and that gave details
    const lead = result === 'customer_added' ? await upsertAiLead(db, vendor, {
      conversationId, phone, name, service, eventDate,
      notes: [pick(collected, ['notes', 'details', 'requirements']), summary].filter(Boolean).join('\n\n'),
    }) : null
    if (result === 'customer_added' && !lead) result = 'needs_review' // no valid phone number to save
    const fields = {
      lead_id: lead?.leadId ?? null, transcript: transcript || null,
      extracted_data: { ...collected, summary: summary || undefined, result, service: service || undefined, date: eventDate || undefined, tries: triesSoFar },
      duration_seconds: seconds,
      status: noAnswer ? 'failed' : result === 'declined' ? 'declined' : 'completed',
    }
    if (call) await db.update(calls).set(fields).where(eq(calls.id, call.id))
    else await db.insert(calls).values({ vendor_id: vendor.id, direction: 'outbound', to_number: normalizePhone(phone), elevenlabs_id: conversationId, ...fields })
    await maybeRetry(result, phone)
    return c.json({ received: true, lead_id: lead?.leadId ?? null, result })
  })

  // The agent's `save_lead` server tool. Configure it in ElevenLabs with header `Authorization: Bearer <ELEVENLABS_WEBHOOK_SECRET>`
  // and body fields {conversation_id, name, phone, service, event_date, notes} (conversation_id & phone via dynamic variables).
  r.post('/elevenlabs/lead', async (c) => {
    if (!config.elevenlabs.webhookSecret) throw new ApiError(503, 'ElevenLabs webhook secret is not configured', 'not_configured')
    const given = (c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!safeEqual(given, config.elevenlabs.webhookSecret)) throw new ApiError(401, 'Invalid token', 'unauthorized')
    let b: Record<string, any> = {}
    try { b = await c.req.json() } catch { throw bad('Body must be JSON', 'invalid_json') }
    const conversationId = str(b.conversation_id).trim()
    if (!conversationId) throw bad('conversation_id is required')

    const [call] = await db.select().from(calls).where(eq(calls.elevenlabs_id, conversationId)).limit(1)
    const vendorKey = call?.vendor_id ?? (isUuid(b.vendor_id) ? b.vendor_id : null)
    const [vendor] = vendorKey ? await db.select().from(vendors).where(eq(vendors.id, vendorKey)) : b.vendor_slug ? await db.select().from(vendors).where(eq(vendors.slug, str(b.vendor_slug))) : []
    if (!vendor) throw bad('Unknown vendor for this call', 'unknown_vendor')

    const lead = await upsertAiLead(db, vendor, { conversationId, phone: str(b.phone) || call?.to_number, name: b.name, service: b.service, eventDate: b.event_date, notes: b.notes })
    if (!lead) throw bad('A valid customer phone number is required', 'invalid_phone')
    if (call) await db.update(calls).set({ lead_id: lead.leadId }).where(eq(calls.id, call.id))
    return c.json({ ok: true, lead_id: lead.leadId, created: lead.created })
  })

  return r
}
