import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDatabase, type Database } from '../src/db/client'
import { createApp } from '../src/app'
import { seedDemo, DEMO_EMAIL, DEMO_PASSWORD } from '../src/db/seed'
import { templates, waLink } from '../src/services/whatsapp'
import { formatINR, formatINRNumber } from '../src/lib/money'

let database: Database
let app: ReturnType<typeof createApp>
let token = ''
const call = async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}
const decode = (url: string) => decodeURIComponent(new URL(url).searchParams.get('text')!)

beforeAll(async () => {
  process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret'
  database = createDatabase({ url: '', dataDir: null })
  await database.migrate()
  await seedDemo(database.db)
  app = createApp(database.db)
  token = (await call('POST', '/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD })).json.token
})
afterAll(() => database.close())

describe('templates & link builder', () => {
  it('builds wa.me links with the 91 prefix however the number is written', () => {
    for (const p of ['9845012345', '919845012345', '+91 98450 12345']) expect(waLink(p, 'hi there')).toBe('https://wa.me/919845012345?text=hi%20there')
  })
  it('formats rupees like the frontend', () => {
    expect(formatINR(1234500)).toBe('₹12,345')
    expect(formatINR(12345678)).toBe('₹1,23,456.78')
    expect(formatINR(50)).toBe('₹0.50')
    expect(formatINRNumber(185000)).toBe('1,850')
    expect(formatINRNumber(12345678)).toBe('1,23,456.78')
  })

  it('matches the approved copy exactly', () => {
    expect(templates.sendPrice({ name: 'Anita', service: 'AC Service', amount: 185000, link: 'https://x/q/1' }))
      .toBe('Namaste Anita ji. Aapka kaam: AC Service. Price: ₹1,850. Dekhein: https://x/q/1')
    expect(templates.paymentReminder({ name: 'Anita', due: 135000, link: 'https://x/o/1' }))
      .toBe('Anita ji, ₹1,350 baaki hai. Pay karein: https://x/o/1')
    expect(templates.orderDone({ name: 'Anita', service: 'AC Service' }))
      .toBe('Anita ji, aapka AC Service ho gaya. Dhanyavaad!')
  })

  // The frontend builds the same messages in the browser; the two must never drift apart.
  it('matches the frontend templates (app/src/lib/waLink.ts) exactly', async () => {
    const path = resolve(dirname(fileURLToPath(import.meta.url)), '../../app/src/lib/waLink.ts')
    const fe = (await import(/* @vite-ignore */ path)).waTemplates
    const price = { name: 'Anita', service: 'Gas Refill R32', amount: 689700, link: 'https://x/q/1' }
    expect(templates.sendPrice(price)).toBe(fe.sendPrice(price))
    expect(templates.sendPrice({ ...price, service: null, amount: 12345678 })).toBe(fe.sendPrice({ ...price, service: null, amount: 12345678 }))
    const rem = { name: 'Anita', due: 250050, link: 'u' }
    expect(templates.paymentReminder(rem)).toBe(fe.paymentReminder(rem))
    expect(templates.orderDone({ name: 'Anita', service: 'PCB Repair' })).toBe(fe.orderDone({ name: 'Anita', service: 'PCB Repair' }))
    expect(templates.orderDone({ name: 'Anita', service: null })).toBe(fe.orderDone({ name: 'Anita', service: null }))
  })
})

describe('GET /leads/:id/whatsapp (Send Price)', () => {
  it('returns the Send Price message for a customer with a price', async () => {
    const lead = (await call('GET', '/leads?search=Priya')).json.leads[0]
    const r = await call('GET', `/leads/${lead.id}/whatsapp`)
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ template: 'send_price', phone: '919901122334' })
    expect(r.json.url).toMatch(/^https:\/\/wa\.me\/919901122334\?text=/)
    expect(decode(r.json.url)).toBe(r.json.message)
    expect(r.json.message).toMatch(/^Namaste Priya Nair ji\. Aapka kaam: AC Deep Jet Wash\. Price: ₹6,897\. Dekhein: http:\/\/localhost:5173\/q\/q[A-Za-z0-9]+$/)
  })
  it('asks for a price first when there is none, rejects old template names, and needs auth', async () => {
    const lead = (await call('GET', '/leads?search=Mohan')).json.leads[0]
    expect((await call('GET', `/leads/${lead.id}/whatsapp`)).json.code).toBe('no_quote')
    expect((await call('GET', `/leads/${lead.id}/whatsapp?template=follow_up`)).status).toBe(400)
    expect((await app.request('/api/leads/00000000-0000-4000-8000-000000000000/whatsapp')).status).toBe(401)
    expect((await call('GET', '/leads/00000000-0000-4000-8000-000000000000/whatsapp')).status).toBe(404)
  })
})

describe('GET /orders/:id/whatsapp (Send Reminder, Order Done)', () => {
  it('payment reminder (default) says how much is due, with the bill link', async () => {
    const o = (await call('GET', '/orders?search=Sanjay')).json.orders[0]
    const r = (await call('GET', `/orders/${o.id}/whatsapp`)).json
    expect(r).toMatchObject({ template: 'payment_reminder', phone: '919811155566' })
    expect(r.message).toBe(`Sanjay Verma ji, ₹4,000 baaki hai. Pay karein: http://localhost:5173/o/${o.token}`)
  })
  it('works for overdue orders too (same message, same link)', async () => {
    const overdue = (await call('GET', '/orders?status=overdue')).json.orders.find((x: any) => x.client_name === 'Rajesh Khanna')
    const r = (await call('GET', `/orders/${overdue.id}/whatsapp?template=payment_reminder`)).json
    expect(r.message).toContain('Rajesh Khanna ji, ₹5,000 baaki hai.')
  })
  it('uses the live pay link when there is one', async () => {
    const gopal = (await call('GET', '/orders?search=Gopal')).json.orders[0]
    const link = (await call('GET', `/orders/${gopal.id}`)).json.payments.find((p: any) => p.status === 'pending').pine_link_url
    expect((await call('GET', `/orders/${gopal.id}/whatsapp?template=payment_reminder`)).json.message).toContain(link)
  })
  it('order done message works for any order; reminders are refused when nothing is due', async () => {
    const paid = (await call('GET', '/orders?status=paid')).json.orders[0]
    const done = (await call('GET', `/orders/${paid.id}/whatsapp?template=order_done`)).json
    expect(done.message).toBe(`${paid.client_name} ji, aapka ${paid.service} ho gaya. Dhanyavaad!`)
    expect((await call('GET', `/orders/${paid.id}/whatsapp?template=payment_reminder`)).json.code).toBe('nothing_due')
    expect((await call('GET', `/orders/${paid.id}/whatsapp?template=invoice`)).status).toBe(400)
  })
})
