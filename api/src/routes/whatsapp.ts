// Ready-to-open wa.me links for customer actions. Generating a link sends nothing (WhatsApp opens on the vendor's phone).
//   GET /leads/:id/whatsapp?template=send_price                    "Send Price"  (needs a saved price)
//   GET /orders/:id/whatsapp?template=payment_reminder|order_done  "Send Reminder" (default) / "Order Done"
import { Hono } from 'hono'
import { and, desc, eq } from 'drizzle-orm'
import type { DB } from '../db/client'
import { payments, quotes } from '../db/schema'
import { bad, notFound, uuidOr404 } from '../lib/errors'
import type { AppEnv } from '../middleware/auth'
import { findLead, findOrder, orderViews } from '../services/domain'
import { LEAD_TEMPLATES, ORDER_TEMPLATES, orderUrl, quoteUrl, templates, toMessage, type LeadTemplate, type OrderTemplate } from '../services/whatsapp'

export function whatsappRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  r.get('/leads/:id/whatsapp', async (c) => {
    const vendorId = c.get('vendorId')
    const lead = await findLead(db, vendorId, uuidOr404(c.req.param('id'), 'Lead'))
    if (!lead) throw notFound('Lead')
    const requested = c.req.query('template')
    if (requested && !LEAD_TEMPLATES.includes(requested as LeadTemplate)) throw bad(`template must be one of: ${LEAD_TEMPLATES.join(', ')}`)
    const [q] = await db.select().from(quotes).where(eq(quotes.lead_id, lead.id)).orderBy(desc(quotes.created_at), desc(quotes.number)).limit(1)
    if (!q) throw bad('Add a price before sending it', 'no_quote')
    const message = templates.sendPrice({ name: lead.name, service: lead.service, amount: q.total_amount, link: quoteUrl(q.token) })
    return c.json(toMessage('send_price', lead.phone, message))
  })

  r.get('/orders/:id/whatsapp', async (c) => {
    const vendorId = c.get('vendorId')
    const order = await findOrder(db, vendorId, uuidOr404(c.req.param('id'), 'Order'))
    if (!order) throw notFound('Order')
    const requested = c.req.query('template')
    if (requested && !ORDER_TEMPLATES.includes(requested as OrderTemplate)) throw bad(`template must be one of: ${ORDER_TEMPLATES.join(', ')}`)
    const template = (requested as OrderTemplate | undefined) ?? 'payment_reminder'

    if (template === 'order_done') return c.json(toMessage(template, order.client_phone, templates.orderDone({ name: order.client_name, service: order.service })))

    const [view] = await orderViews(db, [order])
    if (view.due <= 0) throw bad('Nothing is due on this order', 'nothing_due')
    // prefer the live Pine Labs link; otherwise the bill page (which has Pay Now)
    const [link] = await db.select().from(payments).where(and(eq(payments.order_id, order.id), eq(payments.status, 'pending'))).orderBy(desc(payments.created_at)).limit(1)
    const message = templates.paymentReminder({ name: order.client_name, due: view.due, link: link?.pine_link_url ?? orderUrl(order.token) })
    return c.json(toMessage(template, order.client_phone, message))
  })
  return r
}
