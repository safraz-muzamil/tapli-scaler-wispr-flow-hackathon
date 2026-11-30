// Customer-facing endpoints (no auth): Book Now page, quote view, invoice view, funnel tracking.
// Tokens/slugs are the only credential, so every lookup is by an unguessable token and responses
// carry only what the customer page needs (never ids, emails or other vendors' data).
import { Hono } from 'hono'
import { and, asc, desc, eq, isNull } from 'drizzle-orm'
import type { DB } from '../db/client'
import { leads, orders, page_events, payments, quotes, vendors } from '../db/schema'
import { config } from '../config'
import { bad, notFound } from '../lib/errors'
import { jsonBody, str } from '../lib/body'
import { discountAmount } from '../lib/money'
import { isDateOnly, todayISO } from '../lib/dates'
import { normalizePhone } from '../lib/phone'
import { rateLimit } from '../middleware/rateLimit'
import { logEvent, orderViews, upsertClient } from '../services/domain'
import { convertLeadToOrder } from '../services/orders'
import { getPaymentProvider } from '../services/payment-links'
import { ApiError } from '../lib/errors'

const vendorBlock = (v: typeof vendors.$inferSelect) => ({
  business_name: v.business_name, phone: v.phone, logo_url: v.logo_url, brand_color: v.brand_color ?? '#2547E8',
})
const clean = (s: unknown, max: number) => str(s).trim().slice(0, max)
/** utm_source -> a safe channel slug ("Instagram " -> "instagram"), or null */
const channel = (s: unknown) => clean(s, 40).toLowerCase().replace(/[^a-z0-9_-]/g, '') || null

/** Placeholder checkout URL shown while Pine Labs isn't connected (stage 2 replaces it with the real link). */
const checkoutAvailable = () => config.pine.enabled || config.enableMockRoutes
const stubCheckoutUrl = (token: string) => `${config.appUrl}/pay/stub/${token}`


/** Reuse a live pending link for this amount, otherwise create one with the active provider (Pine Labs, or the stub). */
async function ensurePaymentLink(db: DB, order: typeof orders.$inferSelect, wanted: number) {
  const [view] = await orderViews(db, [order])
  if (order.status === 'cancelled' || view.due <= 0) throw bad('Nothing is due on this invoice', 'nothing_due')
  const amount = Math.min(wanted, view.due)
  const [live] = await db.select().from(payments).where(and(eq(payments.order_id, order.id), eq(payments.status, 'pending'), eq(payments.method, 'pine_labs'))).orderBy(desc(payments.created_at)).limit(1)
  if (live?.pine_link_url && live.amount === amount) return { amount, link_url: live.pine_link_url }
  const link = await getPaymentProvider().create({ orderId: order.id, orderNumber: order.order_number, amount, customer: { name: order.client_name, phone: order.client_phone } })
  await db.transaction(async (tx) => {
    const [p] = await tx.insert(payments).values({ order_id: order.id, vendor_id: order.vendor_id, amount, method: 'pine_labs', status: 'pending', pine_link_id: link.link_id, pine_link_url: link.link_url }).returning()
    await logEvent(tx, order.vendor_id, 'payment', p.id, 'link_sent', { order_id: order.id, amount })
    await logEvent(tx, order.vendor_id, 'order', order.id, 'payment_link_sent', { amount })
    if (order.status === 'new') {
      await tx.update(orders).set({ status: 'advance_pending', updated_at: new Date() }).where(eq(orders.id, order.id))
      await logEvent(tx, order.vendor_id, 'order', order.id, 'status_changed', { from: 'new', to: 'advance_pending' })
    }
  })
  return { amount, link_url: link.link_url }
}

