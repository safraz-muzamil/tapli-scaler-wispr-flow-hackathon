// Server health for the owner portal: how fast it answers, whether it was ever down, and how much space it uses.
// Every request is timed in memory; once a minute a "beat" is saved. A gap between beats is downtime (or the host putting a free server to sleep).
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { randomBytes } from 'node:crypto'
import { desc, gte, inArray, lt, sql } from 'drizzle-orm'
import type { MiddlewareHandler } from 'hono'
import type { DB } from '../db/client'
import { analytics_events, server_beats } from '../db/schema'

const MIN = 60_000, HOUR = 3_600_000, DAY = 24 * HOUR
export const BEAT_MS = MIN
const GAP_MS = 2.5 * MIN // no beat for this long: the server was not running
export const BOOT = randomBytes(4).toString('hex')
export const STARTED_AT = Date.now()

// ---- timing every request (kept in memory only)
let minute: number[] = []
let minuteErrors = 0
const routes = new Map<string, { n: number; sum: number; max: number; err: number }>()

/** The pattern of the address (with :id, not the real id), so one route's numbers add up. */
const shape = (path: string) => path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id').replace(/\/(b|q|o)\/[^/]+/, '/$1/:token').replace(/\/\d+(?=\/|$)/g, '/:n')

export const requestTimer: MiddlewareHandler = async (c, next) => {
  if (c.req.method === 'OPTIONS') return next()
  const t0 = performance.now()
  let status = 500
  try { await next(); status = c.res.status } catch (e) { status = 500; throw e } finally {
    const ms = performance.now() - t0
    minute.push(ms); if (status >= 500) minuteErrors++
    const key = `${c.req.method} ${shape(c.req.routePath && c.req.routePath !== '/*' ? c.req.routePath : c.req.path)}`
    const r = routes.get(key) ?? { n: 0, sum: 0, max: 0, err: 0 }
    r.n++; r.sum += ms; r.max = Math.max(r.max, ms); if (status >= 500) r.err++
    if (routes.size < 300 || routes.has(key)) routes.set(key, r)
  }
}

const pct = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }

// ---- the one-minute heartbeat
export async function writeBeat(db: DB, loop?: { mean: number; max: number }, now = Date.now()) {
  const ms = minute; const errors = minuteErrors; minute = []; minuteErrors = 0
  const t0 = performance.now(); let dbMs = 0
  try { await db.execute(sql`select 1`); dbMs = Math.round(performance.now() - t0) } catch { dbMs = 9999 }
  await db.insert(server_beats).values({
    at: new Date(now), boot: BOOT, reqs: ms.length, errors, avg_ms: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 0,
    p95_ms: Math.round(pct(ms, 0.95)), max_ms: Math.round(Math.max(0, ...ms)), db_ms: dbMs, lag_ms: Math.round(loop?.mean ?? 0), mem_mb: Math.round(process.memoryUsage().rss / 1_048_576),
  })
}

export function startHealthBeats(db: DB) {
  const h = monitorEventLoopDelay({ resolution: 20 }); h.enable()
  const beat = () => {
    const loop = { mean: h.mean / 1e6, max: h.max / 1e6 }; h.reset()
    return writeBeat(db, loop).catch((e) => console.error('health beat failed', e))
  }
  void beat() // a beat at start marks the moment the server came up
  const id = setInterval(beat, BEAT_MS)
  const purge = setInterval(() => { void db.delete(server_beats).where(lt(server_beats.at, new Date(Date.now() - 30 * DAY))).catch(() => undefined) }, HOUR)
  return () => { clearInterval(id); clearInterval(purge); h.disable() }
}

// ---- storage
const rowsOf = (res: unknown): Record<string, unknown>[] => (Array.isArray(res) ? res : ((res as { rows?: Record<string, unknown>[] })?.rows ?? []))

export async function storageUsed(db: DB) {
  const total = rowsOf(await db.execute(sql`select pg_database_size(current_database())::bigint as bytes`))[0]
  const tables = rowsOf(await db.execute(sql`select c.relname as name, pg_total_relation_size(c.oid)::bigint as bytes from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 2 desc limit 12`))
  const limit = Math.max(50, Number(process.env.STORAGE_LIMIT_MB ?? 512)) * 1_048_576
  const used = Number(total?.bytes ?? 0)
  return { used_bytes: used, limit_bytes: limit, tables: tables.map((t) => ({ name: String(t.name), bytes: Number(t.bytes) })) }
}

/** Space used by visitor tracking: the three tables as stored on disk. */
export async function visitorStorage(db: DB) {
  const rows = rowsOf(await db.execute(sql`select coalesce(sum(pg_total_relation_size(c.oid)), 0)::bigint as bytes from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in ('analytics_sessions','analytics_events','analytics_replay')`))
  return Number(rows[0]?.bytes ?? 0)
}

