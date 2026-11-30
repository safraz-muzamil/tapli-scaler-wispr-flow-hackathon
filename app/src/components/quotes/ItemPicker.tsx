import { useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatMoney } from '@/lib/formatMoney'
import type { ServiceItem } from '@/types'

export function ItemPicker({ services, onPick }: { services: ServiceItem[]; onPick: (s: ServiceItem) => void }) {
  const { t } = useTranslation()
  const [q, setQ] = useState('')
  const list = useMemo(() => services.filter((s) => s.name.toLowerCase().includes(q.toLowerCase())), [services, q])
  return (
    <div className="rounded-sm border border-ink-200">
      <div className="relative border-b border-ink-200">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-600" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('price.search')} aria-label={t('price.search')}
          className="h-12 w-full rounded-t-sm bg-surface pl-10 pr-3 text-md placeholder:text-ink-600 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-100" />
      </div>
      <ul className="max-h-48 divide-y divide-ink-100 overflow-y-auto">
        {list.map((s) => (
          <li key={s.name}>
            <button type="button" onClick={() => onPick(s)} className="group flex min-h-[48px] w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-blue-50">
              <span className="min-w-0 flex-1 text-md text-navy-900">{s.name}</span>
              <span className="font-brand text-base font-medium tabular-nums text-muted">{formatMoney(s.default_rate)}</span>
              <Plus className="h-5 w-5 text-blue-600" aria-hidden="true" />
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="px-3 py-4 text-center text-base text-muted">{t('price.noMatch')}</li>}
      </ul>
    </div>
  )
}
