import type { MiddlewareHandler } from 'hono'
import { sign, verify } from 'hono/jwt'
import { config } from '../config'
import { ApiError } from '../lib/errors'

export type AppEnv = { Variables: { vendorId: string } }

const TTL_SECONDS = 60 * 60 * 24 * 30

export const signToken = (vendorId: string) =>
  sign({ sub: vendorId, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS }, config.jwtSecret, 'HS256')

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const h = c.req.header('Authorization') ?? ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : ''
  if (!token) throw new ApiError(401, 'Sign in to continue', 'unauthorized')
  try {
    const payload = await verify(token, config.jwtSecret, 'HS256')
    if (typeof payload.sub !== 'string') throw new Error('bad sub')
    c.set('vendorId', payload.sub)
  } catch {
    throw new ApiError(401, 'Your session has expired. Please sign in again.', 'unauthorized')
  }
  await next()
}