/** About how many bytes each visit's actions take. */
export async function eventBytes(db: DB, ids: string[]) {
  if (!ids.length) return new Map<string, number>()
  const rows = await db.select({ id: analytics_events.session_id, b: sql<number>`coalesce(sum(octet_length(coalesce(${analytics_events.label}, '')) + octet_length(coalesce(${analytics_events.path}, '')) + octet_length(coalesce(${analytics_events.data}::text, '')) + 48), 0)::int` })
    .from(analytics_events).where(inArray(analytics_events.session_id, ids)).groupBy(analytics_events.session_id)
  return new Map(rows.map((r) => [r.id, Number(r.b)]))
}

// ---- the report the owner sees
export async function healthReport(db: DB, hours: number, now = Date.now()) {
  const from = new Date(now - hours * HOUR)
  const beats = await db.select().from(server_beats).where(gte(server_beats.at, from)).orderBy(server_beats.at)
  const out = { downtime: [] as { from: string; to: string; seconds: number; kind: 'down' | 'restart' }[] } as Record<string, unknown> & { downtime: { from: string; to: string; seconds: number; kind: 'down' | 'restart' }[] }
  let downSec = 0
  for (let i = 1; i < beats.length; i++) {
    const gap = beats[i].at.getTime() - beats[i - 1].at.getTime()
    if (gap > GAP_MS) { const sec = Math.round((gap - BEAT_MS) / 1000); downSec += sec; out.downtime.push({ from: beats[i - 1].at.toISOString(), to: beats[i].at.toISOString(), seconds: sec, kind: beats[i].boot !== beats[i - 1].boot ? 'restart' : 'down' }) }
  }
  const windowStart = Math.max(from.getTime(), beats[0]?.at.getTime() ?? now)
  const windowSec = Math.max(1, Math.round((now - windowStart) / 1000))
  const lastBeat = beats.at(-1)
  const sinceBeat = lastBeat ? now - lastBeat.at.getTime() : null
  const reqs = beats.reduce((a, b) => a + b.reqs, 0), errors = beats.reduce((a, b) => a + b.errors, 0)
  const weighted = beats.reduce((a, b) => a + b.avg_ms * b.reqs, 0)
  // one point per hour (per day when looking at a week)
  const step = hours > 48 ? DAY : HOUR
  const buckets = new Map<number, typeof beats>()
  for (const b of beats) { const k = Math.floor(b.at.getTime() / step) * step; buckets.set(k, [...(buckets.get(k) ?? []), b]) }
  const series = [...buckets.entries()].map(([t, bs]) => ({ t: new Date(t).toISOString(), reqs: bs.reduce((a, b) => a + b.reqs, 0), errors: bs.reduce((a, b) => a + b.errors, 0), avg_ms: Math.round(bs.reduce((a, b) => a + b.avg_ms * b.reqs, 0) / Math.max(1, bs.reduce((a, b) => a + b.reqs, 0))), p95_ms: Math.max(...bs.map((b) => b.p95_ms)), db_ms: Math.round(bs.reduce((a, b) => a + b.db_ms, 0) / bs.length) }))
  const slow = [...routes.entries()].map(([route, r]) => ({ route, n: r.n, avg_ms: Math.round(r.sum / r.n), max_ms: Math.round(r.max), errors: r.err })).filter((r) => r.n >= 1).sort((a, b) => b.avg_ms - a.avg_ms).slice(0, 8)
  const m = process.memoryUsage()
  return {
    hours, beats: beats.length, availability_pct: Math.max(0, Math.round((1 - downSec / windowSec) * 10000) / 100), downtime_s: downSec, downtime: out.downtime.slice(-20).reverse(),
    last_beat_ago_s: sinceBeat === null ? null : Math.round(sinceBeat / 1000),
    requests: reqs, errors, error_rate_pct: reqs ? Math.round((errors / reqs) * 10000) / 100 : 0, avg_ms: reqs ? Math.round(weighted / reqs) : 0,
    p95_ms: Math.max(0, ...beats.map((b) => b.p95_ms)), max_ms: Math.max(0, ...beats.map((b) => b.max_ms)),
    db_ms: lastBeat?.db_ms ?? 0, lag_ms: lastBeat?.lag_ms ?? 0, series, slow_routes: slow,
    now: { uptime_s: Math.round((now - STARTED_AT) / 1000), memory_mb: Math.round(m.rss / 1_048_576), heap_mb: Math.round(m.heapUsed / 1_048_576), node: process.version, restarts_in_range: new Set(beats.map((b) => b.boot)).size - 1 },
  }
}
