import { useMemo, useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { VoiceResultCard } from '@/components/ask/VoiceResultCard'
import { PageHeader } from '@/components/layout/PageHeader'
import { StatusTabs } from '@/components/leads/StatusTabs'
import { OrderCard } from '@/components/orders/OrderCard'
import { OrderStatsBar } from '@/components/orders/OrderStatsBar'
import { SearchBar } from '@/components/shared/SearchBar'
import { CardSkeleton } from '@/components/shared/LoadingSpinner'
import { Button } from '@/components/ui/button'
import { useOrders } from '@/hooks/useOrders'
import { ORDER_TABS, orderKind, type OrderTab } from '@/lib/constants'

export default function OrdersPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<OrderTab>('all')
  const [search, setSearch] = useState('')
  const { data, isLoading } = useOrders({ search })

  const all = data?.orders ?? []
  const inTab = (key: OrderTab) => {
    const kinds = ORDER_TABS.find((x) => x.key === key)!.kinds
    return kinds ? all.filter((o) => kinds.includes(orderKind(o))) : all
  }
  const tabs = useMemo(() => ORDER_TABS.map((x) => ({ key: x.key, label: t(x.labelKey), count: data ? inTab(x.key).length : undefined })), [data, t]) // eslint-disable-line react-hooks/exhaustive-deps
  const orders = inTab(tab)

  return (
    <>
      <PageHeader title={t('orders.title')} actions={<SearchBar collapsible value={search} onChange={setSearch} placeholder={t('orders.searchPlaceholder')} />} />
      <OrderStatsBar summary={data?.summary} />
      <VoiceResultCard kind="order" />
      <div className="mb-5"><StatusTabs<OrderTab> label={t('orders.tabsLabel')} tabs={tabs} active={tab} onChange={setTab} /></div>
      {isLoading ? <CardSkeleton /> : orders.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-ink-300 bg-surface/60 px-6 py-14 text-center">
          <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-lg bg-primary-soft text-blue-600"><ClipboardList className="h-7 w-7" /></span>
          <p className="flex items-center gap-1 font-brand text-xl font-semibold text-navy-900">{search ? t('orders.noMatch') : t('orders.empty')}</p>
          {search && <Button variant="secondary" onClick={() => setSearch('')}>{t('common.clearSearch')}</Button>}
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[repeat(2,minmax(0,1fr))]">{orders.map((o) => <OrderCard key={o.id} order={o} />)}</div>
      )}
    </>
  )
}
