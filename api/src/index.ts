import { serve } from '@hono/node-server'
import { assertConfig, config } from './config'
import { createDatabase } from './db/client'
import { createApp } from './app'
import { startPaymentPoller } from './services/payment-poller'
import { bootstrapAdmin } from './services/bootstrap'
import { startVoiceScheduler } from './services/voice'
import { startAnalyticsRetention } from './services/analytics-retention'
import { startSecurityReports } from './services/security-report'
import { startHealthBeats } from './services/server-health'

assertConfig()
const database = createDatabase()
await database.migrate()
await bootstrapAdmin(database.db)

const app = createApp(database.db)
const server = serve({ fetch: app.fetch, port: config.port }, (i) => {
  console.log(`Tapli API listening on :${i.port} (${config.nodeEnv}, db=${database.driver})`)
})

const stopPoller = config.pine.enabled ? startPaymentPoller(database.db) : () => {}
if (config.pine.enabled) console.log(`Pine Labs polling every ${config.pine.pollIntervalMs / 1000}s (${config.pine.baseUrl})`)

const stopVoice = startVoiceScheduler(database.db) // callbacks that wait or retry
const stopRetention = startAnalyticsRetention(database.db) // old visitor data is deleted
const stopSecurity = startSecurityReports(database.db) // the attack check, every 2 hours
const stopBeats = startHealthBeats(database.db) // speed and uptime, one beat a minute

const shutdown = async () => { stopPoller(); stopVoice(); stopRetention(); stopSecurity(); stopBeats(); server.close(); await database.close(); process.exit(0) }
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
