import { useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Plus, Save, Send } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { WhatsAppIcon } from '@/components/shared/BrandIcons'
import { VoiceTextarea } from '@/components/ui/voice'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { ItemPicker } from './ItemPicker'
import { LineItems, lineAmount, type DraftItem } from './LineItems'
import { useAuth } from '@/hooks/useAuth'
import { useLeadMutations } from '@/hooks/useLeads'
import { formatMoney, toPaise } from '@/lib/formatMoney'
import { quoteUrl, waLink, waTemplates } from '@/lib/waLink'
import { errorText } from '@/lib/apiError'
import type { LeadDetailData, Quote, QuoteDiscount } from '@/types'
import { cn } from '@/lib/utils'

let seq = 0
const key = () => `i${++seq}`

function fromQuote(q?: Quote): { items: DraftItem[]; dType: 'flat' | 'percent'; dVal: string; notes: string } {
  if (!q) return { items: [], dType: 'flat', dVal: '', notes: '' }
  return {
    items: q.items.map((i) => ({ key: key(), name: i.name, qty: i.qty, rate: String(i.rate / 100) })),
    dType: q.discount_type ?? 'flat',
    dVal: q.discount_value ? String(q.discount_value / 100) : '',
    notes: q.notes ?? '',
  }
}

export function QuoteBuilder({ lead }: { lead: LeadDetailData }) {
  const { t } = useTranslation()
  const { vendor } = useAuth()
  const { createQuote } = useLeadMutations()
  const latest = lead.quotes[0]
  const readOnly = lead.status === 'converted' || lead.status === 'lost'

  const init = useMemo(() => fromQuote(latest), [latest?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const [items, setItems] = useState<DraftItem[]>(init.items)
  const [dType, setDType] = useState<'flat' | 'percent'>(init.dType)
  const [dVal, setDVal] = useState(init.dVal)
  const [notes, setNotes] = useState(init.notes)
  const [saved, setSaved] = useState<{ id?: string; token: string; total: number } | null>(latest ? { id: latest.id, token: latest.token, total: latest.total_amount } : null)
  const [dirty, setDirty] = useState(false)
  const firstRun = useRef(true)

  // Re-seed when switching to a different lead's latest quote
  useEffect(() => {
    setItems(init.items); setDType(init.dType); setDVal(init.dVal); setNotes(init.notes)
    setSaved(latest ? { id: latest.id, token: latest.token, total: latest.total_amount } : null)
    setDirty(false); firstRun.current = true
  }, [init, latest?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return }
    setDirty(true)
  }, [items, dType, dVal, notes])

  const subtotal = items.reduce((s, i) => s + lineAmount(i), 0)
  const dNum = Number(dVal) || 0
  const discountPaise = dNum <= 0 ? 0 : dType === 'flat' ? Math.min(toPaise(dNum), subtotal) : Math.round((subtotal * Math.min(dNum, 100)) / 100)
  const total = subtotal - discountPaise

  const addFromCatalogue = (name: string, rate: number) => {
    const existing = items.find((i) => i.name === name)
    if (existing) setItems(items.map((i) => (i.key === existing.key ? { ...i, qty: i.qty + 1 } : i)))
    else setItems([...items, { key: key(), name, qty: 1, rate: String(rate / 100) }])
  }

  const save = async (): Promise<{ token: string; total: number } | null> => {
    const valid = items.filter((i) => i.name.trim())
    if (valid.length === 0) { toast.error(t('validation.items')); return null }
    const discount: QuoteDiscount = discountPaise > 0 ? { type: dType, value: dType === 'flat' ? toPaise(dNum) : Math.round(Math.min(dNum, 100) * 100) } : null
    try {
      const r = await createQuote.mutateAsync({
        id: lead.id,
        items: valid.map((i) => ({ name: i.name.trim(), qty: Math.max(1, i.qty), rate: toPaise(i.rate) })),
        discount,
        notes: notes.trim() || null,
      })
      setSaved({ token: r.token, total: r.total_amount })
      setDirty(false)
      return { token: r.token, total: r.total_amount }
    } catch (e) {
      toast.error(errorText(e))
      return null
    }
  }

  const ensureSaved = async () => (saved && !dirty ? saved : save())

  const sendWA = async () => {
    // open the tab synchronously so popup blockers allow it, then fill in the URL after saving
    const w = window.open('about:blank', '_blank')
    const q = await ensureSaved()
    if (!q) { w?.close(); return }
    const url = waLink(lead.phone, waTemplates.sendPrice({ name: lead.name, service: lead.service, amount: q.total, link: quoteUrl(q.token) }))
    if (w) w.location.href = url
    toast.success(t('price.savedOpening'))
  }
  const view = async () => {
    const w = window.open('about:blank', '_blank')
    const q = await ensureSaved()
    if (!q) { w?.close(); return }
    if (w) w.location.href = quoteUrl(q.token)
  }

  const busy = createQuote.isPending
  return (
    <div className="space-y-4">
      {latest && (
        <div className="flex items-center justify-between gap-2 rounded-sm bg-surface px-3 py-2.5 text-base">
          <span className="text-muted">{t('price.latest', { number: latest.number })}</span>
          <StatusBadge status={latest.status === 'draft' ? 'draft' : latest.status} />
        </div>
      )}
      {readOnly && (
        <p role="note" className="rounded-sm bg-amber-100 px-3 py-2.5 text-md text-amber-800">
          {lead.status === 'converted' ? t('price.lockedOrder') : t('price.lockedLost')}
        </p>
      )}

      {!readOnly && <ItemPicker services={vendor?.services ?? []} onPick={(s) => addFromCatalogue(s.name, s.default_rate)} />}
      <LineItems items={items} onChange={setItems} readOnly={readOnly} />
      {!readOnly && (
        <Button type="button" variant="secondary" size="sm" onClick={() => setItems([...items, { key: key(), name: '', qty: 1, rate: '' }])}>
          <Plus className="h-5 w-5" aria-hidden="true" /> {t('price.addOther')}
        </Button>
      )}

      <div className="space-y-2 rounded-sm bg-surface p-4">
        <Row label={t('price.subtotal')} value={formatMoney(subtotal, { dash: false })} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-md text-muted">{t('price.discount')}</span>
            <div className="inline-flex overflow-hidden rounded-xs border border-ink-200 bg-white" role="group" aria-label={t('price.discountType')}>
              {(['flat', 'percent'] as const).map((k) => (
                <button key={k} type="button" disabled={readOnly} aria-pressed={dType === k} onClick={() => setDType(k)}
                  className={cn('min-h-[44px] min-w-[44px] px-3 text-md font-medium transition-colors', dType === k ? 'bg-blue-600 text-white' : 'text-navy-800 hover:bg-surface-2')}>{k === 'flat' ? '₹' : '%'}</button>
              ))}
            </div>
            <input aria-label={t('price.discountValue')} type="number" min={0} value={dVal} disabled={readOnly} onChange={(e) => setDVal(e.target.value)} placeholder="0"
              className="h-11 w-24 rounded-xs border border-ink-200 bg-white px-2 text-md tabular-nums focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
          </div>
          <span className="font-brand text-md tabular-nums text-muted">{discountPaise > 0 ? `− ${formatMoney(discountPaise)}` : '—'}</span>
        </div>
        <div className="flex items-center justify-between border-t border-ink-200 pt-2">
          <span className="font-brand text-lg font-semibold text-navy-900">{t('common.total')}</span>
          <span className="font-brand text-xl font-semibold tabular-nums text-navy-900">{formatMoney(total, { dash: false })}</span>
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-base font-medium text-navy-800" htmlFor="price-note">{t('price.noteLabel')}</label>
        <VoiceTextarea id="price-note" value={notes} disabled={readOnly} onValueChange={setNotes} placeholder={t('price.notePlaceholder')} className="min-h-[72px]" />
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {!readOnly && (
          <Button variant="secondary" onClick={() => save().then((r) => r && toast.success(t('price.savedToast', { amount: formatMoney(r.total) })))} disabled={busy || (!dirty && !!saved)}>
            <Save className="h-5 w-5" aria-hidden="true" /> {saved && !dirty ? t('common.saved') : t('price.save')}
          </Button>
        )}
        <Button variant="whatsapp" onClick={sendWA} disabled={busy || (readOnly && !saved)}>
          <WhatsAppIcon className="h-5 w-5" /> {t('leads.sendPrice')}
        </Button>
        <Button variant="outline" onClick={view} disabled={busy || (readOnly && !saved)}>
          <ExternalLink className="h-5 w-5" aria-hidden="true" /> {t('price.view')}
        </Button>
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-md text-muted">{label}</span>
      <span className="font-brand text-md tabular-nums text-navy-800">{value}</span>
    </div>
  )
}
