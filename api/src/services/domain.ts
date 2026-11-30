// Shared read-models + business rules used by several routes. Output shapes match the frontend's
// src/types/index.ts exactly (field names, money in paise, status values).
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { DEMO_EMAIL } from '../db/seed'
import { clients, events, expenses, leads, orders, payments, quotes, vendors } from '../db/schema'
import type { Executor } from '../db/client'
import { dateInTz, todayISO } from '../lib/dates'

type VendorRow = typeof vendors.$inferSelect
type LeadRow = typeof leads.$inferSelect
type QuoteRow = typeof quotes.$inferSelect
type OrderRow = typeof orders.$inferSelect
type PaymentRow = typeof payments.$inferSelect
type ExpenseRow = typeof expenses.$inferSelect
type EventRow = typeof events.$inferSelect

// ---------------------------------------------------------------- vendor
export const vendorView = (v: VendorRow) => ({
  id: v.id, email: v.email, business_name: v.business_name, phone: v.phone, slug: v.slug,
  brand_color: v.brand_color ?? '#2547E8', logo_url: v.logo_url, welcome_message: v.welcome_message,
  services: v.services ?? [], settings: v.settings ?? {},
  /** the shared "Continue as Guest" workspace */
  is_guest: v.email === DEMO_EMAIL,
})

// ---------------------------------------------------------------- events
export async function logEvent(
  x: Executor, vendorId: string, entity_type: 'lead' | 'order' | 'payment', entity_id: string, action: string, details: Record<string, unknown> | null = null,
) {
  await x.insert(events).values({ vendor_id: vendorId, entity_type, entity_id, action, details })
}

export const eventView = (e: EventRow) => ({
  id: e.id, entity_type: e.entity_type, entity_id: e.entity_id, action: e.action, details: e.details, created_at: e.created_at,
})

// ---------------------------------------------------------------- clients
/** Every unique phone becomes a client (PRD). Keeps the first-seen name unless the client row is new. */
export async function upsertClient(x: Executor, vendorId: string, name: string, phone: string) {
  await x.insert(clients).values({ vendor_id: vendorId, name, phone }).onConflictDoNothing({ target: [clients.vendor_id, clients.phone] })
}

// ---------------------------------------------------------------- quotes
export const quoteView = (q: QuoteRow) => ({
  id: q.id, lead_id: q.lead_id, token: q.token, items: q.items, subtotal: q.subtotal,
  discount_type: (q.discount_type as 'flat' | 'percent' | null) ?? null, discount_value: q.discount_value ?? null,
  total_amount: q.total_amount, notes: q.notes, status: (q.status ?? 'draft') as 'draft' | 'sent' | 'accepted' | 'expired',
  number: `Q-${q.number}`, created_at: q.created_at,
})

// ---------------------------------------------------------------- leads
export async function leadViews(x: Executor, rows: LeadRow[]) {
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id)
  const qs = await x.select().from(quotes).where(inArray(quotes.lead_id, ids)).orderBy(desc(quotes.created_at), desc(quotes.number))
  const latest = new Map<string, QuoteRow>()
  for (const q of qs) if (!latest.has(q.lead_id)) latest.set(q.lead_id, q)
  const os = await x.select({ id: orders.id, lead_id: orders.lead_id }).from(orders).where(inArray(orders.lead_id, ids))
  const orderOf = new Map(os.map((o) => [o.lead_id!, o.id]))
  return rows.map((l) => {
    const q = latest.get(l.id)
    return {
      id: l.id, name: l.name, phone: l.phone, service: l.service, status: l.status, source: l.source,
      event_date: l.event_date, notes: l.notes, quote_amount: q?.total_amount ?? null, quote_id: q?.id ?? null,
      created_at: l.created_at, updated_at: l.updated_at, follow_up_date: l.follow_up_date,
      utm_source: l.utm_source, utm_medium: l.utm_medium, utm_campaign: l.utm_campaign, order_id: orderOf.get(l.id) ?? null,
    }
  })
}
export type LeadView = Awaited<ReturnType<typeof leadViews>>[number]

