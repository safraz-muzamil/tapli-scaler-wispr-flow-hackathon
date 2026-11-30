import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDatabase, type Database } from '../src/db/client'
import { createApp } from '../src/app'
import { config } from '../src/config'
import { seedDemo, DEMO_EMAIL, DEMO_PASSWORD } from '../src/db/seed'
import { hashPassword } from '../src/lib/password'
import { base32Decode, newTotpSecret, totpCode, verifyTotp } from '../src/lib/totp'
import { parseUserAgent, sourceOf } from '../src/lib/ua'
import { cleanLabel, cleanPath } from '../src/routes/track'
import { purgeAnalytics } from '../src/services/analytics-retention'
import { analytics_events, analytics_sessions, server_beats, vendors } from '../src/db/schema'
import { eq, inArray } from 'drizzle-orm'

// Test-only values. The real ones live in the host's environment and are never written in this repository.
const ADMIN_EMAIL = 'owner@example.test'
const ADMIN_PW = 'test-only admin passphrase 2026'

let database: Database
let app: ReturnType<typeof createApp>
let vendorToken = ''

const raw = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await app.request(`/api${path}`, { method, headers: { 'content-type': 'text/plain', ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) })
  const text = await res.text()
  let json: any = null; try { json = text ? JSON.parse(text) : null } catch { /* csv */ }
  return { status: res.status, json, text, headers: res.headers }
}
const IP = (n: number) => ({ 'x-forwarded-for': `203.0.113.${n}` })
const UA = {
  chromeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36',
  bot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
}
const start = (over: Record<string, unknown> = {}, ua = UA.chromeWin, ip = 1) => {
  const sid = randomUUID()
  return raw('POST', '/t/start', { sid, vid: 'visitor-' + sid.slice(0, 8), path: '/welcome', referrer: '', level: 'full', language: 'en', screen_w: 1440, screen_h: 900, viewport_w: 1440, ...over }, { 'user-agent': ua, ...IP(ip) }).then((r) => ({ ...r, sid: (over.sid as string) ?? sid }))
}
const login = (body: Record<string, unknown>, ip = 50) => raw('POST', '/mouadh/login', body, IP(ip))
const authed = (token: string) => ({ Authorization: `Bearer ${token}` })
const goodLogin = async (ip = 60) => (await login({ email: ADMIN_EMAIL, password: ADMIN_PW }, ip)).json.token as string

