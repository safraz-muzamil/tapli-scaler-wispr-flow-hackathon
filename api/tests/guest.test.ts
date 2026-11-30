import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createDatabase, type Database } from '../src/db/client'
import { createApp } from '../src/app'
import { config } from '../src/config'
import { vendors } from '../src/db/schema'

let database: Database
let app: ReturnType<typeof createApp>

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}
const signup = (email: string, name = 'Test Biz') => call('POST', '/auth/signup', { email, password: 'secret12', business_name: name, phone: '9876543210' })
const counts = async (token: string) => ({
  leads: (await call('GET', '/leads', undefined, token)).json.total as number,
  orders: (await call('GET', '/orders', undefined, token)).json.total as number,
  clients: (await call('GET', '/clients', undefined, token)).json.total as number,
  services: (await call('GET', '/auth/me', undefined, token)).json.vendor.services.length as number,
})

const original = { guest: config.enableGuestLogin, emails: [...config.sampleDataEmails] }
beforeAll(async () => {
  process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret'
  database = createDatabase({ url: '', dataDir: null }) // fresh DB: no demo vendor exists yet
  await database.migrate()
  app = createApp(database.db)
})
afterAll(() => database.close())
afterEach(() => { config.enableGuestLogin = original.guest; config.sampleDataEmails = [...original.emails] })

describe('Continue as Guest', () => {
  it('can be turned off', async () => {
    config.enableGuestLogin = false
    const r = await call('POST', '/auth/guest')
    expect(r.status).toBe(404)
    expect(r.json.code).toBe('guest_disabled')
    expect((await database.db.select().from(vendors)).length).toBe(0)
  })

  it('creates the shared demo workspace once, even when several first-time guests arrive together', async () => {
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => call('POST', '/auth/guest')))
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200, 200, 200])
    expect(new Set(rs.map((r) => r.json.vendor.id)).size).toBe(1)
    expect(rs[0].json.vendor).toMatchObject({ business_name: 'Raju AC Repair', slug: 'raju-ac-repair' })
    expect(rs[0].json.vendor.password_hash).toBeUndefined()
    expect((await database.db.select().from(vendors)).length).toBe(1)
  })

  it('opens with sample numbers: leads, orders, clients and a service catalogue', async () => {
    const { json } = await call('POST', '/auth/guest')
    const c = await counts(json.token)
    expect(c.leads).toBeGreaterThan(10)
    expect(c.orders).toBeGreaterThan(5)
    expect(c.clients).toBeGreaterThan(10)
    expect(c.services).toBeGreaterThan(5)
    const stats = (await call('GET', '/stats', undefined, json.token)).json
    expect(stats.booked_value).toBeGreaterThan(0)
    expect(stats.collected).toBeGreaterThan(0)
  })
})

describe('sample numbers only for admin@gmail.com', () => {
  it('signing up as admin@gmail.com starts with sample data', async () => {
    const r = await signup('admin@gmail.com', 'Admin Biz')
    expect(r.status).toBe(201)
    const c = await counts(r.json.token)
    expect(c.leads).toBeGreaterThan(10)
    expect(c.orders).toBeGreaterThan(5)
    expect(c.services).toBeGreaterThan(5)
    expect((await call('GET', '/stats', undefined, r.json.token)).json.booked_value).toBeGreaterThan(0)
    expect(r.json.vendor.business_name).toBe('Admin Biz') // their own profile, only the rows are sample
  })

  it('is case-insensitive about the email and only populates once', async () => {
    const login = await call('POST', '/auth/login', { email: 'ADMIN@gmail.com', password: 'secret12' })
    expect(login.status).toBe(200)
    const before = await counts(login.json.token)
    const again = await call('POST', '/auth/login', { email: 'admin@gmail.com', password: 'secret12' })
    expect(await counts(again.json.token)).toEqual(before)
  })

  it('keeps admin\'s sample data separate from the guest workspace', async () => {
    const admin = (await call('POST', '/auth/login', { email: 'admin@gmail.com', password: 'secret12' })).json
    const guest = (await call('POST', '/auth/guest')).json
    expect(admin.vendor.id).not.toBe(guest.vendor.id)
    const lead = (await call('GET', '/leads?search=Anita', undefined, admin.token)).json.leads[0]
    await call('DELETE', `/leads/${lead.id}`, undefined, admin.token)
    expect((await call('GET', '/leads?search=Anita', undefined, guest.token)).json.total).toBe(1) // guest still has it
    expect((await call('GET', `/leads/${lead.id}`, undefined, guest.token)).status).toBe(404)
  })

  it('every other new account starts empty', async () => {
    const r = await signup('someone@example.com')
    expect(await counts(r.json.token)).toEqual({ leads: 0, orders: 0, clients: 0, services: 0 })
    const stats = (await call('GET', '/stats', undefined, r.json.token)).json
    expect(stats).toMatchObject({ open_leads: 0, booked_value: 0, collected: 0 })
  })

  it('backfills an existing empty account later, but never touches one that has real data', async () => {
    const empty = await signup('late@example.com')
    const real = await signup('real@example.com')
    await call('POST', '/leads', { name: 'Real Customer', phone: '9812345678', service: 'AC Repair' }, real.json.token)
    config.sampleDataEmails = ['admin@gmail.com', 'late@example.com', 'real@example.com']

    const lateLogin = await call('POST', '/auth/login', { email: 'late@example.com', password: 'secret12' })
    expect((await counts(lateLogin.json.token)).leads).toBeGreaterThan(10)
    expect(empty.status).toBe(201)

    const realLogin = await call('POST', '/auth/login', { email: 'real@example.com', password: 'secret12' })
    expect((await counts(realLogin.json.token)).leads).toBe(1) // untouched: no sample rows piled on real data
  })

  it('SAMPLE_DATA_EMAILS can be changed or emptied', async () => {
    config.sampleDataEmails = []
    const r = await signup('admin2@gmail.com')
    expect((await counts(r.json.token)).leads).toBe(0)
  })
})
