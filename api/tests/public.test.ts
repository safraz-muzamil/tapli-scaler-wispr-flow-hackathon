import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDatabase, type Database } from '../src/db/client'
import { createApp } from '../src/app'
import { seedDemo, DEMO_EMAIL, DEMO_PASSWORD } from '../src/db/seed'
import { todayISO, addDaysISO } from '../src/lib/dates'

let database: Database
let app: ReturnType<typeof createApp>
let token = ''

async function call<T = any>(method: string, path: string, body?: unknown, auth = false): Promise<{ status: number; json: T }> {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, json: (text ? JSON.parse(text) : null) as T }
}
const authed = (m: string, p: string, b?: unknown) => call(m, p, b, true)

beforeAll(async () => {
  process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret'
  database = createDatabase({ url: '', dataDir: null })
  await database.migrate()
  await seedDemo(database.db)
  app = createApp(database.db)
  token = (await call('POST', '/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD })).json.token
})
afterAll(() => database.close())

describe('Book Now (/b/:slug)', () => {
  it('serves vendor info with only service names, 404 for unknown slugs — no auth needed', async () => {
    const r = await call('GET', '/public/vendor/raju-ac-repair')
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ business_name: 'Raju AC Repair', brand_color: '#2547E8', phone: '919845012345' })
    expect(r.json.services).toContain('AC General Service (Split)')
    expect(typeof r.json.services[0]).toBe('string')
    expect(r.json.email).toBeUndefined()
    expect(r.json.id).toBeUndefined()
    expect((await call('GET', '/public/vendor/nope')).status).toBe(404)
  })

  it('tracks funnel events (204), ignoring unknown slugs and rejecting unknown events', async () => {
    const before = (await authed('GET', '/lead-machine/stats')).json.funnel
    expect((await call('POST', '/lead-machine/track', { vendor_slug: 'raju-ac-repair', event: 'page_open', utm_source: 'Instagram', referrer: 'https://instagram.com' })).status).toBe(204)
    expect((await call('POST', '/lead-machine/track', { vendor_slug: 'raju-ac-repair', event: 'page_open' })).status).toBe(204)
    expect((await call('POST', '/lead-machine/track', { vendor_slug: 'raju-ac-repair', event: 'form_start' })).status).toBe(204)
    expect((await call('POST', '/lead-machine/track', { vendor_slug: 'ghost', event: 'page_open' })).status).toBe(204)
    expect((await call('POST', '/lead-machine/track', { vendor_slug: 'raju-ac-repair', event: 'hack' })).status).toBe(400)
    const after = (await authed('GET', '/lead-machine/stats')).json.funnel
    expect(after.opened - before.opened).toBe(2)
    expect(after.started - before.started).toBe(1)
  })

  it('validates enquiries', async () => {
    const ok = { name: 'Neelam Roy', phone: '98100 22334', service: 'Gas Refill R32' }
    expect((await call('POST', '/public/enquiry/raju-ac-repair', { ...ok, name: 'N' })).json.error).toMatch(/name/i)
    expect((await call('POST', '/public/enquiry/raju-ac-repair', { ...ok, phone: '123' })).json.error).toMatch(/WhatsApp/)
    expect((await call('POST', '/public/enquiry/raju-ac-repair', { ...ok, service: '' })).json.error).toMatch(/service/i)
    expect((await call('POST', '/public/enquiry/raju-ac-repair', { ...ok, service: 'Not offered' })).json.error).toMatch(/from the list/)
    expect((await call('POST', '/public/enquiry/raju-ac-repair', { ...ok, preferred_date: '2020-01-01' })).status).toBe(400)
    expect((await call('POST', '/public/enquiry/raju-ac-repair', { ...ok, details: 'x'.repeat(301) })).status).toBe(400)
    expect((await call('POST', '/public/enquiry/ghost', ok)).status).toBe(404)
  })

  it('creates a lead tagged booknow, or ad:<channel> with UTMs, plus a client', async () => {
    const a = await call('POST', '/public/enquiry/raju-ac-repair', { name: 'Neelam Roy', phone: '9810022334', service: 'Gas Refill R32', preferred_date: addDaysISO(todayISO(), 2), details: 'Not cooling' })
    expect(a).toMatchObject({ status: 201, json: { message: 'Enquiry received' } })
    const b = await call('POST', '/public/enquiry/raju-ac-repair?utm_source=Instagram&utm_medium=ad&utm_campaign=diwali', { name: 'Omar Farooq', phone: '9810055667', service: 'PCB Repair' })
    expect(b.status).toBe(201)

    const leads = (await authed('GET', '/leads?status=new')).json.leads
    const neelam = leads.find((l: any) => l.name === 'Neelam Roy')
    const omar = leads.find((l: any) => l.name === 'Omar Farooq')
    expect(neelam).toMatchObject({ source: 'booknow', phone: '919810022334', notes: 'Not cooling', event_date: addDaysISO(todayISO(), 2), utm_source: null })
    expect(omar).toMatchObject({ source: 'ad:instagram', utm_source: 'instagram', utm_medium: 'ad', utm_campaign: 'diwali' })
    expect((await authed('GET', '/clients?search=Omar')).json.total).toBe(1)

    const ad = (await authed('GET', '/ad-links')).json.channels.find((c: any) => c.utm_source === 'instagram')
    expect(ad.leads_count).toBe(3) // seeded Vikram + Pooja, plus Omar
    const stats = (await authed('GET', '/lead-machine/stats')).json
    expect(stats.funnel.submitted).toBeGreaterThanOrEqual(2)
    expect(stats.by_source.find((s: any) => s.source === 'booknow').leads).toBeGreaterThanOrEqual(1)
  })
})

