import { desc, eq } from 'drizzle-orm'
import type { DB } from '../db/client'
import { leads, orders, quotes } from '../db/schema'
import { bad } from '../lib/errors'
import { addDaysISO, todayISO } from '../lib/dates'
import { newToken } from '../lib/token'
import { logEvent } from './domain'

type LeadRow = typeof leads.$inferSelect

/** Latest quote -> order. Idempotent: returns the existing order if the lead was already converted. */
export async function convertLeadToOrder(db: DB, vendorId: string, lead: LeadRow) {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(orders).where(eq(orders.lead_id, lead.id))
    if (existing) return existing
    const [q] = await tx.select().from(quotes).where(eq(quotes.lead_id, lead.id)).orderBy(desc(quotes.created_at), desc(quotes.number)).limit(1)
    if (!q) throw bad('Create a quote before converting this lead', 'no_quote')
    const [o] = await tx.insert(orders).values({
      vendor_id: vendorId, lead_id: lead.id, quote_id: q.id, token: newToken('o'), client_name: lead.name, client_phone: lead.phone,
      service: lead.service, status: 'new', total_amount: q.total_amount, event_date: lead.event_date, next_payment_date: addDaysISO(todayISO(), 2),
    }).returning()
    await tx.update(quotes).set({ status: 'accepted' }).where(eq(quotes.id, q.id))
    await tx.update(leads).set({ status: 'converted', updated_at: new Date() }).where(eq(leads.id, lead.id))
    await logEvent(tx, vendorId, 'lead', lead.id, 'converted', { order_id: o.id })
    await logEvent(tx, vendorId, 'order', o.id, 'created', { total: o.total_amount, lead_id: lead.id })
    return o
  })
}
