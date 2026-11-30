// The attack check. It looks back over the last two hours (and the day before, for comparison) and writes a short report
// for the owner portal: wrong sign-ins, sign-up bursts, requests turned away, bots, odd traffic and unsafe settings.
// It runs by itself every two hours, and the owner can run it any time.
import { and, count, countDistinct, desc, eq, gte, lt, sql } from 'drizzle-orm'
import type { DB } from '../db/client'
import { admin_audit, analytics_sessions, security_events, security_reports } from '../db/schema'
import { config } from '../config'

const HOUR = 3_600_000
const DAY = 24 * HOUR
export const REPORT_EVERY_MS = 2 * HOUR

export type Level = 'ok' | 'watch' | 'alert'
export interface Finding { level: Level; title: string; detail: string }
export interface Report { level: Level; headline: string; findings: Finding[]; stats: Record<string, number> }

const worst = (fs: Finding[]): Level => (fs.some((f) => f.level === 'alert') ? 'alert' : fs.some((f) => f.level === 'watch') ? 'watch' : 'ok')

/** The biggest number of events one address caused. */
async function topAddress(db: DB, kind: string, from: Date) {
  const rows = await db.select({ ip: security_events.ip_hash, n: count() }).from(security_events).where(and(eq(security_events.kind, kind), gte(security_events.at, from))).groupBy(security_events.ip_hash).orderBy(desc(count())).limit(1)
  return rows[0]?.n ?? 0
}
const countEvents = async (db: DB, kind: string, from: Date) => (await db.select({ n: count() }).from(security_events).where(and(eq(security_events.kind, kind), gte(security_events.at, from))))[0]?.n ?? 0
const countAudit = async (db: DB, kind: string, from: Date) => (await db.select({ n: count() }).from(admin_audit).where(and(eq(admin_audit.kind, kind), gte(admin_audit.at, from))))[0]?.n ?? 0

