import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Banknote, Check, CreditCard, Landmark, Smartphone, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { useOrder, useOrderMutations } from '@/hooks/useOrders'
import { MANUAL_METHODS, methodKey } from '@/lib/constants'
import { errorText } from '@/lib/apiError'
import { formatMoney, toPaise } from '@/lib/formatMoney'
import { cn } from '@/lib/utils'
import type { PaymentMethod } from '@/types'

const METHOD_ICON: Record<string, LucideIcon> = { cash: Banknote, upi: Smartphone, card: CreditCard, bank_transfer: Landmark }

/** Mark Paid: amount (already the full due) and how they paid. Nothing else. */
export function PaymentModal({ open, orderId, onClose }: { open: boolean; orderId?: string; onClose: () => void }) {
  const { t } = useTranslation()
  const { addPayment } = useOrderMutations()
  const { data: order } = useOrder(orderId ?? null)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<Exclude<PaymentMethod, 'pine_labs'>>('cash')
  const [error, setError] = useState('')

  useEffect(() => { if (open) { setMethod('cash'); setError('') } }, [open, orderId])
  useEffect(() => { if (order) setAmount(String(order.due / 100)) }, [order?.id, order?.due]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!orderId) return
    const paise = toPaise(amount)
    if (paise <= 0) return setError(t('validation.amount'))
    if (order && paise > order.due) return setError(t('validation.tooMuch'))
    setError('')
    try {
      await addPayment.mutateAsync({ id: orderId, amount: paise, method })
      toast.success(t('pay.saved', { amount: formatMoney(paise) }))
      onClose()
    } catch (err) { toast.error(errorText(err)) }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('pay.title')}</DialogTitle>
          {order && <DialogDescription>{t('pay.desc', { name: order.client_name, due: formatMoney(order.due) })}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-5" noValidate>
          <Field label={t('pay.amountLabel')} required error={error}>
            <Input type="number" min={1} step="any" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!error} className="text-xl font-semibold" autoFocus />
          </Field>
          <fieldset>
            <legend className="mb-2 text-base font-medium text-navy-800">{t('pay.howLabel')}</legend>
            <div role="radiogroup" aria-label={t('pay.howLabel')} className="grid grid-cols-2 gap-2">
              {MANUAL_METHODS.map((m) => {
                const Icon = METHOD_ICON[m]
                const on = method === m
                return (
                  <button key={m} type="button" role="radio" aria-checked={on} onClick={() => setMethod(m)}
                    className={cn('relative flex min-h-[64px] items-center gap-3 rounded-sm border-2 px-4 text-md font-medium transition-colors', on ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-ink-200 bg-white text-navy-900 hover:border-blue-300')}>
                    <Icon className="h-6 w-6" aria-hidden="true" />
                    {t(methodKey(m))}
                    {on && <Check className="absolute right-3 h-5 w-5 text-blue-600" aria-hidden="true" />}
                  </button>
                )
              })}
            </div>
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={addPayment.isPending}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
