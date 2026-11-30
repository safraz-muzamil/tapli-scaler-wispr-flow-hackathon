import { useState } from 'react'
import { History, PhoneCall, Repeat } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { VoiceResultCard } from '@/components/ask/VoiceResultCard'
import { PageHeader } from '@/components/layout/PageHeader'
import { StatusTabs } from '@/components/leads/StatusTabs'
import { Avatar } from '@/components/shared/Avatar'
import { SearchBar } from '@/components/shared/SearchBar'
import { CardSkeleton } from '@/components/shared/LoadingSpinner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { MaintenanceCall } from '@/components/clients/MaintenanceCall'
import { cn } from '@/lib/utils'
import { useClientMutations, useClients } from '@/hooks/useClients'
import { useUI } from '@/hooks/useUI'
import { addDays, formatDateShort, toDateOnly } from '@/lib/dates'
import { errorText } from '@/lib/apiError'
import { formatMoney } from '@/lib/formatMoney'
import { formatPhone } from '@/lib/formatPhone'
import { waLink } from '@/lib/waLink'
import type { Client } from '@/types'

type Tab = 'due' | 'soon' | 'all'
const GAPS = [1, 3, 6, 12] as const
const gapOf = (c: Client): (typeof GAPS)[number] => (GAPS as readonly number[]).includes(c.repeat_after_months ?? 6) ? (c.repeat_after_months as (typeof GAPS)[number]) : 6

/** Six months from today, as a YYYY-MM-DD string. */
const inMonths = (m: number) => { const d = new Date(); d.setMonth(d.getMonth() + m); return toDateOnly(d) }

/** Old Customers: people already served. Call them again when the job is due again (AC service every 6 months). */
export default function ClientsPage() {
  const { t } = useTranslation()
  const ui = useUI()
  const { called, update } = useClientMutations()
  const [tab, setTab] = useState<Tab>(() => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('highlight') ? 'all' : 'due'))
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Client | null>(null)
  const [date, setDate] = useState('')
  const [gap, setGap] = useState<number>(6)
  const [calling, setCalling] = useState<Client | null>(null)
  const { data, isLoading } = useClients({ search, sort: 'call_again', old: 1, filter: tab === 'all' ? undefined : tab })

  const tabs = (['due', 'soon', 'all'] as const).map((k) => ({ key: k, label: t(`oldcust.${k}`), count: data?.counts?.[k] }))
  const months = (c: Client) => c.repeat_after_months ?? 6

  const openPlan = (c: Client) => { setEditing(c); setGap(gapOf(c)); setDate(c.call_again_date && c.call_again_date >= toDateOnly(new Date()) ? c.call_again_date : inMonths(gapOf(c))) }
  const save = async (off: boolean) => {
    if (!editing) return
    try {
      await update.mutateAsync({ id: editing.id, ...(off ? { reminder_off: true } : { call_again_date: date, repeat_after_months: gap }) })
      toast.success(t('oldcust.saved'))
      setEditing(null)
    } catch (err) { toast.error(errorText(err)) }
  }

  return (
    <>
      <PageHeader title={t('clients.title')} subtitle={t('oldcust.pageSub')}
        badge={data?.counts && <span className="rounded-xl bg-primary-soft px-3 py-0.5 text-md font-semibold text-blue-700">{data.counts.all}</span>}
        actions={<SearchBar collapsible value={search} onChange={setSearch} placeholder={t('clients.search')} />} />
      <VoiceResultCard kind="old_customer" />
      <div className="mb-5"><StatusTabs<Tab> label={t('oldcust.tabs')} tabs={tabs} active={tab} onChange={setTab} /></div>

      {isLoading ? <CardSkeleton rows={4} /> : data && data.clients.length > 0 ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[repeat(2,minmax(0,1fr))]">
          {data.clients.map((c) => (
            <li key={c.id} data-row-id={c.id} className="rounded-2xl border border-ink-100 bg-white p-4 shadow-sm sm:p-5">
              <button type="button" onClick={() => ui.openClient(c.id)} className="flex min-h-[48px] w-full items-center gap-3 text-left">
                <Avatar name={c.name} size={44} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-brand text-lg font-semibold text-navy-900">{c.name}</span>
                  <span className="block truncate text-base text-muted">{`${c.last_job ?? t('oldcust.noJob')} · ${c.last_job_date ? formatDateShort(c.last_job_date) : '—'}`}</span>
                </span>
                <span className="shrink-0 text-right text-base text-muted">
                  <span className="block">{t('oldcust.jobs', { count: c.orders_count })}</span>
                  <span className="block">{t('oldcust.spent', { amount: formatMoney(c.total_business) })}</span>
                </span>
              </button>
              <button type="button" onClick={() => openPlan(c)} className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-amber-100 px-4 text-base font-semibold text-amber-800">
                <Repeat className="h-4 w-4" aria-hidden="true" />
                {c.call_again_date ? `${t('oldcust.callAgain', { date: formatDateShort(c.call_again_date) })} · ${t(`oldcust.gap.${gapOf(c)}`)}` : t('oldcust.noReminder')}
              </button>
              <Button className="mt-3 w-full" onClick={() => setCalling(c)}><PhoneCall className="h-5 w-5" aria-hidden="true" /> {t('oldcust.callTapli')}</Button>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <Button variant="secondary" onClick={() => ui.openClient(c.id)}><History className="h-5 w-5" aria-hidden="true" /> {t('oldcust.history')}</Button>
                <Button asChild variant="whatsapp">
                  <a href={waLink(c.phone, t('oldcust.msg', { name: c.name.split(' ')[0], service: c.last_job ?? t('oldcust.noJob'), months: months(c) }))} target="_blank" rel="noopener noreferrer">{t('oldcust.wa')}</a>
                </Button>
                <Button asChild variant="secondary"><a href={`tel:+91${formatPhone(c.phone)}`}>{t('common.call')}</a></Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-ink-300 bg-surface/60 px-6 py-14 text-center">
          <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-lg bg-primary-soft text-blue-600"><Repeat className="h-7 w-7" /></span>
          <p className="font-brand text-xl font-semibold text-navy-900">{search ? t('clients.noMatch') : t('oldcust.empty')}</p>
          {!search && <p className="text-md text-muted">{t('oldcust.emptyHelp')}</p>}
        </div>
      )}
      {calling && <MaintenanceCall key={calling.id} client={calling} onClose={() => setCalling(null)} />}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('oldcust.title')}</DialogTitle></DialogHeader>
          <div className="grid gap-4">
            <p className="text-md text-muted">{t('oldcust.sub')}</p>
            <div role="group" aria-label={t('oldcust.sub')} className="flex flex-wrap gap-2">
              {GAPS.map((g) => (
                <button key={g} type="button" aria-pressed={gap === g} onClick={() => { setGap(g); setDate(inMonths(g)) }}
                  className={cn('min-h-[44px] rounded-full px-4 text-md font-medium shadow-sm', gap === g ? 'bg-blue-600 text-white' : 'bg-white text-navy-800 ring-1 ring-ink-200')}>{t(`oldcust.gap.${g}`)}</button>
              ))}
            </div>
            <Field label={t('oldcust.dateLabel')}>
              <Input type="date" value={date} min={toDateOnly(addDays(new Date(), 0))} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Button size="lg" onClick={() => save(false)} disabled={!date || called.isPending}>{t('oldcust.save')}</Button>
            <Button size="lg" variant="secondary" onClick={() => save(true)} disabled={called.isPending}>{t('oldcust.off')}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
