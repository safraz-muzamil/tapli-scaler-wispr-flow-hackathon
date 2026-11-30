// Clients with their rollups, and the Old Customers (repeat work) dates: shared by the clients screens and Home's to-do list.
import { and, eq, isNull } from 'drizzle-orm'
import type { DB } from '../db/client'
import { clients, leads, orders } from '../db/schema'
import { addMonthsISO, dateInTz, todayISO } from '../lib/dates'
import { orderViews } from './domain'

/** Clients + per-client rollups (leads/orders counts, business value, outstanding, last activity). */
export async function buildClientRows(db: DB, vendorId: string) {
  const rows = await db.select().from(clients).where(eq(clients.vendor_id, vendorId))
  const ls = await db.select({ phone: leads.phone, updated_at: leads.updated_at }).from(leads).where(and(eq(leads.vendor_id, vendorId), isNull(leads.deleted_at)))
  const os = await orderViews(db, await db.select().from(orders).where(eq(orders.vendor_id, vendorId)))
  return rows.map((c) => {
    const myLeads = ls.filter((l) => l.phone === c.phone)
    const myOrders = os.filter((o) => o.client_phone === c.phone)
    const live = myOrders.filter((o) => o.status !== 'cancelled')
    const finished = live.filter((o) => o.status === 'paid' || o.status === 'completed')
    const byNewest = [...live].sort((a, b) => +b.created_at - +a.created_at)
    const lastFinished = [...finished].sort((a, b) => +b.created_at - +a.created_at)[0]
    const months = c.repeat_after_months || 6
    const planned = c.call_again_date ?? (lastFinished ? addMonthsISO(dateInTz(lastFinished.created_at), months) : null)
    const stamps = [c.updated_at, ...myLeads.map((l) => l.updated_at), ...myOrders.map((o) => o.updated_at)].map(Number)
    return {
      id: c.id, name: c.name, phone: c.phone, address: c.address,
      leads_count: myLeads.length, orders_count: myOrders.length,
      total_business: live.reduce((s, o) => s + o.total_amount, 0), outstanding_due: live.reduce((s, o) => s + o.due, 0),
      last_activity_at: new Date(Math.max(...stamps)),
      // Old Customers: the last job, and when to call again (null = no reminder)
      is_old: finished.length > 0 || !!c.call_again_date,
      last_job: byNewest[0]?.service ?? null, last_job_date: byNewest[0] ? dateInTz(byNewest[0].created_at) : null,
      call_again_date: c.call_again_off ? null : planned, reminder_off: c.call_again_off, repeat_after_months: months,
    }
  })
}

/** Old customers whose call-again date is today or earlier. */
export async function dueClients(db: DB, vendorId: string) {
  const today = todayISO()
  return (await buildClientRows(db, vendorId)).filter((x) => x.is_old && x.call_again_date && x.call_again_date <= today)
}
