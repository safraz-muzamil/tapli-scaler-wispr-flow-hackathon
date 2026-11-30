import { Bell, CheckCheck, FileText, IndianRupee, MessageCircle, Phone, Plus, Send, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/shared/Avatar'
import { OrderStatusBadge, StatusBadge } from '@/components/shared/StatusBadge'
import { MoneyDisplay } from '@/components/shared/MoneyDisplay'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Timeline } from '@/components/shared/Timeline'
import { PanelSection } from '@/components/layout/SlideOver'
import { useOrder, useOrderMutations } from '@/hooks/useOrders'
import { useOrderActions } from '@/hooks/useActions'
import { useUI } from '@/hooks/useUI'
import { orderIsOverdue } from '@/mocks/handlers'
import { formatMoney } from '@/lib/formatMoney'
import { formatDate } from '@/lib/dates'
import { formatPhone, formatPhonePretty } from '@/lib/formatPhone'
import { methodKey, orderKind } from '@/lib/constants'

export function OrderDetail({ id }: { id: string }) {
  const { t } = useTranslation()
  const { data: order, isLoading, error } = useOrder(id)
  const m = useOrderMutations()
  const a = useOrderActions()
  const ui = useUI()

  if (isLoading) return <LoadingSpinner />
  if (error || !order) return <p role="alert" className="p-6 text-md text-error">{t('orders.loadError')}</p>

  const kind = orderKind(order)
  const late = orderIsOverdue(order)
  const open = kind === 'due'
  const discountAmt = order.subtotal - order.total_amount

  return (
    <div className="pb-48 sm:pb-36">
      <PanelSection>
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={order.client_name} size={56} />
          <div className="min-w-0 flex-1">
            <h2 className="font-brand text-xl font-semibold text-navy-900">{order.client_name}</h2>
            <p className="text-md text-navy-800">{t('orders.orderLine', { service: order.service ?? t('orders.noService'), number: order.order_number })}</p>
            <a href={`tel:+91${formatPhone(order.client_phone)}`} className="inline-flex min-h-[44px] items-center gap-2 text-md font-medium text-blue-700 underline-offset-4 hover:underline">
              <Phone className="h-5 w-5" aria-hidden="true" /> +91 {formatPhonePretty(order.client_phone)}
            </a>
          </div>
          <div className="flex flex-wrap gap-1.5">{late ? <StatusBadge status="late" /> : <OrderStatusBadge order={order} />}</div>
        </div>
      </PanelSection>

      <PanelSection title={t('orders.money')}>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label={t('common.total')} paise={order.total_amount} />
          <Stat label={t('orders.received')} paise={order.collected} tone="success" />
          <Stat label={t('orders.due')} paise={order.due} tone={order.due === 0 ? 'default' : late ? 'error' : 'amber'} />
          <Stat label={t('orders.profit')} paise={order.net_profit} tone={order.net_profit === null ? 'default' : order.net_profit >= 0 ? 'success' : 'error'} />
        </dl>
        {order.due > 0 && order.next_payment_date && kind === 'due' && (
          <p className={`mt-3 text-md ${late ? 'font-medium text-error' : 'text-muted'}`}>
            {late ? t('orders.lateSince', { date: formatDate(order.next_payment_date) }) : t('orders.payBy', { date: formatDate(order.next_payment_date) })}
          </p>
        )}
      </PanelSection>

      <PanelSection title={t('orders.items')}>
        <div tabIndex={0} className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 rounded-sm border border-ink-200">
          <table className="w-full min-w-[420px] text-md">
            <thead className="bg-surface text-sm text-muted">
              <tr><th scope="col" className="px-3 py-2 text-left font-medium">{t('common.item')}</th><th scope="col" className="px-2 py-2 text-right font-medium">{t('common.qty')}</th><th scope="col" className="px-2 py-2 text-right font-medium">{t('common.price')}</th><th scope="col" className="px-3 py-2 text-right font-medium">{t('common.total')}</th></tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {order.items.map((i, idx) => (
                <tr key={idx}>
                  <td className="px-3 py-2">{i.name}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{i.qty}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatMoney(i.rate)}</td>
                  <td className="px-3 py-2 text-right font-brand font-semibold tabular-nums">{formatMoney(i.amount)}</td>
                </tr>
              ))}
              {discountAmt > 0 && (
                <tr className="bg-surface/60 text-muted">
                  <td colSpan={3} className="px-3 py-2 text-right">{t('orders.discount')}</td>
                  <td className="px-3 py-2 text-right tabular-nums">− {formatMoney(discountAmt)}</td>
                </tr>
              )}
              <tr className="bg-surface">
                <th scope="row" colSpan={3} className="px-3 py-2 text-right font-brand font-semibold">{t('common.total')}</th>
                <td className="px-3 py-2 text-right font-brand font-semibold tabular-nums">{formatMoney(order.total_amount)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </PanelSection>

      <PanelSection title={t('orders.paymentsTitle')}>
        {order.payments.length === 0 ? <p className="text-md text-muted">{t('orders.noPayments')}</p> : (
          <ul className="divide-y divide-ink-100 rounded-sm border border-ink-200">
            {order.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-md font-medium text-navy-900">{t(methodKey(p.method))}</p>
                  <p className="text-base text-muted">{formatDate(p.date)}{p.reference ? ` · ${p.reference}` : ''}</p>
                </div>
                {p.status === 'pending' && (
                  <Button size="sm" variant="secondary" title={t('orders.simulatePaid')}
                    onClick={() => m.settleLink.mutate(p.id, { onSuccess: () => toast.success(t('orders.paidToast')) })}>
                    {t('orders.simulatePaid')}
                  </Button>
                )}
                <StatusBadge status={p.status} />
                <MoneyDisplay paise={p.amount} tone={p.status === 'paid' ? 'success' : 'default'} className="text-md" />
              </li>
            ))}
          </ul>
        )}
      </PanelSection>

      <PanelSection title={t('orders.costsTitle')} action={kind !== 'cancelled' ? <Button size="sm" variant="ghost" onClick={() => ui.openExpense(order.id)}><Plus className="h-5 w-5" aria-hidden="true" /> {t('orders.addCost')}</Button> : undefined}>
        {order.expenses.length === 0 ? <p className="text-md text-muted">{t('orders.noCosts')}</p> : (
          <ul className="divide-y divide-ink-100 rounded-sm border border-ink-200">
            {order.expenses.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-3 py-3">
                <div className="min-w-0"><p className="truncate text-md text-navy-900">{e.description}</p><p className="text-base text-muted">{formatDate(e.date)}</p></div>
                <MoneyDisplay paise={e.amount} className="text-md" />
              </li>
            ))}
            <li className="flex items-center justify-between bg-surface px-3 py-3 text-md"><span className="font-medium">{t('orders.totalCosts')}</span><MoneyDisplay paise={order.expenses_total} className="text-md" /></li>
          </ul>
        )}
      </PanelSection>

      <PanelSection title={t('orders.history')}><Timeline events={order.events} /></PanelSection>

      <PanelSection>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => a.openBill(order)}><FileText className="h-5 w-5" aria-hidden="true" /> {t('orders.seeBill')}</Button>
          <Button variant="secondary" onClick={() => a.sendDoneMessage(order)}><MessageCircle className="h-5 w-5" aria-hidden="true" /> {t('orders.sendDone')}</Button>
          {open && <Button variant="secondary" className="text-error" onClick={() => a.cancel(order)}><XCircle className="h-5 w-5" aria-hidden="true" /> {t('orders.cancelOrder')}</Button>}
        </div>
      </PanelSection>

      <div className="fixed bottom-0 right-0 z-10 grid w-full grid-cols-2 gap-2 border-t border-ink-200 bg-white/95 px-3 py-3 backdrop-blur sm:max-w-[600px] sm:grid-cols-3">
        <Button asChild variant="outline" size="sm"><a href={`tel:+91${formatPhone(order.client_phone)}`}><Phone className="h-5 w-5" aria-hidden="true" /> {t('common.call')}</a></Button>
        {open && order.due > 0 && <Button size="sm" onClick={() => a.markPaid(order)}><IndianRupee className="h-5 w-5" aria-hidden="true" /> {t('orders.markPaid')}</Button>}
        {open && order.due > 0 && <Button size="sm" variant="secondary" onClick={() => a.sendReminder(order)}><Bell className="h-5 w-5" aria-hidden="true" /> {t('orders.sendReminder')}</Button>}
        {open && order.due > 0 && <Button size="sm" variant="secondary" onClick={() => a.sendPayLink(order)}><Send className="h-5 w-5" aria-hidden="true" /> {t('orders.sendPayLink')}</Button>}
        {kind === 'paid' && <Button size="sm" onClick={() => a.markDone(order)}><CheckCheck className="h-5 w-5" aria-hidden="true" /> {t('orders.markDone')}</Button>}
      </div>
    </div>
  )
}

function Stat({ label, paise, tone = 'default' }: { label: string; paise: number | null; tone?: 'default' | 'success' | 'error' | 'amber' }) {
  return (
    <div className="rounded-sm bg-surface px-3 py-3">
      <dt className="text-base text-muted">{label}</dt>
      <dd><MoneyDisplay paise={paise} tone={tone} className="text-lg" emptyDash /></dd>
    </div>
  )
}
