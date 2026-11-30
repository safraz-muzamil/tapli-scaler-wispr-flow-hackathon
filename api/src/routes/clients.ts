import { Hono } from 'hono'
import { and, eq, isNull } from 'drizzle-orm'
import type { DB } from '../db/client'
import { clients, leads, orders } from '../db/schema'
import { ApiError, bad, notFound, uuidOr404 } from '../lib/errors'
import { intOr, jsonBody, str } from '../lib/body'
import { normalizePhone } from '../lib/phone'
import { addDaysISO, addMonthsISO, isDateOnly, todayISO } from '../lib/dates'
import type { AppEnv } from '../middleware/auth'
import { leadViews, orderViews } from '../services/domain'
import { buildClientRows } from '../services/old-customers'
import { logEvent } from '../services/domain'

type ClientRow = typeof clients.$inferSelect

export function clientRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  const buildClients = (vendorId: string) => buildClientRows(db, vendorId)

  // GET /clients?search&sort&page&limit
  r.get('/', async (c) => {
    const vendorId = c.get('vendorId')
    const search = (c.req.query('search') ?? '').trim().toLowerCase()
    const sort = c.req.query('sort') ?? 'recent'
    const page = Math.max(1, intOr(c.req.query('page'), 1))
    const limit = Math.min(500, Math.max(1, intOr(c.req.query('limit'), 200)))
    const digits = search.replace(/\D/g, '')
    const all = await buildClients(vendorId)
    const today = todayISO()
    const soonEnd = addDaysISO(today, 30)
    const old = c.req.query('old') === '1'
    const pool = old ? all.filter((x) => x.is_old) : all
    const isDue = (x: (typeof all)[number]) => !!x.call_again_date && x.call_again_date <= today
    const isSoon = (x: (typeof all)[number]) => !!x.call_again_date && x.call_again_date > today && x.call_again_date <= soonEnd
    const counts = { due: pool.filter(isDue).length, soon: pool.filter(isSoon).length, all: pool.length }
    const filter = c.req.query('filter')
    const items = pool
      .filter((x) => (filter === 'due' ? isDue(x) : filter === 'soon' ? isSoon(x) : true))
      .filter((x) => !search || x.name.toLowerCase().includes(search) || (x.address ?? '').toLowerCase().includes(search) || (digits.length >= 3 && x.phone.includes(digits)))
      .sort((a, b) => sort === 'call_again' ? (a.call_again_date ?? '9999').localeCompare(b.call_again_date ?? '9999') : sort === 'name' ? a.name.localeCompare(b.name) : sort === 'business' ? b.total_business - a.total_business : +b.last_activity_at - +a.last_activity_at)
    return c.json({ clients: items.slice((page - 1) * limit, page * limit), total: items.length, page, counts })
  })

  // GET /clients/:id
  r.get('/:id', async (c) => {
    const vendorId = c.get('vendorId')
    const id = uuidOr404(c.req.param('id'), 'Client')
    const client = (await buildClients(vendorId)).find((x) => x.id === id)
    if (!client) throw notFound('Client')
    const [row] = await db.select().from(clients).where(eq(clients.id, id))
    const ls = await db.select().from(leads).where(and(eq(leads.vendor_id, vendorId), eq(leads.phone, client.phone), isNull(leads.deleted_at)))
    const os = await db.select().from(orders).where(and(eq(orders.vendor_id, vendorId), eq(orders.client_phone, client.phone)))
    return c.json({
      ...client,
      leads: (await leadViews(db, ls)).sort((a, b) => +b.created_at - +a.created_at),
      orders: (await orderViews(db, os)).sort((a, b) => +b.created_at - +a.created_at),
      notes: row.notes,
    })
  })

  // PATCH /clients/:id  { name?, phone?, address?, notes? }
  r.patch('/:id', async (c) => {
    const vendorId = c.get('vendorId')
    const id = uuidOr404(c.req.param('id'), 'Client')
    const [client] = await db.select().from(clients).where(and(eq(clients.id, id), eq(clients.vendor_id, vendorId)))
    if (!client) throw notFound('Client')
    const b = await jsonBody(c)
    const set: Partial<ClientRow> = { updated_at: new Date() }
    if (b.name !== undefined) {
      if (str(b.name).trim().length < 2) throw bad('Name must be at least 2 characters')
      set.name = str(b.name).trim()
    }
    if (b.address !== undefined) set.address = str(b.address).trim() || null
    if (b.notes !== undefined) set.notes = str(b.notes).trim() || null
    if (b.call_again_date !== undefined) {
      if (b.call_again_date !== null && !isDateOnly(b.call_again_date)) throw bad('Pick a valid date')
      set.call_again_date = b.call_again_date as string | null
      if (b.call_again_date) set.call_again_off = false
    }
    if (b.reminder_off !== undefined) set.call_again_off = b.reminder_off === true
    if (b.repeat_after_months !== undefined) set.repeat_after_months = Math.min(60, Math.max(1, intOr(b.repeat_after_months, 6)))
    let newPhone: string | null = null
    if (b.phone !== undefined) {
      newPhone = normalizePhone(b.phone)
      if (!newPhone) throw bad('Enter a valid 10-digit phone number')
      if (newPhone !== client.phone) {
        const [clash] = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.vendor_id, vendorId), eq(clients.phone, newPhone)))
        if (clash) throw new ApiError(409, 'Another client already uses that phone number', 'phone_taken')
        set.phone = newPhone
      }
    }
    await db.transaction(async (tx) => {
      await tx.update(clients).set(set).where(eq(clients.id, id))
      if (set.phone) {
        await tx.update(leads).set({ phone: set.phone }).where(and(eq(leads.vendor_id, vendorId), eq(leads.phone, client.phone)))
        await tx.update(orders).set({ client_phone: set.phone }).where(and(eq(orders.vendor_id, vendorId), eq(orders.client_phone, client.phone)))
      }
    })
    return c.json((await buildClients(vendorId)).find((x) => x.id === id))
  })

  // POST /clients/:id/book  { day: 'YYYY-MM-DD', notes? }: a repeat job is booked (by the worker, or by Tapli's call).
  // It becomes a ready job for that day, and the next maintenance call moves to one gap (default 6 months) after it.
  r.post('/:id/book', async (c) => {
    const vendorId = c.get('vendorId')
    const id = uuidOr404(c.req.param('id'), 'Client')
    const [client] = await db.select().from(clients).where(and(eq(clients.id, id), eq(clients.vendor_id, vendorId)))
    if (!client) throw notFound('Client')
    const b = await jsonBody(c)
    const day = b.day
    if (!isDateOnly(day) || day < todayISO()) throw bad('Pick a day from today on')
    const row = (await buildClients(vendorId)).find((x) => x.id === id)
    const months = client.repeat_after_months || 6
    const lead = await db.transaction(async (tx) => {
      const [l] = await tx.insert(leads).values({
        vendor_id: vendorId, name: client.name, phone: client.phone, service: row?.last_job ?? null, status: 'ready', source: 'repeat',
        event_date: day, notes: b.notes ? str(b.notes).trim().slice(0, 500) || null : null,
      }).returning()
      await tx.update(clients).set({ call_again_date: addMonthsISO(day, months), call_again_off: false, updated_at: new Date() }).where(eq(clients.id, id))
      await logEvent(tx, vendorId, 'lead', l.id, 'created', { source: 'repeat' })
      return l
    })
    return c.json({ lead_id: lead.id, day, next_call: addMonthsISO(day, months) }, 201)
  })

  // POST /clients/:id/called  { next_date?: 'YYYY-MM-DD', off?: boolean }: the worker called; set the next date (default another 6 months) or switch the reminder off.
  r.post('/:id/called', async (c) => {
    const vendorId = c.get('vendorId')
    const id = uuidOr404(c.req.param('id'), 'Client')
    const [client] = await db.select().from(clients).where(and(eq(clients.id, id), eq(clients.vendor_id, vendorId)))
    if (!client) throw notFound('Client')
    const b = await jsonBody(c)
    const set: Partial<ClientRow> = { updated_at: new Date() }
    if (b.off === true) { set.call_again_off = true; set.call_again_date = null }
    else {
      if (b.next_date !== undefined && b.next_date !== null && !isDateOnly(b.next_date)) throw bad('Pick a valid date')
      set.call_again_date = (b.next_date as string | null | undefined) || addMonthsISO(todayISO(), client.repeat_after_months || 6)
      set.call_again_off = false
    }
    await db.update(clients).set(set).where(eq(clients.id, id))
    return c.json((await buildClients(vendorId)).find((x) => x.id === id))
  })

  return r
}
