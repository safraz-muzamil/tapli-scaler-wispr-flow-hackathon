// Lead Machine funnel, Ad Links, Expenses summary — read-only roll-ups over leads/orders/expenses/page_events.
import { Hono } from 'hono'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { DB } from '../db/client'
import { expenses, leads, orders, page_events, vendors } from '../db/schema'
import { config } from '../config'
import { isUuid } from '../lib/errors'
import type { AppEnv } from '../middleware/auth'
import { dateInTz, expenseView, leadViews, orderViews } from '../services/domain'

const CHANNELS = ['instagram', 'facebook', 'whatsapp', 'google', 'website', 'qr']
const FIRST = ['booknow', 'ai_call', 'manual']

export function insightRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  /** per-source rollup: leads, quoted, converted, value (sum of non-cancelled order totals from converted leads) */
  async function sourceStats(vendorId: string) {
    const ls = await leadViews(db, await db.select().from(leads).where(and(eq(leads.vendor_id, vendorId), isNull(leads.deleted_at))))
    const os = await db.select().from(orders).where(eq(orders.vendor_id, vendorId))
    const orderById = new Map(os.map((o) => [o.id, o]))
    const m = new Map<string, { leads: number; quoted: number; converted: number; value: number }>()
    for (const l of ls) {
      const e = m.get(l.source) ?? { leads: 0, quoted: 0, converted: 0, value: 0 }
      e.leads++
      if (l.quote_id) e.quoted++
      if (l.status === 'converted') {
        e.converted++
        const o = l.order_id ? orderById.get(l.order_id) : undefined
        if (o && o.status !== 'cancelled') e.value += o.total_amount
      }
      m.set(l.source, e)
    }
    return m
  }

  // GET /lead-machine/stats
  r.get('/lead-machine/stats', async (c) => {
    const vendorId = c.get('vendorId')
    const m = await sourceStats(vendorId)
    const web = [...m.entries()].filter(([k]) => k === 'booknow' || k.startsWith('ad:'))
    const sum = (f: (v: { leads: number; quoted: number; converted: number }) => number) => web.reduce((s, [, v]) => s + f(v), 0)
    const pe = await db.select({ event: page_events.event, n: sql<number>`count(*)::int` }).from(page_events).where(eq(page_events.vendor_id, vendorId)).groupBy(page_events.event)
    const n = (ev: string) => pe.find((p) => p.event === ev)?.n ?? 0
    const by_source = [...m.entries()].map(([source, v]) => ({ source, ...v })).sort((a, b) => {
      const ia = FIRST.indexOf(a.source), ib = FIRST.indexOf(b.source)
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
      return b.leads - a.leads
    })
    return c.json({
      funnel: { opened: n('page_open'), started: n('form_start'), submitted: sum((v) => v.leads), quoted: sum((v) => v.quoted), converted: sum((v) => v.converted) },
      by_source,
    })
  })

  // GET /ad-links
  r.get('/ad-links', async (c) => {
    const vendorId = c.get('vendorId')
    const [v] = await db.select({ slug: vendors.slug }).from(vendors).where(eq(vendors.id, vendorId))
    const m = await sourceStats(vendorId)
    const base_url = `${config.appUrl}/b/${v.slug}`
    return c.json({
      vendor_slug: v.slug, base_url,
      channels: CHANNELS.map((utm) => {
        const s = m.get(`ad:${utm}`) ?? { leads: 0, converted: 0, value: 0 }
        return { channel: utm, utm_source: utm, full_url: `${base_url}?utm_source=${utm}`, leads_count: s.leads, converted_count: s.converted, revenue: s.value }
      }),
    })
  })

  // GET /expenses?order_id=
  r.get('/expenses', async (c) => {
    const vendorId = c.get('vendorId')
    const orderId = c.req.query('order_id')
    const all = await orderViews(db, await db.select().from(orders).where(eq(orders.vendor_id, vendorId)))
    const chosen = all.filter((o) => o.status !== 'cancelled' && (!orderId || (isUuid(orderId) && o.id === orderId)))
    const exps = await db.select().from(expenses).where(eq(expenses.vendor_id, vendorId))
    const pct = (profit: number, revenue: number) => (revenue ? Math.round((profit / revenue) * 1000) / 10 : 0)
    const by_order = chosen.sort((a, b) => b.order_number - a.order_number).map((o) => ({
      order_id: o.id, order_number: o.order_number, order_date: dateInTz(o.created_at), client_name: o.client_name, service: o.service,
      revenue: o.total_amount, expenses_total: o.expenses_total, profit: o.total_amount - o.expenses_total, margin_pct: pct(o.total_amount - o.expenses_total, o.total_amount),
      expenses: exps.filter((e) => e.order_id === o.id).sort((a, b) => b.date.localeCompare(a.date)).map(expenseView),
    }))
    const total_revenue = by_order.reduce((s, o) => s + o.revenue, 0)
    const total_expenses = by_order.reduce((s, o) => s + o.expenses_total, 0)
    return c.json({ summary: { total_revenue, total_expenses, net_profit: total_revenue - total_expenses, margin_pct: pct(total_revenue - total_expenses, total_revenue) }, by_order })
  })
  return r
}
