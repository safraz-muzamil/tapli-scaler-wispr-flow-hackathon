import { Hono } from 'hono'
import { and, count, desc, eq, ilike, isNull, or } from 'drizzle-orm'
import type { DB } from '../db/client'
import { events, leads, orders, quotes } from '../db/schema'
import { bad, notFound, uuidOr404 } from '../lib/errors'
import { intOr, jsonBody, str } from '../lib/body'
import { isDateOnly, todayISO } from '../lib/dates'
import { normalizePhone } from '../lib/phone'
import { newToken } from '../lib/token'
import { discountAmount } from '../lib/money'
import { config } from '../config'
import type { AppEnv } from '../middleware/auth'
import { convertLeadToOrder } from '../services/orders'
import { eventView, findLead, leadViews, logEvent, orderViews, quoteView, upsertClient } from '../services/domain'

const LEAD_STATUSES = ['new', 'follow_up', 'quoted', 'ready', 'lost', 'draft', 'converted'] as const

export function leadRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  // GET /leads?status&search&page&limit
  r.get('/', async (c) => {
    const vendorId = c.get('vendorId')
    const status = c.req.query('status')
    const search = (c.req.query('search') ?? '').trim()
    const page = Math.max(1, intOr(c.req.query('page'), 1))
    const limit = Math.min(500, Math.max(1, intOr(c.req.query('limit'), 200)))

    const conds = [eq(leads.vendor_id, vendorId), isNull(leads.deleted_at)]
    if (status && status !== 'all') conds.push(eq(leads.status, status))
    if (search) {
      const like = `%${search.replace(/[%_\\]/g, '\\$&')}%`
      const digits = search.replace(/\D/g, '')
      const parts = [ilike(leads.name, like), ilike(leads.service, like)]
      if (digits.length >= 3) parts.push(ilike(leads.phone, `%${digits}%`))
      conds.push(or(...parts)!)
    }
    const where = and(...conds)
    const [{ total }] = await db.select({ total: count() }).from(leads).where(where)
    const rows = await db.select().from(leads).where(where).orderBy(desc(leads.created_at)).limit(limit).offset((page - 1) * limit)
    return c.json({ leads: await leadViews(db, rows), total, page })
  })

  // POST /leads
  r.post('/', async (c) => {
    const vendorId = c.get('vendorId')
    const b = await jsonBody(c)
    const name = str(b.name).trim()
    const phone = normalizePhone(b.phone)
    const draft = b.status === 'draft'
    const service = str(b.service).trim() || null
    if (name.length < 2) throw bad('Name must be at least 2 characters')
    if (!phone) throw bad('Enter a valid 10-digit phone number')
    if (!draft && !service) throw bad('Service is required')
    if (b.event_date && (!isDateOnly(b.event_date) || b.event_date < todayISO())) throw bad('Event date must be today or later')
    if (str(b.notes).length > 500) throw bad('Notes can be at most 500 characters')

    const lead = await db.transaction(async (tx) => {
      const [l] = await tx.insert(leads).values({
        vendor_id: vendorId, name, phone, service, status: draft ? 'draft' : 'new', source: 'manual',
        event_date: b.event_date || null, notes: str(b.notes) || null,
      }).returning()
      await upsertClient(tx, vendorId, name, phone)
      await logEvent(tx, vendorId, 'lead', l.id, 'created', { source: 'manual' })
      return l
    })
    const [view] = await leadViews(db, [lead])
    return c.json(view, 201)
  })

  // GET /leads/:id  (lead + quotes + events)
  r.get('/:id', async (c) => {
    const vendorId = c.get('vendorId')
    const lead = await findLead(db, vendorId, uuidOr404(c.req.param('id'), 'Lead'))
    if (!lead) throw notFound('Lead')
    const [view] = await leadViews(db, [lead])
    const qs = await db.select().from(quotes).where(eq(quotes.lead_id, lead.id)).orderBy(desc(quotes.created_at), desc(quotes.number))
    const evs = await db.select().from(events).where(and(eq(events.entity_type, 'lead'), eq(events.entity_id, lead.id))).orderBy(desc(events.created_at))
    return c.json({ ...view, quotes: qs.map(quoteView), events: evs.map(eventView) })
  })

  // PATCH /leads/:id
  r.patch('/:id', async (c) => {
    const vendorId = c.get('vendorId')
    const lead = await findLead(db, vendorId, uuidOr404(c.req.param('id'), 'Lead'))
    if (!lead) throw notFound('Lead')
    const b = await jsonBody(c)
    const set: Partial<typeof leads.$inferInsert> = { updated_at: new Date() }

    if (b.name !== undefined) {
      if (str(b.name).trim().length < 2) throw bad('Name must be at least 2 characters')
      set.name = str(b.name).trim()
    }
    if (b.phone !== undefined) {
      const p = normalizePhone(b.phone)
      if (!p) throw bad('Enter a valid 10-digit phone number')
      set.phone = p
    }
    for (const k of ['service', 'notes'] as const) if (b[k] !== undefined) set[k] = str(b[k]).trim() || null
    for (const k of ['event_date', 'follow_up_date'] as const) {
      if (b[k] === undefined) continue
      if (b[k] && !isDateOnly(b[k])) throw bad(`${k} must be a date like 2026-10-31`)
      set[k] = b[k] || null
    }
    if (b.status !== undefined) {
      if (!LEAD_STATUSES.includes(b.status)) throw bad('Unknown lead status')
      set.status = b.status
    }

    await db.transaction(async (tx) => {
      await tx.update(leads).set(set).where(eq(leads.id, lead.id))
      if (set.phone && set.phone !== lead.phone) await upsertClient(tx, vendorId, set.name ?? lead.name, set.phone)
      if (set.status && set.status !== lead.status) await logEvent(tx, vendorId, 'lead', lead.id, 'status_changed', { from: lead.status, to: set.status })
      else await logEvent(tx, vendorId, 'lead', lead.id, 'updated')
    })
    const fresh = await findLead(db, vendorId, lead.id)
    const [view] = await leadViews(db, [fresh!])
    return c.json(view)
  })

  // DELETE /leads/:id  (soft delete)
  r.delete('/:id', async (c) => {
    const vendorId = c.get('vendorId')
    const lead = await findLead(db, vendorId, uuidOr404(c.req.param('id'), 'Lead'))
    if (!lead) throw notFound('Lead')
    await db.update(leads).set({ deleted_at: new Date(), updated_at: new Date() }).where(eq(leads.id, lead.id))
    return c.json({ ok: true })
  })

  // POST /leads/:id/quotes
  r.post('/:id/quotes', async (c) => {
    const vendorId = c.get('vendorId')
    const lead = await findLead(db, vendorId, uuidOr404(c.req.param('id'), 'Lead'))
    if (!lead) throw notFound('Lead')
    const b = await jsonBody(c)
    const raw = Array.isArray(b.items) ? b.items : []
    if (raw.length === 0) throw bad('Add at least one item to the quote')
    const items = raw.map((i: any) => {
      const qty = Math.max(1, intOr(i?.qty, 1))
      const rate = Math.max(0, Math.round(Number(i?.rate) || 0))
      return { name: str(i?.name).trim() || 'Custom item', qty, rate, amount: qty * rate }
    })
    const subtotal = items.reduce((s: number, i: { amount: number }) => s + i.amount, 0)
    const d = b.discount && Number(b.discount.value) > 0 && ['flat', 'percent'].includes(b.discount.type) ? b.discount : null
    if (d?.type === 'percent' && d.value > 10_000) throw bad('Discount cannot exceed 100%')
    const total = subtotal - discountAmount(subtotal, d?.type, d ? Math.round(d.value) : null)

    const q = await db.transaction(async (tx) => {
      const [q] = await tx.insert(quotes).values({
        lead_id: lead.id, vendor_id: vendorId, token: newToken('q'), items, subtotal,
        discount_type: d?.type ?? null, discount_value: d ? Math.round(d.value) : null, total_amount: total,
        notes: str(b.notes).trim() || null, status: 'draft',
      }).returning()
      const advance = ['new', 'follow_up', 'draft'].includes(lead.status)
      await tx.update(leads).set({ updated_at: new Date(), ...(advance ? { status: 'quoted' } : {}) }).where(eq(leads.id, lead.id))
      if (advance) await logEvent(tx, vendorId, 'lead', lead.id, 'status_changed', { from: lead.status, to: 'quoted' })
      await logEvent(tx, vendorId, 'lead', lead.id, 'quoted', { amount: total, quote_id: q.id })
      return q
    })
    return c.json({ quote_id: q.id, token: q.token, total_amount: total, public_url: `${config.appUrl}/q/${q.token}`, items }, 201)
  })

  // POST /leads/:id/convert  (latest quote -> order). Idempotent: returns the existing order if already converted.
  r.post('/:id/convert', async (c) => {
    const vendorId = c.get('vendorId')
    const lead = await findLead(db, vendorId, uuidOr404(c.req.param('id'), 'Lead'))
    if (!lead) throw notFound('Lead')

    const order = await convertLeadToOrder(db, vendorId, lead)
    const [view] = await orderViews(db, [order])
    return c.json({ order_id: order.id, ...view }, 201)
  })

  return r
}
