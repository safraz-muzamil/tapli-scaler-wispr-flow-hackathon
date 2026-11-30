import { useTranslation } from 'react-i18next'
import { MoneyDisplay } from '@/components/shared/MoneyDisplay'
import type { OrdersResponse } from '@/types'

export function OrderStatsBar({ summary }: { summary?: OrdersResponse['summary'] }) {
  const { t } = useTranslation()
  const items = [
    { label: t('orders.statTotal'), v: summary?.booked_value, tone: 'default' as const },
    { label: t('orders.statReceived'), v: summary?.collected, tone: 'success' as const },
    { label: t('orders.statDue'), v: summary?.due, tone: 'amber' as const },
    { label: t('orders.statLate'), v: summary?.overdue, tone: 'error' as const },
  ]
  return (
    <dl className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="rounded-sm bg-surface px-4 py-3">
          <dd className="order-2"><MoneyDisplay paise={summary ? i.v : null} tone={i.tone} className="text-xl" emptyDash={false} /></dd>
          <dt className="text-base text-muted">{i.label}</dt>
        </div>
      ))}
    </dl>
  )
}
