import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { VoiceInput } from '@/components/ui/voice'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useOrders, useOrderMutations } from '@/hooks/useOrders'
import { errorText } from '@/lib/apiError'
import { formatMoney, toPaise } from '@/lib/formatMoney'
import { todayISO } from '@/lib/dates'

type Errors = Partial<Record<'order' | 'description' | 'amount', string>>

export function ExpenseModal({ open, orderId, onClose }: { open: boolean; orderId?: string; onClose: () => void }) {
  const { t } = useTranslation()
  const { addExpense } = useOrderMutations()
  const { data } = useOrders({})
  const orders = (data?.orders ?? []).filter((o) => o.status !== 'cancelled')
  const [order, setOrder] = useState('')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayISO())
  const [errors, setErrors] = useState<Errors>({})

  useEffect(() => { if (open) { setOrder(orderId ?? ''); setDescription(''); setAmount(''); setDate(todayISO()); setErrors({}) } }, [open, orderId])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const err: Errors = {}
    if (!order) err.order = t('validation.order')
    if (!description.trim()) err.description = t('validation.what')
    if (toPaise(amount) <= 0) err.amount = t('validation.amount')
    setErrors(err)
    if (Object.keys(err).length) return
    try {
      await addExpense.mutateAsync({ id: order, description: description.trim(), amount: toPaise(amount), date })
      toast.success(t('costs.added', { amount: formatMoney(toPaise(amount)) }))
      onClose()
    } catch (e2) { toast.error(errorText(e2)) }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('costs.modalTitle')}</DialogTitle>
          <DialogDescription>{t('costs.modalHelp')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-5" noValidate>
          <Field label={t('costs.orderLabel')} required error={errors.order}>
            <Select value={order} onValueChange={setOrder}>
              <SelectTrigger aria-invalid={!!errors.order}><SelectValue placeholder={t('costs.pickOrder')} /></SelectTrigger>
              <SelectContent>{orders.map((o) => <SelectItem key={o.id} value={o.id}>#{o.order_number} · {o.client_name} · {o.service}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label={t('costs.whatLabel')} required error={errors.description}>
            <VoiceInput value={description} onValueChange={setDescription} placeholder={t('costs.whatPlaceholder')} aria-invalid={!!errors.description} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label={t('costs.amountLabel')} required error={errors.amount}>
              <Input type="number" min={1} step="any" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
            </Field>
            <Field label={t('costs.dateLabel')}><Input type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={addExpense.isPending}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
