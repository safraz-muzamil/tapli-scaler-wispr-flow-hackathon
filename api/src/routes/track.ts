// Visitor tracking: what the browser reports about a visit. Public (visitors are not signed in), so every number and
// string is checked and cut down here, whatever the browser sends. Nothing personal is stored:
//   - the IP address is kept only as a salted hash
//   - digits and email addresses in button labels are masked
//   - customer links (/q/:token, /o/:token) are stored without the secret token
//   - on a real vendor's account only page names are kept, never clicks or recordings
import { createHash } from 'node:crypto'
import { Hono } from 'hono'
import { getConnInfo } from '@hono/node-server/conninfo'
import { and, eq, or, sql } from 'drizzle-orm'
import type { Context } from 'hono'
import type { DB } from '../db/client'
import { lookupPlace } from '../lib/geo'
import { ignored_devices, analytics_events, analytics_replay, analytics_sessions } from '../db/schema'
import { config } from '../config'
import { hostOf, parseUserAgent, sourceOf } from '../lib/ua'
import { rateLimit } from '../middleware/rateLimit'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TYPES = new Set(['pageview', 'click', 'submit', 'language', 'error', 'visibility', 'guest', 'signup', 'login', 'logout', 'custom'])
const MAX_EVENTS_PER_REQUEST = 40
export const MAX_REPLAY_BYTES_PER_SESSION = 8 * 1024 * 1024
const MAX_REPLAY_BYTES_PER_REQUEST = 900 * 1024

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const int = (v: unknown, lo: number, hi: number) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= lo && x <= hi ? x : null }

/** A page address without its query, and without the secret in a customer link. */
export function cleanPath(p: unknown): string {
  let s = str(p, 200).split('?')[0].split('#')[0] || '/'
  if (!s.startsWith('/')) s = '/' + s
  s = s.replace(/^\/(q|o)\/[^/]+/, '/$1/:token')
  return s.slice(0, 120)
}

/** A button's words, with anything that could identify a person taken out: long digit runs and email addresses. */
export function cleanLabel(l: unknown): string {
  return str(l, 160).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '•@•').replace(/\+?\d[\d\s-]{4,}\d/g, '•••').replace(/\s+/g, ' ').slice(0, 100)
}

export function clientIp(c: Context): string {
  const fwd = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || c.req.header('cf-connecting-ip')
  if (fwd) return fwd
  try { return getConnInfo(c).remote.address ?? '' } catch { return '' }
}
export const ipHash = (ip: string) => (ip ? createHash('sha256').update(`${config.jwtSecret}|${ip}`).digest('hex').slice(0, 16) : null)

const ownHosts = () => [config.appUrl, ...config.corsOrigins].map((u) => hostOf(u)).filter((h): h is string => !!h)

/** The request body as an object, or null when it is too big, not JSON, or not an object. (Browsers send text/plain so no preflight is needed.) */
async function readBody(c: Context, maxBytes: number): Promise<Record<string, any> | null> {
  if (Number(c.req.header('content-length') ?? 0) > maxBytes) return null
  try {
    const t = await c.req.text()
    if (t.length > maxBytes) return null
    const j = JSON.parse(t)
    return j && typeof j === 'object' && !Array.isArray(j) ? j : null
  } catch { return null }
}

