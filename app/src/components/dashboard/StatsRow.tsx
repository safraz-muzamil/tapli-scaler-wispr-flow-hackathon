import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { StatCard } from './StatCard'
import { formatMoney } from '@/lib/formatMoney'
import type { Stats } from '@/types'

/** The money numbers on Home. Profit is order value minus costs; tap it to see profit month by month. */
export function StatsRow({ stats, profit, margin }: { stats?: Stats; profit?: number; margin?: number }) {
  const { t } = useTranslation()
  return (
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <StatCard label={t('home.statNew')} value={stats?.open_leads} tone="text-blue-700" hint={stats ? t('home.statNewToday', { count: stats.today_new_leads }) : undefined} />
      <StatCard label={t('home.statBooked')} value={stats?.booked_value} money tone="text-navy-800" />
      <Link to="/profits" className="block rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
        <StatCard
          className="h-full transition-colors hover:bg-surface-2"
          label={t('home.statProfit')}
          value={profit}
          money
          tone={profit !== undefined && profit < 0 ? 'text-error' : 'text-success'}
          hint={margin !== undefined && profit !== undefined ? t('costs.margin', { pct: margin }) : undefined}
        />
      </Link>
      <StatCard label={t('home.statReceived')} value={stats?.collected} money tone="text-success" />
      <StatCard
        label={t('home.statDue')}
        value={stats?.due}
        money
        tone={stats && stats.due > 0 ? 'text-amber-800' : 'text-navy-800'}
        hint={stats && stats.overdue > 0 ? t('home.statLate', { amount: formatMoney(stats.overdue) }) : undefined}
      />
    </div>
  )
}
