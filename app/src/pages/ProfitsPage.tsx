import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/layout/PageHeader'
import { FAB } from '@/components/layout/FAB'
import { CardSkeleton } from '@/components/shared/LoadingSpinner'
import { MoneyDisplay } from '@/components/shared/MoneyDisplay'
import { inputClass } from '@/components/ui/input'
import { useExpenses } from '@/hooks/useStats'
import { currentLocale } from '@/i18n'
import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/formatMoney'
import type { ExpensesResponse } from '@/types'

type Order = ExpensesResponse['by_order'][number]

const pct = (profit: number, revenue: number) => (revenue ? Math.round((profit / revenue) * 1000) / 10 : 0)
const monthOf = (o: Order) => o.order_date.slice(0, 7) // YYYY-MM

/** Profits: what was kept after costs, for one month or for all time. Profit = order value minus costs. */
export default function ProfitsPage() {
  const { t } = useTranslation()
  const { data, isLoading } = useExpenses()
  const [month, setMonth] = useState<string>('all')
  const selectId = useId()

  const monthName = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString(currentLocale(), { month: 'long', year: 'numeric' })

  // one row per month, newest first
  const months = useMemo(() => {
    const m = new Map<string, { revenue: number; costs: number; orders: number }>()
    for (const o of data?.by_order ?? []) {
      const k = monthOf(o)
      const cur = m.get(k) ?? { revenue: 0, costs: 0, orders: 0 }
      m.set(k, { revenue: cur.revenue + o.revenue, costs: cur.costs + o.expenses_total, orders: cur.orders + 1 })
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([key, v]) => ({ key, ...v, profit: v.revenue - v.costs }))
  }, [data])

  const shown = useMemo(() => (data?.by_order ?? []).filter((o) => month === 'all' || monthOf(o) === month), [data, month])
  const revenue = shown.reduce((s, o) => s + o.revenue, 0)
  const costs = shown.reduce((s, o) => s + o.expenses_total, 0)
  const profit = revenue - costs
  const best = Math.max(1, ...months.map((m) => Math.abs(m.profit)))

  return (
    <>
      <PageHeader
        title={t('profits.title')}
        subtitle={t('profits.how')}
        actions={
          <div className="flex items-center gap-2">
            <label htmlFor={selectId} className="text-md font-medium text-navy-800">{t('profits.month')}</label>
            <select id={selectId} value={month} onChange={(e) => setMonth(e.target.value)} className={cn(inputClass, 'h-12 w-auto min-w-[170px]')}>
              <option value="all">{t('profits.allTime')}</option>
              {months.map((m) => <option key={m.key} value={m.key}>{monthName(m.key)}</option>)}
            </select>
          </div>
        }
      />

      {isLoading || !data ? <CardSkeleton rows={3} /> : (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm">
              <dt className="text-md text-muted">{t('costs.statValue')}</dt>
              <dd className="mt-1 font-brand text-2xl font-semibold tabular-nums text-navy-800"><MoneyDisplay paise={revenue} tone="default" className="!text-2xl" /></dd>
            </div>
            <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm">
              <dt className="text-md text-muted">{t('costs.statCosts')}</dt>
              <dd className="mt-1 font-brand text-2xl font-semibold tabular-nums text-amber-800"><MoneyDisplay paise={costs} tone="default" className="!text-2xl" /></dd>
            </div>
            <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-sm">
              <dt className="text-md text-muted">{t('costs.statProfit')}</dt>
              <dd className={cn('mt-1 font-brand text-2xl font-semibold tabular-nums', profit >= 0 ? 'text-success' : 'text-error')}><MoneyDisplay paise={profit} tone="default" className="!text-2xl" /></dd>
              <dd className="mt-1"><span className="inline-block rounded-xl bg-[#D1FAE5] px-2.5 py-0.5 text-sm font-medium text-[#065F46]">{t('costs.margin', { pct: pct(profit, revenue) })}</span></dd>
            </div>
          </dl>

          <section className="mt-5 sm:mt-8" aria-labelledby="profits-months">
            <h2 id="profits-months" className="mb-3 font-brand text-xl font-semibold text-navy-900">{t('profits.byMonth')}</h2>
            {months.length === 0 ? <p className="text-md text-muted">{t('profits.empty')}</p> : (
              <ul className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white shadow-sm">
                {months.map((m) => {
                  const on = month === m.key
                  return (
                    <li key={m.key}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => setMonth(on ? 'all' : m.key)}
                        className={cn('flex min-h-[64px] w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600', on ? 'bg-blue-50' : 'hover:bg-surface')}
                      >
                        <span className="w-40 shrink-0 text-md font-semibold text-navy-900">{monthName(m.key)}</span>
                        <span aria-hidden="true" className="h-3 min-w-[80px] flex-1 overflow-hidden rounded-full bg-ink-100">
                          <span className={cn('block h-full rounded-full', m.profit >= 0 ? 'bg-blue-600' : 'bg-error')} style={{ width: `${Math.max(4, Math.round((Math.abs(m.profit) / best) * 100))}%` }} />
                        </span>
                        <span className={cn('w-28 shrink-0 text-right font-brand text-lg font-semibold tabular-nums', m.profit >= 0 ? 'text-success' : 'text-error')}>{formatMoney(m.profit)}</span>
                        <span className="w-24 shrink-0 text-right text-base text-muted">{t('costs.margin', { pct: pct(m.profit, m.revenue) })}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="mt-5 sm:mt-8" aria-labelledby="profits-orders">
            <h2 id="profits-orders" className="mb-3 font-brand text-xl font-semibold text-navy-900">{month === 'all' ? t('profits.allOrders') : t('profits.ordersIn', { month: monthName(month) })}</h2>
            {shown.length === 0 ? <p className="text-md text-muted">{t('profits.empty')}</p> : (
              <ul className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white shadow-sm">
                {shown.map((o) => (
                  <li key={o.order_id} className="flex min-h-[64px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="truncate text-md font-medium text-navy-900">{t('costs.groupTitle', { number: o.order_number, name: o.client_name })}</p>
                      <p className="truncate text-base text-muted">{o.service ?? ''}</p>
                    </div>
                    <p className="text-base text-muted tabular-nums">{formatMoney(o.revenue)} − {formatMoney(o.expenses_total)}</p>
                    <p className={cn('w-24 text-right font-brand text-lg font-semibold tabular-nums', o.profit >= 0 ? 'text-success' : 'text-error')}>{formatMoney(o.profit)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <FAB variant="cost" />
    </>
  )
}