beforeAll(async () => {
  process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret'
  database = createDatabase({ url: '', dataDir: null })
  await database.migrate()
  await seedDemo(database.db)
  app = createApp(database.db)
  vendorToken = (await raw('POST', '/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD })).json.token
})
afterAll(() => database.close())

describe('reading the browser and the referral', () => {
  it('knows the browser, system and kind of device', () => {
    expect(parseUserAgent(UA.chromeWin)).toMatchObject({ device: 'desktop', os: 'Windows', browser: 'Chrome', isBot: false })
    expect(parseUserAgent(UA.safariIphone)).toMatchObject({ device: 'mobile', os: 'iOS', browser: 'Safari' })
    expect(parseUserAgent(UA.androidChrome)).toMatchObject({ device: 'mobile', os: 'Android', browser: 'Chrome' })
    expect(parseUserAgent(UA.bot)).toMatchObject({ device: 'bot', isBot: true })
    expect(parseUserAgent('').browser).toBe('Unknown')
  })
  it('says where a visit came from in plain words', () => {
    expect(sourceOf('linkedin.com', null)).toBe('LinkedIn')
    expect(sourceOf('lnkd.in', null)).toBe('LinkedIn')
    expect(sourceOf('l.wa.me', null) === 'WhatsApp' || sourceOf('wa.me', null) === 'WhatsApp').toBe(true)
    expect(sourceOf(null, null)).toBe('Direct')
    expect(sourceOf('tapli.example', null, ['tapli.example'])).toBe('Direct') // our own site is not a referral
    expect(sourceOf('example.org', 'linkedin')).toBe('LinkedIn') // a link you tagged yourself wins
    expect(sourceOf('example.org', null)).toBe('example.org')
  })
})

describe('what is kept about a visitor, and what is not', () => {
  it('removes secrets, digits and emails before anything is stored', () => {
    expect(cleanPath('/q/AbCdEf123456?utm_source=x#top')).toBe('/q/:token')
    expect(cleanPath('/o/xyz/pay')).toBe('/o/:token/pay')
    expect(cleanPath('leads')).toBe('/leads')
    expect(cleanLabel('Call +91 98450 12345')).toBe('Call •••')
    expect(cleanLabel('Email anita@example.com now')).toBe('Email •@• now')
    expect(cleanLabel('Pay ₹1,850')).toBe('Pay ₹1,850')
  })

  it('stores a visit with its browser, source and a hashed address, and never the address itself', async () => {
    const s = await start({ referrer: 'https://www.linkedin.com/feed/', utm_campaign: 'launch' }, UA.safariIphone, 7)
    expect(s.status).toBe(201)
    const [row] = await database.db.select().from(analytics_sessions).where(eq(analytics_sessions.id, s.sid))
    expect(row).toMatchObject({ device_type: 'mobile', os: 'iOS', browser: 'Safari', source: 'LinkedIn', referrer_host: 'linkedin.com', utm_campaign: 'launch', is_new_visitor: true, level: 'full' })
    expect(row.ip_hash).toMatch(/^[0-9a-f]{16}$/)
    expect(JSON.stringify(row)).not.toContain('203.0.113.7')
  })

  it('knows a returning visitor, and ignores a bad request', async () => {
    const vid = 'returning-visitor-1'
    await start({ vid }); const again = await start({ vid })
    const [row] = await database.db.select().from(analytics_sessions).where(eq(analytics_sessions.id, again.sid))
    expect(row.is_new_visitor).toBe(false)
    expect((await raw('POST', '/t/start', { sid: 'not-a-uuid', vid: 'x' })).status).toBe(400)
    expect((await raw('POST', '/t/start', 'not json at all')).status).toBe(400)
    expect((await raw('POST', '/t/events', { sid: randomUUID(), events: [] })).status).toBe(404)
  })

  it('masks labels, hides secret links, and keeps a real vendor\'s clicks out of the record', async () => {
    const s = await start({ path: '/q/SECRETtoken99' })
    const [first] = await database.db.select().from(analytics_sessions).where(eq(analytics_sessions.id, s.sid))
    expect(first.entry_path).toBe('/q/:token')
    await raw('POST', '/t/events', { sid: s.sid, events: [{ type: 'click', path: '/leads', label: 'Call 98450 12345', t: Date.now() }, { type: 'bogus', label: 'x' }] })
    const stored = async () => (await database.db.select().from(analytics_events).where(eq(analytics_events.session_id, s.sid)).orderBy(analytics_events.id))
    expect((await stored()).map((e) => `${e.type}:${e.label ?? ''}`)).toEqual(['pageview:', 'click:Call •••']) // the unknown type was dropped

    // once the session is a real vendor, only page names are kept
    await raw('POST', '/t/events', { sid: s.sid, account_kind: 'vendor', events: [{ type: 'click', path: '/orders', label: 'Open order for Sunita Kulkarni' }, { type: 'pageview', path: '/orders' }] })
    const [sess] = await database.db.select().from(analytics_sessions).where(eq(analytics_sessions.id, s.sid))
    expect(sess).toMatchObject({ account_kind: 'vendor', level: 'pages' })
    expect((await stored()).slice(2).every((e) => e.label === null)).toBe(true)
    // ... and a vendor's screen is never recorded
    expect((await raw('POST', '/t/replay', { sid: s.sid, seq: 0, events: [{ type: 2 }] })).status).toBe(403)
  })

  it('records the screen only for the landing page and the demo, with a size limit', async () => {
    const s = await start({ level: 'full' })
    expect((await raw('POST', '/t/replay', { sid: s.sid, seq: 0, events: [{ type: 4, data: {} }, { type: 2, data: { node: 1 } }] })).status).toBe(204)
    const pages = await start({ level: 'pages' })
    expect((await raw('POST', '/t/replay', { sid: pages.sid, seq: 0, events: [{ type: 2 }] })).status).toBe(403)
    const big = Array.from({ length: 3000 }, (_, i) => ({ type: 3, data: { text: 'x'.repeat(200), i } }))
    expect((await raw('POST', '/t/replay', { sid: s.sid, seq: 1, events: big })).status).toBe(204)
    // keep adding until the per-visit cap says stop
    let last = 204
    for (let i = 2; i < 20 && last === 204; i++) last = (await raw('POST', '/t/replay', { sid: s.sid, seq: i, events: big })).status
    expect(last).toBe(413)
  })

  it('deletes old visitors and recordings on schedule', async () => {
    const s = await start({}); await database.db.update(analytics_sessions).set({ started_at: new Date(Date.now() - 200 * 86_400_000) }).where(eq(analytics_sessions.id, s.sid))
    const r = await purgeAnalytics(database.db)
    expect(r.sessions).toBeGreaterThanOrEqual(1)
    expect(await database.db.select().from(analytics_sessions).where(eq(analytics_sessions.id, s.sid))).toHaveLength(0)
  })
})

describe('the admin door: strict, quiet, and the same answer for every kind of wrong', () => {
  it('is closed (and silent) until the owner sets it up', async () => {
    Object.assign(config.superAdmin, { email: '', passwordHash: '', totpSecret: '' }) // whatever the developer's own api/.env holds
    expect((await login({ email: ADMIN_EMAIL, password: ADMIN_PW })).status).toBe(503)
    expect((await raw('GET', '/mouadh/overview')).status).toBe(404)
    expect((await raw('GET', '/mouadh/sessions', undefined, authed(vendorToken))).status).toBe(404)
  })

  it('lets only the owner in', async () => {
    Object.assign(config.superAdmin, { email: ADMIN_EMAIL, passwordHash: await hashPassword(ADMIN_PW), totpSecret: '', sessionHours: 8 })
    const wrongEmail = await login({ email: 'someone@else.test', password: ADMIN_PW }, 70)
    const wrongPass = await login({ email: ADMIN_EMAIL, password: 'nope nope nope nope' }, 71)
    const nothing = await login({}, 72)
    for (const r of [wrongEmail, wrongPass, nothing]) { expect(r.status).toBe(401); expect(r.json).toEqual({ error: 'Wrong email, password or code.', code: 'invalid_credentials' }) } // identical, so nothing is given away
    const ok = await login({ email: ` ${ADMIN_EMAIL.toUpperCase()} `, password: ADMIN_PW }, 73)
    expect(ok.status).toBe(200)
    expect(ok.json.token).toBeTruthy()
    expect(JSON.stringify(ok.json)).not.toContain(ADMIN_PW)
    expect((await raw('GET', '/mouadh/me', undefined, authed(ok.json.token))).json).toEqual({ email: ADMIN_EMAIL, second_step: false })
  })

  it('shows nothing to a stranger, a vendor, or a forged token', async () => {
    const good = await goodLogin(74)
    for (const h of [{}, authed(''), authed('abc'), authed(vendorToken), authed(good.slice(0, -3) + 'abc'), authed(good + 'x')]) {
      expect((await raw('GET', '/mouadh/overview', undefined, h as Record<string, string>)).status).toBe(404)
    }
    for (const p of ['/mouadh/live', '/mouadh/sessions', '/mouadh/sessions.csv', '/mouadh/accounts', '/mouadh/system', '/mouadh/audit']) {
      const r = await raw('GET', p); expect(r.status).toBe(404); expect(r.json).toEqual({ error: 'Route not found', code: 'not_found' })
    }
    expect((await raw('DELETE', `/mouadh/sessions/${randomUUID()}`)).status).toBe(404)
  })

  it('locks a guesser out after 5 wrong tries, even if the next try is right', async () => {
    for (let i = 0; i < 5; i++) expect((await login({ email: ADMIN_EMAIL, password: 'guess ' + i }, 80)).status).toBe(401)
    const locked = await login({ email: ADMIN_EMAIL, password: ADMIN_PW }, 80)
    expect(locked.status).toBe(429)
    expect(locked.headers.get('retry-after')).toBeTruthy()
    expect((await login({ email: ADMIN_EMAIL, password: ADMIN_PW }, 81)).status).toBe(200) // a different address is not affected
  })

  it('stops old tokens working when the admin password changes', async () => {
    const before = await goodLogin(82)
    const keep = config.superAdmin.passwordHash
    config.superAdmin.passwordHash = await hashPassword('a completely different phrase 987')
    expect((await raw('GET', '/mouadh/me', undefined, authed(before))).status).toBe(404)
    config.superAdmin.passwordHash = keep
    expect((await raw('GET', '/mouadh/me', undefined, authed(before))).status).toBe(200)
  })

  it('asks for the authenticator code when one is set up', async () => {
    const secret = newTotpSecret()
    expect(base32Decode(secret).length).toBe(20)
    expect(verifyTotp(secret, totpCode(secret))).toBe(true)
    expect(verifyTotp(secret, '000000')).toBe(false)
    expect(verifyTotp(secret, totpCode(secret, Date.now() - 5 * 60_000))).toBe(false) // an old code
    config.superAdmin.totpSecret = secret
    expect((await login({ email: ADMIN_EMAIL, password: ADMIN_PW }, 90)).status).toBe(401) // password alone is not enough
    expect((await login({ email: ADMIN_EMAIL, password: ADMIN_PW, code: '123456' }, 91)).status).toBe(401)
    const ok = await login({ email: ADMIN_EMAIL, password: ADMIN_PW, code: totpCode(secret) }, 92)
    expect(ok.status).toBe(200); expect(ok.json.needs_code).toBe(true)
    config.superAdmin.totpSecret = ''
  })

  it('writes every attempt to the security log, without any password', async () => {
    const t = await goodLogin(95)
    const log = (await raw('GET', '/mouadh/audit', undefined, authed(t))).json.entries as { kind: string; who: string | null; detail: string | null }[]
    const kinds = new Set(log.map((x) => x.kind))
    expect(kinds.has('login_ok')).toBe(true); expect(kinds.has('login_fail')).toBe(true); expect(kinds.has('locked')).toBe(true)
    expect(JSON.stringify(log)).not.toMatch(/guess|passphrase|203\.0\.113/)
  })
})

describe('what the owner sees', () => {
  let token = ''
  let phone: string, desktop: string
  beforeAll(async () => {
    token = await goodLogin(100)
    const a = await start({ referrer: 'https://lnkd.in/x', level: 'full', language: 'hi' }, UA.androidChrome, 21); phone = a.sid
    const b = await start({ referrer: '', utm_campaign: '=HYPERLINK("http://evil.test","click")' }, UA.chromeWin, 22); desktop = b.sid
    await raw('POST', '/t/events', { sid: phone, account_kind: 'guest', events: [{ type: 'guest', path: '/', label: 'Continue as Guest' }, { type: 'click', path: '/home', label: 'Send Price' }, { type: 'click', path: '/home', label: 'Send Price' }] })
    await start({}, UA.bot, 23)
  })

  it('counts who is here now, and splits devices, systems, browsers and sources', async () => {
    const live = (await raw('GET', '/mouadh/live', undefined, authed(token))).json
    expect(live.count).toBeGreaterThanOrEqual(2)
    expect(live.visitors.some((v: any) => v.device === 'mobile' && v.last_action?.label === 'Send Price')).toBe(true)
    expect(live.visitors.every((v: any) => v.device !== 'bot')).toBe(true) // bots are not visitors
    const o = (await raw('GET', '/mouadh/overview?range=7d', undefined, authed(token))).json
    expect(o.kpis.sessions).toBeGreaterThanOrEqual(2)
    expect(o.devices.map((x: any) => x.label)).toEqual(expect.arrayContaining(['mobile', 'desktop']))
    expect(o.os.map((x: any) => x.label)).toEqual(expect.arrayContaining(['Android', 'Windows']))
    expect(o.sources.map((x: any) => x.label)).toContain('LinkedIn')
    expect(o.top_actions[0]).toEqual({ label: 'Send Price', n: 2 })
    expect(o.funnel.map((x: any) => x.step)).toEqual(['Visited', 'Opened the demo', 'Explored it (8+ actions)', 'Signed up', 'Signed in'])
    expect(o.funnel[1].n).toBeGreaterThanOrEqual(1)
    expect(o.bots_hidden).toBeGreaterThanOrEqual(1)
  })

  it('filters visitors, and shows one visitor step by step', async () => {
    const mobile = (await raw('GET', '/mouadh/sessions?device=mobile&status=all', undefined, authed(token))).json
    expect(mobile.sessions.length).toBeGreaterThanOrEqual(1)
    expect(mobile.sessions.every((s: any) => s.device === 'mobile')).toBe(true)
    expect((await raw('GET', '/mouadh/sessions?q=linkedin', undefined, authed(token))).json.total).toBeGreaterThanOrEqual(1)
    const d = (await raw('GET', `/mouadh/sessions/${phone}`, undefined, authed(token))).json
    expect(d.session).toMatchObject({ device: 'mobile', os: 'Android', browser: 'Chrome', source: 'LinkedIn', language: 'hi', account_kind: 'guest' })
    expect(d.events.map((e: any) => e.type)).toEqual(['pageview', 'guest', 'click', 'click'])
    expect((await raw('GET', `/mouadh/sessions/${phone}/replay`, undefined, authed(token))).json).toHaveProperty('events')
    expect((await raw('GET', '/mouadh/sessions/not-an-id', undefined, authed(token))).status).toBe(404)
  })

  it('exports a spreadsheet that cannot run a formula', async () => {
    const csv = await raw('GET', '/mouadh/sessions.csv', undefined, authed(token))
    expect(csv.status).toBe(200); expect(csv.headers.get('content-type')).toContain('text/csv')
    expect(csv.text).toContain(`"'=HYPERLINK`) // the leading = is neutralised
    expect(csv.text).not.toMatch(/(^|,)"=HYPERLINK/m)
  })

  it('lets the owner delete one visitor\'s data', async () => {
    expect((await raw('DELETE', `/mouadh/sessions/${desktop}`, undefined, authed(token))).status).toBe(200)
    expect((await raw('GET', `/mouadh/sessions/${desktop}`, undefined, authed(token))).status).toBe(404)
  })

  it('reports accounts and system health without revealing any secret', async () => {
    const acc = (await raw('GET', '/mouadh/accounts', undefined, authed(token))).json
    expect(acc).toHaveProperty('total'); expect(JSON.stringify(acc)).not.toMatch(/password|hash|scrypt/i)
    const sys = (await raw('GET', '/mouadh/system', undefined, authed(token))).json
    expect(sys.checks.length).toBeGreaterThan(3)
    const text = JSON.stringify(sys)
    for (const secret of [config.jwtSecret, ADMIN_PW, config.superAdmin.passwordHash, config.elevenlabs.apiKey].filter(Boolean)) expect(text).not.toContain(secret)
  })
})

describe('the wall around the whole API', () => {
  it('sends strict headers, and never caches the admin portal', async () => {
    const r = await raw('GET', '/mouadh/me', undefined, authed(await goodLogin(110)))
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(r.headers.get('x-frame-options')).toBe('DENY')
    expect(r.headers.get('referrer-policy')).toBe('no-referrer')
    expect(r.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(r.headers.get('cache-control')).toContain('no-store')
    expect(r.headers.get('x-robots-tag')).toContain('noindex')
    expect(r.headers.get('x-powered-by')).toBeNull()
  })
  it('refuses oversized requests and answers errors in one plain shape', async () => {
    const r = await raw('POST', '/t/events', 'x'.repeat(2 * 1024 * 1024), { 'content-length': String(2 * 1024 * 1024) })
    expect(r.status).toBe(413)
    const nf = await raw('GET', '/nothing/here'); expect(nf.json).toEqual({ error: 'Route not found', code: 'not_found' })
  })
  it('only lets the website itself call the API from a browser', async () => {
    const good = await app.request('/api/auth/me', { method: 'OPTIONS', headers: { Origin: config.corsOrigins[0], 'Access-Control-Request-Method': 'GET' } })
    expect(good.headers.get('access-control-allow-origin')).toBe(config.corsOrigins[0])
    const evil = await app.request('/api/auth/me', { method: 'OPTIONS', headers: { Origin: 'https://evil.test', 'Access-Control-Request-Method': 'GET' } })
    expect(evil.headers.get('access-control-allow-origin')).not.toBe('https://evil.test')
  })
})

describe('where visitors are (worked out on the server, no permission asked, address never stored)', () => {
  it('finds the city from a public address, and shows it only to the owner', async () => {
    Object.assign(config.superAdmin, { email: ADMIN_EMAIL, passwordHash: await hashPassword(ADMIN_PW), totpSecret: '', sessionHours: 8 })
    const india = await start({ path: '/welcome' }, UA.androidChrome, 0).then(() => raw('POST', '/t/start', { sid: randomUUID(), vid: 'geo-visitor-1', path: '/welcome', referrer: '', level: 'full', language: 'en' }, { 'user-agent': UA.androidChrome, 'x-forwarded-for': '49.36.12.5' }))
    expect(india.status).toBe(201)
    const local = await raw('POST', '/t/start', { sid: randomUUID(), vid: 'geo-visitor-2', path: '/welcome', referrer: '', level: 'full', language: 'en' }, { 'user-agent': UA.chromeWin, 'x-forwarded-for': '192.168.1.20' })
    expect(local.status).toBe(201)
    const rows = await database.db.select().from(analytics_sessions).where(inArray(analytics_sessions.visitor_id, ['geo-visitor-1', 'geo-visitor-2']))
    const a = rows.find((x) => x.visitor_id === 'geo-visitor-1')!, b = rows.find((x) => x.visitor_id === 'geo-visitor-2')!
    expect(a.country).toBe('IN'); expect(a.city).toBe('Mumbai'); expect(a.ip_hash).toMatch(/^[0-9a-f]{16}$/)
    expect(JSON.stringify(a)).not.toContain('49.36.12.5')
    expect(b.city).toBeNull(); expect(b.lat).toBeNull() // a private address has no place
    const v6 = await raw('POST', '/t/start', { sid: randomUUID(), vid: 'geo-visitor-3', path: '/welcome', referrer: '', level: 'full', language: 'en' }, { 'user-agent': UA.androidChrome, 'x-forwarded-for': '2409:4081:9e0a:1234::1' })
    expect(v6.status).toBe(201)
    const [c6] = await database.db.select().from(analytics_sessions).where(eq(analytics_sessions.visitor_id, 'geo-visitor-3'))
    expect(c6.country).toBeNull(); expect(c6.lat).toBeNull() // an IPv6 address must not be guessed as somewhere else

    const token = await goodLogin(120)
    const ins = (await raw('GET', '/mouadh/insights?range=7d', undefined, authed(token))).json
    expect(ins.cities.map((x: { label: string }) => x.label)).toContain('Mumbai, MH, India')
    expect(ins.countries[0]).toHaveProperty('label')
    expect(ins.hours).toHaveLength(24); expect(ins.weekdays).toHaveLength(7)
    expect(ins.pins.every((p: { lat: number }) => Math.abs(p.lat * 10 - Math.round(p.lat * 10)) < 1e-6)).toBe(true) // coarse pins only
    expect((await raw('GET', '/mouadh/insights')).status).toBe(404)
  })
})

describe('accounts: full details and the power to delete; the attack check', () => {
  it('shows full emails, deletes a shop, and protects the shared demo', async () => {
    Object.assign(config.superAdmin, { email: ADMIN_EMAIL, passwordHash: await hashPassword(ADMIN_PW), totpSecret: '', sessionHours: 8 })
    const token = await goodLogin(130)
    const su = await raw('POST', '/auth/signup', { email: 'shop.owner@example.test', password: 'a-long-passphrase-1', business_name: 'Test Shop', phone: '9876500022' }, IP(131))
    expect(su.status).toBe(201)
    const list = (await raw('GET', '/mouadh/accounts', undefined, authed(token))).json.recent as { id: string; email: string; phone: string }[]
    const mine = list.find((x) => x.email === 'shop.owner@example.test')!
    expect(mine).toBeTruthy(); expect(mine.phone).toBeTruthy() // the owner sees the whole email, not a hidden one
    expect((await raw('DELETE', `/mouadh/accounts/${mine.id}`)).status).toBe(404) // no token, no door
    expect((await raw('DELETE', `/mouadh/accounts/${mine.id}`, undefined, authed(token))).status).toBe(200)
    expect((await raw('POST', '/auth/login', { email: 'shop.owner@example.test', password: 'a-long-passphrase-1' }, IP(131))).status).toBe(401)
    const log = (await raw('GET', '/mouadh/audit', undefined, authed(token))).json.entries as { kind: string; detail: string | null }[]
    expect(log.some((x) => x.kind === 'account_deleted' && x.detail === 'Test Shop')).toBe(true)
    await seedDemo(database.db)
    const [demo] = await database.db.select({ id: vendors.id }).from(vendors).where(eq(vendors.email, 'raju@rajuac.in'))
    expect((await raw('DELETE', `/mouadh/accounts/${demo.id}`, undefined, authed(token))).status).toBe(400)
  })

  it('spots password guessing and writes a report the owner can read', async () => {
    const token = await goodLogin(132)
    for (let i = 0; i < 12; i++) await raw('POST', '/auth/login', { email: 'nobody@example.test', password: 'guess-' + i }, IP(140))
    await new Promise((r) => setTimeout(r, 300)) // the log is written in the background
    const run = (await raw('POST', '/mouadh/security/run', undefined, authed(token))).json.report
    expect(run.level).toBe('alert')
    expect(run.findings.map((f: { title: string }) => f.title)).toContain('Password guessing on shop sign-in')
    expect(run.stats.login_fails).toBeGreaterThanOrEqual(12)
    const got = (await raw('GET', '/mouadh/security', undefined, authed(token))).json
    expect(got.latest.id).toBe(run.id); expect(got.every_hours).toBe(2)
    expect((await raw('GET', '/mouadh/security')).status).toBe(404)
    expect((await raw('POST', '/mouadh/security/run')).status).toBe(404)
  })
})

describe('visitors: storage and bulk delete; server health', () => {
  it('shows storage per visit and in total, and deletes the ticked visits', async () => {
    const token = await goodLogin(150)
    const a = await start({ path: '/welcome' }, UA.chromeWin, 151), b = await start({ path: '/welcome' }, UA.chromeWin, 152)
    const list = (await raw('GET', '/mouadh/sessions?status=all', undefined, authed(token))).json
    expect(list.sessions[0].storage_bytes).toBeGreaterThanOrEqual(700)
    expect(list.storage.visitors_bytes).toBeGreaterThan(0); expect(list.storage).toHaveProperty('recordings_bytes')
    expect((await raw('POST', '/mouadh/sessions/bulk-delete', { ids: [a.sid, b.sid, 'not-an-id'] })).status).toBe(404)
    expect((await raw('POST', '/mouadh/sessions/bulk-delete', { ids: [] }, authed(token))).status).toBe(400)
    const del = (await raw('POST', '/mouadh/sessions/bulk-delete', { ids: [a.sid, b.sid, 'not-an-id'] }, authed(token))).json
    expect(del.deleted).toBe(2)
    expect((await raw('GET', `/mouadh/sessions/${a.sid}`, undefined, authed(token))).status).toBe(404)
  })

  it('reports speed, storage and downtime', async () => {
    const token = await goodLogin(153)
    const now = Date.now()
    await database.db.insert(server_beats).values([
      { at: new Date(now - 40 * 60_000), boot: 'aaaa1111', reqs: 30, errors: 1, avg_ms: 40, p95_ms: 120, max_ms: 300, db_ms: 3, lag_ms: 1, mem_mb: 120 },
      { at: new Date(now - 39 * 60_000), boot: 'aaaa1111', reqs: 20, errors: 0, avg_ms: 30, p95_ms: 90, max_ms: 150, db_ms: 2, lag_ms: 1, mem_mb: 121 },
      { at: new Date(now - 20 * 60_000), boot: 'bbbb2222', reqs: 5, errors: 0, avg_ms: 25, p95_ms: 60, max_ms: 80, db_ms: 2, lag_ms: 0, mem_mb: 100 }, // the server was away for 19 minutes, then came back as a new start
    ])
    await raw('GET', '/health')
    const h = (await raw('GET', '/mouadh/server?hours=1', undefined, authed(token))).json
    expect(h.requests).toBeGreaterThanOrEqual(55); expect(h.errors).toBe(1); expect(h.p95_ms).toBeGreaterThanOrEqual(120)
    expect(h.downtime).toHaveLength(1); expect(h.downtime[0].kind).toBe('restart'); expect(h.downtime[0].seconds).toBeGreaterThan(15 * 60)
    expect(h.availability_pct).toBeLessThan(100)
    expect(h.storage.used_bytes).toBeGreaterThan(0); expect(h.storage.tables.map((t: { name: string }) => t.name)).toContain('analytics_sessions')
    expect(h.now.node).toMatch(/^v/)
    expect((await raw('GET', '/mouadh/server')).status).toBe(404)
  })
})

describe('visitors grouped by person', () => {
  it('puts the visits of one browser together, and can delete the whole person', async () => {
    const token = await goodLogin(160)
    const vid = 'same-person-' + randomUUID().slice(0, 6)
    for (const ip of [161, 162, 163]) await raw('POST', '/t/start', { sid: randomUUID(), vid, path: '/welcome', referrer: '', level: 'full', language: 'en' }, { 'user-agent': UA.chromeWin, ...IP(ip) })
    await start({ path: '/welcome' }, UA.androidChrome, 164) // someone else
    const g = (await raw('GET', '/mouadh/visitors?status=all', undefined, authed(token))).json
    const mine = g.visitors.find((x: { key: string }) => x.key === vid)
    expect(mine.visits).toBe(3); expect(mine.list).toHaveLength(3); expect(mine.storage_bytes).toBeGreaterThanOrEqual(2100)
    expect(g.total).toBeGreaterThanOrEqual(2)
    expect((await raw('GET', '/mouadh/visitors')).status).toBe(404)
    const del = (await raw('POST', '/mouadh/sessions/bulk-delete', { visitor_keys: [vid] }, authed(token))).json
    expect(del.deleted).toBe(3)
    expect((await raw('GET', '/mouadh/visitors?status=all', undefined, authed(token))).json.visitors.some((x: { key: string }) => x.key === vid)).toBe(false)
  })
})

describe('ignoring the owner\'s own device', () => {
  it('deletes what the device left and stops counting it', async () => {
    const token = await goodLogin(170)
    const vid = 'owner-phone-' + randomUUID().slice(0, 6)
    const visit = (ip: number, v = vid) => raw('POST', '/t/start', { sid: randomUUID(), vid: v, path: '/welcome', referrer: '', level: 'full', language: 'en' }, { 'user-agent': UA.androidChrome, ...IP(ip) })
    expect((await visit(171)).status).toBe(201); expect((await visit(172)).status).toBe(201)
    expect((await raw('POST', '/mouadh/ignore-device', { visitor_id: vid })).status).toBe(404) // no token, no door
    const r = (await raw('POST', '/mouadh/ignore-device', { visitor_id: vid }, authed(token))).json
    expect(r.deleted).toBe(2)
    const again = await visit(173)
    expect(again.status).toBe(200); expect(again.json).toEqual({ ignore: true }) // the browser is told to stop
    expect((await visit(174, 'someone-else-' + randomUUID().slice(0, 6))).status).toBe(201) // other people still counted
    const list = (await raw('GET', '/mouadh/ignored', undefined, authed(token))).json.devices
    expect(list.some((x: { kind: string }) => x.kind === 'visitor')).toBe(true)
    await raw('DELETE', `/mouadh/ignored/${list.find((x: { kind: string }) => x.kind === 'visitor').id}`, undefined, authed(token))
    expect((await visit(175)).status).toBe(201) // counted again once removed from the list
  })
})
