import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatMoney, toPaise } from '@/lib/formatMoney'

export interface DraftItem { key: string; name: string; qty: number; rate: string }

export const lineAmount = (i: DraftItem) => Math.max(1, i.qty || 1) * toPaise(i.rate)

const cell = 'h-11 w-full rounded-xs border border-ink-200 bg-white px-2 text-md tabular-nums focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:bg-surface disabled:text-navy-900'

export function LineItems({ items, onChange, readOnly }: { items: DraftItem[]; onChange: (items: DraftItem[]) => void; readOnly?: boolean }) {
  const { t } = useTranslation()
  const patch = (key: string, p: Partial<DraftItem>) => onChange(items.map((i) => (i.key === key ? { ...i, ...p } : i)))
  if (items.length === 0)
    return <p className="rounded-sm border border-dashed border-ink-300 px-3 py-6 text-center text-md text-muted">{t('price.empty')}</p>
  return (
    <div tabIndex={0} className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 rounded-sm border border-ink-200">
      <table className="w-full min-w-[480px] text-md">
        <thead className="bg-surface text-sm text-muted">
          <tr>
            <th scope="col" className="px-2 py-2 text-left font-medium">{t('price.colItem')}</th>
            <th scope="col" className="w-20 px-1 py-2 text-left font-medium">{t('price.colQty')}</th>
            <th scope="col" className="w-28 px-1 py-2 text-left font-medium">{t('price.colRate')}</th>
            <th scope="col" className="w-28 px-2 py-2 text-right font-medium">{t('price.colTotal')}</th>
            {!readOnly && <th scope="col" className="w-12"><span className="sr-only">{t('common.delete')}</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {items.map((i) => (
            <tr key={i.key}>
              <td className="px-2 py-1.5"><input aria-label={t('price.itemName')} value={i.name} disabled={readOnly} onChange={(e) => patch(i.key, { name: e.target.value })} className={cell} placeholder={t('price.itemName')} /></td>
              <td className="px-1 py-1.5"><input aria-label={t('price.qtyLabel')} type="number" min={1} value={i.qty} disabled={readOnly} onChange={(e) => patch(i.key, { qty: Math.max(1, Number(e.target.value) || 1) })} className={cell} /></td>
              <td className="px-1 py-1.5"><input aria-label={t('price.rateLabel')} type="number" min={0} value={i.rate} disabled={readOnly} onChange={(e) => patch(i.key, { rate: e.target.value })} className={cell} /></td>
              <td className="px-2 py-1.5 text-right font-brand font-semibold tabular-nums text-navy-800">{formatMoney(lineAmount(i), { dash: false })}</td>
              {!readOnly && (
                <td className="pr-1">
                  <button type="button" aria-label={t('price.removeItem', { name: i.name || t('price.colItem') })} onClick={() => onChange(items.filter((x) => x.key !== i.key))}
                    className="flex h-11 w-11 items-center justify-center rounded-xs text-ink-600 transition-colors hover:bg-error/10 hover:text-error"><X className="h-5 w-5" aria-hidden="true" /></button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
