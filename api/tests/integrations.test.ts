import { runDueCallbacks } from '../src/services/voice'
import { createHmac } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { desc, eq } from 'drizzle-orm'
import { createDatabase, type Database } from '../src/db/client'
import { createApp } from '../src/app'
import { seedDemo, DEMO_EMAIL, DEMO_PASSWORD } from '../src/db/seed'
import { config } from '../src/config'
import { calls, leads, payments } from '../src/db/schema'
import { resetPineClient } from '../src/services/pine-labs'
import { pollPendingLinks } from '../src/services/payment-poller'
import { transcribeAudio } from '../src/services/elevenlabs'
import { verifyElevenLabs, verifyPineLabs } from '../src/lib/signature'

let database: Database
let app: ReturnType<typeof createApp>
let token = ''

interface Seen { url: string; method: string; headers: Record<string, string>; body: any }
let seen: Seen[] = []
let linkSeq = 0
let convSeq = 0
const pineStatus: Record<string, string> = {}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })

function installFetchMock() {
  seen = []
  vi.stubGlobal('fetch', vi.fn(async (input: any, init: any = {}) => {
    const url = String(input)
    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(init.headers ?? {})) headers[k.toLowerCase()] = String(v)
    let body: any = init.body
    if (typeof body === 'string') { try { body = JSON.parse(body) } catch { /* keep */ } }
    const method = init.method ?? 'GET'
    seen.push({ url, method, headers, body })
    const path = new URL(url).pathname
    if (path.endsWith('/auth/v1/token')) return json({ access_token: 'tok-' + seen.filter((s) => s.url.endsWith('/auth/v1/token')).length, expires_in: 3600 })
    if (path.endsWith('/pay/v1/paymentlink') && method === 'POST') {
      const id = `pl-v1-test-${++linkSeq}`
      return json({ payment_link_id: id, payment_link: `https://pay.pinelabs.test/${id}`, status: 'CREATED', expire_by: body.expire_by }, 201)
    }
    const m = /\/pay\/v1\/paymentlink\/([^/]+)(\/cancel|\/resend)?$/.exec(path)
    if (m) {
      if (!m[2]) return json({ payment_link_id: m[1], payment_link: `https://pay.pinelabs.test/${m[1]}`, status: pineStatus[m[1]] ?? 'CREATED' })
      return json({})
    }
    if (path.endsWith('/v1/convai/sip-trunk/outbound-call')) return json({ success: true, message: 'ok', conversation_id: `conv-test-${++convSeq}`, sip_call_id: 'sip-1' })
    if (path.endsWith('/v1/speech-to-text')) return json({ text: 'namaste ac not cooling' })
    return json({ message: 'unexpected ' + url }, 500)
  }))
}

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, auth = true) {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth && token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}