describe('quote page (/q/:token)', () => {
  it('shows the customer view and marks a draft quote as sent on first view', async () => {
    const lead = (await authed('GET', '/leads?search=Neelam')).json.leads[0]
    const q = (await authed('POST', `/leads/${lead.id}/quotes`, {
      items: [{ name: 'Gas Refill R32', qty: 1, rate: 350000 }, { name: 'Visit', qty: 1, rate: 30000 }], discount: { type: 'flat', value: 30000 }, notes: 'Warranty 30 days',
    })).json
    expect((await authed('GET', `/leads/${lead.id}`)).json.quotes[0].status).toBe('draft')

    const r = await call('GET', `/public/quote/${q.token}`)
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({
      vendor: { business_name: 'Raju AC Repair', phone: '919845012345', brand_color: '#2547E8' },
      client: { name: 'Neelam Roy', phone: '919810022334' },
      quote: { number: expect.stringMatching(/^Q-\d+$/), subtotal: 380000, total: 350000, notes: 'Warranty 30 days', status: 'sent', discount: { type: 'flat', value: 30000, amount: 30000 } },
    })
    expect(r.json.quote.items).toHaveLength(2)
    expect(typeof r.json.payment_link_url).toBe('string')
    expect(JSON.stringify(r.json)).not.toMatch(/vendor_id|password|email/)
    const detail = (await authed('GET', `/leads/${lead.id}`)).json
    expect(detail.quotes[0].status).toBe('sent')
    expect(detail.events.filter((e: any) => e.action === 'quote_viewed')).toHaveLength(1)
    await call('GET', `/public/quote/${q.token}`)
    expect((await authed('GET', `/leads/${lead.id}`)).json.events.filter((e: any) => e.action === 'quote_viewed')).toHaveLength(1)
  })

  it('404s for unknown tokens and for quotes of deleted leads', async () => {
    expect((await call('GET', '/public/quote/doesnotexist')).status).toBe(404)
    const lead = (await authed('GET', '/leads?search=Omar')).json.leads[0]
    const q = (await authed('POST', `/leads/${lead.id}/quotes`, { items: [{ name: 'x', qty: 1, rate: 1000 }] })).json
    expect((await call('GET', `/public/quote/${q.token}`)).status).toBe(200)
    await authed('DELETE', `/leads/${lead.id}`)
    expect((await call('GET', `/public/quote/${q.token}`)).status).toBe(404)
  })
})

describe('accept & pay → invoice page (/o/:token)', () => {
  let orderToken = ''
  it('customer acceptance converts the lead, opens an advance link, and the invoice shows it as pending', async () => {
    const lead = (await authed('GET', '/leads?search=Neelam')).json.leads[0]
    const quoteTok = (await authed('GET', `/leads/${lead.id}`)).json.quotes[0].token
    const a = await call('POST', `/mock/public/quote/${quoteTok}/accept`)
    expect(a.status).toBe(201)
    expect(a.json).toMatchObject({ amount: 105000, total: 350000 }) // 30% of 3500 = 1050
    orderToken = a.json.order_token
    expect((await call('POST', `/mock/public/quote/${quoteTok}/accept`)).json.order_token).toBe(orderToken) // idempotent
    expect((await authed('GET', `/leads/${lead.id}`)).json.status).toBe('converted')

    const inv = (await call('GET', `/public/order/${orderToken}`)).json
    expect(inv).toMatchObject({
      vendor: { business_name: 'Raju AC Repair' }, client: { name: 'Neelam Roy' }, balance_due: 350000,
      order: { total: 350000, subtotal: 380000, status: 'advance_pending', discount: { amount: 30000 } },
    })
    expect(inv.payments).toEqual([expect.objectContaining({ amount: 105000, method: 'pine_labs', status: 'pending' })])
    expect(inv.payment_link_url).toMatch(/^http/)
  })

  it('Pay Now settles the pending link and updates the vendor side live', async () => {
    expect((await call('POST', `/mock/public/order/${orderToken}/pay`)).status).toBe(201)
    let inv = (await call('GET', `/public/order/${orderToken}`)).json
    expect(inv.balance_due).toBe(245000)
    expect(inv.order.status).toBe('partly_paid')
    expect(inv.payments[0]).toMatchObject({ status: 'paid', amount: 105000 })

    expect((await call('POST', `/mock/public/order/${orderToken}/pay`, { amount: 100000 })).status).toBe(201)
    expect((await call('POST', `/mock/public/order/${orderToken}/pay`)).status).toBe(201) // pays the rest
    inv = (await call('GET', `/public/order/${orderToken}`)).json
    expect(inv).toMatchObject({ balance_due: 0, payment_link_url: null, order: { status: 'paid' } })
    expect((await call('POST', `/mock/public/order/${orderToken}/pay`)).json.code).toBe('nothing_due')

    const order = (await authed('GET', '/orders?search=Neelam')).json.orders[0]
    expect(order).toMatchObject({ status: 'paid', collected: 350000 })
  })

  it('hides failed payments and links for cancelled orders; unknown tokens 404', async () => {
    const order = (await authed('GET', '/orders?search=Gopal')).json.orders[0]
    await authed('PATCH', `/orders/${order.id}`, { status: 'cancelled' })
    const inv = (await call('GET', `/public/order/${order.token}`)).json
    expect(inv.payments.some((p: any) => p.status === 'failed')).toBe(false)
    expect(inv).toMatchObject({ balance_due: 0, payment_link_url: null, order: { status: 'cancelled' } })
    expect((await call('GET', '/public/order/nope')).status).toBe(404)
  })
})
