import { Bell, ChevronRight, IndianRupee, Phone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/shared/Avatar'
import { OrderStatusBadge, StatusBadge } from '@/components/shared/StatusBadge'
import { MoneyDisplay } from '@/components/shared/MoneyDisplay'
import { useOrderActions } from '@/hooks/useActions'
import { useUI } from '@/hooks/useUI'
import { orderIsOverdue } from '@/mocks/handlers'
import { formatDate } from '@/lib/dates'
import { formatPhone } from '@/lib/formatPhone'
import { orderKind } from '@/lib/constants'
import type { Order } from '@/types'

/** One order. Status is an icon plus one word (Paid, Due, Done). Actions: Call, Mark Paid, Send Reminder. */
export function OrderCard({ order }: { order: Order }) {
  const { t } = useTranslation()
  const ui = useUI()
  const a = useOrderActions()
  const kind = orderKind(order)
  const late = orderIsOverdue(order)
  const owes = order.due > 0 && kind === 'due'

  return (
    <article data-row-id={order.id} className="rounded-2xl border border-ink-100 bg-white shadow-sm transition-all duration-150 ease-tap hover:border-blue-200 hover:shadow">
      <button type="button" onClick={() => ui.openOrder(order.id)} className="flex w-full items-start gap-3 rounded-t-sm p-4 text-left">
        <span className="sr-only">{t('orders.openDetails')}: </span>
        <Avatar name={order.client_name} size={48} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="truncate font-brand text-lg font-semibold text-navy-900">{order.client_name}</span>
            <span className="flex flex-wrap gap-1.5">
              {late ? <StatusBadge status="late" /> : <OrderStatusBadge order={order} />}
            </span>
          </span>
          <span className="mt-1 block break-words text-md text-navy-800">{t('orders.orderLine', { service: order.service ?? t('orders.noService'), number: order.order_number })}</span>
        </span>
        <ChevronRight className="mt-3 h-5 w-5 shrink-0 text-ink-600" aria-hidden="true" />
      </button>

      <div className="space-y-2 border-y border-ink-200 px-4 py-3">
        <dl className="grid grid-cols-3 gap-3">
          <Money label={t('orders.value')} paise={order.total_amount} />
          <Money label={t('orders.received')} paise={order.collected} tone="success" />
          <Money label={t('orders.due')} paise={order.due} tone={order.due === 0 ? 'default' : late ? 'error' : 'amber'} />
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-x-4 text-base text-muted">
          {owes && order.next_payment_date
            ? <span className={late ? 'font-medium text-error' : ''}>{late ? t('orders.lateSince', { date: formatDate(order.next_payment_date) }) : t('orders.payBy', { date: formatDate(order.next_payment_date) })}</span>
            : <span />}
          {order.net_profit !== null && (
            <span>{t('orders.profit')}: <MoneyDisplay paise={order.net_profit} tone={order.net_profit >= 0 ? 'success' : 'error'} /></span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 p-3 [&>*]:min-w-[130px] [&>*]:flex-1 [&>*]:basis-[calc(50%-0.25rem)]">
        <Button asChild variant="outline" size="sm"><a href={`tel:+91${formatPhone(order.client_phone)}`}><Phone className="h-5 w-5" aria-hidden="true" /> {t('common.call')}</a></Button>
        {owes && <Button size="sm" className="order-first !basis-full" onClick={() => a.markPaid(order)}><IndianRupee className="h-5 w-5" aria-hidden="true" /> {t('orders.markPaid')}</Button>}
        {owes && <Button size="sm" variant="secondary" onClick={() => a.sendReminder(order)}><Bell className="h-5 w-5" aria-hidden="true" /> {t('orders.sendReminder')}</Button>}
      </div>
    </article>
  )
}

function Money({ label, paise, tone = 'default' }: { label: string; paise: number; tone?: 'default' | 'success' | 'error' | 'amber' }) {
  return (
    <div>
      <dt className="text-base text-muted">{label}</dt>
      <dd><MoneyDisplay paise={paise} tone={tone} className="text-lg" emptyDash={false} /></dd>
    </div>
  )
}