const snapshot = JSON.parse(JSON.stringify(config)) as typeof config
beforeAll(async () => {
  process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret'
  database = createDatabase({ url: '', dataDir: null })
  await database.migrate()
  await seedDemo(database.db)
  app = createApp(database.db)
  token = (await call('POST', '/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD }, {}, false)).json.token
})
afterAll(() => database.close())
beforeEach(() => { installFetchMock(); resetPineClient() })
afterEach(() => { vi.unstubAllGlobals(); Object.assign(config.pine, snapshot.pine); Object.assign(config.elevenlabs, snapshot.elevenlabs); config.vobizToken = snapshot.vobizToken })

const enablePine = () => Object.assign(config.pine, { enabled: true, clientId: 'cid', clientSecret: 'csecret', baseUrl: 'https://pine.test/api', webhookSecret: Buffer.from('pine-webhook-secret').toString('base64') })
const orderOf = async (q: string) => (await call('GET', `/orders?search=${q}`)).json.orders[0]
const paymentsOf = async (orderId: string) => (await call('GET', `/orders/${orderId}`)).json.payments as any[]

// =====================================================================================================================
describe('Pine Labs — payment links', () => {
  it('stays on the stub when disabled (no network calls)', async () => {
    const o = await orderOf('Pooja')
    const r = await call('POST', `/orders/${o.id}/payment-link`, {})
    expect(r.json.link_id).toMatch(/^plink_/)
    expect(seen).toHaveLength(0)
    await database.db.delete(payments).where(eq(payments.pine_link_id, r.json.link_id)) // leave Pooja clean for the next tests
  })

  it('creates a real link: authenticates once, sends the documented body and headers', async () => {
    enablePine()
    const o = await orderOf('Pooja')
    const r = await call('POST', `/orders/${o.id}/payment-link`, { amount: 100000, description: 'Advance' })
    expect(r.status).toBe(201)
    expect(r.json).toMatchObject({ link_id: 'pl-v1-test-1', link_url: 'https://pay.pinelabs.test/pl-v1-test-1', amount: 100000 })

    const auth = seen[0]
    expect(auth).toMatchObject({ url: 'https://pine.test/api/auth/v1/token', method: 'POST', body: { client_id: 'cid', client_secret: 'csecret', grant_type: 'client_credentials' } })
    const create = seen[1]
    expect(create.url).toBe('https://pine.test/api/pay/v1/paymentlink')
    expect(create.headers.authorization).toBe('Bearer tok-1')
    expect(create.headers['request-id']).toMatch(/^[0-9a-f-]{36}$/)
    expect(Date.parse(create.headers['request-timestamp'])).toBeGreaterThan(Date.now() - 10_000)
    expect(create.body).toMatchObject({
      amount: { value: 100000, currency: 'INR' }, description: 'Advance', allowed_payment_methods: ['UPI', 'CARD'],
      customer: { first_name: 'Pooja', last_name: 'Reddy', mobile_number: '9900177788', country_code: '91' }, merchant_metadata: { order_id: o.id },
    })
    expect(create.body.merchant_payment_link_reference.length).toBeLessThanOrEqual(50)
    const hours = (Date.parse(create.body.expire_by) - Date.now()) / 3_600_000
    expect(hours).toBeGreaterThan(47.9); expect(hours).toBeLessThan(48.1)

    const pending = (await paymentsOf(o.id)).find((p) => p.pine_link_id === 'pl-v1-test-1')
    expect(pending).toMatchObject({ status: 'pending', method: 'pine_labs', amount: 100000 })
    expect((await call('GET', `/orders/${o.id}`)).json.status).toBe('advance_pending')

    await call('POST', `/orders/${o.id}/payment-link`, { amount: 50000 }) // second call reuses the cached token
    expect(seen.filter((s) => s.url.endsWith('/auth/v1/token'))).toHaveLength(1)
  })

  it('surfaces provider failures as 502 without leaking provider details', async () => {
    enablePine()
    vi.stubGlobal('fetch', vi.fn(async (input: any) => (String(input).endsWith('/auth/v1/token') ? json({ access_token: 't', expires_in: 3600 }) : json({ message: 'amount below minimum', secret: 'zzz' }, 400))))
    const o = await orderOf('Pooja')
    const r = await call('POST', `/orders/${o.id}/payment-link`, { amount: 100000 })
    expect(r.status).toBe(502)
    expect(r.json.code).toBe('payment_provider_error')
    expect(JSON.stringify(r.json)).not.toContain('zzz')
  })

  it('poller: CREATED stays pending, PROCESSED pays the order exactly once, stub links are never polled', async () => {
    enablePine()
    const o = await orderOf('Pooja')
    const link = (await paymentsOf(o.id)).find((p) => p.status === 'pending' && p.pine_link_id?.startsWith('pl-v1-test-1'))
    expect(link).toBeTruthy()

    seen.length = 0
    let r = await pollPendingLinks(database.db)
    expect(r).toMatchObject({ paid: 0, failed: 0, errors: 0 })
    expect(seen.some((s) => s.url.includes('plink_'))).toBe(false) // seeded Gopal stub link untouched
    expect((await call('GET', `/orders/${o.id}`)).json.collected).toBe(0)

    pineStatus['pl-v1-test-1'] = 'PARTIAL_PROCESSED'
    expect((await pollPendingLinks(database.db)).paid).toBe(0)

    pineStatus['pl-v1-test-1'] = 'PROCESSED'
    r = await pollPendingLinks(database.db)
    expect(r.paid).toBe(1)
    const after = (await call('GET', `/orders/${o.id}`)).json
    expect(after).toMatchObject({ collected: 100000, status: 'partly_paid' })
    expect(after.events.filter((e: any) => e.action === 'payment_received')).toHaveLength(1)
    expect((await pollPendingLinks(database.db)).paid).toBe(0) // nothing pending any more
  })

  it('poller: an EXPIRED link becomes a failed payment', async () => {
    enablePine()
    const o = await orderOf('Pooja')
    const pending = (await paymentsOf(o.id)).find((p) => p.status === 'pending')
    pineStatus[pending.pine_link_id] = 'EXPIRED'
    expect((await pollPendingLinks(database.db)).failed).toBe(1)
    expect((await paymentsOf(o.id)).find((p) => p.id === pending.id).status).toBe('failed')
  })

  it('poller keeps going when one lookup errors', async () => {
    enablePine()
    const o = await orderOf('Pooja')
    await call('POST', `/orders/${o.id}/payment-link`, { amount: 50000 })
    vi.stubGlobal('fetch', vi.fn(async (input: any) => (String(input).endsWith('/auth/v1/token') ? json({ access_token: 't', expires_in: 3600 }) : json({}, 500))))
    resetPineClient()
    const r = await pollPendingLinks(database.db)
    expect(r.errors).toBe(1)
  })

  it('webhook: refuses unconfigured, bad signatures; reconciles via the API on a valid one', async () => {
    const body = JSON.stringify({ event_type: 'whatever', data: { payment_link_id: 'pl-v1-x' } })
    expect((await call('POST', '/webhooks/pine-labs', body, {}, false)).status).toBe(503) // Pine disabled

    enablePine()
    const sign = (raw: string, ts = String(Math.floor(Date.now() / 1000)), id = 'evt_1') => ({
      'webhook-id': id, 'webhook-timestamp': ts,
      'webhook-signature': 'v1,' + createHmac('sha256', Buffer.from(config.pine.webhookSecret, 'base64')).update(`${id}.${ts}.${raw}`).digest('base64'),
    })
    expect((await call('POST', '/webhooks/pine-labs', body, {}, false)).status).toBe(401)
    expect((await call('POST', '/webhooks/pine-labs', body, { ...sign(body), 'webhook-signature': 'v1,AAAA' }, false)).status).toBe(401)
    expect((await call('POST', '/webhooks/pine-labs', body, sign(body, String(Math.floor(Date.now() / 1000) - 3 * 86400)), false)).status).toBe(401)

    const unknown = await call('POST', '/webhooks/pine-labs', body, sign(body), false)
    expect(unknown.json).toMatchObject({ ok: true, result: 'unknown_link' })
    const none = JSON.stringify({ hello: 1 })
    expect((await call('POST', '/webhooks/pine-labs', none, sign(none), false)).json.ignored).toBe('no_payment_link_id')

    // a real pending link flips to paid through the webhook path
    const o = await orderOf('Pooja')
    const pending = (await paymentsOf(o.id)).find((p) => p.status === 'pending')
    pineStatus[pending.pine_link_id] = 'PROCESSED'
    const payload = JSON.stringify({ type: 'x', data: { nested: { payment_link_id: pending.pine_link_id } } })
    expect((await call('POST', '/webhooks/pine-labs', payload, sign(payload), false)).json.result).toBe('paid')
    expect((await call('POST', '/webhooks/pine-labs', payload, sign(payload), false)).json.result).toBe('paid') // redelivery is a no-op
    expect((await call('GET', `/orders/${o.id}`)).json.events.filter((e: any) => e.action === 'payment_received').length).toBeGreaterThanOrEqual(2) // 1st poller + this one
  })

  it('cancelling an order cancels only CREATED/CLICKED links at Pine', async () => {
    enablePine()
    const o = await orderOf('Sanjay') // partly paid, ₹4,000 still due
    const l1 = (await call('POST', `/orders/${o.id}/payment-link`, { amount: 100000 })).json.link_id
    const l2 = (await call('POST', `/orders/${o.id}/payment-link`, { amount: 50000 })).json.link_id
    pineStatus[l1] = 'CREATED'; pineStatus[l2] = 'PAYMENT_INITIATED'
    seen.length = 0
    expect((await call('PATCH', `/orders/${o.id}`, { status: 'cancelled' })).json.status).toBe('cancelled')
    const cancels = seen.filter((s) => s.method === 'PUT' && s.url.endsWith('/cancel'))
    expect(cancels.map((s) => s.url.split('/').slice(-2)[0])).toEqual([l1])
    expect((await paymentsOf(o.id)).every((p) => p.status !== 'pending')).toBe(true)
  })

  it('customer endpoints: accept creates the order + real advance link; pay-link reuses it; resend hits Pine', async () => {
    enablePine()
    const lead = (await call('GET', '/leads?search=Lakshmi')).json.leads[0]
    const tok = (await call('GET', `/leads/${lead.id}`)).json.quotes[0].token
    const a = await call('POST', `/public/quote/${tok}/accept`, {}, {}, false)
    expect(a.status).toBe(201)
    expect(a.json).toMatchObject({ total: 1404000, amount: 421200, payment_link_url: expect.stringMatching(/^https:\/\/pay\.pinelabs\.test\/pl-v1-test-/) }) // 30% of ₹14,040
    const a2 = await call('POST', `/public/quote/${tok}/accept`, {}, {}, false)
    expect(a2.json.order_token).toBe(a.json.order_token)
    expect(a2.json.payment_link_url).toBe(a.json.payment_link_url) // idempotent: same link, none created
    const p = await call('POST', `/public/order/${a.json.order_token}/pay-link`, {}, {}, false)
    expect(p.json).toMatchObject({ amount: 421200, payment_link_url: a.json.payment_link_url })

    const o = await orderOf('Lakshmi')
    seen.length = 0
    const rs = await call('POST', `/orders/${o.id}/payment-link/resend`)
    expect(rs.json).toEqual({ ok: true, provider: 'pine_labs' })
    expect(seen.find((s) => s.method === 'PATCH')?.url).toMatch(/\/pay\/v1\/paymentlink\/pl-v1-test-\d+\/resend$/)
    expect((await call('POST', `/orders/${(await orderOf('Arvind')).id}/payment-link/resend`)).json.code).toBe('no_pending_link')
  })

  it('verifyPineLabs accepts multiple space-separated signatures', () => {
    const secret = Buffer.from('s').toString('base64'), raw = '{}', id = 'i', ts = String(Math.floor(Date.now() / 1000))
    const good = createHmac('sha256', Buffer.from('s')).update(`${id}.${ts}.${raw}`).digest('base64')
    expect(verifyPineLabs(raw, { id, timestamp: ts, signature: `v1,bogus v1,${good}` }, secret)).toBe(true)
    expect(verifyPineLabs(raw, { id, timestamp: ts, signature: 'v1,bogus' }, secret)).toBe(false)
  })
})

// =====================================================================================================================
const enableEleven = () => Object.assign(config.elevenlabs, { apiKey: 'xi-test', agentId: 'agent_1', phoneNumberId: 'phnum_1', webhookSecret: 'wh-secret', baseUrl: 'https://eleven.test' })
const vobiz = (body: unknown, opts: { token?: string | null; query?: string; form?: boolean } = {}) => {
  const hdr: Record<string, string> = opts.token === null ? {} : { Authorization: `Bearer ${opts.token ?? 'vobiz-tok'}` }
  if (opts.form) {
    return (async () => {
      const r = await app.request(`/api/webhooks/vobiz${opts.query ?? ''}`, { method: 'POST', headers: { ...hdr, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body as Record<string, string>).toString() })
      return { status: r.status, json: (await r.json()) as any }
    })()
  }
  return call('POST', `/webhooks/vobiz${opts.query ?? ''}`, body, hdr, false)
}
const elevenSig = (raw: string, secret = 'wh-secret', t = Math.floor(Date.now() / 1000)) => ({ 'elevenlabs-signature': `t=${t},v0=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}` })
const callRows = () => database.db.select().from(calls).orderBy(desc(calls.created_at))

describe('Vobiz missed call → ElevenLabs callback', () => {
  const missed = { from: '98765 00001', to: '9845012345' }

  it('refuses to run without a configured token and rejects wrong tokens', async () => {
    expect((await vobiz(missed)).status).toBe(503)
    config.vobizToken = 'vobiz-tok'
    expect((await vobiz(missed, { token: 'nope' })).status).toBe(401)
    expect((await vobiz(missed, { token: null })).status).toBe(401)
  })

  it('records the missed call but skips the callback while ElevenLabs is unconfigured', async () => {
    config.vobizToken = 'vobiz-tok'
    Object.assign(config.elevenlabs, { agentId: '', phoneNumberId: '' })
    const r = await vobiz(missed)
    expect(r.json).toMatchObject({ ok: true, skipped: 'elevenlabs_not_configured' })
    expect(seen).toHaveLength(0)
    expect((await callRows()).find((c) => c.direction === 'inbound')).toMatchObject({ from_number: '919876500001', to_number: '919845012345' })
  })

  it('ignores answered calls, bad numbers, unknown vendors, the vendor\'s own number, disabled vendors', async () => {
    config.vobizToken = 'vobiz-tok'; enableEleven()
    expect((await vobiz({ ...missed, call_status: 'answered' })).json.ignored).toBe('call_was_answered')
    expect((await vobiz({ from: '123', to: missed.to })).json.ignored).toBe('invalid_caller_number')
    expect((await vobiz({ from: '9876500009', to: '9000000000' })).json.ignored).toBe('unknown_vendor')
    expect((await vobiz({ from: '9845012345', to: '9845012345' })).json.ignored).toBe('vendor_own_number')
    expect(seen).toHaveLength(0)
    await call('PATCH', '/auth/me', { settings: { ai_callback_enabled: false } })
    expect((await vobiz({ from: '9876500009', to: missed.to })).json.skipped).toBe('ai_callback_disabled')
    await call('PATCH', '/auth/me', { settings: { ai_callback_enabled: true } })
    expect(seen).toHaveLength(0)
  })

  // Call Assistant settings that keep these tests independent of the clock and of who is already a customer
  const openSettings = { enabled: true, wait_minutes: 0, no_night: false, working_hours_only: false, only_unknown: false, mobile_only: true, once_a_day: true, daily_limit: 100, retries: 1 }
  afterEach(async () => { await call('PUT', '/voice/settings', openSettings) }) // a failed test must not leave Call Assistant switched off for the next one

  it('starts the outbound call with the documented request and stores the conversation id', async () => {
    config.vobizToken = 'vobiz-tok'; enableEleven()
    await call('PUT', '/voice/settings', openSettings)
    const r = await vobiz(missed)
    expect(r.json).toMatchObject({ ok: true, callback: 'started', conversation_id: 'conv-test-1' })
    const req = seen[0]
    expect(req.url).toBe('https://eleven.test/v1/convai/sip-trunk/outbound-call')
    expect(req.headers['xi-api-key']).toBe('xi-test')
    expect(req.body).toMatchObject({
      agent_id: 'agent_1', agent_phone_number_id: 'phnum_1', to_number: '+919876500001',
      conversation_initiation_client_data: { dynamic_variables: { business_name: 'Raju AC Repair', vendor_slug: 'raju-ac-repair', customer_phone: '919876500001' } },
    })
    expect((await callRows()).find((c) => c.direction === 'outbound' && c.to_number === '919876500001')).toMatchObject({ elevenlabs_id: 'conv-test-1', status: 'pending' })
  })

  it('does not call the same customer twice in a day, or within 10 minutes when that is turned off', async () => {
    config.vobizToken = 'vobiz-tok'; enableEleven()
    expect((await vobiz(missed)).json.skipped).toBe('skipped_duplicate')
    await call('PUT', '/voice/settings', { once_a_day: false })
    expect((await vobiz(missed)).json.skipped).toBe('duplicate')
    expect(seen).toHaveLength(0)
    await call('PUT', '/voice/settings', { once_a_day: true })
  })

  it('writes a row for every call it chooses not to make, saying why', async () => {
    config.vobizToken = 'vobiz-tok'; enableEleven()
    await call('PUT', '/voice/settings', { ...openSettings, mobile_only: true })
    expect((await vobiz({ from: '022 2345 6789', to: missed.to })).json.skipped).toBe('skipped_landline') // a Mumbai landline
    await call('PUT', '/voice/settings', { no_night: true, working_hours_only: true, hours_from: 0, hours_to: 1 }) // never inside working hours
    expect((await vobiz({ from: '9876500005', to: missed.to })).json.skipped).toBe('skipped_hours')
    await call('PUT', '/voice/settings', { ...openSettings, enabled: false })
    expect((await vobiz({ from: '9876500006', to: missed.to })).json.skipped).toBe('skipped_off')
    expect(seen).toHaveLength(0)
    const skipped = (await callRows()).filter((c) => c.status === 'skipped')
    expect(skipped.map((c) => (c.extracted_data as any).result)).toEqual(expect.arrayContaining(['skipped_hours', 'skipped_landline', 'skipped_off']))
  })

  it('waits before calling when asked to, then calls when the time has come', async () => {
    config.vobizToken = 'vobiz-tok'; enableEleven()
    await call('PUT', '/voice/settings', { ...openSettings, wait_minutes: 5 })
    const r = await vobiz({ from: '9876500007', to: missed.to })
    expect(r.json).toMatchObject({ ok: true, callback: 'scheduled', in_minutes: 5 })
    expect(seen).toHaveLength(0)
    const row = (await callRows()).find((c) => c.to_number === '919876500007')!
    expect(row.status).toBe('scheduled')
    expect(await runDueCallbacks(database.db, new Date())).toBe(0) // not yet
    expect(await runDueCallbacks(database.db, new Date(Date.now() + 6 * 60_000))).toBe(1) // five minutes later
    expect((await callRows()).find((c) => c.id === row.id)).toMatchObject({ status: 'pending', elevenlabs_id: expect.stringMatching(/^conv-test-/) })
    expect(seen).toHaveLength(1)
  })

  it('accepts form-encoded bodies, ?token= auth and ?vendor=slug routing; marks failures without erroring', async () => {
    config.vobizToken = 'vobiz-tok'; enableEleven()
    vi.stubGlobal('fetch', vi.fn(async () => json({ detail: 'sip trunk down' }, 500)))
    const r = await vobiz({ caller: '+91 98765 00002', did: '0000000000' }, { form: true, token: null, query: '?vendor=raju-ac-repair&token=vobiz-tok' })
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ ok: true, callback: 'failed' })
    expect((await callRows()).find((c) => c.direction === 'outbound' && c.to_number === '919876500002')).toMatchObject({ status: 'failed' })
  })
})

