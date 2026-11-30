import { useEffect, useState } from 'react'
import { Phone } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { VoiceTextarea } from '@/components/ui/voice'
import { Avatar } from '@/components/shared/Avatar'
import { MoneyDisplay } from '@/components/shared/MoneyDisplay'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { WhatsAppButton } from '@/components/shared/WhatsAppButton'
import { PanelSection } from '@/components/layout/SlideOver'
import { LeadCard } from '@/components/leads/LeadCard'
import { OrderCard } from '@/components/orders/OrderCard'
import { useClient, useClientMutations } from '@/hooks/useClients'
import { errorText } from '@/lib/apiError'
import { formatPhone, formatPhonePretty } from '@/lib/formatPhone'
import { cn } from '@/lib/utils'

export function ClientDetail({ id }: { id: string }) {
  const { t } = useTranslation()
  const { data: client, isLoading } = useClient(id)
  const { update } = useClientMutations()
  const [tab, setTab] = useState<'leads' | 'orders'>('orders')
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (client) { setName(client.name); setAddress(client.address ?? ''); setNotes(client.notes ?? ''); setEditing(false) }
  }, [client?.id, client?.name, client?.address, client?.notes]) // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading || !client) return <LoadingSpinner />
  const notesDirty = notes !== (client.notes ?? '')
  const onError = (e: unknown) => toast.error(errorText(e))

  return (
    <div>
      <PanelSection>
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={client.name} size={56} />
          <div className="min-w-0 flex-1">
            {editing ? (
              <div className="space-y-2">
                <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('common.name')} />
                <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t('clients.areaPlaceholder')} aria-label={t('clients.colArea')} />
              </div>
            ) : (
              <>
                <h2 className="font-brand text-xl font-semibold text-navy-900">{client.name}</h2>
                <a href={`tel:+91${formatPhone(client.phone)}`} className="inline-flex min-h-[44px] items-center gap-2 text-lg font-medium text-blue-700 underline-offset-4 hover:underline"><Phone className="h-5 w-5" aria-hidden="true" /> +91 {formatPhonePretty(client.phone)}</a>
                {client.address && <p className="text-md text-muted">{client.address}</p>}
              </>
            )}
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <WhatsAppButton phone={client.phone} message="" label="WhatsApp" size="sm" />
            {editing ? (
              <>
                <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>{t('common.cancel')}</Button>
                <Button size="sm" onClick={() => update.mutate({ id: client.id, name, address }, { onSuccess: () => { toast.success(t('common.saved')); setEditing(false) }, onError })}>{t('common.save')}</Button>
              </>
            ) : <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>{t('common.edit')}</Button>}
          </div>
        </div>
      </PanelSection>

      <PanelSection>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label={t('clients.statRequests')} value={String(client.leads_count)} />
          <Stat label={t('clients.statOrders')} value={String(client.orders_count)} />
          <div className="rounded-sm bg-surface px-3 py-3"><dt className="text-base text-muted">{t('clients.statBusiness')}</dt><dd><MoneyDisplay paise={client.total_business} className="text-lg" emptyDash={false} /></dd></div>
          <div className="rounded-sm bg-surface px-3 py-3"><dt className="text-base text-muted">{t('clients.statDue')}</dt><dd><MoneyDisplay paise={client.outstanding_due} tone={client.outstanding_due > 0 ? 'amber' : 'default'} className="text-lg" emptyDash={false} /></dd></div>
        </dl>
      </PanelSection>

      <PanelSection>
        <div role="tablist" aria-label={t('clients.tabsLabel')} className="mb-4 inline-flex rounded-xl bg-surface p-1">
          {(['orders', 'leads'] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cn('min-h-[44px] rounded-xl px-5 text-md font-medium transition-all', tab === k ? 'bg-blue-600 text-white shadow-sm' : 'text-navy-800 hover:bg-surface-2')}>
              {k === 'orders' ? t('clients.tabOrders', { n: client.orders.length }) : t('clients.tabRequests', { n: client.leads.length })}
            </button>
          ))}
        </div>
        <div className="space-y-3">
          {tab === 'orders' && (client.orders.length ? client.orders.map((o) => <OrderCard key={o.id} order={o} />) : <p className="text-md text-muted">{t('clients.noOrders')}</p>)}
          {tab === 'leads' && (client.leads.length ? client.leads.map((l) => <LeadCard key={l.id} lead={l} />) : <p className="text-md text-muted">{t('clients.noRequests')}</p>)}
        </div>
      </PanelSection>

      <PanelSection title={t('clients.notes')}>
        <VoiceTextarea value={notes} onValueChange={setNotes} placeholder={t('clients.notesPlaceholder')} aria-label={t('clients.notes')} />
        <div className="mt-2 flex justify-end">
          <Button size="sm" disabled={!notesDirty || update.isPending} onClick={() => update.mutate({ id: client.id, notes }, { onSuccess: () => toast.success(t('common.saved')), onError })}>{t('common.save')}</Button>
        </div>
      </PanelSection>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-sm bg-surface px-3 py-3"><dt className="text-base text-muted">{label}</dt><dd className="font-brand text-lg font-semibold text-navy-900">{value}</dd></div>
}
