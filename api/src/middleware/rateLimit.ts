import type { MiddlewareHandler } from 'hono'
import { getConnInfo } from '@hono/node-server/conninfo'
import { ApiError } from '../lib/errors'
import { logSecurity } from '../lib/security-log'

/** Tiny fixed-window limiter for unauthenticated endpoints (per client IP, per bucket). Single-instance only. */
export function rateLimit(bucket: string, max: number, windowMs = 60_000): MiddlewareHandler {
  const hits = new Map<string, { n: number; reset: number }>()
  let lastSweep = Date.now()
  return async (c, next) => {
    if (process.env.NODE_ENV === 'test') return next()
    let ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || ''
    if (!ip) { try { ip = getConnInfo(c).remote.address ?? '' } catch { /* no socket (tests) */ } }
    const now = Date.now()
    if (now - lastSweep > windowMs) { for (const [k, v] of hits) if (v.reset < now) hits.delete(k); lastSweep = now }
    const key = `${bucket}:${ip || 'unknown'}`
    const h = hits.get(key)
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + windowMs })
    else if (++h.n > max) {
      if (h.n === max + 1) logSecurity('rate_limited', ip, bucket) // once per window, not on every refused request
      c.header('Retry-After', String(Math.ceil((h.reset - now) / 1000)))
      throw new ApiError(429, 'Too many requests — please wait a minute and try again', 'rate_limited')
    }
    await next()
  }
}
