import { and, eq } from 'drizzle-orm'
import type { DB } from '../db/client'
import { payments } from '../db/schema'
import { logEvent, recomputeOrderStatus } from './domain'

type PaymentRow = typeof payments.$inferSelect

/**
 * Pending -> paid, exactly once. The conditional UPDATE makes this safe when the poller, the webhook and the
 * dev "simulate paid" button race on the same link. Returns true only for the caller that flipped it.
 */
export async function markPaymentPaid(db: DB, p: Pick<PaymentRow, 'id' | 'vendor_id' | 'order_id' | 'amount' | 'method'>, reference?: string | null): Promise<boolean> {
  return db.transaction(async (tx) => {
    const flipped = await tx.update(payments)
      .set({ status: 'paid', date: new Date(), ...(reference ? { reference } : {}) })
      .where(and(eq(payments.id, p.id), eq(payments.status, 'pending')))
      .returning({ id: payments.id })
    if (flipped.length === 0) return false
    await logEvent(tx, p.vendor_id, 'payment', p.id, 'paid', { order_id: p.order_id, amount: p.amount, method: p.method })
    await logEvent(tx, p.vendor_id, 'order', p.order_id, 'payment_received', { amount: p.amount, method: p.method })
    await recomputeOrderStatus(tx, p.vendor_id, p.order_id)
    return true
  })
}

/** Pending -> failed (link expired or cancelled at the provider). */
export async function markPaymentFailed(db: DB, p: Pick<PaymentRow, 'id' | 'vendor_id' | 'order_id' | 'amount'>, reason: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const flipped = await tx.update(payments).set({ status: 'failed' }).where(and(eq(payments.id, p.id), eq(payments.status, 'pending'))).returning({ id: payments.id })
    if (flipped.length === 0) return false
    await logEvent(tx, p.vendor_id, 'payment', p.id, 'link_' + reason, { order_id: p.order_id, amount: p.amount })
    return true
  })
}
