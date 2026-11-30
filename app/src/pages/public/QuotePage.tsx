import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, MessageCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ListenButton } from '@/components/ui/voice'
import { Button } from '@/components/ui/button'
import { PublicFooter, PublicHeader, PublicPage } from '@/components/shared/PublicShell'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { MockCheckoutDialog } from '@/components/shared/MockCheckoutDialog'
import { api } from '@/lib/api'
import { formatMoney } from '@/lib/formatMoney'
import { formatDate } from '@/lib/dates'
import { spokenRupees } from '@/lib/speak'
import { formatPhone } from '@/lib/formatPhone'
import { waLink } from '@/lib/waLink'
import type { PublicQuoteResponse } from '@/types'

/** The price page a customer opens from WhatsApp ("Send Price"). */
export default function QuotePage() {
  const { t } = useTranslation()
  const { token = '' } = useParams()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['public-quote', token], queryFn: () => api.get<PublicQuoteResponse>(`/public/quote/${token}`), retry: false })
  const [checkout, setCheckout] = useState<{ orderToken: string; amount: number } | null>(null)
  const [busy, setBusy] = useState(false)

  if (isLoading) return <PublicPage><LoadingSpinner className="py-40" /></PublicPage>
  if (error || !data) return <PublicPage><main id="main" className="mx-auto max-w-md px-6 py-32 text-center"><h1 className="font-brand text-2xl font-semibold">{t('public.priceNotFound')}</h1><p className="mt-2 text-md text-muted">{t('public.priceNotFoundText')}</p></main><PublicFooter /></PublicPage>

  const { vendor, quote, client } = data
  const acceptAndPay = async () => {
    setBusy(true)
    try {
      const r = await api.post<{ order_token: string; amount: number }>(`/mock/public/quote/${token}/accept`)
      setCheckout({ orderToken: r.order_token, amount: r.amount })
    } finally { setBusy(false) }
  }

  return (
    <PublicPage>
      <PublicHeader name={vendor.business_name} color={vendor.brand_color} logoUrl={vendor.logo_url} phone={`+91 ${formatPhone(vendor.phone)}`} showLanguage />
      <main id="main" className="mx-auto max-w-3xl px-6">
        <article className="-mt-4 rounded-md border border-ink-200 bg-white p-6 shadow sm:p-8 print:border-0 print:shadow-none">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ink-200 pb-6">
            <div>
              <h2 className="font-brand text-2xl font-semibold text-navy-900">{t('public.priceTitle')}</h2>
              <p className="text-md text-muted">{quote.number} · {formatDate(quote.date)}</p>
              <ListenButton className="mt-3" text={t('speak.price', { name: client.name, business: vendor.business_name, items: quote.items.map((i) => i.name).join(', '), amount: spokenRupees(quote.total) })} />
            </div>
            <StatusBadge status={quote.status === 'draft' ? 'sent' : quote.status} />
          </div>

          <div className="grid gap-6 border-b border-ink-200 py-6 sm:grid-cols-2">
            <div><p className="text-base font-medium text-muted">{t('public.forWho')}</p><p className="mt-1 font-brand text-lg font-semibold">{client.name}</p><p className="text-md text-muted">+91 {formatPhone(client.phone)}</p></div>
            <div><p className="text-base font-medium text-muted">{t('public.fromWho')}</p><p className="mt-1 font-brand text-lg font-semibold">{vendor.business_name}</p><p className="text-md text-muted">+91 {formatPhone(vendor.phone)}</p></div>
          </div>

          <div className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600" tabIndex={0} role="region" aria-label={t('common.item')}>
            <table className="my-6 w-full min-w-[420px] text-md">
              <thead className="text-base text-muted">
                <tr className="border-b border-ink-200"><th scope="col" className="py-2 text-left font-medium">{t('common.item')}</th><th scope="col" className="py-2 text-right font-medium">{t('common.qty')}</th><th scope="col" className="py-2 text-right font-medium">{t('common.price')}</th><th scope="col" className="py-2 text-right font-medium">{t('common.total')}</th></tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {quote.items.map((i, idx) => (
                  <tr key={idx}><td className="py-3">{i.name}</td><td className="py-3 text-right tabular-nums">{i.qty}</td><td className="py-3 text-right tabular-nums">{formatMoney(i.rate)}</td><td className="py-3 text-right font-semibold tabular-nums">{formatMoney(i.amount)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>

          <dl className="ml-auto w-full max-w-xs space-y-2 text-md">
            <div className="flex justify-between"><dt className="text-muted">{t('price.subtotal')}</dt><dd className="tabular-nums">{formatMoney(quote.subtotal)}</dd></div>
            {quote.discount && <div className="flex justify-between"><dt className="text-muted">{t('price.discount')}{quote.discount.type === 'percent' ? ` (${quote.discount.value / 100}%)` : ''}</dt><dd className="tabular-nums text-success">− {formatMoney(quote.discount.amount)}</dd></div>}
            <div className="flex justify-between border-t border-ink-200 pt-2 font-brand text-xl font-semibold"><dt>{t('common.total')}</dt><dd className="tabular-nums">{formatMoney(quote.total)}</dd></div>
          </dl>

          {quote.notes && <div className="mt-8 rounded-sm bg-surface p-4"><p className="text-base font-medium text-muted">{t('public.notes')}</p><p className="mt-1 whitespace-pre-wrap text-md text-navy-800">{quote.notes}</p></div>}

          <div className="mt-8 flex flex-wrap gap-3 print:hidden">
            {data.payment_link_url && (
              <Button size="lg" onClick={acceptAndPay} disabled={busy} className="flex-1 sm:flex-none">{quote.status === 'accepted' ? t('public.payAdvance') : t('public.acceptPay')}</Button>
            )}
            <Button size="lg" variant="secondary" onClick={() => window.print()}><Download className="h-5 w-5" aria-hidden="true" /> {t('public.savePdf')}</Button>
            <Button size="lg" variant="outline-wa" asChild>
              <a href={waLink(vendor.phone, t('public.askPriceMsg', { number: quote.number }))} target="_blank" rel="noreferrer"><MessageCircle className="h-5 w-5" aria-hidden="true" /> {t('public.askWhatsApp')}</a>
            </Button>
          </div>
        </article>
      </main>
      <PublicFooter />

      {checkout && (
        <MockCheckoutDialog
          open amount={checkout.amount} vendorName={vendor.business_name}
          onClose={() => { setCheckout(null); qc.invalidateQueries() }}
          onPay={async () => { await api.post(`/mock/public/order/${checkout.orderToken}/pay`) }}
          onDone={() => { window.location.href = `/o/${checkout.orderToken}` }}
        />
      )}
    </PublicPage>
  )
}
