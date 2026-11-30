import { CalendarClock, Pencil, Phone, Send, ShoppingBag, ThumbsDown, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { WhatsAppIcon } from '@/components/shared/BrandIcons'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Avatar } from '@/components/shared/Avatar'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Timeline } from '@/components/shared/Timeline'
import { PanelSection } from '@/components/layout/SlideOver'
import { QuoteBuilder } from '@/components/quotes/QuoteBuilder'
import { useLead, useLeadMutations } from '@/hooks/useLeads'
import { useLeadActions } from '@/hooks/useActions'
import { useUI } from '@/hooks/useUI'
import { errorText } from '@/lib/apiError'
import { formatPhone, formatPhonePretty } from '@/lib/formatPhone'
import { formatDate, timeAgo } from '@/lib/dates'
import { LEAD_STATUS_OPTIONS, sourceLabel } from '@/lib/constants'

export function LeadDetail({ id }: { id: string }) {
  const { t } = useTranslation()
  const { data: lead, isLoading, error } = useLead(id)
  const { update } = useLeadMutations()
  const a = useLeadActions()
  const ui = useUI()

  if (isLoading) return <LoadingSpinner />
  if (error || !lead) return <p role="alert" className="p-6 text-md text-error">{t('leads.loadError')}</p>

  const converted = lead.status === 'converted'
  const lost = lead.status === 'lost'
  const hasPrice = !!lead.quote_id

  return (
    <div className="pb-48 sm:pb-36">
      <PanelSection>
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={lead.name} size={56} />
          <div className="min-w-0 flex-1">
            <h2 className="font-brand text-xl font-semibold text-navy-900">{lead.name}</h2>
            <a href={`tel:+91${formatPhone(lead.phone)}`} className="mt-1 inline-flex min-h-[44px] items-center gap-2 text-lg font-medium text-blue-700 underline-offset-4 hover:underline">
              <Phone className="h-5 w-5" aria-hidden="true" /> +91 {formatPhonePretty(lead.phone)}
            </a>
            <p className="text-base text-muted">{t('leads.cameFrom', { source: sourceLabel(lead.source), time: timeAgo(lead.created_at) })}</p>
          </div>
          <div className="w-full sm:w-52">
            {converted ? (
              <StatusBadge status="converted" />
            ) : (
              <Select value={lead.status} onValueChange={(v) => update.mutate({ id: lead.id, status: v as typeof lead.status }, { onSuccess: () => toast.success(t('leads.statusSaved')), onError: (e) => toast.error(errorText(e)) })}>
                <SelectTrigger aria-label={t('leads.detail.status')}><SelectValue /></SelectTrigger>
                <SelectContent>{LEAD_STATUS_OPTIONS.map((v) => <SelectItem key={v} value={v}>{t(`status.${v}`)}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </div>
        </div>
      </PanelSection>

      <PanelSection title={t('leads.detail.work')} action={<Button size="sm" variant="ghost" onClick={() => ui.openEditLead(lead)}><Pencil className="h-5 w-5" aria-hidden="true" /> {t('common.edit')}</Button>}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-md">
          <Detail label={t('leads.detail.work')} value={lead.service ?? '—'} />
          <Detail label={t('leads.detail.dateNeeded')} value={formatDate(lead.event_date)} />
          {lead.follow_up_date && lead.status === 'follow_up' && <Detail label={t('leads.detail.callOn')} value={formatDate(lead.follow_up_date)} />}
          {lead.utm_source && <Detail label={t('leads.detail.cameFrom')} value={`${lead.utm_source}${lead.utm_campaign ? ` · ${lead.utm_campaign}` : ''}`} />}
          <div className="col-span-2">
            <dt className="text-base text-muted">{t('leads.detail.notes')}</dt>
            <dd className="mt-0.5 whitespace-pre-wrap text-navy-900">{lead.notes || <span className="text-muted">{t('leads.detail.noNotes')}</span>}</dd>
          </div>
        </dl>
      </PanelSection>

      <PanelSection title={t('leads.detail.price')}><QuoteBuilder lead={lead} /></PanelSection>
      <PanelSection title={t('leads.detail.history')}><Timeline events={lead.events} /></PanelSection>
      <PanelSection>
        <Button variant="secondary" className="text-error" onClick={() => a.remove(lead, ui.closePanels)}><Trash2 className="h-5 w-5" aria-hidden="true" /> {t('common.delete')}</Button>
      </PanelSection>

      <div className="fixed bottom-0 right-0 z-10 grid w-full grid-cols-2 gap-2 border-t border-ink-200 bg-white/95 px-3 py-3 backdrop-blur sm:max-w-[600px] sm:grid-cols-3">
        <Button asChild variant="outline" size="sm"><a href={`tel:+91${formatPhone(lead.phone)}`}><Phone className="h-5 w-5" aria-hidden="true" /> {t('common.call')}</a></Button>
        {!converted && !lost && <Button size="sm" variant="whatsapp" onClick={() => a.sendPrice(lead)}><WhatsAppIcon className="h-5 w-5" /> {t('leads.sendPrice')}</Button>}
        {converted
          ? <Button size="sm" onClick={() => lead.order_id && ui.openOrder(lead.order_id)}><ShoppingBag className="h-5 w-5" aria-hidden="true" /> {t('leads.openOrder')}</Button>
          : !lost && hasPrice && <Button size="sm" variant="secondary" disabled={a.pending} onClick={() => a.convert(lead)}><ShoppingBag className="h-5 w-5" aria-hidden="true" /> {t('leads.makeOrder')}</Button>}
        {!converted && <Button size="sm" variant="secondary" onClick={() => ui.openFollowUp(lead)}><CalendarClock className="h-5 w-5" aria-hidden="true" /> {t('leads.callLater')}</Button>}
        {!converted && !lost && <Button size="sm" variant="secondary" className="text-error" onClick={() => a.notInterested(lead)}><ThumbsDown className="h-5 w-5" aria-hidden="true" /> {t('leads.notInterested')}</Button>}
      </div>
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-base text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium text-navy-900">{value}</dd>
    </div>
  )
}
