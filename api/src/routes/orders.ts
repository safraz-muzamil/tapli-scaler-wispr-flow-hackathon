import { Hono } from 'hono'
import { and, desc, eq, or } from 'drizzle-orm'
import type { DB } from '../db/client'
import { events, expenses, orders, payments, quotes } from '../db/schema'
import { bad, notFound, uuidOr404 } from '../lib/errors'
import { intOr, jsonBody, str } from '../lib/body'
import { isDateOnly, todayISO } from '../lib/dates'
import { formatINR } from '../lib/money'
import type { AppEnv } from '../middleware/auth'
import {
  eventView, expenseView, findOrder, isOverdue, logEvent, orderViews, paymentView, recomputeOrderStatus, type OrderView,
} from '../services/domain'
import { getPaymentProvider, isStubLinkId } from '../services/payment-links'
import { pineClient } from '../services/pine-labs'

const ORDER_STATUSES = ['new', 'advance_pending', 'partly_paid', 'paid', 'completed', 'cancelled']
const MANUAL_METHODS = ['upi', 'cash', 'card', 'bank_transfer']

export function orderRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  // GET /orders?status&search&page&limit   (status may also be "overdue")
  r.get('/', async (c) => {
    const vendorId = c.get('vendorId')
    const status = c.req.query('status')
    const search = (c.req.query('search') ?? '').trim().toLowerCase()
    const page = Math.max(1, intOr(c.req.query('page'), 1))
    const limit = Math.min(500, Math.max(1, intOr(c.req.query('limit'), 200)))

    const all = await orderViews(db, await db.select().from(orders).where(eq(orders.vendor_id, vendorId)))
    const live = all.filter((o) => o.status !== 'cancelled')
    const summary = {
      booked_value: live.reduce((s, o) => s + o.total_amount, 0),
      collected: live.reduce((s, o) => s + o.collected, 0),
      due: live.filter((o) => !isOverdue(o)).reduce((s, o) => s + o.due, 0),
      overdue: live.filter(isOverdue).reduce((s, o) => s + o.due, 0),
    }
    const digits = search.replace(/\D/g, '')
    const items = all
      .filter((o) => !status || status === 'all' || (status === 'overdue' ? isOverdue(o) : o.status === status))
      .filter((o) => !search || [o.client_name, o.service ?? '', String(o.order_number)].some((h) => h.toLowerCase().includes(search)) || (digits.length >= 3 && o.client_phone.includes(digits)))
      .sort((a, b) => +b.created_at - +a.created_at)
    return c.json({ orders: items.slice((page - 1) * limit, page * limit), total: items.length, page, summary })
  })

  // GET /orders/:id  (detail with items, payments, expenses, events)
  r.get('/:id', async (c) => {
    const vendorId = c.get('vendorId')
    const order = await findOrder(db, vendorId, uuidOr404(c.req.param('id'), 'Order'))
    if (!order) throw notFound('Order')
    const [view] = await orderViews(db, [order])
    const [q] = order.quote_id ? await db.select().from(quotes).where(eq(quotes.id, order.quote_id)) : []
    const pays = await db.select().from(payments).where(eq(payments.order_id, order.id)).orderBy(desc(payments.date))
    const exps = await db.select().from(expenses).where(eq(expenses.order_id, order.id)).orderBy(desc(expenses.date), desc(expenses.created_at))
    const evCond = order.lead_id
      ? or(and(eq(events.entity_type, 'order'), eq(events.entity_id, order.id)), and(eq(events.entity_type, 'lead'), eq(events.entity_id, order.lead_id)))
      : and(eq(events.entity_type, 'order'), eq(events.entity_id, order.id))
    const evs = await db.select().from(events).where(and(eq(events.vendor_id, vendorId), evCond)).orderBy(desc(events.created_at))
    return c.json({
      ...view, notes: order.notes, items: q?.items ?? [], subtotal: q?.subtotal ?? order.total_amount,
      discount_type: q?.discount_type ?? null, discount_value: q?.discount_value ?? null,
      payments: pays.map(paymentView), expenses: exps.map(expenseView), events: evs.map(eventView),
    })
  })

  // PATCH /orders/:id  { status?, next_payment_date?, notes? }
  r.patch('/:id', async (c) => {
    const vendorId = c.get('vendorId')
    const order = await findOrder(db, vendorId, uuidOr404(c.req.param('id'), 'Order'))
    if (!order) throw notFound('Order')
    const b = await jsonBody(c)
    const set: Partial<typeof orders.$inferInsert> = { updated_at: new Date() }
    if (b.status !== undefined) {
      if (!ORDER_STATUSES.includes(b.status)) throw bad('Unknown order status')
      set.status = b.status
    }
    if (b.next_payment_date !== undefined) {
      if (b.next_payment_date && !isDateOnly(b.next_payment_date)) throw bad('next_payment_date must be a date like 2026-10-31')
      set.next_payment_date = b.next_payment_date || null
    }
    if (b.notes !== undefined) set.notes = str(b.notes).trim() || null

    const cancelling = set.status === 'cancelled' && order.status !== 'cancelled'
    const toCancel = cancelling
      ? await db.select().from(payments).where(and(eq(payments.order_id, order.id), eq(payments.status, 'pending')))
      : []
    // best-effort: stop customers paying a cancelled order via a live link (Pine Labs in stage 2)
    for (const p of toCancel) if (p.pine_link_id) await getPaymentProvider().cancel(p.pine_link_id).catch((e) => console.error('cancel link failed', e))

    await db.transaction(async (tx) => {
      await tx.update(orders).set(set).where(eq(orders.id, order.id))
      if (cancelling) await tx.update(payments).set({ status: 'failed' }).where(and(eq(payments.order_id, order.id), eq(payments.status, 'pending')))
      if (set.status && set.status !== order.status) await logEvent(tx, vendorId, 'order', order.id, 'status_changed', { from: order.status, to: set.status })
    })
    const [view] = await orderViews(db, [(await findOrder(db, vendorId, order.id))!])
    return c.json(view)
  })

  // POST /orders/:id/payments  { amount, method, date?, notes? }  (manual payment)
  r.post('/:id/payments', async (c) => {
    const vendorId = c.get('vendorId')
    const order = await findOrder(db, vendorId, uuidOr404(c.req.param('id'), 'Order'))
    if (!order) throw notFound('Order')
    const b = await jsonBody(c)
    const amount = Math.round(Number(b.amount))
    if (!Number.isFinite(amount) || amount <= 0) throw bad('Enter an amount greater than zero')
    if (!MANUAL_METHODS.includes(b.method)) throw bad('Choose a payment method')
    if (b.date && !isDateOnly(b.date)) throw bad('date must be like 2026-10-31')
    if (order.status === 'cancelled') throw bad('This order is cancelled', 'order_cancelled')
    const [view0] = await orderViews(db, [order])
    if (amount > view0.due) throw bad(`That's more than the ${formatINR(view0.due)} due`, 'overpayment')

    const when = b.date ? new Date(`${b.date}T12:00:00+05:30`) : new Date()
    const p = await db.transaction(async (tx) => {
      const [p] = await tx.insert(payments).values({
        order_id: order.id, vendor_id: vendorId, amount, method: b.method, status: 'paid', notes: str(b.notes).trim() || null, date: when,
      }).returning()
      await logEvent(tx, vendorId, 'payment', p.id, 'paid', { order_id: order.id, amount, method: p.method })
      await logEvent(tx, vendorId, 'order', order.id, 'payment_received', { amount, method: p.method })
      await recomputeOrderStatus(tx, vendorId, order.id)
      return p
    })
    return c.json({ payment_id: p.id, ...paymentView(p) }, 201)
  })

  // POST /orders/:id/payment-link  { amount?, description? }
  r.post('/:id/payment-link', async (c) => {
    const vendorId = c.get('vendorId')
    const order = await findOrder(db, vendorId, uuidOr404(c.req.param('id'), 'Order'))
    if (!order) throw notFound('Order')
    const b = await jsonBody(c)
    const [view] = await orderViews(db, [order])
    const amount = b.amount ? Math.round(Number(b.amount)) : view.due
    if (!Number.isFinite(amount) || amount <= 0) throw bad('Nothing is due on this order', 'nothing_due')
    if (amount > view.due) throw bad("That's more than the amount due", 'overpayment')
    if (order.status === 'cancelled') throw bad('This order is cancelled', 'order_cancelled')

    const link = await getPaymentProvider().create({
      orderId: order.id, orderNumber: order.order_number, amount, description: str(b.description) || undefined,
      customer: { name: order.client_name, phone: order.client_phone },
    })
    await db.transaction(async (tx) => {
      const [p] = await tx.insert(payments).values({
        order_id: order.id, vendor_id: vendorId, amount, method: 'pine_labs', status: 'pending',
        pine_link_id: link.link_id, pine_link_url: link.link_url, notes: str(b.description) || null,
      }).returning()
      await logEvent(tx, vendorId, 'payment', p.id, 'link_sent', { order_id: order.id, amount })
      await logEvent(tx, vendorId, 'order', order.id, 'payment_link_sent', { amount })
      if (order.status === 'new') {
        await tx.update(orders).set({ status: 'advance_pending', updated_at: new Date() }).where(eq(orders.id, order.id))
        await logEvent(tx, vendorId, 'order', order.id, 'status_changed', { from: 'new', to: 'advance_pending' })
      }
    })
    return c.json({ link_id: link.link_id, link_url: link.link_url, short_url: link.short_url, amount, expires_at: link.expires_at }, 201)
  })

  // POST /orders/:id/payment-link/resend — re-send the SMS/email for the live link (PRD "Send Overdue Reminder" via Pine Labs)
  r.post('/:id/payment-link/resend', async (c) => {
    const vendorId = c.get('vendorId')
    const order = await findOrder(db, vendorId, uuidOr404(c.req.param('id'), 'Order'))
    if (!order) throw notFound('Order')
    const [link] = await db.select().from(payments).where(and(eq(payments.order_id, order.id), eq(payments.status, 'pending'), eq(payments.method, 'pine_labs'))).orderBy(desc(payments.created_at)).limit(1)
    if (!link?.pine_link_id) throw bad('There is no open payment link to resend. Create one first.', 'no_pending_link')
    if (!isStubLinkId(link.pine_link_id)) await pineClient().resend_payment_link_notification(link.pine_link_id)
    await logEvent(db, vendorId, 'order', order.id, 'payment_link_resent', { amount: link.amount })
    return c.json({ ok: true, provider: isStubLinkId(link.pine_link_id) ? 'stub' : 'pine_labs' })
  })

  // POST /orders/:id/expenses  { description, amount, date? }
  r.post('/:id/expenses', async (c) => {
    const vendorId = c.get('vendorId')
    const order = await findOrder(db, vendorId, uuidOr404(c.req.param('id'), 'Order'))
    if (!order) throw notFound('Order')
    const b = await jsonBody(c)
    const description = str(b.description).trim()
    const amount = Math.round(Number(b.amount))
    if (!description) throw bad('Describe the expense')
    if (!Number.isFinite(amount) || amount <= 0) throw bad('Enter an amount greater than zero')
    if (b.date && !isDateOnly(b.date)) throw bad('date must be like 2026-10-31')
    const e = await db.transaction(async (tx) => {
      const [e] = await tx.insert(expenses).values({ order_id: order.id, vendor_id: vendorId, description, amount, date: b.date || todayISO() }).returning()
      await logEvent(tx, vendorId, 'order', order.id, 'expense_added', { description, amount })
      await tx.update(orders).set({ updated_at: new Date() }).where(eq(orders.id, order.id))
      return e
    })
    return c.json({ expense_id: e.id, ...expenseView(e) }, 201)
  })

  return r
}
export type { OrderView }
