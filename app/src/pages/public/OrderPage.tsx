import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, MessageCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ListenButton } from '@/components/ui/voice'
import { Button } from '@/components/ui/button'
import { PublicFooter, PublicHeader, PublicPage } from '@/components/shared/PublicShell'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { OrderStatusBadge, StatusBadge } from '@/components/shared/StatusBadge'
import { MockCheckoutDialog } from '@/components/shared/MockCheckoutDialog'
import { api } from '@/lib/api'
import { formatMoney } from '@/lib/formatMoney'
import { formatDate } from '@/lib/dates'
import { spokenRupees } from '@/lib/speak'
import { formatPhone } from '@/lib/formatPhone'
import { methodKey } from '@/lib/constants'
import { waLink } from '@/lib/waLink'
import type { PublicOrderResponse } from '@/types'

/** The bill page a customer opens from the reminder message. */
export default function OrderPage() {
  const { t } = useTranslation()
  const { token = '' } = useParams()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['public-order', token], queryFn: () => api.get<PublicOrderResponse>(`/public/order/${token}`), retry: false })
  const [paying, setPaying] = useState(false)

  if (isLoading) return <PublicPage><LoadingSpinner className="py-40" /></PublicPage>
  if (error || !data) return <PublicPage><main id="main" className="mx-auto max-w-md px-6 py-32 text-center"><h1 className="font-brand text-2xl font-semibold">{t('public.billNotFound')}</h1><p className="mt-2 text-md text-muted">{t('public.billNotFoundText')}</p></main><PublicFooter /></PublicPage>

  const { vendor, order, client, payments, balance_due } = data
  const pendingAmount = payments.filter((p) => p.status === 'pending').at(-1)?.amount
  const payAmount = pendingAmount ?? balance_due

  return (
    <PublicPage>
      <PublicHeader name={vendor.business_name} color={vendor.brand_color} logoUrl={vendor.logo_url} phone={`+91 ${formatPhone(vendor.phone)}`} showLanguage />
      <main id="main" className="mx-auto max-w-3xl px-6">
        <article className="-mt-4 rounded-md border border-ink-200 bg-white p-6 shadow sm:p-8 print:border-0 print:shadow-none">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ink-200 pb-6">
            <div><h2 className="font-brand text-2xl font-semibold text-navy-900">{t('public.billTitle')}</h2><p className="text-md text-muted">{t('public.orderLine', { number: order.number, date: formatDate(order.date) })}</p>
              <ListenButton className="mt-3" text={t(balance_due > 0 ? 'speak.bill' : 'speak.billPaid', { name: client.name, business: vendor.business_name, total: spokenRupees(order.total), due: spokenRupees(balance_due) })} />
            </div>
            <OrderStatusBadge order={order} />
          </div>

          <div className="grid gap-6 border-b border-ink-200 py-6 sm:grid-cols-2">
            <div><p className="text-base font-medium text-muted">{t('public.billedTo')}</p><p className="mt-1 font-brand text-lg font-semibold">{client.name}</p><p className="text-md text-muted">+91 {formatPhone(client.phone)}</p></div>
            <div><p className="text-base font-medium text-muted">{t('public.fromWho')}</p><p className="mt-1 font-brand text-lg font-semibold">{vendor.business_name}</p><p className="text-md text-muted">+91 {formatPhone(vendor.phone)}</p></div>
          </div>

          <div className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600" tabIndex={0} role="region" aria-label={t('common.item')}>
            <table className="my-6 w-full min-w-[420px] text-md">
              <thead className="text-base text-muted">
                <tr className="border-b border-ink-200"><th scope="col" className="py-2 text-left font-medium">{t('common.item')}</th><th scope="col" className="py-2 text-right font-medium">{t('common.qty')}</th><th scope="col" className="py-2 text-right font-medium">{t('common.price')}</th><th scope="col" className="py-2 text-right font-medium">{t('common.total')}</th></tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {order.items.map((i, idx) => (
                  <tr key={idx}><td className="py-3">{i.name}</td><td className="py-3 text-right tabular-nums">{i.qty}</td><td className="py-3 text-right tabular-nums">{formatMoney(i.rate)}</td><td className="py-3 text-right font-semibold tabular-nums">{formatMoney(i.amount)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>

          <dl className="ml-auto w-full max-w-xs space-y-2 text-md">
            <div className="flex justify-between"><dt className="text-muted">{t('price.subtotal')}</dt><dd className="tabular-nums">{formatMoney(order.subtotal)}</dd></div>
            {order.discount && <div className="flex justify-between"><dt className="text-muted">{t('price.discount')}</dt><dd className="tabular-nums text-success">− {formatMoney(order.discount.amount)}</dd></div>}
            <div className="flex justify-between border-t border-ink-200 pt-2 font-brand text-xl font-semibold"><dt>{t('common.total')}</dt><dd className="tabular-nums">{formatMoney(order.total)}</dd></div>
          </dl>

          <section className="mt-8" aria-labelledby="ph">
            <h3 id="ph" className="mb-2 font-brand text-lg font-semibold">{t('public.paymentsTitle')}</h3>
            {payments.length === 0 ? <p className="text-md text-muted">{t('public.noPayments')}</p> : (
              <div className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600" tabIndex={0}>
                <table className="w-full min-w-[420px] text-md">
                  <thead className="text-base text-muted"><tr className="border-b border-ink-200"><th scope="col" className="py-2 text-left font-medium">{t('public.colDate')}</th><th scope="col" className="py-2 text-left font-medium">{t('public.colHow')}</th><th scope="col" className="py-2 text-left font-medium">{t('public.colStatus')}</th><th scope="col" className="py-2 text-right font-medium">{t('public.colAmount')}</th></tr></thead>
                  <tbody className="divide-y divide-ink-100">
                    {payments.map((p, i) => (
                      <tr key={i}><td className="py-3">{formatDate(p.date)}</td><td className="py-3">{t(methodKey(p.method))}</td><td className="py-3"><StatusBadge status={p.status === 'paid' ? 'paid' : p.status} /></td><td className="py-3 text-right font-semibold tabular-nums">{formatMoney(p.amount)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className={`mt-6 flex items-center justify-between rounded-sm px-5 py-4 ${balance_due > 0 ? 'bg-amber-100' : 'bg-[#D1FAE5]'}`}>
            <span className="font-brand text-lg font-semibold text-navy-900">{balance_due > 0 ? t('public.balanceDue') : t('public.paidFull')}</span>
            <span className={`font-brand text-2xl font-semibold tabular-nums ${balance_due > 0 ? 'text-amber-800' : 'text-[#065F46]'}`}>{formatMoney(balance_due, { dash: false })}</span>
          </div>

          <div className="mt-8 flex flex-wrap gap-3 print:hidden">
            {balance_due > 0 && data.payment_link_url && <Button size="lg" onClick={() => setPaying(true)}>{t('public.payNow', { amount: formatMoney(payAmount) })}</Button>}
            <Button size="lg" variant="secondary" onClick={() => window.print()}><Download className="h-5 w-5" aria-hidden="true" /> {t('public.savePdf')}</Button>
            <Button size="lg" variant="outline-wa" asChild>
              <a href={waLink(vendor.phone, t('public.askBillMsg', { number: order.number }))} target="_blank" rel="noreferrer"><MessageCircle className="h-5 w-5" aria-hidden="true" /> {t('public.askWhatsApp')}</a>
            </Button>
          </div>
        </article>
      </main>
      <PublicFooter />

      {paying && (
        <MockCheckoutDialog open amount={payAmount} vendorName={vendor.business_name}
          onClose={() => { setPaying(false); qc.invalidateQueries() }}
          onPay={async () => { await api.post(`/mock/public/order/${token}/pay`) }} />
      )}
    </PublicPage>
  )
}