describe('ElevenLabs post-call webhook & save_lead tool', () => {
  const postCall = (conv: string, over: Record<string, any> = {}) => JSON.stringify({
    type: 'post_call_transcription', event_timestamp: 1, data: {
      agent_id: 'agent_1', conversation_id: conv, status: 'done',
      transcript: [{ role: 'agent', message: 'Namaste! Raju AC se bol rahe hain.' }, { role: 'user', message: 'AC cooling nahi kar raha' }],
      metadata: { call_duration_secs: 74 },
      analysis: { transcript_summary: 'Customer AC not cooling, wants gas refill.', data_collection_results: { name: { value: 'Imran Ali' }, service: { value: 'gas refill r32' }, date: { value: '2999-01-02' }, notes: { value: 'Third floor flat' } } },
      conversation_initiation_client_data: { dynamic_variables: { customer_phone: '919876500001' } }, ...over,
    },
  })

  it('verifyElevenLabs checks hash, format and the 30-minute window', () => {
    const raw = '{"a":1}', now = Math.floor(Date.now() / 1000)
    const good = elevenSig(raw, 's', now)['elevenlabs-signature']
    expect(verifyElevenLabs(raw, good, 's', now)).toBe(true)
    expect(verifyElevenLabs(raw + ' ', good, 's', now)).toBe(false)
    expect(verifyElevenLabs(raw, good, 'other', now)).toBe(false)
    expect(verifyElevenLabs(raw, elevenSig(raw, 's', now - 31 * 60)['elevenlabs-signature'], 's', now)).toBe(false)
    expect(verifyElevenLabs(raw, 'garbage', 's', now)).toBe(false)
    expect(verifyElevenLabs(raw, undefined, 's', now)).toBe(false)
  })

  it('503 unconfigured, 401 on bad/missing signatures', async () => {
    const raw = postCall('conv-test-1')
    expect((await call('POST', '/webhooks/elevenlabs', raw, elevenSig(raw), false)).status).toBe(503)
    enableEleven()
    expect((await call('POST', '/webhooks/elevenlabs', raw, {}, false)).status).toBe(401)
    expect((await call('POST', '/webhooks/elevenlabs', raw, elevenSig(raw, 'wrong'), false)).status).toBe(401)
  })

  it('creates an ai_call lead from the call, stores transcript + extracted data, and is idempotent on redelivery', async () => {
    enableEleven()
    const raw = postCall('conv-test-1')
    const r = await call('POST', '/webhooks/elevenlabs', raw, elevenSig(raw), false)
    expect(r.status).toBe(200)
    expect(r.json.lead_id).toBeTruthy()

    const lead = (await call('GET', `/leads/${r.json.lead_id}`)).json
    expect(lead).toMatchObject({ name: 'Imran Ali', phone: '919876500001', service: 'Gas Refill R32', source: 'ai_call', status: 'new', event_date: '2999-01-02' })
    expect(lead.notes).toContain('Third floor flat')
    expect(lead.notes).toContain('Customer AC not cooling')
    expect(lead.events[0].details).toMatchObject({ source: 'ai_call' })
    const row = (await database.db.select().from(calls).where(eq(calls.elevenlabs_id, 'conv-test-1')))[0]
    expect(row).toMatchObject({ lead_id: r.json.lead_id, status: 'completed', duration_seconds: 74 })
    expect(row.transcript).toBe('Agent: Namaste! Raju AC se bol rahe hain.\nCustomer: AC cooling nahi kar raha')

    const again = await call('POST', '/webhooks/elevenlabs', raw, elevenSig(raw), false)
    expect(again.json.lead_id).toBe(r.json.lead_id)
    expect((await database.db.select().from(leads).where(eq(leads.call_id, 'conv-test-1')))).toHaveLength(1)
    expect((await call('GET', '/leads?search=Imran')).json.total).toBe(1)
    expect((await call('GET', '/clients?search=98765')).json.total).toBeGreaterThanOrEqual(1)
  })

  it('falls back to "Caller 1234" and ignores unknown vendors / call failures cleanly', async () => {
    enableEleven()
    const [pending] = await database.db.insert(calls).values({ vendor_id: (await database.db.select().from(calls))[0].vendor_id, direction: 'outbound', to_number: '919876500003', elevenlabs_id: 'conv-x', status: 'pending' }).returning()
    const raw = postCall('conv-x', { analysis: { data_collection_results: {} }, conversation_initiation_client_data: { dynamic_variables: { customer_phone: '919876500003' } } })
    const r = await call('POST', '/webhooks/elevenlabs', raw, elevenSig(raw), false)
    expect((await call('GET', `/leads/${r.json.lead_id}`)).json.name).toBe('Caller 0003')

    const stranger = postCall('conv-unknown', { conversation_initiation_client_data: { dynamic_variables: {} } })
    expect((await call('POST', '/webhooks/elevenlabs', stranger, elevenSig(stranger), false)).json.ignored).toBe('unknown_vendor')

    const fail = JSON.stringify({ type: 'call_initiation_failure', data: { conversation_id: 'conv-x', failure_reason: 'busy' } })
    expect((await call('POST', '/webhooks/elevenlabs', fail, elevenSig(fail), false)).status).toBe(200)
    expect((await database.db.select().from(calls).where(eq(calls.id, pending.id)))[0]).toMatchObject({ status: 'failed', extracted_data: { failure_reason: 'busy' } })
    const audio = JSON.stringify({ type: 'post_call_audio', data: { conversation_id: 'conv-x', full_audio: 'AAAA' } })
    expect((await call('POST', '/webhooks/elevenlabs', audio, elevenSig(audio), false)).json.ignored).toBe('post_call_audio')
  })

  it('save_lead tool: needs the bearer secret, then the post-call webhook updates the same lead', async () => {
    enableEleven()
    const base = { conversation_id: 'conv-tool-1', vendor_slug: 'raju-ac-repair', phone: '9876500077', name: 'Zoya Khan', service: 'AC Installation', notes: 'Wants Saturday' }
    expect((await call('POST', '/webhooks/elevenlabs/lead', base, {}, false)).status).toBe(401)
    expect((await call('POST', '/webhooks/elevenlabs/lead', base, { Authorization: 'Bearer wrong' }, false)).status).toBe(401)
    expect((await call('POST', '/webhooks/elevenlabs/lead', { ...base, conversation_id: '' }, { Authorization: 'Bearer wh-secret' }, false)).status).toBe(400)
    expect((await call('POST', '/webhooks/elevenlabs/lead', { ...base, phone: '12' }, { Authorization: 'Bearer wh-secret' }, false)).json.code).toBe('invalid_phone')

    const t = await call('POST', '/webhooks/elevenlabs/lead', base, { Authorization: 'Bearer wh-secret' }, false)
    expect(t.json).toMatchObject({ ok: true, created: true })
    expect((await call('GET', `/leads/${t.json.lead_id}`)).json).toMatchObject({ name: 'Zoya Khan', phone: '919876500077', service: 'AC Installation (Split)', source: 'ai_call' })

    const raw = postCall('conv-tool-1', { conversation_initiation_client_data: { dynamic_variables: { vendor_id: (await database.db.select().from(leads).where(eq(leads.id, t.json.lead_id)))[0].vendor_id, customer_phone: '919876500077' } }, analysis: { transcript_summary: 'Wants installation.', data_collection_results: {} } })
    const pc = await call('POST', '/webhooks/elevenlabs', raw, elevenSig(raw), false)
    expect(pc.json.lead_id).toBe(t.json.lead_id) // same lead, not a duplicate
    expect((await call('GET', '/leads?search=Zoya')).json.total).toBe(1)
    expect((await call('GET', `/leads/${t.json.lead_id}`)).json.notes).toContain('Wants installation.')
  })
})

