import { AlertCircle, Ban, Bookmark, CheckCheck, CheckCircle2, Clock, Hourglass, Send, ThumbsUp, Undo2, XCircle, Sparkles, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { orderKind, type OrderKind } from '@/lib/constants'
import type { Order } from '@/types'

interface View { icon: LucideIcon; bg: string; text: string }
const GREEN = { bg: 'bg-[#D1FAE5]', text: 'text-[#065F46]' }
const RED = { bg: 'bg-[#FEE2E2]', text: 'text-[#991B1B]' }
const BLUE = { bg: 'bg-blue-100', text: 'text-blue-700' }
const AMBER = { bg: 'bg-amber-100', text: 'text-amber-800' }
const GREY = { bg: 'bg-ink-100', text: 'text-ink-700' }
const NAVY = { bg: 'bg-navy-100', text: 'text-navy-700' }

/** Every status shows an ICON and a WORD, except "New", which is just the word. Colour is only a hint, never the only signal. */
export const STATUS_VIEW: Record<string, View> = {
  // customers
  new: { icon: Sparkles, ...BLUE },
  follow_up: { icon: Clock, ...AMBER },
  quoted: { icon: Send, ...NAVY },
  ready: { icon: ThumbsUp, ...GREEN },
  lost: { icon: XCircle, ...RED },
  draft: { icon: Bookmark, ...GREY },
  converted: { icon: CheckCircle2, ...GREEN },
  // orders
  paid: { icon: CheckCircle2, ...GREEN },
  due: { icon: Clock, ...AMBER },
  done: { icon: CheckCheck, ...BLUE },
  cancelled: { icon: Ban, ...GREY },
  late: { icon: AlertCircle, ...RED },
  // payments and price pages
  pending: { icon: Hourglass, ...AMBER },
  failed: { icon: XCircle, ...RED },
  refunded: { icon: Undo2, ...GREY },
  sent: { icon: Send, ...BLUE },
  accepted: { icon: CheckCircle2, ...GREEN },
  expired: { icon: Ban, ...GREY },
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const { t } = useTranslation()
  const v = STATUS_VIEW[status] ?? { icon: Sparkles, ...GREY }
  const Icon = v.icon
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1 text-sm font-medium', v.bg, v.text, className)}>
      {status !== 'new' && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
      {t(`status.${status}`, { defaultValue: status })}
    </span>
  )
}

/** Order status as Paid / Due / Done (or Cancelled): icon + one word. */
export function OrderStatusBadge({ order, className }: { order: Pick<Order, 'status'>; className?: string }) {
  const kind: OrderKind = orderKind(order)
  return <StatusBadge status={kind} className={className} />
}
