// Visitor data is kept for a limited time, then deleted: sessions (and their actions) after ANALYTICS_RETENTION_DAYS,
// screen recordings after ANALYTICS_REPLAY_RETENTION_DAYS, and the login-attempt log after a year.
import { lt } from 'drizzle-orm'
import type { DB } from '../db/client'
import { admin_audit, analytics_replay, analytics_sessions } from '../db/schema'
import { config } from '../config'
import { purgeSecurity } from './security-report'

const DAY = 86_400_000

export async function purgeAnalytics(db: DB, now = Date.now()) {
  const sessions = await db.delete(analytics_sessions).where(lt(analytics_sessions.started_at, new Date(now - config.analytics.retentionDays * DAY))).returning({ id: analytics_sessions.id })
  const replay = await db.delete(analytics_replay).where(lt(analytics_replay.created_at, new Date(now - config.analytics.replayRetentionDays * DAY))).returning({ id: analytics_replay.id })
  await db.delete(admin_audit).where(lt(admin_audit.at, new Date(now - 365 * DAY)))
  await purgeSecurity(db, now)
  return { sessions: sessions.length, recordings: replay.length }
}

export function startAnalyticsRetention(db: DB) {
  const run = () => purgeAnalytics(db).catch((e) => console.error('analytics cleanup failed', e))
  void run()
  const id = setInterval(run, DAY)
  return () => clearInterval(id)
}
