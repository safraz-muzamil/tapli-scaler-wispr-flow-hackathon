// Turns an AI phone call into a lead (source = ai_call). Used by the agent's save_lead tool (mid-call) and by the
// post-call webhook (after the call) — both key on the ElevenLabs conversation_id, so they update one lead, never two.
import { and, eq } from 'drizzle-orm'
import type { DB } from '../db/client'
import { leads, vendors } from '../db/schema'
import { isDateOnly, todayISO } from '../lib/dates'
import { normalizePhone } from '../lib/phone'
import { logEvent, upsertClient } from './domain'

export interface AiLeadInput {
  conversationId: string
  phone?: string | null
  name?: string | null
  service?: string | null
  eventDate?: string | null
  notes?: string | null
}

const clip = (s: string | null | undefined, n: number) => (s ?? '').toString().trim().slice(0, n)

/** Map free text from the call onto the vendor's catalogue (exact, then substring match); otherwise keep what was said. */
export function matchService(vendor: typeof vendors.$inferSelect, said: string | null | undefined): string | null {
  const t = clip(said, 120)
  if (!t) return null
  const names = (vendor.services ?? []).map((s) => s.name)
  const l = t.toLowerCase()
  return names.find((n) => n.toLowerCase() === l) ?? names.find((n) => n.toLowerCase().includes(l) || l.includes(n.toLowerCase())) ?? t
}

export async function upsertAiLead(db: DB, vendor: typeof vendors.$inferSelect, i: AiLeadInput) {
  const phone = normalizePhone(i.phone)
  const [existing] = await db.select().from(leads).where(and(eq(leads.vendor_id, vendor.id), eq(leads.call_id, i.conversationId)))
  const eventDate = i.eventDate && isDateOnly(i.eventDate) && i.eventDate >= todayISO() ? i.eventDate : null
  const service = matchService(vendor, i.service)

  if (existing) {
    // fill gaps only — never overwrite what the vendor may already have edited
    const set: Partial<typeof leads.$inferInsert> = { updated_at: new Date() }
    if (!existing.service && service) set.service = service
    if (!existing.event_date && eventDate) set.event_date = eventDate
    if (clip(i.notes, 500) && !(existing.notes ?? '').includes(clip(i.notes, 500))) set.notes = [existing.notes, clip(i.notes, 500)].filter(Boolean).join('\n\n').slice(0, 2000)
    if (clip(i.name, 100).length >= 2 && /^Caller \d{4}$/.test(existing.name)) set.name = clip(i.name, 100)
    await db.update(leads).set(set).where(eq(leads.id, existing.id))
    return { leadId: existing.id, created: false }
  }
  if (!phone) return null // a lead needs a phone number to be actionable

  const name = clip(i.name, 100).length >= 2 ? clip(i.name, 100) : `Caller ${phone.slice(-4)}`
  const lead = await db.transaction(async (tx) => {
    const [l] = await tx.insert(leads).values({
      vendor_id: vendor.id, name, phone, service, status: 'new', source: 'ai_call', event_date: eventDate, notes: clip(i.notes, 2000) || null, call_id: i.conversationId,
    }).returning()
    await upsertClient(tx, vendor.id, name, phone)
    await logEvent(tx, vendor.id, 'lead', l.id, 'created', { source: 'ai_call' })
    return l
  })
  return { leadId: lead.id, created: true }
}