export function trackRoutes(db: DB) {
  const r = new Hono()
  r.use('*', async (c, next) => { if (!config.analytics.enabled) return c.body(null, 204); await next() })
  r.use('*', rateLimit('track', 300))

  // POST /t/start: a visit begins (the browser makes up the session id, so it can keep going before the reply arrives)
  r.post('/start', async (c) => {
    const b = await readBody(c, 8_000); if (!b) return c.body(null, 400)
    const sid = str(b.sid, 40), vid = str(b.vid, 60)
    if (!UUID.test(sid) || vid.length < 8) return c.body(null, 400)
    // the owner's own devices are not counted: say so, and the browser switches its tracking off
    const mine = await db.select({ id: ignored_devices.id }).from(ignored_devices).where(or(and(eq(ignored_devices.kind, 'visitor'), eq(ignored_devices.value, vid)), and(eq(ignored_devices.kind, 'network'), eq(ignored_devices.value, ipHash(clientIp(c)) ?? '-')))).limit(1)
    if (mine.length) return c.json({ ignore: true })
    const ua = parseUserAgent(c.req.header('user-agent'))
    const host = hostOf(str(b.referrer, 300)); const external = host && !ownHosts().includes(host) ? host : null
    const utm = { source: str(b.utm_source, 60) || null, medium: str(b.utm_medium, 60) || null, campaign: str(b.utm_campaign, 80) || null }
    const [seen] = await db.select({ id: analytics_sessions.id }).from(analytics_sessions).where(eq(analytics_sessions.visitor_id, vid)).limit(1)
    const path = cleanPath(b.path)
    const level = b.level === 'full' ? 'full' : 'pages'
    const place = await lookupPlace(clientIp(c))
    const country = (c.req.header('cf-ipcountry') || c.req.header('x-vercel-ip-country') || '').toUpperCase().slice(0, 2) || null
    await db.insert(analytics_sessions).values({
      id: sid, visitor_id: vid, ip_hash: ipHash(clientIp(c)), country: (country && country !== 'XX' && /^[A-Z]{2}$/.test(country) ? country : null) ?? place?.country ?? null, region: place?.region ?? null, city: place?.city ?? null, lat: place?.lat ?? null, lon: place?.lon ?? null,
      user_agent: str(c.req.header('user-agent'), 300), device_type: ua.device, os: ua.os, os_version: ua.osVersion, browser: ua.browser, browser_version: ua.browserVersion, is_bot: ua.isBot,
      referrer: external ? str(b.referrer, 300).split('?')[0] : null, referrer_host: external, source: sourceOf(external, utm.source, ownHosts()),
      utm_source: utm.source, utm_medium: utm.medium, utm_campaign: utm.campaign, entry_path: path, language: str(b.language, 12) || null,
      screen_w: int(b.screen_w, 100, 10_000), screen_h: int(b.screen_h, 100, 10_000), viewport_w: int(b.viewport_w, 100, 10_000), timezone: str(b.tz, 60) || null,
      is_new_visitor: !seen, level, page_count: 1, event_count: 1,
    }).onConflictDoNothing()
    await db.insert(analytics_events).values({ session_id: sid, type: 'pageview', path }).catch(() => undefined)
    return c.body(null, 201)
  })

  // POST /t/events: a batch of things the visitor did
  r.post('/events', async (c) => {
    const b = await readBody(c, 64_000); if (!b) return c.body(null, 400)
    const sid = str(b.sid, 40); if (!UUID.test(sid)) return c.body(null, 400)
    const [s] = await db.select().from(analytics_sessions).where(eq(analytics_sessions.id, sid)).limit(1)
    if (!s) return c.body(null, 404)
    const kind = b.account_kind === 'guest' || b.account_kind === 'vendor' ? b.account_kind : b.account_kind === 'none' ? null : s.account_kind
    // a real vendor's account is never recorded in detail; a session can only be lowered to "pages", not raised
    const level = kind === 'vendor' || b.level === 'pages' ? 'pages' : s.level
    const now = Date.now(), started = s.started_at.getTime()
    const list: any[] = Array.isArray(b.events) ? b.events.slice(0, MAX_EVENTS_PER_REQUEST) : []
    const rows = list.filter((e) => e && TYPES.has(e.type)).map((e) => {
      const detailed = level === 'full' && e.type !== 'pageview'
      let data: Record<string, unknown> | null = null
      if (detailed && e.data && typeof e.data === 'object') { const t = JSON.stringify(e.data); if (t.length <= 400) data = e.data }
      const t = Number(e.t)
      return {
        session_id: sid, type: e.type as string, path: cleanPath(e.path),
        at: new Date(Number.isFinite(t) ? Math.min(now, Math.max(started, t)) : now),
        label: e.type === 'pageview' ? null : (e.type === 'click' || e.type === 'submit') && !detailed ? null : cleanLabel(e.label) || null,
        data: e.type === 'error' ? { message: str(e.data?.message, 160) } : data,
      }
    })
    if (rows.length) await db.insert(analytics_events).values(rows)
    await db.update(analytics_sessions).set({
      last_seen_at: new Date(), event_count: sql`${analytics_sessions.event_count} + ${rows.length}`, page_count: sql`${analytics_sessions.page_count} + ${rows.filter((x) => x.type === 'pageview').length}`,
      account_kind: kind, level,
    }).where(eq(analytics_sessions.id, sid))
    return c.body(null, 204)
  })

  // POST /t/ping: still here (sent every 15 seconds while the page is open and visible)
  r.post('/ping', async (c) => {
    const b = await readBody(c, 2_000); if (!b) return c.body(null, 400)
    const sid = str(b.sid, 40); if (!UUID.test(sid)) return c.body(null, 400)
    const res = await db.update(analytics_sessions).set({ last_seen_at: new Date() }).where(eq(analytics_sessions.id, sid)).returning({ id: analytics_sessions.id })
    return c.body(null, res.length ? 204 : 404)
  })

  // POST /t/replay: a chunk of the screen recording. Only for sessions on the landing page and the guest demo.
  r.post('/replay', async (c) => {
    const b = await readBody(c, MAX_REPLAY_BYTES_PER_REQUEST); if (!b) return c.body(null, 413)
    const sid = str(b.sid, 40); const seq = int(b.seq, 0, 100_000)
    if (!UUID.test(sid) || seq === null || !Array.isArray(b.events) || b.events.length === 0) return c.body(null, 400)
    const [s] = await db.select().from(analytics_sessions).where(eq(analytics_sessions.id, sid)).limit(1)
    if (!s) return c.body(null, 404)
    if (s.level !== 'full' || s.account_kind === 'vendor') return c.body(null, 403)
    const bytes = JSON.stringify(b.events).length
    if (s.replay_bytes + bytes > MAX_REPLAY_BYTES_PER_SESSION) return c.body(null, 413)
    await db.insert(analytics_replay).values({ session_id: sid, seq, events: b.events, bytes }).onConflictDoNothing()
    await db.update(analytics_sessions).set({ replay_bytes: sql`${analytics_sessions.replay_bytes} + ${bytes}`, last_seen_at: new Date() }).where(eq(analytics_sessions.id, sid))
    return c.body(null, 204)
  })
  return r
}
