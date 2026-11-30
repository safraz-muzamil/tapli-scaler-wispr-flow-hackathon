import { Hono } from 'hono'
import { and, eq, isNull, notInArray } from 'drizzle-orm'
import type { DB } from '../db/client'
import { leads, orders } from '../db/schema'
import type { AppEnv } from '../middleware/auth'
import { dateInTz, isOverdue, orderViews, todayISO } from '../services/domain'
import { refreshDemoToday } from '../db/seed'
import { dueClients as dueClientsFor } from '../services/old-customers'

export function statsRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  // GET /stats
  r.get('/stats', async (c) => {
    const vendorId = c.get('vendorId')
    await refreshDemoToday(db, vendorId)
    const today = todayISO()
    const os = (await orderViews(db, await db.select().from(orders).where(eq(orders.vendor_id, vendorId)))).filter((o) => o.status !== 'cancelled')
    const ls = await db.select().from(leads).where(and(eq(leads.vendor_id, vendorId), isNull(leads.deleted_at)))
    return c.json({
      open_leads: ls.filter((l) => l.status !== 'lost' && l.status !== 'converted').length,
      booked_value: os.reduce((s, o) => s + o.total_amount, 0),
      collected: os.reduce((s, o) => s + o.collected, 0),
      due: os.reduce((s, o) => s + o.due, 0),
      overdue: os.filter(isOverdue).reduce((s, o) => s + o.due, 0),
      today_followups: ls.filter((l) => l.status === 'follow_up' && l.follow_up_date === today).length,
      today_payments_due: os.filter((o) => o.next_payment_date === today && o.due > 0).length,
      today_new_leads: ls.filter((l) => dateInTz(l.created_at) === today).length,
    })
  })

  // GET /tasks/today
  r.get('/tasks/today', async (c) => {
    const vendorId = c.get('vendorId')
    await refreshDemoToday(db, vendorId)
    const today = todayISO()
    const ls = await db.select().from(leads).where(and(eq(leads.vendor_id, vendorId), isNull(leads.deleted_at)))
    const os = await orderViews(db, await db.select().from(orders).where(and(eq(orders.vendor_id, vendorId), notInArray(orders.status, ['cancelled']))))
    const tasks = [
      ...ls.filter((l) => l.status === 'follow_up' && l.follow_up_date === today).map((l) => ({
        type: 'followup' as const, title: `Follow up with ${l.name}`, subtitle: l.service ?? 'Enquiry', entity_type: 'lead' as const, entity_id: l.id, time: null as string | null, name: l.name, service: l.service,
      })),
      ...os.filter((o) => o.next_payment_date === today && o.due > 0).map((o) => ({
        type: 'payment_due' as const, title: `Collect payment from ${o.client_name}`, subtitle: `Order #${o.order_number} · ${o.service ?? ''}`,
        entity_type: 'order' as const, entity_id: o.id, time: null as string | null, name: o.client_name, service: o.service, order_number: o.order_number,
      })),
      ...(await dueClientsFor(db, vendorId)).map((x) => ({
        type: 'call_again' as const, title: `Call ${x.name}, ${x.last_job ?? 'repeat service'}`, subtitle: x.last_job ?? 'Repeat service',
        entity_type: 'client' as const, entity_id: x.id, time: null as string | null, name: x.name, service: x.last_job,
      })),
      ...ls.filter((l) => dateInTz(l.created_at) === today).sort((a, b) => +b.created_at - +a.created_at).map((l) => ({
        type: 'new_lead' as const, title: `New lead: ${l.name}`, subtitle: l.service ?? 'Enquiry', entity_type: 'lead' as const, entity_id: l.id, time: l.created_at.toISOString() as string | null, name: l.name, service: l.service,
      })),
    ]
    return c.json({ tasks })
  })
  return r
}
