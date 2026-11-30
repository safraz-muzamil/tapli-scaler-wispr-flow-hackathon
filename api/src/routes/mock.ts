// Demo-only helpers behind ENABLE_MOCK_ROUTES. The frontend's "Simulate paid" button calls this to stand in
// for the Pine Labs webhook/poller until stage 2. Never mounted in production.
import { Hono } from 'hono'
import { and, desc, eq } from 'drizzle-orm'
import type { DB } from '../db/client'
import { payments } from '../db/schema'
import { bad, notFound, uuidOr404 } from '../lib/errors'
import { config } from '../config'
import { newToken } from '../lib/token'
import type { AppEnv } from '../middleware/auth'
import { logEvent, recomputeOrderStatus } from '../services/domain'
import { markPaymentPaid } from '../services/payments'

export function mockRoutes(db: DB) {
  const r = new Hono<AppEnv>()
  r.post('/payments/:id/settle', async (c) => {
    const vendorId = c.get('vendorId')
    const id = uuidOr404(c.req.param('id'), 'Payment')
    const [p] = await db.select().from(payments).where(and(eq(payments.id, id), eq(payments.vendor_id, vendorId)))
    if (!p) throw notFound('Payment')
    await markPaymentPaid(db, p, `PL${newToken('', 9)}`)
    return c.json({ ok: true }, 201)
  })
  return r
}

// ---------------------------------------------------------------------------------------------
// UNAUTHENTICATED demo checkout (what the customer's quote/invoice page calls for "Accept & Pay" /
// "Pay Now" until Pine Labs is live). These move money state without a gateway, so they are only
// mounted when ENABLE_MOCK_ROUTES=true and must stay off in production.
// ---------------------------------------------------------------------------------------------
import { leads, orders, quotes } from '../db/schema'
import { jsonBody } from '../lib/body'
import { orderViews } from '../services/domain'
import { convertLeadToOrder } from '../services/orders'
import { rateLimit } from '../middleware/rateLimit'

export function mockPublicRoutes(db: DB) {
  const r = new Hono()
  r.use('*', rateLimit('mock-pay', 30))

  // POST /mock/public/quote/:token/accept -> converts the lead, opens a pending ~30% advance link
  r.post('/quote/:token/accept', async (c) => {
    const [q] = await db.select().from(quotes).where(eq(quotes.token, c.req.param('token')))
    if (!q) throw notFound('Quote')
    const [lead] = await db.select().from(leads).where(eq(leads.id, q.lead_id))
    if (!lead || lead.deleted_at) throw notFound('Quote')
    const order = await convertLeadToOrder(db, q.vendor_id, lead)
    const [view] = await orderViews(db, [order])
    let [pending] = (await db.select().from(payments).where(and(eq(payments.order_id, order.id), eq(payments.status, 'pending'))).orderBy(desc(payments.created_at))).slice(0, 1)
    if (!pending && view.due > 0) {
      const advance = Math.min(view.due, Math.round((order.total_amount * 0.3) / 100) * 100)
      const id = `plink_${newToken('', 10)}`
      ;[pending] = await db.insert(payments).values({
        order_id: order.id, vendor_id: order.vendor_id, amount: advance, method: 'pine_labs', status: 'pending', pine_link_id: id, pine_link_url: `${config.appUrl}/pay/stub/${id}`,
      }).returning()
      await logEvent(db, order.vendor_id, 'order', order.id, 'payment_link_sent', { amount: advance })
    }
    if (order.status === 'new') await db.update(orders).set({ status: 'advance_pending', updated_at: new Date() }).where(eq(orders.id, order.id))
    return c.json({ order_token: order.token, amount: pending?.amount ?? 0, total: order.total_amount }, 201)
  })

  // POST /mock/public/order/:token/pay  { amount? } -> settles the pending link, or pays `amount`/the balance
  r.post('/order/:token/pay', async (c) => {
    const [o] = await db.select().from(orders).where(eq(orders.token, c.req.param('token')))
    if (!o) throw notFound('Invoice')
    const [view] = await orderViews(db, [o])
    if (o.status === 'cancelled' || view.due <= 0) throw bad('Nothing is due on this invoice', 'nothing_due')
    const b = await jsonBody(c)
    const ref = `PL${newToken('', 9)}`
    await db.transaction(async (tx) => {
      const [pending] = await tx.select().from(payments).where(and(eq(payments.order_id, o.id), eq(payments.status, 'pending'))).orderBy(desc(payments.created_at)).limit(1)
      let p
      if (pending) {
        ;[p] = await tx.update(payments).set({ status: 'paid', reference: ref, date: new Date() }).where(eq(payments.id, pending.id)).returning()
      } else {
        const amount = b.amount ? Math.min(view.due, Math.round(Number(b.amount))) : view.due
        ;[p] = await tx.insert(payments).values({ order_id: o.id, vendor_id: o.vendor_id, amount, method: 'pine_labs', status: 'paid', reference: ref }).returning()
      }
      await logEvent(tx, o.vendor_id, 'payment', p.id, 'paid', { order_id: o.id, amount: p.amount, method: 'pine_labs' })
      await logEvent(tx, o.vendor_id, 'order', o.id, 'payment_received', { amount: p.amount, method: 'pine_labs' })
      await recomputeOrderStatus(tx, o.vendor_id, o.id)
    })
    return c.json({ ok: true }, 201)
  })
  return r
}
