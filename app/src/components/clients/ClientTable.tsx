import { ArrowDown, ArrowUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Avatar } from '@/components/shared/Avatar'
import { MoneyDisplay } from '@/components/shared/MoneyDisplay'
import { formatPhone, formatPhonePretty } from '@/lib/formatPhone'
import { formatMoney } from '@/lib/formatMoney'
import { timeAgo } from '@/lib/dates'
import { cn } from '@/lib/utils'
import type { Client } from '@/types'

export type ClientSort = 'recent' | 'name' | 'business'

export function ClientTable({ clients, sort, onSort, onOpen }: { clients: Client[]; sort: ClientSort; onSort: (s: ClientSort) => void; onOpen: (c: Client) => void }) {
  const { t } = useTranslation()
  const Th = ({ k, label, className }: { k?: ClientSort; label: string; className?: string }) => (
    <th scope="col" className={cn('px-4 py-3 text-left text-base font-medium text-muted', className)}>
      {k ? (
        <button type="button" aria-label={t('clients.sortBy', { col: label })} onClick={() => onSort(k)} className={cn('inline-flex min-h-[44px] min-w-[44px] items-center gap-1 transition-colors hover:text-navy-900', sort === k && 'font-semibold text-blue-700')}>
          {label}{sort === k && (k === 'name' ? <ArrowUp className="h-4 w-4" aria-hidden="true" /> : <ArrowDown className="h-4 w-4" aria-hidden="true" />)}
        </button>
      ) : label}
    </th>
  )
  return (
    <div tabIndex={0} className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 rounded-2xl border border-ink-100 bg-white shadow-sm">
      <table className="w-full min-w-[640px] text-md">
        <thead className="border-b border-ink-200 bg-surface">
          <tr>
            <Th k="name" label={t('clients.colName')} />
            <Th label={t('clients.colPhone')} />
            <Th label={t('clients.colArea')} className="hidden xl:table-cell" />
            <Th label={t('clients.colRequests')} className="text-center" />
            <Th label={t('clients.colOrders')} className="text-center" />
            <Th k="business" label={t('clients.colBusiness')} className="text-right" />
            <Th k="recent" label={t('clients.colLast')} className="hidden text-right lg:table-cell" />
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {clients.map((c) => (
            <tr key={c.id} className="transition-colors hover:bg-blue-50/50">
              <td className="px-4 py-2">
                <button type="button" onClick={() => onOpen(c)} className="flex min-h-[48px] items-center gap-3 text-left">
                  <Avatar name={c.name} size={40} />
                  <span className="font-brand font-semibold text-navy-900">{c.name}</span>
                </button>
              </td>
              <td className="px-4 py-2"><a href={`tel:+91${formatPhone(c.phone)}`} className="inline-flex min-h-[44px] items-center text-navy-800 underline-offset-4 hover:text-blue-700 hover:underline">{formatPhonePretty(c.phone)}</a></td>
              <td className="hidden px-4 py-2 text-muted xl:table-cell">{c.address ?? '—'}</td>
              <td className="px-4 py-2 text-center"><CountBadge n={c.leads_count} /></td>
              <td className="px-4 py-2 text-center"><CountBadge n={c.orders_count} /></td>
              <td className="px-4 py-2 text-right">
                <MoneyDisplay paise={c.total_business || null} />
                {c.outstanding_due > 0 && <p className="text-base text-amber-800">{t('clients.due', { amount: formatMoney(c.outstanding_due) })}</p>}
              </td>
              <td className="hidden px-4 py-2 text-right text-base text-muted lg:table-cell">{timeAgo(c.last_activity_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CountBadge({ n }: { n: number }) {
  return <span className={cn('inline-flex min-w-[30px] justify-center rounded-xl px-2.5 py-0.5 text-base font-semibold', n ? 'bg-primary-soft text-blue-700' : 'bg-ink-100 text-ink-700')}>{n}</span>
}
