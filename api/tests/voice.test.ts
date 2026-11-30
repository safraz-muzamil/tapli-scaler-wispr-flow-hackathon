import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDatabase, type Database } from '../src/db/client'
import { createApp } from '../src/app'
import { seedDemo, DEMO_EMAIL, DEMO_PASSWORD } from '../src/db/seed'

let database: Database
let app: ReturnType<typeof createApp>
const call = async (method: string, path: string, token = '', body?: unknown) => {
  const res = await app.request(`/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}

beforeAll(async () => {
  process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret'
  database = createDatabase({ url: '', dataDir: null })
  await database.migrate()
  await seedDemo(database.db)
  app = createApp(database.db)
})
afterAll(() => database.close())

describe('Call Assistant', () => {
  it('needs a sign-in', async () => {
    expect((await call('GET', '/voice/stats')).status).toBe(401)
  })

  it('shows the guest workspace its numbers, and only the guest', async () => {
    const login = await call('POST', '/auth/login', '', { email: DEMO_EMAIL, password: DEMO_PASSWORD })
    expect(login.json.vendor.is_guest).toBe(true)
    const r = await call('GET', '/voice/stats', login.json.token)
    expect(r.status).toBe(200)
    expect(r.json.guest).toBe(true)
    expect(r.json.log).toHaveLength(24) // every call, including the ones Call Assistant chose not to make
    const log = r.json.log as { outcome: string; result: string; customer_added: boolean }[]
    const made = log.filter((c) => c.outcome !== 'skipped')
    expect(r.json.called).toBe(made.length)
    expect(r.json.picked_up).toBe(made.filter((c) => c.outcome === 'picked_up').length)
    expect(r.json.minutes).toBeGreaterThan(0)
    // a customer is only ever added by a call somebody picked up: never a declined, unanswered or skipped one
    const added = log.filter((c) => c.customer_added)
    expect(added.length).toBe(r.json.customers_added)
    expect(added.length).toBeGreaterThan(0)
    expect(added.every((c) => c.outcome === 'picked_up' && c.result === 'customer_added')).toBe(true)
    expect(log.filter((c) => c.outcome === 'declined').every((c) => !c.customer_added)).toBe(true)
    // every kind of ending is there: wrong number, other service, other date, asked later, voicemail, skipped by a setting ...
    const results = new Set(log.map((c) => c.result))
    for (const want of ['wrong_number', 'other_service', 'other_date', 'asked_after', 'not_needed', 'voicemail', 'declined', 'no_answer', 'skipped_known', 'skipped_hours']) expect(results.has(want)).toBe(true)
    expect((await call('GET', '/voice/stats', login.json.token)).json.log).toHaveLength(24) // sample calls are added once
  })

  it('gives every other account the plan and no numbers', async () => {
    const su = await call('POST', '/auth/signup', '', { business_name: 'Mani Plumbing', email: 'mani@example.com', password: 'secret12', phone: '9876543210' })
    expect(su.status).toBe(201)
    expect(su.json.vendor.is_guest).toBe(false)
    const r = await call('GET', '/voice/stats', su.json.token)
    expect(r.json).toEqual({ guest: false, plan: { price: 19900, minutes: 20, currency: 'INR' } })
  })
})

describe('guest Today list', () => {
  it('always has something to do today', async () => {
    const login = await call('POST', '/auth/login', '', { email: DEMO_EMAIL, password: DEMO_PASSWORD })
    const r = await call('GET', '/tasks/today', login.json.token)
    const types = new Set(r.json.tasks.map((t: { type: string }) => t.type))
    expect(types.has('followup')).toBe(true)
    expect(types.has('payment_due')).toBe(true)
    expect(types.has('new_lead')).toBe(true)
  })
})

describe('Call Assistant settings', () => {
  it('starts with the safe defaults, saves what you change, and ignores nonsense', async () => {
    const login = await call('POST', '/auth/login', '', { email: DEMO_EMAIL, password: DEMO_PASSWORD })
    const t = login.json.token
    const g = await call('GET', '/voice/settings', t)
    expect(g.json.settings).toMatchObject({ enabled: true, mode: 'missed', only_unknown: true, no_night: true, wait_minutes: 5, retries: 1, once_a_day: true, daily_limit: 25 })
    expect(g.json.options.wait_minutes).toEqual([0, 5, 15, 30])
    const p = await call('PUT', '/voice/settings', t, { only_unknown: false, wait_minutes: 15, retries: 99, hacker: 1 })
    expect(p.json.settings).toMatchObject({ only_unknown: false, wait_minutes: 15, retries: 1 }) // 99 is not a choice: the old value stays
    expect(p.json.settings.hacker).toBeUndefined()
    expect(p.json.options.daily_limit).toEqual([10, 25, 50, 100]) // the page needs the choices after every save
    expect((await call('GET', '/voice/settings', t)).json.settings.only_unknown).toBe(false) // saved
    await call('PUT', '/voice/settings', t, { only_unknown: true, wait_minutes: 5 }) // leave the demo as it was
  })
  it('needs a sign-in', async () => {
    expect((await call('GET', '/voice/settings')).status).toBe(401)
    expect((await call('PUT', '/voice/settings', '', { enabled: false })).status).toBe(401)
  })
})

describe('browser access', () => {
  it('lets the web app save settings with PUT (cross-origin preflight)', async () => {
    const origin = 'http://localhost:5173'
    const res = await app.request('/api/voice/settings', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization,content-type' } })
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-methods')).toContain('PUT')
  })
})
