import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/layout/PageHeader'
import { GreetingBar } from '@/components/dashboard/GreetingBar'
import { StatsRow } from '@/components/dashboard/StatsRow'
import { TodaySchedule } from '@/components/dashboard/TodaySchedule'
import { useAuth } from '@/hooks/useAuth'
import { useExpenses, useLeadMachineStats, useStats, useTodayTasks } from '@/hooks/useStats'
import { sourceLabel } from '@/lib/constants'

/** "Home": today's numbers and tasks, then where customers come from. */
export default function HomePage() {
  const { t } = useTranslation()
  const { vendor } = useAuth()
  const { data } = useLeadMachineStats()
  const { data: summary } = useStats()
  const { data: tasks } = useTodayTasks()
  const { data: money } = useExpenses()
  return (
    <>
      <PageHeader title={t('mylink.title')} />
      <GreetingBar businessName={vendor?.business_name} photo={vendor?.logo_url} />

      <StatsRow stats={summary} profit={money?.summary.net_profit} margin={money?.summary.margin_pct} />
      <TodaySchedule tasks={tasks?.tasks} />

      <section className="mt-5 sm:mt-8" aria-labelledby="mylink-sources">
        <h2 id="mylink-sources" className="mb-3 font-brand text-xl font-semibold text-navy-900">{t('mylink.sources')}</h2>
        {data && data.by_source.length === 0 ? (
          <p className="text-md text-muted">{t('mylink.sourcesEmpty')}</p>
        ) : (
          <ul className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white shadow-sm">
            {(data?.by_source ?? []).map((r) => (
              <li key={r.source} className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3">
                <span className="text-md font-medium text-navy-900">{sourceLabel(r.source)}</span>
                <span className="text-md tabular-nums text-muted">{t('mylink.customers', { count: r.leads })}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
