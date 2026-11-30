import { Hono } from 'hono'
import { and, eq } from 'drizzle-orm'
import type { DB } from '../db/client'
import { leads, quotes, vendors } from '../db/schema'
import { notFound, uuidOr404 } from '../lib/errors'
import type { AppEnv } from '../middleware/auth'
import { leadViews, quoteView, vendorView } from '../services/domain'

export function quoteRoutes(db: DB) {
  const r = new Hono<AppEnv>()
  // GET /quotes/:id -> { ...quote, items, lead, vendor }
  r.get('/:id', async (c) => {
    const vendorId = c.get('vendorId')
    const [q] = await db.select().from(quotes).where(and(eq(quotes.id, uuidOr404(c.req.param('id'), 'Quote')), eq(quotes.vendor_id, vendorId)))
    if (!q) throw notFound('Quote')
    const [lead] = await db.select().from(leads).where(eq(leads.id, q.lead_id))
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, vendorId))
    const [leadView] = await leadViews(db, [lead])
    return c.json({ ...quoteView(q), lead: leadView, vendor: vendorView(vendor) })
  })
  return r
}
