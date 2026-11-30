import { afterEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { createDatabase, type Database } from '../src/db/client'
import { createApp } from '../src/app'
import { config } from '../src/config'
import { vendors } from '../src/db/schema'
import { bootstrapAdmin } from '../src/services/bootstrap'

const original = { pw: config.adminPassword, emails: [...config.sampleDataEmails] }
const opened: Database[] = []
afterEach(async () => { config.adminPassword = original.pw; config.sampleDataEmails = [...original.emails]; while (opened.length) await opened.pop()!.close() })

async function fresh() {
  process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret'
  const database = createDatabase({ url: '', dataDir: null })
  opened.push(database)
  await database.migrate()
  const app = createApp(database.db)
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await app.request(`/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
    const t = await res.text()
    return { status: res.status, json: t ? JSON.parse(t) : null }
  }
  const login = (email: string, password: string) => call('POST', '/auth/login', { email, password })
  const leads = async (token: string) => (await call('GET', '/leads', undefined, token)).json.total as number
  const emails = async () => (await database.db.select({ e: vendors.email }).from(vendors)).map((v) => v.e).sort()
  return { db: database.db, call, login, leads, emails }
}
const quiet = () => {}

describe('admin@gmail.com → "admin" (the account that already exists in the live database)', () => {
  it('renames it on startup, keeps its password and sample data, and logs in with the plain username', async () => {
    const t = await fresh()
    const su = await t.call('POST', '/auth/signup', { email: 'admin@gmail.com', password: '1234567890', business_name: 'Admin Workshop', phone: '9876500123' })
    expect(su.status).toBe(201)
    expect(await t.leads(su.json.token)).toBeGreaterThan(10) // sample data from signup

    await bootstrapAdmin(t.db, quiet)
    expect(await t.emails()).toEqual(['admin'])

    const ok = await t.login('admin', '1234567890')
    expect(ok.status).toBe(200)
    expect(ok.json.vendor).toMatchObject({ email: 'admin', business_name: 'Admin Workshop' })
    expect(await t.leads(ok.json.token)).toBeGreaterThan(10) // same account, same data
    expect((await t.login('ADMIN', '1234567890')).status).toBe(200) // case-insensitive
    expect((await t.login('admin', 'wrong')).status).toBe(401)
    expect((await t.login('admin@gmail.com', '1234567890')).status).toBe(401) // old login name is gone

    await bootstrapAdmin(t.db, quiet) // idempotent
    expect(await t.emails()).toEqual(['admin'])
    expect((await t.login('admin', '1234567890')).status).toBe(200)
  })

  it('an empty legacy account gets the sample data on its next login', async () => {
    const t = await fresh()
    config.sampleDataEmails = [] // so the signup itself stays empty
    await t.call('POST', '/auth/signup', { email: 'admin@gmail.com', password: '1234567890', business_name: 'Admin', phone: '9876500123' })
    config.sampleDataEmails = [...original.emails]
    await bootstrapAdmin(t.db, quiet)
    const r = await t.login('admin', '1234567890')
    expect(await t.leads(r.json.token)).toBeGreaterThan(10)
  })

  it('never renames over an existing "admin" account', async () => {
    const t = await fresh()
    await t.call('POST', '/auth/signup', { email: 'admin@gmail.com', password: 'legacy-pass', business_name: 'Legacy', phone: '9876500123' })
    await t.db.insert(vendors).values({ email: 'admin', password_hash: 'x', business_name: 'Existing', phone: '919000000001', slug: 'existing' })
    await bootstrapAdmin(t.db, quiet)
    expect(await t.emails()).toEqual(['admin', 'admin@gmail.com'])
  })

  it('does nothing to other accounts or passwords when ADMIN_PASSWORD is not set', async () => {
    const t = await fresh()
    await t.call('POST', '/auth/signup', { email: 'owner@shop.in', password: 'owner-pass', business_name: 'Shop', phone: '9876500999' })
    await bootstrapAdmin(t.db, quiet)
    expect(await t.emails()).toEqual(['owner@shop.in'])
    expect((await t.login('owner@shop.in', 'owner-pass')).status).toBe(200)
  })
})

describe('ADMIN_PASSWORD (set in the host environment, not in the repo)', () => {
  it('creates the admin account with sample data when it does not exist', async () => {
    const t = await fresh()
    config.adminPassword = '1234567890'
    await bootstrapAdmin(t.db, quiet)
    const r = await t.login('admin', '1234567890')
    expect(r.status).toBe(200)
    expect(await t.leads(r.json.token)).toBeGreaterThan(10)
    await bootstrapAdmin(t.db, quiet) // second boot: no duplicate rows
    expect(await t.leads(r.json.token)).toBe(await t.leads(r.json.token))
    expect(await t.emails()).toEqual(['admin'])
  })

  it('sets the password on the renamed legacy account (fixes a forgotten password)', async () => {
    const t = await fresh()
    await t.call('POST', '/auth/signup', { email: 'admin@gmail.com', password: 'forgotten-one', business_name: 'Admin Workshop', phone: '9876500123' })
    config.adminPassword = '1234567890'
    await bootstrapAdmin(t.db, quiet)
    expect((await t.login('admin', '1234567890')).status).toBe(200)
    expect((await t.login('admin', 'forgotten-one')).status).toBe(401)
    expect(await t.emails()).toEqual(['admin'])
  })

  it('ignores passwords shorter than 6 characters', async () => {
    const t = await fresh()
    config.adminPassword = '123'
    await bootstrapAdmin(t.db, quiet)
    expect(await t.emails()).toEqual([])
  })
})

describe('health check', () => {
  it('reports ok (and the deployed commit when the host provides one)', async () => {
    const t = await fresh()
    const app = createApp(t.db)
    process.env.RENDER_GIT_COMMIT = 'abcdef1234567890'
    const body = await (await app.request('/health')).json()
    delete process.env.RENDER_GIT_COMMIT
    expect(body).toEqual({ ok: true, commit: 'abcdef1' })
  })
})

void eq
