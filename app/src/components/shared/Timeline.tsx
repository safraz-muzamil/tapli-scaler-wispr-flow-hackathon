import { useTranslation } from 'react-i18next'
import { Banknote, CheckCircle2, Eye, FilePlus2, FileText, Flag, MessageCircle, PlusCircle, IndianRupee, ShoppingBag, type LucideIcon } from 'lucide-react'
import type { EventLog } from '@/types'
import { formatMoney } from '@/lib/formatMoney'
import { formatDateTime } from '@/lib/dates'
import { methodKey, sourceLabel } from '@/lib/constants'

export function Timeline({ events }: { events: EventLog[] }) {
  const { t } = useTranslation()
  const st = (s: unknown) => t(`status.${String(s)}`, { defaultValue: String(s ?? '') })
  const describe = (e: EventLog): { text: string; icon: LucideIcon } => {
    const d = (e.details ?? {}) as Record<string, any>
    switch (e.action) {
      case 'created':
        return e.entity_type === 'order'
          ? { text: t('timeline.orderCreated', { amount: formatMoney(d.total) }), icon: ShoppingBag }
          : { text: d.source ? t('timeline.createdVia', { source: sourceLabel(String(d.source)) }) : t('timeline.created'), icon: PlusCircle }
      case 'quoted': return { text: t('timeline.priceSaved', { amount: formatMoney(d.amount) }), icon: FileText }
      case 'quote_viewed': return { text: t('timeline.priceViewed'), icon: Eye }
      case 'status_changed': return { text: t('timeline.statusChanged', { from: st(d.from), to: st(d.to) }), icon: Flag }
      case 'converted': return { text: t('timeline.converted'), icon: ShoppingBag }
      case 'paid':
      case 'payment_received':
        return { text: d.method ? t('timeline.paidVia', { amount: formatMoney(d.amount), method: t(methodKey(d.method)) }) : t('timeline.paid', { amount: formatMoney(d.amount) }), icon: CheckCircle2 }
      case 'payment_link_sent':
      case 'link_sent': return { text: t('timeline.linkSent', { amount: formatMoney(d.amount) }), icon: MessageCircle }
      case 'payment_link_resent': return { text: t('timeline.linkResent'), icon: MessageCircle }
      case 'expense_added': return { text: t('timeline.costAdded', { what: String(d.description ?? ''), amount: formatMoney(d.amount) }), icon: IndianRupee }
      case 'updated': return { text: t('timeline.updated'), icon: FilePlus2 }
      default: return { text: t('timeline.other'), icon: Banknote }
    }
  }
  if (!events.length) return <p className="text-base text-muted">{t('timeline.none')}</p>
  return (
    <ol className="relative space-y-4 border-l border-ink-200 pl-5">
      {events.map((e) => {
        const { text, icon: Icon } = describe(e)
        return (
          <li key={e.id} className="relative">
            <span aria-hidden="true" className="absolute -left-[31px] flex h-6 w-6 items-center justify-center rounded-full border border-ink-200 bg-white text-blue-600"><Icon className="h-3.5 w-3.5" /></span>
            <p className="text-base text-navy-900">{text}</p>
            <p className="text-sm text-muted">{formatDateTime(e.created_at)}</p>
          </li>
        )
      })}
    </ol>
  )
}
