import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Share2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/layout/PageHeader'
import { FAB } from '@/components/layout/FAB'
import { StatusTabs } from '@/components/leads/StatusTabs'
import { LeadCard } from '@/components/leads/LeadCard'
import { SearchBar } from '@/components/shared/SearchBar'
import { CardSkeleton } from '@/components/shared/LoadingSpinner'
import { Button } from '@/components/ui/button'
import { VoiceResultCard } from '@/components/ask/VoiceResultCard'
import { useLeads } from '@/hooks/useLeads'
import { LEAD_TABS, type LeadTab } from '@/lib/constants'

export default function LeadsPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<LeadTab>('all')
  const [search, setSearch] = useState('')
  const { data, isLoading } = useLeads({ search })

  const all = data?.leads ?? []
  const inTab = (key: LeadTab) => {
    const sts = LEAD_TABS.find((x) => x.key === key)!.statuses
    return sts ? all.filter((l) => sts.includes(l.status)) : all
  }
  const tabs = useMemo(() => LEAD_TABS.map((x) => ({ key: x.key, label: t(x.labelKey), count: data ? inTab(x.key).length : undefined })), [data, t]) // eslint-disable-line react-hooks/exhaustive-deps
  const leads = inTab(tab)

  return (
    <>
      <PageHeader title={t('leads.title')} actions={<SearchBar collapsible value={search} onChange={setSearch} placeholder={t('leads.searchPlaceholder')} />} />
      <VoiceResultCard kind="new_customer" />
      <div className="mb-5"><StatusTabs<LeadTab> label={t('leads.tabsLabel')} tabs={tabs} active={tab} onChange={setTab} /></div>
      {isLoading ? <CardSkeleton /> : leads.length === 0 ? (
        search ? (
          <div className="rounded-md border border-dashed border-ink-300 bg-surface/60 px-6 py-12 text-center">
            <p className="text-lg font-semibold text-navy-900">{t('leads.noMatch')}</p>
            <Button variant="secondary" className="mt-4" onClick={() => setSearch('')}>{t('common.clearSearch')}</Button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
          <Link to="/share" className="flex w-full flex-col items-center gap-3 rounded-md border border-dashed border-blue-300 bg-primary-soft/50 px-6 py-14 text-center transition-colors hover:bg-primary-soft">
            <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-lg bg-blue-600 text-white"><Share2 className="h-7 w-7" /></span>
            <span className="font-brand text-xl font-semibold text-blue-700 underline underline-offset-4">{t('leads.empty')}</span>
          </Link>
          </div>
        )
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[repeat(2,minmax(0,1fr))]">{leads.map((l) => <LeadCard key={l.id} lead={l} />)}</div>
      )}
      <FAB />
    </>
  )
}
