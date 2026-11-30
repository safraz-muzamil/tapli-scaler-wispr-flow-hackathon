import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDatabase, type Database } from '../src/db/client'
import { createApp } from '../src/app'
import { config } from '../src/config'
import { addDaysISO, addMonthsISO, todayISO } from '../src/lib/dates'

let database: Database
let app: ReturnType<typeof createApp>
let token = ''

async function call(method: string, path: string, body?: unknown) {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}

beforeAll(async () => {
  process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret'
  config.enableGuestLogin = true
  database = createDatabase({ url: '', dataDir: null })
  await database.migrate()
  app = createApp(database.db)
  const res = await app.request('/api/auth/guest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  token = (await res.json()).token
})
afterAll(async () => { await database.close() })

describe('Old Customers', () => {
  it('lists old customers with a due one, newest due first, and counts for the three filters', async () => {
    await call('GET', '/tasks/today') // the demo workspace sets its sample dates when Home opens
    const all = await call('GET', '/clients?old=1&sort=call_again')
    expect(all.status).toBe(200)
    expect(all.json.counts.all).toBeGreaterThanOrEqual(4)
    expect(all.json.counts.due).toBeGreaterThanOrEqual(1)
    const due = await call('GET', '/clients?old=1&filter=due')
    expect(due.json.clients.length).toBe(due.json.counts.due)
    expect(due.json.clients.every((c: { call_again_date: string }) => c.call_again_date <= todayISO())).toBe(true)
  })

  it('shows the same people in Home’s to-do list', async () => {
    const due = (await call('GET', '/clients?old=1&filter=due')).json.clients as { id: string }[]
    const tasks = (await call('GET', '/tasks/today')).json.tasks as { type: string; entity_id: string }[]
    const ids = tasks.filter((t) => t.type === 'call_again').map((t) => t.entity_id)
    expect(ids.sort()).toEqual(due.map((c) => c.id).sort())
  })

  it('Done moves the date forward 6 months, or switches the reminder off', async () => {
    const due = (await call('GET', '/clients?old=1&filter=due')).json.clients as { id: string }[]
    const done = await call('POST', `/clients/${due[0].id}/called`, {})
    expect(done.json.call_again_date).toBe(addMonthsISO(todayISO(), 6))
    const off = await call('POST', `/clients/${due[0].id}/called`, { off: true })
    expect(off.json.call_again_date).toBeNull()
    expect(off.json.reminder_off).toBe(true)
    const again = await call('PATCH', `/clients/${due[0].id}`, { call_again_date: '2027-03-01' })
    expect(again.json.call_again_date).toBe('2027-03-01')
    expect(again.json.reminder_off).toBe(false)
  })

  it('booking a repeat job makes a ready job and moves the next call one gap later', async () => {
    const due = (await call('GET', '/clients?old=1')).json.clients as { id: string }[]
    const day = addDaysISO(todayISO(), 3)
    const r = await call('POST', `/clients/${due[0].id}/book`, { day })
    expect(r.status).toBe(201)
    expect(r.json.next_call).toBe(addMonthsISO(day, 6))
    const lead = await call('GET', `/leads/${r.json.lead_id}`)
    expect(lead.json).toMatchObject({ status: 'ready', source: 'repeat', event_date: day })
    expect((await call('POST', `/clients/${due[0].id}/book`, { day: '2020-01-01' })).status).toBe(400)
  })
})