describe('settings & speech-to-text', () => {
  it('PATCH /auth/me stores a normalised vobiz_number and validates it', async () => {
    const r = await call('PATCH', '/auth/me', { settings: { vobiz_number: '+91 80 4000 1234'.replace(/\D/g, '').slice(-10) } })
    expect(r.json.vendor.settings.vobiz_number).toBe('918040001234')
    expect((await call('PATCH', '/auth/me', { settings: { vobiz_number: '12' } })).status).toBe(400)
    expect((await call('PATCH', '/auth/me', { settings: { vobiz_number: '' } })).json.vendor.settings.vobiz_number).toBeUndefined()
  })
  it('profile picture: one small JPG/PNG/WebP picture, or none; the shared demo shop is locked', async () => {
    const ok = 'data:image/jpeg;base64,' + 'A'.repeat(2000)
    expect((await call('PATCH', '/auth/me', { logo_url: ok })).status).toBe(403) // the demo shop is shared by every visitor
    const su = await call('POST', '/auth/signup', { email: 'pic@example.test', password: 'a-long-passphrase-1', business_name: 'Pic Shop', phone: '9876500011' }, {}, false)
    const mine = (b: unknown) => call('PATCH', '/auth/me', b, { Authorization: `Bearer ${su.json.token}` })
    expect((await mine({ logo_url: ok })).json.vendor.logo_url).toBe(ok)
    expect((await mine({ logo_url: 'data:image/svg+xml;base64,AAAA' })).status).toBe(400)
    expect((await mine({ logo_url: 'https://evil.example/x.png' })).status).toBe(400)
    expect((await mine({ logo_url: 'data:image/png;base64,' + 'A'.repeat(310_000) })).status).toBe(400)
    expect((await mine({ logo_url: '' })).json.vendor.logo_url).toBeNull()
  })
  it('transcribeAudio posts multipart file + model_id to ElevenLabs', async () => {
    enableEleven()
    expect(await transcribeAudio(new Blob(['abc']), 'rec.mp3')).toBe('namaste ac not cooling')
    const req = seen.at(-1)!
    expect(req.url).toBe('https://eleven.test/v1/speech-to-text')
    expect(req.headers['xi-api-key']).toBe('xi-test')
    expect((req.body as FormData).get('model_id')).toBe('scribe_v1')
    expect((req.body as FormData).get('file')).toBeInstanceOf(Blob)
  })
})
