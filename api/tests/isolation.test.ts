// One shop must never be able to read or change another shop's customers, prices, orders or money.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDatabase, type Database } from '../src/db/client'
import { createApp } from '../src/app'
import { addDaysISO, todayISO } from '../src/lib/dates'

let database: Database
let app: ReturnType<typeof createApp>
async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await app.request(`/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}
beforeAll(async () => { process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret'; database = createDatabase({ url: '', dataDir: null }); await database.migrate(); app = createApp(database.db) })
afterAll(() => database.close())

describe("one shop cannot touch another shop's data", () => {
  it('answers "not found" for every id that belongs to someone else', async () => {
    const a = (await call('POST', '/auth/signup', { email: 'a@example.test', password: 'secret12', business_name: 'Shop A', phone: '9876500101' })).json.token as string
    const b = (await call('POST', '/auth/signup', { email: 'b@example.test', password: 'secret12', business_name: 'Shop B', phone: '9876500102' })).json.token as string

    // shop B builds up a customer, a price, an order and a payment
    const lead = (await call('POST', '/leads', { name: 'B Customer', phone: '9000000001', service: 'PCB Repair', event_date: addDaysISO(todayISO(), 3) }, b)).json
    const quote = (await call('POST', `/leads/${lead.id}/quotes`, { items: [{ name: 'PCB Repair', qty: 1, rate: 100000 }] }, b)).json
    const order = (await call('POST', `/leads/${lead.id}/convert`, undefined, b)).json
    const orderId = order.order_id ?? order.id
    expect(orderId).toBeTruthy()
    const clients = (await call('GET', '/clients', undefined, b)).json
    const clientId = clients.clients?.[0]?.id ?? clients.data?.[0]?.id ?? clients[0]?.id

    // shop A tries every door with B's ids: all must say not found (or refuse), none may return B's data
    const tries: [string, string, unknown?][] = [
      ['GET', `/leads/${lead.id}`], ['PATCH', `/leads/${lead.id}`, { name: 'Hacked' }], ['DELETE', `/leads/${lead.id}`],
      ['POST', `/leads/${lead.id}/quotes`, { items: [{ name: 'x', qty: 1, rate: 100 }] }], ['POST', `/leads/${lead.id}/convert`],
      ['GET', `/quotes/${quote.id}`],
      ['GET', `/orders/${orderId}`], ['PATCH', `/orders/${orderId}`, { notes: 'Hacked' }], ['POST', `/orders/${orderId}/payments`, { amount: 100, method: 'upi' }],
      ['POST', `/orders/${orderId}/expenses`, { amount: 100, category: 'parts' }], ['POST', `/orders/${orderId}/payment-link`], ['POST', `/orders/${orderId}/payment-link/resend`],
      ...(clientId ? ([['GET', `/clients/${clientId}`], ['PATCH', `/clients/${clientId}`, { name: 'Hacked' }]] as [string, string, unknown?][]) : []),
    ]
    for (const [method, path, body] of tries) {
      const r = await call(method, path, body, a)
      expect([400, 403, 404], `${method} ${path} gave ${r.status}`).toContain(r.status)
      expect(JSON.stringify(r.json ?? ''), `${method} ${path} leaked`).not.toContain('B Customer')
    }

    // and A's lists never contain B's rows
    for (const list of ['/leads', '/orders', '/clients', '/stats']) expect(JSON.stringify((await call('GET', list, undefined, a)).json)).not.toContain('B Customer')
    // B's data is untouched
    const still = (await call('GET', `/leads/${lead.id}`, undefined, b)).json
    expect(still.name).toBe('B Customer')
    expect((await call('GET', `/orders/${orderId}`, undefined, b)).json.notes ?? '').not.toBe('Hacked')
  })
})
