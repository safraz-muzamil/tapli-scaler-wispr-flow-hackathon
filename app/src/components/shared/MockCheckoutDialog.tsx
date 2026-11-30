import { useState } from 'react'
import { CheckCircle2, CreditCard, Landmark, Smartphone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatMoney } from '@/lib/formatMoney'
import { cn } from '@/lib/utils'

/** DEMO stand-in for the hosted Pine Labs checkout. The real flow redirects to payment_link_url. */
export function MockCheckoutDialog({ open, amount, vendorName, onClose, onPay, onDone }: {
  open: boolean; amount: number; vendorName: string; onClose: () => void; onPay: () => Promise<void>; onDone?: () => void
}) {
  const { t } = useTranslation()
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking'>('upi')
  const [state, setState] = useState<'idle' | 'paying' | 'paid'>('idle')

  const pay = async () => {
    setState('paying')
    await new Promise((r) => setTimeout(r, 900))
    await onPay()
    setState('paid')
  }
  const close = () => { const wasPaid = state === 'paid'; setState('idle'); onClose(); if (wasPaid) onDone?.() }
  const methods = [['upi', t('public.methodUpi'), Smartphone], ['card', t('public.methodCard'), CreditCard], ['netbanking', t('public.methodNet'), Landmark]] as const

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-sm">
        {state === 'paid' ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <CheckCircle2 className="h-14 w-14 text-success" aria-hidden="true" />
            <DialogTitle>{t('public.paidTitle')}</DialogTitle>
            <DialogDescription>{t('public.paidText', { amount: formatMoney(amount), name: vendorName })}</DialogDescription>
            <Button onClick={close} className="mt-2 w-full">{t('public.done')}</Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t('public.checkoutTitle', { amount: formatMoney(amount) })}</DialogTitle>
              <DialogDescription>{t('public.checkoutTo', { name: vendorName })} · {t('public.checkoutDemo')}</DialogDescription>
            </DialogHeader>
            <div className="space-y-2" role="radiogroup" aria-label={t('public.payWith')}>
              {methods.map(([k, label, Icon]) => (
                <button key={k} type="button" role="radio" aria-checked={method === k} onClick={() => setMethod(k)}
                  className={cn('flex min-h-[56px] w-full items-center gap-3 rounded-sm border-2 px-4 text-left transition-colors', method === k ? 'border-blue-600 bg-blue-50' : 'border-ink-200 hover:bg-surface')}>
                  <Icon className="h-6 w-6 text-blue-700" aria-hidden="true" /><span className="text-md font-medium">{label}</span>
                </button>
              ))}
            </div>
            <Button size="lg" onClick={pay} disabled={state === 'paying'} className="w-full">{state === 'paying' ? t('public.processing') : t('public.checkoutTitle', { amount: formatMoney(amount) })}</Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
