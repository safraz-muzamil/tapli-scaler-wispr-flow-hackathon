// The super admin portal's API: ONE owner, no sign-up, no database account.
//
// Security rules (each one is covered by a test):
//   - Credentials live in the host's environment (SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD_HASH, optional SUPERADMIN_TOTP_SECRET), never in the repo.
//   - Wrong email, wrong password and wrong code all give the same answer, and the password is always checked, so timing gives nothing away.
//   - 5 wrong tries from one address lock that address for 15 minutes, and a locked address is refused even with the right password.
//   - Every attempt is written to the security log (with a hashed address, never the password).
//   - The token has its own key and audience, expires in hours, and stops working if the password hash changes.
//   - Everything except /login answers "not found" to anyone without a valid token, so the portal does not announce itself.
//   - Nothing here is cached by the browser, and nothing is ever returned that could be used to sign in (no hashes, no secrets).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import type { Context, MiddlewareHandler } from 'hono'
import { sign, verify } from 'hono/jwt'
import { and, count, countDistinct, desc, eq, gte, ilike, inArray, lt, or, sql } from 'drizzle-orm'
import type { DB } from '../db/client'
import { admin_audit, ignored_devices, analytics_events, analytics_replay, analytics_sessions, leads, orders, security_reports, vendors } from '../db/schema'
import { config, elevenLabsReady, pineReady, superAdminReady } from '../config'
import { ApiError } from '../lib/errors'
import { verifyPassword } from '../lib/password'
import { verifyTotp } from '../lib/totp'
import { clientIp, ipHash } from './track'
import { runSecurityReport } from '../services/security-report'
import { eventBytes, healthReport, storageUsed, visitorStorage } from '../services/server-health'

const AUD = 'tapli-superadmin'
const MAX_FAILS = 5
const LOCK_MS = 15 * 60_000
const WINDOW_MS = 15 * 60_000
/** A real scrypt hash of a throwaway password, so a wrong email costs the same time as a wrong password. */
const DUMMY_HASH = 'scrypt$00000000000000000000000000000000$' + '00'.repeat(64)

const sha = (s: string) => createHash('sha256').update(s).digest()
const sameText = (a: string, b: string) => timingSafeEqual(sha(a), sha(b))
const adminKey = () => createHash('sha256').update(`${config.jwtSecret}|superadmin|${config.superAdmin.passwordHash}`).digest('hex')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const notFound = () => new ApiError(404, 'Route not found', 'not_found')

/** Everything the browser must not keep. */
const noStore: MiddlewareHandler = async (c, next) => { await next(); c.header('Cache-Control', 'no-store, max-age=0'); c.header('X-Robots-Tag', 'noindex, nofollow') }

const requireSuperAdmin: MiddlewareHandler = async (c, next) => {
  if (!superAdminReady()) throw notFound()
  const h = c.req.header('Authorization') ?? ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : ''
  if (!token) throw notFound()
  try {
    const p = await verify(token, adminKey(), 'HS256')
    if (p.aud !== AUD || p.sub !== 'superadmin') throw new Error('wrong token')
  } catch { throw notFound() }
  await next()
}

const RANGES: Record<string, number> = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 }
const LIVE_MS = 45_000
const DAY = 86_400_000

const pctOf = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0)
const tally = <T,>(rows: T[], key: (r: T) => string | null | undefined, top = 8) => {
  const m = new Map<string, number>()
  for (const r of rows) { const k = key(r) || 'Unknown'; m.set(k, (m.get(k) ?? 0) + 1) }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, top).map(([label, n]) => ({ label, n }))
}
const viewportClass = (w: number | null) => (w === null ? 'Unknown' : w < 480 ? 'Phone (under 480px)' : w < 768 ? 'Large phone (480-767px)' : w < 1200 ? 'Tablet or small laptop' : 'Desktop (1200px+)')

type SessionRow = typeof analytics_sessions.$inferSelect
const sessionView = (s: SessionRow, now = Date.now()) => ({
  id: s.id, visitor_id: s.visitor_id.slice(0, 8), started_at: s.started_at, last_seen_at: s.last_seen_at,
  duration_s: Math.min(7200, Math.max(0, Math.round((s.last_seen_at.getTime() - s.started_at.getTime()) / 1000))), live: now - s.last_seen_at.getTime() < LIVE_MS,
  device: s.device_type, os: s.os, os_version: s.os_version, browser: s.browser, browser_version: s.browser_version, country: s.country, region: s.region, city: s.city, language: s.language,
  source: s.source, referrer: s.referrer, referrer_host: s.referrer_host, utm_source: s.utm_source, utm_medium: s.utm_medium, utm_campaign: s.utm_campaign,
  entry_path: s.entry_path, pages: s.page_count, events: s.event_count, is_new_visitor: s.is_new_visitor, is_bot: s.is_bot, account_kind: s.account_kind, level: s.level,
  viewport_w: s.viewport_w, screen: s.screen_w && s.screen_h ? `${s.screen_w}x${s.screen_h}` : null, timezone: s.timezone, has_replay: s.replay_bytes > 0,
})

