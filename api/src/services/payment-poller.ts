// Pine Labs webhooks need manual enablement (email pgsupport@pinelabs.com), so polling is the primary mechanism:
// every PINE_LABS_POLL_INTERVAL_MS (15s) each pending Pine link is looked up and reconciled. The webhook route
// calls the same reconcile function as a faster path when it is enabled.
import { and, eq, isNotNull } from 'drizzle-orm'
import type { DB } from '../db/client'
import { payments } from '../db/schema'
import { config } from '../config'
import { mapPineStatus, pineClient } from './pine-labs'
import { isStubLinkId } from './payment-links'
import { markPaymentFailed, markPaymentPaid } from './payments'

export type ReconcileResult = 'paid' | 'failed' | 'pending' | 'unknown_link'

/** Ask Pine for the link's authoritative status and apply it. Idempotent. */
export async function reconcileLink(db: DB, pineLinkId: string): Promise<ReconcileResult> {
  const [p] = await db.select().from(payments).where(eq(payments.pine_link_id, pineLinkId))
  if (!p) return 'unknown_link'
  if (p.status === 'paid') return 'paid'
  const link = await pineClient().get_payment_link_by_id(pineLinkId)
  const outcome = mapPineStatus(link.status)
  if (outcome === 'paid') await markPaymentPaid(db, p, link.payment_link_id)
  else if (outcome === 'failed') await markPaymentFailed(db, p, link.status.toLowerCase())
  return outcome
}

export async function pollPendingLinks(db: DB): Promise<{ checked: number; paid: number; failed: number; errors: number }> {
  const pending = await db.select().from(payments).where(and(eq(payments.status, 'pending'), eq(payments.method, 'pine_labs'), isNotNull(payments.pine_link_id)))
  const out = { checked: 0, paid: 0, failed: 0, errors: 0 }
  for (const p of pending) {
    if (isStubLinkId(p.pine_link_id)) continue
    out.checked++
    try {
      const r = await reconcileLink(db, p.pine_link_id!)
      if (r === 'paid') out.paid++
      else if (r === 'failed') out.failed++
    } catch (e) {
      out.errors++
      console.error('poll failed for', p.pine_link_id, e instanceof Error ? e.message : e)
    }
  }
  return out
}

export function startPaymentPoller(db: DB): () => void {
  let running = false
  const tick = async () => {
    if (running) return // never overlap if Pine is slow
    running = true
    try { await pollPendingLinks(db) } finally { running = false }
  }
  const timer = setInterval(tick, config.pine.pollIntervalMs)
  timer.unref()
  return () => clearInterval(timer)
}