export async function findLead(x: Executor, vendorId: string, id: string) {
  const [row] = await x.select().from(leads).where(and(eq(leads.id, id), eq(leads.vendor_id, vendorId), isNull(leads.deleted_at)))
  return row
}

// ---------------------------------------------------------------- orders
export async function orderViews(x: Executor, rows: OrderRow[]) {
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id)
  const paid = await x
    .select({ order_id: payments.order_id, sum: sql<number>`coalesce(sum(${payments.amount}), 0)::int` })
    .from(payments).where(and(inArray(payments.order_id, ids), eq(payments.status, 'paid'))).groupBy(payments.order_id)
  const exp = await x
    .select({ order_id: expenses.order_id, sum: sql<number>`coalesce(sum(${expenses.amount}), 0)::int`, n: sql<number>`count(*)::int` })
    .from(expenses).where(inArray(expenses.order_id, ids)).groupBy(expenses.order_id)
  const paidBy = new Map(paid.map((p) => [p.order_id, p.sum]))
  const expBy = new Map(exp.map((e) => [e.order_id, e]))
  return rows.map((o) => {
    const collected = paidBy.get(o.id) ?? 0
    const e = expBy.get(o.id)
    return {
      id: o.id, order_number: o.order_number, token: o.token, lead_id: o.lead_id, quote_id: o.quote_id,
      client_name: o.client_name, client_phone: o.client_phone, service: o.service, status: o.status,
      total_amount: o.total_amount, collected, due: o.status === 'cancelled' ? 0 : Math.max(0, o.total_amount - collected),
      expenses_total: e?.sum ?? 0, net_profit: e && e.n > 0 ? o.total_amount - e.sum : null,
      next_payment_date: o.next_payment_date, event_date: o.event_date, created_at: o.created_at, updated_at: o.updated_at,
    }
  })
}
export type OrderView = Awaited<ReturnType<typeof orderViews>>[number]

export async function findOrder(x: Executor, vendorId: string, id: string) {
  const [row] = await x.select().from(orders).where(and(eq(orders.id, id), eq(orders.vendor_id, vendorId)))
  return row
}

export const isOverdue = (o: Pick<OrderView, 'next_payment_date' | 'due' | 'status'>) =>
  !!o.next_payment_date && o.due > 0 && o.status !== 'cancelled' && o.status !== 'completed' && o.next_payment_date < todayISO()

/** Keep order.status in step with money received (never touches cancelled/completed). */
export async function recomputeOrderStatus(x: Executor, vendorId: string, orderId: string) {
  const [o] = await x.select().from(orders).where(eq(orders.id, orderId))
  if (!o || o.status === 'cancelled' || o.status === 'completed') return
  const [{ sum }] = await x
    .select({ sum: sql<number>`coalesce(sum(${payments.amount}), 0)::int` })
    .from(payments).where(and(eq(payments.order_id, orderId), eq(payments.status, 'paid')))
  let next = o.status
  if (sum >= o.total_amount) next = 'paid'
  else if (sum > 0) next = 'partly_paid'
  else if (o.status === 'paid' || o.status === 'partly_paid') next = 'advance_pending'
  if (next !== o.status) {
    await x.update(orders).set({ status: next, updated_at: new Date() }).where(eq(orders.id, orderId))
    await logEvent(x, vendorId, 'order', orderId, 'status_changed', { from: o.status, to: next })
  } else {
    await x.update(orders).set({ updated_at: new Date() }).where(eq(orders.id, orderId))
  }
}

export const paymentView = (p: PaymentRow) => ({
  id: p.id, order_id: p.order_id, amount: p.amount, method: p.method, status: p.status,
  pine_link_id: p.pine_link_id, pine_link_url: p.pine_link_url, reference: p.reference, notes: p.notes, date: p.date, created_at: p.created_at,
})
export const expenseView = (e: ExpenseRow) => ({ id: e.id, order_id: e.order_id, description: e.description, amount: e.amount, date: e.date })

export { dateInTz, todayISO }