/** A spreadsheet cell that cannot run as a formula when opened in Excel or Sheets. */
const csvCell = (v: unknown) => { let s = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"` }

export function superAdminRoutes(db: DB) {
  const r = new Hono()
  r.use('*', noStore)

  // ---- login: the only door
  const tries = new Map<string, { fails: number; first: number; lockedUntil: number }>()
  const audit = (kind: string, ip: string, detail?: string) => db.insert(admin_audit).values({ kind, ip_hash: ipHash(ip), detail: detail?.slice(0, 120) ?? null }).catch(() => undefined)

  r.post('/login', async (c) => {
    const ip = clientIp(c) || 'unknown'
    if (!superAdminReady()) { await audit('not_configured', ip); throw new ApiError(503, 'The admin login is not set up yet. See api/README.md.', 'not_configured') }
    const now = Date.now()
    const t = tries.get(ip) ?? { fails: 0, first: now, lockedUntil: 0 }
    if (now - t.first > WINDOW_MS && t.lockedUntil < now) { t.fails = 0; t.first = now }
    if (t.lockedUntil > now) {
      await audit('locked', ip)
      c.header('Retry-After', String(Math.ceil((t.lockedUntil - now) / 1000)))
      throw new ApiError(429, 'Too many tries. Please wait and try again later.', 'locked')
    }
    let b: Record<string, unknown> = {}
    try { const x = JSON.parse(await c.req.text()); if (x && typeof x === 'object') b = x } catch { /* empty */ }
    const email = String(b.email ?? '').trim().toLowerCase().slice(0, 200), password = String(b.password ?? '').slice(0, 200), code = String(b.code ?? '').slice(0, 12)

    // always do the expensive password check, even for the wrong email
    const emailOk = sameText(email, config.superAdmin.email)
    const passOk = await verifyPassword(password, emailOk ? config.superAdmin.passwordHash : DUMMY_HASH)
    const codeOk = !config.superAdmin.totpSecret || verifyTotp(config.superAdmin.totpSecret, code)
    if (!(emailOk && passOk && codeOk)) {
      t.fails++; tries.set(ip, t)
      if (t.fails >= MAX_FAILS) { t.lockedUntil = now + LOCK_MS; await audit('locked', ip, `after ${t.fails} wrong tries`) }
      await audit('login_fail', ip)
      if (process.env.NODE_ENV !== 'test') await sleep(500 + Math.min(2000, t.fails * 300)) // slows guessing down
      throw new ApiError(401, 'Wrong email, password or code.', 'invalid_credentials') // the same words for every kind of wrong
    }
    tries.delete(ip)
    await audit('login_ok', ip)
    const exp = Math.floor(now / 1000) + Math.round(config.superAdmin.sessionHours * 3600)
    const token = await sign({ sub: 'superadmin', aud: AUD, jti: randomBytes(8).toString('hex'), iat: Math.floor(now / 1000), exp }, adminKey(), 'HS256')
    return c.json({ token, expires_at: new Date(exp * 1000).toISOString(), needs_code: !!config.superAdmin.totpSecret })
  })

  // ---- everything below needs the token
  r.use('*', requireSuperAdmin)

  r.get('/me', (c) => c.json({ email: config.superAdmin.email, second_step: !!config.superAdmin.totpSecret }))

  // GET /live: who is on the site right now, and what they are doing
  r.get('/live', async (c) => {
    const now = Date.now()
    const rows = await db.select().from(analytics_sessions).where(and(gte(analytics_sessions.last_seen_at, new Date(now - LIVE_MS)), eq(analytics_sessions.is_bot, false))).orderBy(desc(analytics_sessions.last_seen_at)).limit(100)
    const latest = new Map<string, { type: string; label: string | null; path: string | null; at: Date }>()
    if (rows.length) {
      const ev = await db.select({ session_id: analytics_events.session_id, type: analytics_events.type, label: analytics_events.label, path: analytics_events.path, at: analytics_events.at })
        .from(analytics_events).where(inArray(analytics_events.session_id, rows.map((x) => x.id))).orderBy(desc(analytics_events.at)).limit(600)
      for (const e of ev) if (!latest.has(e.session_id)) latest.set(e.session_id, e)
    }
    return c.json({ now: new Date(now).toISOString(), count: rows.length, visitors: rows.map((s) => ({ ...sessionView(s, now), current_path: latest.get(s.id)?.path ?? s.entry_path, last_action: latest.get(s.id) ? { type: latest.get(s.id)!.type, label: latest.get(s.id)!.label, at: latest.get(s.id)!.at } : null })) })
  })

  // GET /overview?range=24h|7d|30d|90d&bots=1
  r.get('/overview', async (c) => {
    const days = RANGES[c.req.query('range') ?? '7d'] ?? 7
    const withBots = c.req.query('bots') === '1'
    const now = Date.now(), from = new Date(now - days * DAY)
    const where = withBots ? gte(analytics_sessions.started_at, from) : and(gte(analytics_sessions.started_at, from), eq(analytics_sessions.is_bot, false))
    const rows = await db.select().from(analytics_sessions).where(where).orderBy(desc(analytics_sessions.started_at)).limit(50_000)
    const uniq = new Set(rows.map((x) => x.visitor_id))
    const dur = rows.map((x) => Math.min(7200, Math.max(0, (x.last_seen_at.getTime() - x.started_at.getTime()) / 1000)))
    const [liveNow] = await db.select({ n: count() }).from(analytics_sessions).where(and(gte(analytics_sessions.last_seen_at, new Date(now - LIVE_MS)), eq(analytics_sessions.is_bot, false)))
    const [botCount] = await db.select({ n: count() }).from(analytics_sessions).where(and(gte(analytics_sessions.started_at, from), eq(analytics_sessions.is_bot, true)))

    // sessions over time: hourly for a day, daily otherwise
    const hourly = days === 1, step = hourly ? 3_600_000 : DAY
    const start = Math.floor((now - days * DAY) / step) * step
    const series = Array.from({ length: Math.ceil((now - start) / step) + 1 }, (_, i) => ({ t: new Date(start + i * step).toISOString(), n: 0 }))
    for (const x of rows) { const i = Math.floor((x.started_at.getTime() - start) / step); if (series[i]) series[i].n++ }

    const sessionsWith = async (type: string) => {
      const [x] = await db.select({ n: countDistinct(analytics_events.session_id) }).from(analytics_events).innerJoin(analytics_sessions, eq(analytics_events.session_id, analytics_sessions.id))
        .where(and(eq(analytics_events.type, type), gte(analytics_sessions.started_at, from), eq(analytics_sessions.is_bot, false)))
      return x?.n ?? 0
    }
    const [guest, signup, login] = await Promise.all([sessionsWith('guest'), sessionsWith('signup'), sessionsWith('login')])
    const demoUsers = rows.filter((x) => x.account_kind === 'guest' || x.account_kind === 'vendor').length
    const explored = rows.filter((x) => (x.account_kind === 'guest' || x.account_kind === 'vendor') && x.event_count >= 8).length

    const top = await db.select({ label: analytics_events.label, n: count() }).from(analytics_events).innerJoin(analytics_sessions, eq(analytics_events.session_id, analytics_sessions.id))
      .where(and(eq(analytics_events.type, 'click'), gte(analytics_sessions.started_at, from), eq(analytics_sessions.is_bot, false))).groupBy(analytics_events.label).orderBy(desc(count())).limit(15)
    const topPages = await db.select({ label: analytics_events.path, n: count() }).from(analytics_events).innerJoin(analytics_sessions, eq(analytics_events.session_id, analytics_sessions.id))
      .where(and(eq(analytics_events.type, 'pageview'), gte(analytics_sessions.started_at, from), eq(analytics_sessions.is_bot, false))).groupBy(analytics_events.path).orderBy(desc(count())).limit(10)
    const errs = await db.select({ message: sql<string>`${analytics_events.data}->>'message'`, n: count() }).from(analytics_events).innerJoin(analytics_sessions, eq(analytics_events.session_id, analytics_sessions.id))
      .where(and(eq(analytics_events.type, 'error'), gte(analytics_sessions.started_at, from))).groupBy(sql`${analytics_events.data}->>'message'`).orderBy(desc(count())).limit(8)

    return c.json({
      range: c.req.query('range') ?? '7d', bots_hidden: botCount?.n ?? 0,
      kpis: {
        live_now: liveNow?.n ?? 0, sessions: rows.length, visitors: uniq.size, new_visitors: rows.filter((x) => x.is_new_visitor).length, returning_visitors: rows.filter((x) => !x.is_new_visitor).length,
        avg_duration_s: rows.length ? Math.round(dur.reduce((a, b) => a + b, 0) / rows.length) : 0,
        bounce_rate: pctOf(rows.filter((x) => x.page_count <= 1 && x.event_count <= 1).length, rows.length),
        pages_per_session: rows.length ? Math.round((rows.reduce((a, x) => a + x.page_count, 0) / rows.length) * 10) / 10 : 0,
      },
      series, hourly,
      devices: tally(rows, (x) => x.device_type), os: tally(rows, (x) => x.os), browsers: tally(rows, (x) => x.browser), sources: tally(rows, (x) => x.source, 10),
      referrers: tally(rows.filter((x) => x.referrer_host), (x) => x.referrer_host, 10), campaigns: tally(rows.filter((x) => x.utm_campaign), (x) => x.utm_campaign, 8),
      countries: tally(rows, (x) => x.country), languages: tally(rows, (x) => x.language), entry_pages: tally(rows, (x) => x.entry_path, 8), screens: tally(rows, (x) => viewportClass(x.viewport_w), 5),
      accounts: tally(rows, (x) => (x.account_kind === 'guest' ? 'Tried the demo' : x.account_kind === 'vendor' ? 'Real account' : 'Just looked')),
      funnel: [
        { step: 'Visited', n: rows.length },
        { step: 'Opened the demo', n: Math.max(guest, demoUsers) },
        { step: 'Explored it (8+ actions)', n: explored },
        { step: 'Signed up', n: signup },
        { step: 'Signed in', n: login },
      ],
      top_actions: top.map((x) => ({ label: x.label ?? '(no label)', n: x.n })), top_pages: topPages.map((x) => ({ label: x.label ?? '/', n: x.n })), errors: errs.map((x) => ({ message: x.message ?? '', n: x.n })),
    })
  })

  // GET /sessions?status=live|past|all&device=&os=&browser=&source=&q=&range=&limit=&offset=&bots=1
  const sessionFilter = (c: Context) => {
    const days = RANGES[c.req.query('range') ?? '30d'] ?? 30, now = Date.now()
    const conds = [gte(analytics_sessions.started_at, new Date(now - days * DAY))]
    if (c.req.query('bots') !== '1') conds.push(eq(analytics_sessions.is_bot, false))
    const status = c.req.query('status')
    if (status === 'live') conds.push(gte(analytics_sessions.last_seen_at, new Date(now - LIVE_MS)))
    if (status === 'past') conds.push(lt(analytics_sessions.last_seen_at, new Date(now - LIVE_MS)))
    for (const [q, col] of [['device', analytics_sessions.device_type], ['os', analytics_sessions.os], ['browser', analytics_sessions.browser], ['source', analytics_sessions.source], ['country', analytics_sessions.country]] as const) {
      const v = c.req.query(q); if (v) conds.push(eq(col, v.slice(0, 60)))
    }
    const kind = c.req.query('account'); if (kind === 'guest' || kind === 'vendor') conds.push(eq(analytics_sessions.account_kind, kind)); if (kind === 'none') conds.push(sql`${analytics_sessions.account_kind} is null`)
    for (const [q, col] of [['region', analytics_sessions.region], ['city', analytics_sessions.city]] as const) { const v = c.req.query(q); if (v) conds.push(eq(col, v.slice(0, 60))) }
    const text = (c.req.query('q') ?? '').trim().slice(0, 60).replace(/[%_\\]/g, '')
    if (text) conds.push(or(ilike(analytics_sessions.city, `%${text}%`), ilike(analytics_sessions.region, `%${text}%`), ilike(analytics_sessions.entry_path, `%${text}%`), ilike(analytics_sessions.referrer_host, `%${text}%`), ilike(analytics_sessions.source, `%${text}%`), ilike(analytics_sessions.os, `%${text}%`), ilike(analytics_sessions.browser, `%${text}%`), ilike(analytics_sessions.utm_campaign, `%${text}%`))!)
    return and(...conds)
  }

  r.get('/sessions', async (c) => {
    const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 50) || 50)), offset = Math.max(0, Number(c.req.query('offset') ?? 0) || 0)
    const where = sessionFilter(c)
    const [{ n }] = await db.select({ n: count() }).from(analytics_sessions).where(where)
    const rows = await db.select().from(analytics_sessions).where(where).orderBy(desc(analytics_sessions.started_at)).limit(limit).offset(offset)
    const ev = await eventBytes(db, rows.map((s) => s.id))
    const [rec] = await db.select({ b: sql<number>`coalesce(sum(${analytics_sessions.replay_bytes}), 0)::bigint` }).from(analytics_sessions)
    return c.json({
      total: n, limit, offset,
      sessions: rows.map((s) => ({ ...sessionView(s), storage_bytes: 700 + (ev.get(s.id) ?? 0) + s.replay_bytes })), // about: the visit, its actions and its recording
      storage: { visitors_bytes: await visitorStorage(db), recordings_bytes: Number(rec?.b ?? 0) },
    })
  })

  // GET /visitors?...same filters as /sessions: the visits grouped by the person (the same browser), newest first
  r.get('/visitors', async (c) => {
    const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 30) || 30)), offset = Math.max(0, Number(c.req.query('offset') ?? 0) || 0)
    const rows = await db.select().from(analytics_sessions).where(sessionFilter(c)).orderBy(desc(analytics_sessions.started_at)).limit(20_000)
    const byPerson = new Map<string, SessionRow[]>()
    for (const x of rows) byPerson.set(x.visitor_id, [...(byPerson.get(x.visitor_id) ?? []), x])
    const all = [...byPerson.values()].sort((a, b) => b[0].last_seen_at.getTime() - a[0].last_seen_at.getTime())
    const page = all.slice(offset, offset + limit)
    const ev = await eventBytes(db, page.flatMap((rs) => rs.map((x) => x.id)))
    const now = Date.now()
    const groups = page.map((rs) => {
      const newest = rs[0], oldest = rs[rs.length - 1], placed = rs.find((x) => x.city) ?? rs.find((x) => x.country) ?? newest
      const dur = (x: SessionRow) => Math.min(7200, Math.max(0, Math.round((x.last_seen_at.getTime() - x.started_at.getTime()) / 1000)))
      return {
        key: newest.visitor_id, visitor: newest.visitor_id.slice(0, 8), visits: rs.length, first_seen: oldest.started_at, last_seen: rs.reduce((m, x) => (x.last_seen_at > m ? x.last_seen_at : m), newest.last_seen_at),
        live: rs.some((x) => now - x.last_seen_at.getTime() < LIVE_MS), total_s: rs.reduce((a, x) => a + dur(x), 0), actions: rs.reduce((a, x) => a + x.event_count, 0), pages: rs.reduce((a, x) => a + x.page_count, 0),
        device: newest.device_type, os: newest.os, os_version: newest.os_version, browser: newest.browser, browser_version: newest.browser_version,
        city: placed.city, region: placed.region, country: placed.country, first_source: oldest.source, sources: [...new Set(rs.map((x) => x.source))].slice(0, 4),
        account_kind: rs.some((x) => x.account_kind === 'vendor') ? 'vendor' : rs.some((x) => x.account_kind === 'guest') ? 'guest' : null, is_bot: rs.some((x) => x.is_bot),
        storage_bytes: rs.reduce((a, x) => a + 700 + (ev.get(x.id) ?? 0) + x.replay_bytes, 0),
        list: rs.slice(0, 30).map((x) => ({ id: x.id, started_at: x.started_at, duration_s: dur(x), entry_path: x.entry_path, source: x.source, events: x.event_count, live: now - x.last_seen_at.getTime() < LIVE_MS, has_replay: x.replay_bytes > 0, account_kind: x.account_kind })),
      }
    })
    const [rec] = await db.select({ b: sql<number>`coalesce(sum(${analytics_sessions.replay_bytes}), 0)::bigint` }).from(analytics_sessions)
    return c.json({ total: all.length, limit, offset, visitors: groups, storage: { visitors_bytes: await visitorStorage(db), recordings_bytes: Number(rec?.b ?? 0) } })
  })

  // POST /ignore-device {visitor_id, also_network}: stop counting this device from now on, and delete what it already left
  r.post('/ignore-device', async (c) => {
    let body: { visitor_id?: unknown; also_network?: unknown } = {}
    try { body = await c.req.json() } catch { /* empty */ }
    const vid = typeof body.visitor_id === 'string' ? body.visitor_id.slice(0, 80) : ''
    const net = body.also_network === true ? ipHash(clientIp(c)) : null
    if (vid.length < 8 && !net) throw new ApiError(400, 'This browser has no visitor id yet. Tick "this network" to ignore the connection instead.', 'nothing_to_ignore')
    const add = (kind: string, value: string, note: string) => db.insert(ignored_devices).values({ kind, value, note }).onConflictDoNothing()
    let deleted = 0
    if (vid.length >= 8) { await add('visitor', vid, 'the owner\'s browser'); deleted += (await db.delete(analytics_sessions).where(eq(analytics_sessions.visitor_id, vid)).returning({ id: analytics_sessions.id })).length }
    if (net) { await add('network', net, 'the owner\'s internet connection'); deleted += (await db.delete(analytics_sessions).where(eq(analytics_sessions.ip_hash, net)).returning({ id: analytics_sessions.id })).length }
    await audit('device_ignored', clientIp(c) || 'unknown', `${deleted} visits deleted${net ? ', network too' : ''}`)
    return c.json({ ok: true, deleted })
  })
  r.get('/ignored', async (c) => c.json({ devices: (await db.select().from(ignored_devices).orderBy(desc(ignored_devices.created_at))).map((x) => ({ id: x.id, kind: x.kind, note: x.note, created_at: x.created_at })) }))
  r.delete('/ignored/:id', async (c) => {
    const id = Number(c.req.param('id')); if (!Number.isInteger(id)) throw notFound()
    const gone = await db.delete(ignored_devices).where(eq(ignored_devices.id, id)).returning({ id: ignored_devices.id })
    if (!gone.length) throw notFound()
    await audit('device_unignored', clientIp(c) || 'unknown')
    return c.json({ ok: true })
  })

  // POST /sessions/bulk-delete {ids: [...]}: delete the ticked visits (up to 200 at once)
  r.post('/sessions/bulk-delete', async (c) => {
    let body: { ids?: unknown; visitor_keys?: unknown } = {}
    try { body = await c.req.json() } catch { /* empty */ }
    const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200) : []
    const keys = Array.isArray(body.visitor_keys) ? body.visitor_keys.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 80).slice(0, 100) : [] // every visit of these people
    if (!ids.length && !keys.length) throw new ApiError(400, 'Pick at least one visit', 'nothing_picked')
    const gone = [
      ...(ids.length ? await db.delete(analytics_sessions).where(inArray(analytics_sessions.id, ids)).returning({ id: analytics_sessions.id }) : []),
      ...(keys.length ? await db.delete(analytics_sessions).where(inArray(analytics_sessions.visitor_id, keys)).returning({ id: analytics_sessions.id }) : []),
    ]
    await audit('sessions_deleted', clientIp(c) || 'unknown', `${gone.length} visits`)
    return c.json({ ok: true, deleted: gone.length })
  })

  r.get('/sessions.csv', async (c) => {
    const rows = await db.select().from(analytics_sessions).where(sessionFilter(c)).orderBy(desc(analytics_sessions.started_at)).limit(20_000)
    const head = ['started_at', 'duration_s', 'device', 'os', 'browser', 'country', 'language', 'source', 'referrer_host', 'utm_campaign', 'entry_path', 'pages', 'events', 'new_visitor', 'account']
    const lines = rows.map((s) => { const v = sessionView(s); return [v.started_at.toISOString(), v.duration_s, v.device, `${v.os ?? ''} ${v.os_version ?? ''}`.trim(), `${v.browser ?? ''} ${v.browser_version ?? ''}`.trim(), v.country, v.language, v.source, v.referrer_host, v.utm_campaign, v.entry_path, v.pages, v.events, v.is_new_visitor, v.account_kind ?? 'none'].map(csvCell).join(',') })
    c.header('Content-Type', 'text/csv; charset=utf-8'); c.header('Content-Disposition', 'attachment; filename="tapli-visitors.csv"')
    return c.body([head.map(csvCell).join(','), ...lines].join('\n'))
  })

  const sid = (c: Context) => { const id = c.req.param('id') ?? ''; if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound(); return id }

  r.get('/sessions/:id', async (c) => {
    const id = sid(c)
    const [s] = await db.select().from(analytics_sessions).where(eq(analytics_sessions.id, id)).limit(1)
    if (!s) throw notFound()
    const events = await db.select({ id: analytics_events.id, at: analytics_events.at, type: analytics_events.type, path: analytics_events.path, label: analytics_events.label, data: analytics_events.data })
      .from(analytics_events).where(eq(analytics_events.session_id, id)).orderBy(analytics_events.at, analytics_events.id).limit(3000)
    const earlier = await db.select({ id: analytics_sessions.id, started_at: analytics_sessions.started_at }).from(analytics_sessions).where(and(eq(analytics_sessions.visitor_id, s.visitor_id))).orderBy(desc(analytics_sessions.started_at)).limit(20)
    return c.json({ session: sessionView(s), user_agent: s.user_agent, events, visits_by_same_browser: earlier.map((e) => ({ id: e.id, started_at: e.started_at, this: e.id === id })) })
  })

  r.get('/sessions/:id/replay', async (c) => {
    const id = sid(c)
    const chunks = await db.select({ seq: analytics_replay.seq, events: analytics_replay.events }).from(analytics_replay).where(eq(analytics_replay.session_id, id)).orderBy(analytics_replay.seq)
    return c.json({ events: chunks.flatMap((x) => x.events), chunks: chunks.length })
  })

  r.delete('/sessions/:id', async (c) => {
    const id = sid(c)
    const gone = await db.delete(analytics_sessions).where(eq(analytics_sessions.id, id)).returning({ id: analytics_sessions.id })
    if (!gone.length) throw notFound()
    await audit('session_deleted', clientIp(c) || 'unknown', id.slice(0, 8))
    return c.json({ ok: true })
  })

  // GET /insights?range=: where visitors are, when they come, which sources turn into demo users, and what language they pick
  const countryName = (code: string | null) => { if (!code) return 'Unknown'; try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code } catch { return code } }
  const placeLabel = (x: { city: string | null; region: string | null; country: string | null }) => [x.city, x.region, x.country ? countryName(x.country) : null].filter(Boolean).join(', ') || 'Unknown'
  r.get('/insights', async (c) => {
    const days = RANGES[c.req.query('range') ?? '30d'] ?? 30, now = Date.now(), from = new Date(now - days * DAY)
    const rows = await db.select().from(analytics_sessions).where(and(gte(analytics_sessions.started_at, from), eq(analytics_sessions.is_bot, false))).orderBy(desc(analytics_sessions.started_at)).limit(50_000)
    const [prev] = await db.select({ n: count(), v: countDistinct(analytics_sessions.visitor_id) }).from(analytics_sessions)
      .where(and(gte(analytics_sessions.started_at, new Date(now - 2 * days * DAY)), lt(analytics_sessions.started_at, from), eq(analytics_sessions.is_bot, false)))

    const live = rows.filter((x) => now - x.last_seen_at.getTime() < LIVE_MS).slice(0, 50)
    const cell = new Map<string, { lat: number; lon: number; n: number; label: string }>()
    for (const x of rows) {
      if (x.lat === null || x.lon === null) continue
      const k = `${Math.round(x.lat * 10)}|${Math.round(x.lon * 10)}`, e = cell.get(k)
      if (e) e.n++; else cell.set(k, { lat: Math.round(x.lat * 10) / 10, lon: Math.round(x.lon * 10) / 10, n: 1, label: placeLabel(x) })
    }
    const IST = 330 * 60_000
    const hours = Array.from({ length: 24 }, (_, h) => ({ label: `${String(h).padStart(2, '0')}:00`, n: 0 }))
    const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], weekdays = WD.map((label) => ({ label, n: 0 }))
    for (const x of rows) { const d = new Date(x.started_at.getTime() + IST); hours[d.getUTCHours()].n++; weekdays[d.getUTCDay()].n++ }

    const bySource = new Map<string, SessionRow[]>()
    for (const x of rows) { const k = x.source || 'Direct'; bySource.set(k, [...(bySource.get(k) ?? []), x]) }
    const sources = [...bySource.entries()].map(([source, xs]) => ({
      source, visits: xs.length, visitors: new Set(xs.map((x) => x.visitor_id)).size,
      tried_demo: xs.filter((x) => x.account_kind === 'guest' || x.account_kind === 'vendor').length, signed_up: xs.filter((x) => x.account_kind === 'vendor').length,
      avg_s: Math.round(xs.reduce((a, x) => a + Math.min(7200, Math.max(0, (x.last_seen_at.getTime() - x.started_at.getTime()) / 1000)), 0) / xs.length),
    })).sort((a, b) => b.visits - a.visits).slice(0, 12)

    const langs = await db.select({ label: analytics_events.label, n: count() }).from(analytics_events).innerJoin(analytics_sessions, eq(analytics_events.session_id, analytics_sessions.id))
      .where(and(eq(analytics_events.type, 'language'), gte(analytics_sessions.started_at, from), eq(analytics_sessions.is_bot, false))).groupBy(analytics_events.label).orderBy(desc(count())).limit(6)
    const newV = rows.filter((x) => x.is_new_visitor).length

    return c.json({
      range: c.req.query('range') ?? '30d', total: rows.length,
      compare: { sessions: rows.length, sessions_before: prev?.n ?? 0, visitors: new Set(rows.map((x) => x.visitor_id)).size, visitors_before: prev?.v ?? 0 },
      located: rows.filter((x) => x.country).length, with_city: rows.filter((x) => x.city).length,
      countries: tally(rows, (x) => (x.country ? countryName(x.country) : null), 10),
      regions: tally(rows.filter((x) => x.region), (x) => [x.region, x.country ? countryName(x.country) : null].filter(Boolean).join(', '), 12),
      cities: tally(rows.filter((x) => x.city), (x) => placeLabel(x), 15),
      live_places: live.map((x) => ({ id: x.id, place: placeLabel(x), device: x.device_type, source: x.source, path: null as string | null })),
      pins: [...cell.values()].sort((a, b) => b.n - a.n).slice(0, 200),
      hours, weekdays, sources, languages_picked: langs.map((x) => ({ label: x.label ?? '(none)', n: x.n })),
      returning_share: rows.length ? pctOf(rows.length - newV, rows.length) : 0,
    })
  })

  // GET /accounts: the vendors who signed up (aggregate numbers, no passwords, no customer data)
  r.get('/accounts', async (c) => {
    const now = Date.now()
    const all = await db.select({ id: vendors.id, business_name: vendors.business_name, email: vendors.email, phone: vendors.phone, created_at: vendors.created_at }).from(vendors).orderBy(desc(vendors.created_at)).limit(2000)
    const leadN = await db.select({ vendor_id: leads.vendor_id, n: count() }).from(leads).groupBy(leads.vendor_id)
    const orderN = await db.select({ vendor_id: orders.vendor_id, n: count() }).from(orders).groupBy(orders.vendor_id)
    const L = new Map(leadN.map((x) => [x.vendor_id, x.n])), O = new Map(orderN.map((x) => [x.vendor_id, x.n]))
    const real = all.filter((v) => v.email !== 'shop@demo.invalid')
    const byDay = new Map<string, number>(); for (const v of real) { const k = v.created_at.toISOString().slice(0, 10); byDay.set(k, (byDay.get(k) ?? 0) + 1) }
    return c.json({
      total: real.length, new_7d: real.filter((v) => now - v.created_at.getTime() < 7 * DAY).length, new_30d: real.filter((v) => now - v.created_at.getTime() < 30 * DAY).length, with_orders: real.filter((v) => (O.get(v.id) ?? 0) > 0).length,
      signups_by_day: [...byDay.entries()].sort().slice(-30).map(([day, n]) => ({ day, n })),
      recent: real.slice(0, 200).map((v) => ({ id: v.id, business_name: v.business_name, email: v.email, phone: v.phone, joined: v.created_at, customers: L.get(v.id) ?? 0, orders: O.get(v.id) ?? 0 })),
    })
  })

  // DELETE /accounts/:id: the owner can remove a shop and everything it holds (customers, orders, quotes). The shared demo cannot be removed.
  r.delete('/accounts/:id', async (c) => {
    const id = sid(c)
    const [v] = await db.select({ id: vendors.id, email: vendors.email, business_name: vendors.business_name }).from(vendors).where(eq(vendors.id, id)).limit(1)
    if (!v) throw notFound()
    if (v.email === 'shop@demo.invalid') throw new ApiError(400, 'The shared demo shop cannot be deleted here', 'demo_protected')
    await db.delete(vendors).where(eq(vendors.id, id))
    await audit('account_deleted', clientIp(c), v.business_name)
    return c.json({ ok: true })
  })

  // GET /security: the latest attack report, the earlier ones, and a few live counters
  r.get('/security', async (c) => {
    const reports = await db.select().from(security_reports).orderBy(desc(security_reports.at), desc(security_reports.id)).limit(30)
    return c.json({ latest: reports[0] ?? null, history: reports.slice(1).map((x) => ({ id: x.id, at: x.at, level: x.level, headline: x.headline, trigger: x.trigger })), every_hours: 2 })
  })
  // POST /security/run: run the check now
  r.post('/security/run', async (c) => {
    await audit('security_run', clientIp(c))
    return c.json({ report: await runSecurityReport(db, 'manual') })
  })

  // GET /server?hours=: speed, errors, downtime and storage
  r.get('/server', async (c) => {
    const hours = [1, 24, 168].includes(Number(c.req.query('hours'))) ? Number(c.req.query('hours')) : 24
    return c.json({ ...(await healthReport(db, hours)), storage: await storageUsed(db), commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? null })
  })

  // GET /system: is everything switched on, and is anything unsafe
  const startedAt = Date.now()
  r.get('/system', async (c) => {
    const [s] = await db.select({ n: count() }).from(analytics_sessions)
    const [e] = await db.select({ n: count() }).from(analytics_events)
    const [rp] = await db.select({ bytes: sql<number>`coalesce(sum(${analytics_replay.bytes}), 0)` }).from(analytics_replay)
    const weak = !config.jwtSecret || config.jwtSecret.length < 32 || /change-me/i.test(config.jwtSecret)
    const checks = [
      { name: 'Secret key is long and random', ok: !weak, hint: 'Set JWT_SECRET to 32+ random characters.' },
      { name: 'Demo helper routes are off', ok: !config.enableMockRoutes, hint: 'Set ENABLE_MOCK_ROUTES=false in production.' },
      { name: 'Admin has a second step (authenticator code)', ok: !!config.superAdmin.totpSecret, hint: 'Run npm run admin:totp and set SUPERADMIN_TOTP_SECRET.' },
      { name: 'Running in production mode', ok: config.isProd, hint: 'NODE_ENV=production on the live server.' },
      { name: 'Only your website can call the API (CORS)', ok: config.corsOrigins.length > 0 && !config.corsOrigins.includes('*'), hint: 'Set CORS_ORIGIN to your website address only.' },
      { name: 'Real database (not the built-in test one)', ok: !!config.databaseUrl, hint: 'Set DATABASE_URL on the live server.' },
    ]
    return c.json({
      uptime_s: Math.round((Date.now() - startedAt) / 1000), environment: config.nodeEnv, commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? null,
      services: { guest_login: config.enableGuestLogin, analytics: config.analytics.enabled, call_assistant_ready: elevenLabsReady(), payments_ready: pineReady(), missed_call_webhook: !!config.vobizToken },
      data: { sessions: s?.n ?? 0, events: e?.n ?? 0, recordings_mb: Math.round((Number(rp?.bytes ?? 0) / 1024 / 1024) * 10) / 10, keep_days: config.analytics.retentionDays, keep_recordings_days: config.analytics.replayRetentionDays },
      checks,
    })
  })

  r.get('/audit', async (c) => {
    const rows = await db.select().from(admin_audit).orderBy(desc(admin_audit.at), desc(admin_audit.id)).limit(60)
    return c.json({ entries: rows.map((x) => ({ at: x.at, kind: x.kind, who: x.ip_hash, detail: x.detail })) })
  })
  return r
}