export function publicRoutes(db: DB) {
  const r = new Hono()
  const vendorBySlug = async (slug: string) => (await db.select().from(vendors).where(eq(vendors.slug, slug)))[0]

  // GET /public/vendor/:slug
  r.get('/public/vendor/:slug', async (c) => {
    const v = await vendorBySlug(c.req.param('slug'))
    if (!v) throw notFound('Vendor')
    return c.json({
      business_name: v.business_name, logo_url: v.logo_url, brand_color: v.brand_color ?? '#2547E8',
      welcome_message: v.welcome_message, services: (v.services ?? []).map((s) => s.name), phone: v.phone,
    })
  })

  // POST /public/enquiry/:slug?utm_source&utm_medium&utm_campaign
  r.post('/public/enquiry/:slug', rateLimit('enquiry', 8), async (c) => {
    const v = await vendorBySlug(c.req.param('slug'))
    if (!v) throw notFound('Vendor')
    const b = await jsonBody(c)
    const name = clean(b.name, 100)
    const phone = normalizePhone(b.phone)
    const service = clean(b.service, 120)
    if (name.length < 2) throw bad('Please enter your name')
    if (!phone) throw bad('Enter a valid 10-digit WhatsApp number')
    if (!service) throw bad('Please choose a service')
    if (!(v.services ?? []).some((s) => s.name === service)) throw bad('Please choose a service from the list')
    if (b.preferred_date && (!isDateOnly(b.preferred_date) || b.preferred_date < todayISO())) throw bad('Preferred date must be today or later')
    if (str(b.details).length > 300) throw bad('Details can be at most 300 characters')

    const utm = channel(c.req.query('utm_source'))
    const lead = await db.transaction(async (tx) => {
      const [l] = await tx.insert(leads).values({
        vendor_id: v.id, name, phone, service, status: 'new', source: utm ? `ad:${utm}` : 'booknow',
        event_date: b.preferred_date || null, notes: clean(b.details, 300) || null,
        utm_source: utm, utm_medium: clean(c.req.query('utm_medium'), 60) || null, utm_campaign: clean(c.req.query('utm_campaign'), 100) || null,
      }).returning()
      await upsertClient(tx, v.id, name, phone)
      await logEvent(tx, v.id, 'lead', l.id, 'created', { source: l.source })
      return l
    })
        return c.json({ message: 'Enquiry received' }, 201)
  })

  // POST /lead-machine/track  { vendor_slug, event: page_open|form_start, utm_source?, referrer? }  -> 204
  r.post('/lead-machine/track', rateLimit('track', 120), async (c) => {
    const b = await jsonBody(c)
    if (b.event !== 'page_open' && b.event !== 'form_start') throw bad('Unknown event')
    const v = await vendorBySlug(str(b.vendor_slug))
    // unknown slug: answer 204 anyway so the endpoint can't be used to probe which slugs exist
    if (v) await db.insert(page_events).values({ vendor_id: v.id, event: b.event, utm_source: channel(b.utm_source), referrer: clean(b.referrer, 300) || null })
    return c.body(null, 204)
  })

  // GET /public/quote/:token
  r.get('/public/quote/:token', async (c) => {
    const [q] = await db.select().from(quotes).where(eq(quotes.token, c.req.param('token')))
    if (!q) throw notFound('Quote')
    const [lead] = await db.select().from(leads).where(and(eq(leads.id, q.lead_id), isNull(leads.deleted_at)))
    if (!lead) throw notFound('Quote')
    const [v] = await db.select().from(vendors).where(eq(vendors.id, q.vendor_id))
    let status = (q.status ?? 'draft') as 'draft' | 'sent' | 'accepted' | 'expired'
    if (status === 'draft') {
      // first customer view = the quote has been delivered
      status = 'sent'
      await db.update(quotes).set({ status }).where(eq(quotes.id, q.id))
      await logEvent(db, q.vendor_id, 'lead', lead.id, 'quote_viewed', { quote_id: q.id })
    }
    return c.json({
      vendor: vendorBlock(v),
      quote: {
        number: `Q-${q.number}`, date: q.created_at, items: q.items, subtotal: q.subtotal,
        discount: q.discount_type ? { type: q.discount_type, value: q.discount_value ?? 0, amount: discountAmount(q.subtotal, q.discount_type, q.discount_value) } : null,
        total: q.total_amount, notes: q.notes, status,
      },
      client: { name: lead.name, phone: lead.phone },
      payment_link_url: checkoutAvailable() && status !== 'expired' ? stubCheckoutUrl(q.token) : null,
    })
  })

  // GET /public/order/:token
  r.get('/public/order/:token', async (c) => {
    const [o] = await db.select().from(orders).where(eq(orders.token, c.req.param('token')))
    if (!o) throw notFound('Invoice')
    const [view] = await orderViews(db, [o])
    const [v] = await db.select().from(vendors).where(eq(vendors.id, o.vendor_id))
    const [q] = o.quote_id ? await db.select().from(quotes).where(eq(quotes.id, o.quote_id)) : []
    const pays = (await db.select().from(payments).where(eq(payments.order_id, o.id)).orderBy(asc(payments.date))).filter((p) => p.status !== 'failed')
    const pending = pays.filter((p) => p.status === 'pending').at(-1)
    return c.json({
      vendor: vendorBlock(v),
      order: {
        number: o.order_number, date: o.created_at, items: q?.items ?? [], subtotal: q?.subtotal ?? o.total_amount,
        discount: q?.discount_type ? { type: q.discount_type, value: q.discount_value ?? 0, amount: discountAmount(q.subtotal, q.discount_type, q.discount_value) } : null,
        total: o.total_amount, status: o.status,
      },
      client: { name: o.client_name, phone: o.client_phone },
      payments: pays.map((p) => ({ date: p.date, amount: p.amount, method: p.method, status: p.status })),
      balance_due: view.due,
      payment_link_url: view.due > 0 && checkoutAvailable() ? pending?.pine_link_url ?? stubCheckoutUrl(o.token) : null,
    })
  })

  // POST /public/quote/:token/accept  — customer accepts: lead becomes an order and a ~30% advance payment link is opened.
  // Response: { order_token, amount, total, payment_link_url } → the page redirects the customer to payment_link_url.
  r.post('/public/quote/:token/accept', rateLimit('accept', 10), async (c) => {
    const [q] = await db.select().from(quotes).where(eq(quotes.token, c.req.param('token')))
    if (!q) throw notFound('Quote')
    const [lead] = await db.select().from(leads).where(and(eq(leads.id, q.lead_id), isNull(leads.deleted_at)))
    if (!lead) throw notFound('Quote')
    const order = await convertLeadToOrder(db, q.vendor_id, lead)
    const advance = Math.round((order.total_amount * 0.3) / 100) * 100
    const link = await ensurePaymentLink(db, order, advance >= 100 ? advance : order.total_amount)
    return c.json({ order_token: order.token, amount: link.amount, total: order.total_amount, payment_link_url: link.link_url }, 201)
  })

  // POST /public/order/:token/pay-link — "Pay Now": opens (or reuses) a payment link for the pending amount, else the balance.
  r.post('/public/order/:token/pay-link', rateLimit('paylink', 10), async (c) => {
    const [o] = await db.select().from(orders).where(eq(orders.token, c.req.param('token')))
    if (!o) throw notFound('Invoice')
    const [pending] = await db.select().from(payments).where(and(eq(payments.order_id, o.id), eq(payments.status, 'pending'), eq(payments.method, 'pine_labs'))).orderBy(desc(payments.created_at)).limit(1)
    const [view] = await orderViews(db, [o])
    const link = await ensurePaymentLink(db, o, pending?.amount ?? view.due)
    return c.json({ amount: link.amount, payment_link_url: link.link_url }, 201)
  })

  return r
}
