import { ChevronRight, Phone, Send, ShoppingBag, ThumbsDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { WhatsAppIcon } from '@/components/shared/BrandIcons'
import { Avatar } from '@/components/shared/Avatar'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { MoneyDisplay } from '@/components/shared/MoneyDisplay'
import { useLeadActions } from '@/hooks/useActions'
import { useUI } from '@/hooks/useUI'
import { formatPhone, formatPhonePretty } from '@/lib/formatPhone'
import { formatDate, timeAgo } from '@/lib/dates'
import { sourceLabel } from '@/lib/constants'
import type { Lead } from '@/types'

/** One customer. Four plain actions, each with words: Call, Send Price, Make Order, Not Interested. */
export function LeadCard({ lead }: { lead: Lead }) {
  const { t } = useTranslation()
  const ui = useUI()
  const a = useLeadActions()
  const hasPrice = !!lead.quote_id
  const converted = lead.status === 'converted'
  const lost = lead.status === 'lost'
  const canMakeOrder = !lost && hasPrice && !converted

  return (
    <article data-row-id={lead.id} className="rounded-2xl border border-ink-100 bg-white shadow-sm transition-all duration-150 ease-tap hover:border-blue-200 hover:shadow">
      <button type="button" onClick={() => ui.openLead(lead.id)} className="flex w-full items-start gap-3 rounded-t-sm p-3 text-left sm:p-4">
        <span className="sr-only">{t('leads.openDetails')}: </span>
        <Avatar name={lead.name} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="truncate font-brand text-lg font-semibold text-navy-900">{lead.name}</span>
            <StatusBadge status={lead.status} />
          </span>
          <span className="mt-1 block break-words text-md text-navy-800">{formatPhonePretty(lead.phone)} · {lead.service ?? t('leads.noWork')}</span>
          <span className="mt-0.5 block text-base text-muted">
            {t('leads.cameFrom', { source: sourceLabel(lead.source), time: timeAgo(lead.created_at) })}
            {lead.status === 'follow_up' && lead.follow_up_date && <span className="ml-2 font-medium text-amber-800">· {t('leads.callOn', { date: formatDate(lead.follow_up_date) })}</span>}
          </span>
        </span>
        <ChevronRight className="mt-2 h-5 w-5 shrink-0 text-ink-600" aria-hidden="true" />
      </button>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-y border-ink-200 px-3 py-2 text-md sm:px-4 sm:py-3">
        <div className="flex items-baseline gap-2"><span className="text-muted">{t('leads.price')}:</span>{hasPrice ? <MoneyDisplay paise={lead.quote_amount} /> : <span className="text-muted">{t('leads.noPrice')}</span>}</div>
        <span aria-hidden="true" className="hidden h-5 w-px bg-ink-200 min-[420px]:block" />
        <div className="flex items-baseline gap-2"><span className="text-muted">{t('leads.date')}:</span><span className="whitespace-nowrap font-medium text-navy-800">{formatDate(lead.event_date)}</span></div>
      </div>

      <div className="flex flex-wrap gap-2 p-2.5 sm:p-3 [&>*]:min-w-[130px] [&>*]:flex-1 [&>*]:basis-[calc(50%-0.25rem)]">
        <Button asChild variant="outline" size="sm">
          <a href={`tel:+91${formatPhone(lead.phone)}`}><Phone className="h-5 w-5" aria-hidden="true" /> {t('common.call')}</a>
        </Button>
        {!lost && !converted && (
          <Button size="sm" variant="whatsapp" className="order-first !basis-full" onClick={() => a.sendPrice(lead)}><WhatsAppIcon className="h-5 w-5" /> {t('leads.sendPrice')}</Button>
        )}
        {converted && (
          <Button size="sm" className="order-first !basis-full" disabled={!lead.order_id} onClick={() => lead.order_id && ui.openOrder(lead.order_id)}><ShoppingBag className="h-5 w-5" aria-hidden="true" /> {t('leads.openOrder')}</Button>
        )}
        {canMakeOrder && (
          <Button size="sm" variant="secondary" onClick={() => a.convert(lead)} disabled={a.pending}><ShoppingBag className="h-5 w-5" aria-hidden="true" /> {t('leads.makeOrder')}</Button>
        )}
        {!lost && !converted && (
          <Button size="sm" variant="secondary" className="text-error" onClick={() => a.notInterested(lead)}><ThumbsDown className="h-5 w-5" aria-hidden="true" /> {t('leads.notInterested')}</Button>
        )}
      </div>
    </article>
  )
}
