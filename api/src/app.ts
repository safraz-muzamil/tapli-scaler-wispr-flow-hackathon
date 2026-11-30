import { demoMode } from './config'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import { logger } from 'hono/logger'
import { config } from './config'
import { initSecurityLog } from './lib/security-log'
import { requestTimer } from './services/server-health'
import type { DB } from './db/client'
import { onError } from './middleware/error'
import { requireAuth, type AppEnv } from './middleware/auth'
import { authRoutes } from './routes/auth'
import { leadRoutes } from './routes/leads'
import { orderRoutes } from './routes/orders'
import { clientRoutes } from './routes/clients'
import { quoteRoutes } from './routes/quotes'
import { statsRoutes } from './routes/stats'
import { voiceRoutes } from './routes/voice'
import { trackRoutes } from './routes/track'
import { superAdminRoutes } from './routes/superadmin'
import { insightRoutes } from './routes/insights'
import { mockPublicRoutes, mockRoutes } from './routes/mock'
import { publicRoutes } from './routes/public'
import { whatsappRoutes } from './routes/whatsapp'
import { webhookRoutes } from './routes/webhooks'

/** Build the Hono app for a given database (tests pass an in-memory PGlite). Mounted under /api. */
export function createApp(db: DB) {
  initSecurityLog(db)
  const api = new Hono<AppEnv>()
  api.use('*', requestTimer) // times every request for the owner portal's speed report
  // nothing here is a web page, so the browser is told to treat every reply as plain data and never to show it in a frame
  api.use('*', bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json({ error: 'That request is too large', code: 'too_large' }, 413) }))
  api.use('*', cors({ origin: config.corsOrigins, allowHeaders: ['Content-Type', 'Authorization'], allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], maxAge: 600 }))

  api.route('/auth', authRoutes(db))
  api.route('/', publicRoutes(db)) // no auth: /public/*, /lead-machine/track
  api.route('/mouadh', superAdminRoutes(db)) // the owner's portal: its own strict login, see routes/superadmin.ts
  if (config.analytics.enabled) api.route('/t', trackRoutes(db)) // no auth: visitor analytics (see routes/track.ts for what is and is not stored)
  if (!demoMode) api.route('/webhooks', webhookRoutes(db)) // no JWT: each webhook verifies its own secret/signature

  // Authenticated surface. Public (no-auth) routes are mounted separately so they are never gated.
  for (const prefix of ['/leads', '/orders', '/clients', '/quotes', '/stats', '/tasks', '/lead-machine/stats', '/ad-links', '/voice', '/expenses', '/mock/payments']) {
    api.use(prefix, requireAuth)
    api.use(`${prefix}/*`, requireAuth)
  }
  api.route('/leads', leadRoutes(db))
  api.route('/orders', orderRoutes(db))
  api.route('/clients', clientRoutes(db))
  api.route('/quotes', quoteRoutes(db))
  api.route('/', whatsappRoutes(db)) // /leads/:id/whatsapp, /orders/:id/whatsapp (behind the /leads, /orders auth gates)
  api.route('/', statsRoutes(db))
  api.route('/', insightRoutes(db))
  api.route('/', voiceRoutes(db))
  if (config.enableMockRoutes) {
    api.route('/mock', mockRoutes(db))
    api.route('/mock/public', mockPublicRoutes(db))
  }

  const app = new Hono()
  app.use('*', secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] },
    xFrameOptions: 'DENY', xContentTypeOptions: 'nosniff', referrerPolicy: 'no-referrer', crossOriginResourcePolicy: false, crossOriginOpenerPolicy: 'same-origin',
    strictTransportSecurity: config.isProd ? 'max-age=63072000; includeSubDomains' : false,
    permissionsPolicy: { camera: [], microphone: [], geolocation: [], payment: [], usb: [] },
  }))
  app.use('*', logger((s) => { if (!config.isProd || !s.includes('/health')) console.log(s) }))
  // the public health check says only that the server is up; build details are for the owner's portal
  app.get('/health', (c) => c.json(config.isProd ? { ok: true } : { ok: true, commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) }))
  app.route('/api', api)
  app.notFound((c) => c.json({ error: 'Route not found', code: 'not_found' }, 404))
  app.onError(onError)
  return app
}