export async function buildSecurityReport(db: DB, now = Date.now()): Promise<Report> {
  const w = new Date(now - REPORT_EVERY_MS), day = new Date(now - DAY)
  const findings: Finding[] = []
  const add = (level: Level, title: string, detail: string) => findings.push({ level, title, detail })
  const stats: Record<string, number> = {}

  // ---- the owner's own door
  stats.owner_wrong = await countAudit(db, 'login_fail', w)
  stats.owner_locked = await countAudit(db, 'locked', w)
  stats.owner_wrong_24h = await countAudit(db, 'login_fail', day)
  const [ownerIps] = await db.select({ n: countDistinct(admin_audit.ip_hash) }).from(admin_audit).where(and(eq(admin_audit.kind, 'login_ok'), gte(admin_audit.at, day)))
  stats.owner_places_24h = ownerIps?.n ?? 0
  if (stats.owner_locked > 0) add('alert', 'Someone was locked out of your owner login', `${stats.owner_locked} address(es) hit the 5-wrong-tries lock in the last 2 hours. Someone is guessing your password. Use a long passphrase and keep the authenticator code on.`)
  else if (stats.owner_wrong >= 3) add('watch', 'Wrong tries on your owner login', `${stats.owner_wrong} wrong sign-ins in the last 2 hours (${stats.owner_wrong_24h} in a day). Could be you, could be a guesser.`)
  if (stats.owner_places_24h > 2) add('watch', 'Your owner login was used from several places', `${stats.owner_places_24h} different network addresses signed in as you in the last day. If that was not you, change the password.`)

  // ---- shop owners signing in and signing up
  stats.login_fails = await countEvents(db, 'login_fail', w)
  stats.login_fails_top = await topAddress(db, 'login_fail', w)
  stats.signups = await countEvents(db, 'signup', w)
  stats.signups_top = await topAddress(db, 'signup', w)
  stats.rate_limited = await countEvents(db, 'rate_limited', w)
  stats.reset_requests = await countEvents(db, 'reset_request', w)
  if (stats.login_fails_top >= 10 || stats.login_fails >= 30) add('alert', 'Password guessing on shop sign-in', `${stats.login_fails} wrong sign-ins in 2 hours; one address caused ${stats.login_fails_top}. That looks like a script trying passwords.`)
  else if (stats.login_fails >= 10) add('watch', 'More wrong sign-ins than usual', `${stats.login_fails} wrong sign-ins in the last 2 hours.`)
  if (stats.signups_top >= 8) add('alert', 'Sign-up flood from one address', `One address tried ${stats.signups_top} sign-ups in 2 hours (${stats.signups} in total). Fake accounts may be being made.`)
  else if (stats.signups >= 15) add('watch', 'Many sign-up tries', `${stats.signups} sign-up tries in the last 2 hours.`)
  if (stats.rate_limited >= 50) add('alert', 'Many requests were turned away for coming too fast', `${stats.rate_limited} addresses hit the speed limit in 2 hours.`)
  else if (stats.rate_limited >= 10) add('watch', 'Some requests were turned away for coming too fast', `${stats.rate_limited} addresses hit the speed limit in 2 hours.`)
  if (stats.reset_requests >= 10) add('alert', 'Many "forgot password" requests', `${stats.reset_requests} password-reset requests in 2 hours. Someone may be probing for which emails exist.`)
  else if (stats.reset_requests >= 3) add('watch', 'Several "forgot password" requests', `${stats.reset_requests} in the last 2 hours.`)

  // ---- visitors and bots
  const [vis] = await db.select({ n: count() }).from(analytics_sessions).where(and(gte(analytics_sessions.started_at, w), eq(analytics_sessions.is_bot, false)))
  const [bots] = await db.select({ n: count() }).from(analytics_sessions).where(and(gte(analytics_sessions.started_at, w), eq(analytics_sessions.is_bot, true)))
  const [before] = await db.select({ n: count() }).from(analytics_sessions).where(and(gte(analytics_sessions.started_at, day), lt(analytics_sessions.started_at, w), eq(analytics_sessions.is_bot, false)))
  const topIp = await db.select({ n: count() }).from(analytics_sessions).where(and(gte(analytics_sessions.started_at, w), eq(analytics_sessions.is_bot, false), sql`${analytics_sessions.ip_hash} is not null`)).groupBy(analytics_sessions.ip_hash).orderBy(desc(count())).limit(1)
  stats.visits = vis?.n ?? 0; stats.bot_visits = bots?.n ?? 0
  stats.visits_top_address = topIp[0]?.n ?? 0
  const usual = Math.max(1, Math.round((before?.n ?? 0) / 11)) // an average two-hour stretch over the day before
  stats.visits_usual = usual
  if (stats.bot_visits >= 30 && stats.bot_visits > stats.visits) add('watch', 'Mostly robots visiting', `${stats.bot_visits} robot visits against ${stats.visits} real ones in 2 hours. Search engines are normal; a flood is not.`)
  if (stats.visits_top_address >= 40) add('watch', 'One address made many visits', `One address opened ${stats.visits_top_address} visits in 2 hours. It may be a scraper.`)
  if (stats.visits >= 30 && stats.visits >= usual * 5) add('watch', 'Traffic is far above usual', `${stats.visits} visits in 2 hours against about ${usual} usually. Good news if it is a post that took off; check it is not an attack.`)

  // ---- settings that should be safe
  const weak = !config.jwtSecret || config.jwtSecret.length < 32 || /change-me/i.test(config.jwtSecret)
  if (weak) add('alert', 'The secret key is weak', 'Set JWT_SECRET to 32 or more random characters.')
  if (config.isProd && config.enableMockRoutes) add('alert', 'Demo helper routes are on in production', 'Set ENABLE_MOCK_ROUTES=false.')
  if (config.corsOrigins.includes('*')) add('alert', 'Any website can call your API', 'Set CORS_ORIGIN to your website address only.')
  if (config.isProd && !config.superAdmin.totpSecret) add('watch', 'Owner login has no authenticator code', 'Run npm run admin:totp for a second step.')
  // the website itself: does it tell browsers to refuse being framed, and to keep its address private? (only checked on the live server)
  if (config.isProd && /^https:\/\//.test(config.appUrl)) {
    try {
      const res = await fetch(config.appUrl, { method: 'HEAD', signal: AbortSignal.timeout(5000), redirect: 'follow' })
      const h = res.headers, missing = [
        !h.get('x-frame-options') && !/frame-ancestors/i.test(h.get('content-security-policy') ?? '') ? 'protection against being shown inside another site (clickjacking)' : '',
        !h.get('referrer-policy') ? 'a referrer policy' : '', !h.get('permissions-policy') ? 'a permissions policy' : '',
      ].filter(Boolean)
      stats.website_headers_missing = missing.length
      if (missing.length) add('watch', 'The website is missing browser safety settings', `Missing: ${missing.join(', ')}. Add them under the website's Headers settings in Render (the values are in render.yaml).`)
    } catch { /* the website could not be reached from here; not a finding */ }
  }
  stats.settings_ok = weak || (config.isProd && config.enableMockRoutes) || config.corsOrigins.includes('*') ? 0 : 1

  const level = worst(findings)
  const alerts = findings.filter((f) => f.level === 'alert').length, watches = findings.filter((f) => f.level === 'watch').length
  const headline = level === 'ok' ? 'No attack signs in the last 2 hours' : level === 'watch' ? `${watches} thing${watches > 1 ? 's' : ''} to keep an eye on` : `${alerts} sign${alerts > 1 ? 's' : ''} of an attack${watches ? `, ${watches} to watch` : ''}`
  if (!findings.length) add('ok', 'Everything looks normal', 'No password guessing, sign-up floods, robot floods or unsafe settings found.')
  return { level, headline, findings, stats }
}

export async function runSecurityReport(db: DB, trigger: 'scheduled' | 'manual' = 'scheduled', now = Date.now()) {
  const r = await buildSecurityReport(db, now)
  const [row] = await db.insert(security_reports).values({ level: r.level, headline: r.headline, findings: r.findings, stats: r.stats, trigger }).returning()
  return row
}

/** Every two hours, starting a minute after the server wakes up. */
export function startSecurityReports(db: DB) {
  const run = () => runSecurityReport(db, 'scheduled').catch((e) => console.error('security report failed', e))
  const first = setTimeout(run, 60_000)
  const id = setInterval(run, REPORT_EVERY_MS)
  return () => { clearTimeout(first); clearInterval(id) }
}

export async function purgeSecurity(db: DB, now = Date.now()) {
  await db.delete(security_events).where(lt(security_events.at, new Date(now - 90 * DAY)))
  await db.delete(security_reports).where(lt(security_reports.at, new Date(now - 180 * DAY)))
}
