import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDatabase, type Database } from '../src/db/client'
import { createApp } from '../src/app'
import { seedDemo, DEMO_EMAIL, DEMO_PASSWORD } from '../src/db/seed'
import { todayISO, addDaysISO } from '../src/lib/dates'

let database: Database
let app: ReturnType<typeof createApp>
let token = ''

async function call<T = any>(method: string, path: string, body?: unknown, auth = true): Promise<{ status: number; json: T }> {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, json: (text ? JSON.parse(text) : null) as T }
}

beforeAll(async () => {
  process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret'
  database = createDatabase({ url: '', dataDir: null })
  await database.migrate()
  await seedDemo(database.db)
  app = createApp(database.db)
})
afterAll(() => database.close())

describe('auth', () => {
  it('rejects bad credentials and unauthenticated calls', async () => {
    expect((await call('POST', '/auth/login', { email: DEMO_EMAIL, password: 'nope' }, false)).status).toBe(401)
    const r = await call('GET', '/leads', undefined, false)
    expect(r.status).toBe(401)
    expect(r.json.error).toBeTruthy()
  })
  it('logs in the demo vendor and returns the frontend Vendor shape (no password hash)', async () => {
    const r = await call('POST', '/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD }, false)
    expect(r.status).toBe(200)
    token = r.json.token
    expect(r.json.vendor).toMatchObject({ business_name: 'Raju AC Repair', slug: 'raju-ac-repair', phone: '919845012345' })
    expect(r.json.vendor.password_hash).toBeUndefined()
    expect((await call('GET', '/auth/me')).json.vendor.email).toBe(DEMO_EMAIL)
  })
  it('signs up a new vendor with a unique slug and isolates their data', async () => {
    const a = await call('POST', '/auth/signup', { email: 'a@x.in', password: 'secret1', business_name: 'Raju AC Repair', phone: '98450 11111' }, false)
    expect(a.status).toBe(201)
    expect(a.json.vendor.slug).toBe('raju-ac-repair-2')
    expect((await call('POST', '/auth/signup', { email: 'a@x.in', password: 'secret1', business_name: 'Dup', phone: '9845011111' }, false)).status).toBe(409)
    const res = await app.request('/api/leads', { headers: { Authorization: `Bearer ${a.json.token}` } })
    expect((await res.json()).total).toBe(0)
  })
})

describe('leads → quote → order → payment (the demo flow)', () => {
  let leadId = '', orderId = ''

  it('validates and creates a lead, creating a client from the phone', async () => {
    expect((await call('POST', '/leads', { name: 'A', phone: '123', service: 'x' })).json.error).toMatch(/Name/)
    expect((await call('POST', '/leads', { name: 'Test User', phone: '9876543210' })).json.error).toMatch(/Service/)
    expect((await call('POST', '/leads', { name: 'Test User', phone: '9876543210', service: 'PCB Repair', event_date: '2020-01-01' })).json.error).toMatch(/today or later/)
    const r = await call('POST', '/leads', { name: 'Test User', phone: '98765 43210', service: 'PCB Repair', event_date: addDaysISO(todayISO(), 3), notes: 'hi' })
    expect(r.status).toBe(201)
    expect(r.json).toMatchObject({ phone: '919876543210', status: 'new', source: 'manual', quote_amount: null, quote_id: null, order_id: null })
    leadId = r.json.id
    const clients = (await call('GET', '/clients?search=98765')).json
    expect(clients.clients[0]).toMatchObject({ name: 'Test User', leads_count: 1, orders_count: 0 })
  })

  it('lists with status tabs + search, newest first', async () => {
    const all = (await call('GET', '/leads')).json
    expect(all.leads[0].id).toBe(leadId)
    expect((await call('GET', '/leads?status=follow_up')).json.leads.every((l: any) => l.status === 'follow_up')).toBe(true)
    expect((await call('GET', '/leads?search=test%20user')).json.total).toBe(1)
    expect((await call('GET', '/leads?search=987654')).json.total).toBe(1)
  })

  it('cannot convert without a quote, then builds a quote (flat + percent discounts)', async () => {
    const r = await call('POST', `/leads/${leadId}/convert`)
    expect(r.status).toBe(400)
    expect(r.json.code).toBe('no_quote')

    const q = await call('POST', `/leads/${leadId}/quotes`, {
      items: [{ name: 'PCB Repair', qty: 1, rate: 320000 }, { name: 'Visit', qty: 2, rate: 30000 }],
      discount: { type: 'percent', value: 1000 }, notes: 'warranty',
    })
    expect(q.status).toBe(201)
    expect(q.json.total_amount).toBe(342000) // 380000 - 10%
    expect(q.json.public_url).toMatch(/\/q\/q[A-Za-z0-9]+$/)
    const detail = (await call('GET', `/leads/${leadId}`)).json
    expect(detail).toMatchObject({ status: 'quoted', quote_amount: 342000 })
    expect(detail.quotes[0]).toMatchObject({ number: expect.stringMatching(/^Q-\d+$/), discount_type: 'percent', discount_value: 1000 })
    expect(detail.events.map((e: any) => e.action)).toEqual(expect.arrayContaining(['created', 'quoted', 'status_changed']))
    const byId = (await call('GET', `/quotes/${detail.quote_id}`)).json
    expect(byId.token).toBe(q.json.token)
    expect(byId.vendor.password_hash).toBeUndefined()
  })

  it('converts to an order (idempotent) with the frontend Order shape', async () => {
    const r = await call('POST', `/leads/${leadId}/convert`)
    expect(r.status).toBe(201)
    orderId = r.json.order_id
    expect(r.json).toMatchObject({
      id: orderId, status: 'new', total_amount: 342000, collected: 0, due: 342000, expenses_total: 0, net_profit: null,
      client_name: 'Test User', client_phone: '919876543210', next_payment_date: addDaysISO(todayISO(), 2),
    })
    expect(r.json.token).toMatch(/^o/)
    expect((await call('POST', `/leads/${leadId}/convert`)).json.order_id).toBe(orderId)
    expect((await call('GET', `/leads/${leadId}`)).json).toMatchObject({ status: 'converted', order_id: orderId })
  })

  it('records payments, rejects overpayment, and walks status new → partly_paid → paid', async () => {
    expect((await call('POST', `/orders/${orderId}/payments`, { amount: 0, method: 'upi' })).status).toBe(400)
    expect((await call('POST', `/orders/${orderId}/payments`, { amount: 100, method: 'bitcoin' })).status).toBe(400)
    expect((await call('POST', `/orders/${orderId}/payments`, { amount: 999999999, method: 'upi' })).json.code).toBe('overpayment')

    const p1 = await call('POST', `/orders/${orderId}/payments`, { amount: 100000, method: 'upi', notes: 'advance' })
    expect(p1.status).toBe(201)
    expect(p1.json).toMatchObject({ amount: 100000, method: 'upi', status: 'paid', payment_id: expect.any(String) })
    let o = (await call('GET', `/orders/${orderId}`)).json
    expect(o).toMatchObject({ status: 'partly_paid', collected: 100000, due: 242000 })
    expect(o.items).toHaveLength(2)
    expect(o.payments).toHaveLength(1)

    await call('POST', `/orders/${orderId}/payments`, { amount: 242000, method: 'cash' })
    o = (await call('GET', `/orders/${orderId}`)).json
    expect(o).toMatchObject({ status: 'paid', due: 0 })
  })

  it('tracks expenses → profit, and completes the order', async () => {
    const e = await call('POST', `/orders/${orderId}/expenses`, { description: 'PCB board', amount: 150000 })
    expect(e.status).toBe(201)
    const o = (await call('GET', `/orders/${orderId}`)).json
    expect(o).toMatchObject({ expenses_total: 150000, net_profit: 192000 })
    const ex = (await call('GET', `/expenses?order_id=${orderId}`)).json
    expect(ex.summary).toMatchObject({ total_revenue: 342000, total_expenses: 150000, net_profit: 192000, margin_pct: 56.1 })
    expect((await call('PATCH', `/orders/${orderId}`, { status: 'completed' })).json.status).toBe('completed')
  })

  it('payment link creates a pending payment; simulate-paid settles it', async () => {
    const lead = (await call('GET', '/leads?search=Pooja')).json.leads[0]
    const order = (await call('GET', `/orders?search=Pooja`)).json.orders[0]
    expect(lead.status).toBe('converted')
    const link = await call('POST', `/orders/${order.id}/payment-link`, {})
    expect(link.status).toBe(201)
    expect(link.json).toMatchObject({ amount: order.due, link_id: expect.stringMatching(/^plink_/) })
    const detail = (await call('GET', `/orders/${order.id}`)).json
    const pending = detail.payments.find((p: any) => p.status === 'pending')
    expect(pending.pine_link_url).toBe(link.json.link_url)
    expect(detail.status).toBe('advance_pending')
    expect(detail.collected).toBe(0)
    await call('POST', `/mock/payments/${pending.id}/settle`)
    expect((await call('GET', `/orders/${order.id}`)).json).toMatchObject({ collected: order.due, status: 'paid' })
  })

  it('cancelling an order fails its pending links and zeroes due', async () => {
    const order = (await call('GET', '/orders?search=Gopal')).json.orders[0]
    expect(order.status).toBe('partly_paid')
    const r = await call('PATCH', `/orders/${order.id}`, { status: 'cancelled' })
    expect(r.json).toMatchObject({ status: 'cancelled', due: 0 })
    const d = (await call('GET', `/orders/${order.id}`)).json
    expect(d.payments.some((p: any) => p.status === 'pending')).toBe(false)
  })
})

describe('lists, clients, dashboard', () => {
  it('orders list: summary + overdue tab', async () => {
    const r = (await call('GET', '/orders')).json
    expect(r.summary).toEqual({ booked_value: expect.any(Number), collected: expect.any(Number), due: expect.any(Number), overdue: expect.any(Number) })
    expect(r.summary.overdue).toBeGreaterThan(0)
    const overdue = (await call('GET', '/orders?status=overdue')).json
    expect(overdue.total).toBe(2) // Rajesh -3d, Meera#2 -10d
    expect(overdue.orders.every((o: any) => o.due > 0 && o.next_payment_date < todayISO())).toBe(true)
  })

  it('client detail rolls up leads, orders, notes; PATCH edits address/notes', async () => {
    const list = (await call('GET', '/clients?search=Rajesh')).json
    expect(list.total).toBe(1)
    const c = list.clients[0]
    expect(c).toMatchObject({ name: 'Rajesh Khanna', address: 'Indiranagar, Bengaluru', leads_count: 1, orders_count: 1 })
    const d = (await call('GET', `/clients/${c.id}`)).json
    expect(d.orders).toHaveLength(1)
    expect(d.notes).toMatch(/Repeat/)
    const p = await call('PATCH', `/clients/${c.id}`, { notes: 'Call after 6pm', address: 'HSR' })
    expect(p.json).toMatchObject({ address: 'HSR' })
    expect((await call('GET', `/clients/${c.id}`)).json.notes).toBe('Call after 6pm')
    expect((await call('GET', '/clients?sort=business')).json.clients[0].total_business).toBeGreaterThan(0)
  })

  it('dashboard stats + today tasks', async () => {
    const s = (await call('GET', '/stats')).json
    expect(s).toMatchObject({
      open_leads: expect.any(Number), booked_value: expect.any(Number), collected: expect.any(Number), due: expect.any(Number), overdue: expect.any(Number),
      today_followups: 2, today_new_leads: expect.any(Number), today_payments_due: expect.any(Number),
    })
    expect(s.booked_value - s.collected).toBe(s.due)
    const t = (await call('GET', '/tasks/today')).json.tasks
    expect(t.some((x: any) => x.type === 'followup' && x.title.includes('Mohan'))).toBe(true)
    expect(t.every((x: any) => ['lead', 'order', 'client'].includes(x.entity_type))).toBe(true)
    expect(t.find((x: any) => x.type === 'followup')).toMatchObject({ name: 'Mohan Das', service: 'Compressor Replacement' })
  })

  it('lead machine, ad links, global expenses respond with the expected shapes', async () => {
    const lm = (await call('GET', '/lead-machine/stats')).json
    expect(Object.keys(lm.funnel)).toEqual(['opened', 'started', 'submitted', 'quoted', 'converted'])
    expect(lm.by_source[0].source).toBe('booknow')
    const ad = (await call('GET', '/ad-links')).json
    expect(ad.channels.map((c: any) => c.utm_source)).toEqual(['instagram', 'facebook', 'whatsapp', 'google', 'website', 'qr'])
    expect(ad.channels[0].full_url).toMatch(/\/b\/raju-ac-repair\?utm_source=instagram$/)
    const ex = (await call('GET', '/expenses')).json
    expect(ex.by_order.length).toBeGreaterThan(3)
    expect(ex.by_order.every((o: any) => /^\d{4}-\d{2}-\d{2}$/.test(o.order_date))).toBe(true) // the Profits page groups by month
    expect(ex.by_order.every((o: any) => o.expenses.every((e: any) => e.amount > 0))).toBe(true)
  })

  it('soft-deletes leads and 404s on bad ids', async () => {
    const lead = (await call('GET', '/leads?search=Kavita')).json.leads[0]
    expect((await call('DELETE', `/leads/${lead.id}`)).json).toEqual({ ok: true })
    expect((await call('GET', `/leads/${lead.id}`)).status).toBe(404)
    expect((await call('GET', '/leads/not-a-uuid')).status).toBe(404)
    expect((await call('GET', '/orders/00000000-0000-4000-8000-000000000000')).status).toBe(404)
  })

  it('PATCH lead status/follow-up works and rejects unknown status', async () => {
    const lead = (await call('GET', '/leads?status=new')).json.leads[0]
    const r = await call('PATCH', `/leads/${lead.id}`, { status: 'follow_up', follow_up_date: addDaysISO(todayISO(), 1) })
    expect(r.json).toMatchObject({ status: 'follow_up', follow_up_date: addDaysISO(todayISO(), 1) })
    expect((await call('PATCH', `/leads/${lead.id}`, { status: 'bogus' })).status).toBe(400)
  })
})
