import { useEffect, useState } from 'react'
import { Copy, Download, Share2 } from 'lucide-react'
import QRCode from 'qrcode'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import { bookNowUrl, shareIntro } from '@/lib/waLink'
import { copyText, shareLink } from '@/lib/clipboard'

/** "Share My Shop": the one place for the shop link, the website and the QR code. */
export default function SharePage() {
  const { t } = useTranslation()
  const { vendor } = useAuth()
  const url = vendor ? bookNowUrl(vendor.slug) : ''
  const [qr, setQr] = useState('')

  useEffect(() => {
    if (url) QRCode.toDataURL(url, { width: 640, margin: 2, color: { dark: '#0B1B4D', light: '#FFFFFF' } }).then(setQr).catch(() => setQr(''))
  }, [url])

  return (
    <>
      <PageHeader title={t('share.title')} />

      <section className="rounded-md border border-blue-200 bg-blue-50 p-6 text-center sm:p-10" aria-labelledby="share-prompt">
        <span aria-hidden="true" className="mx-auto flex h-16 w-16 items-center justify-center rounded-lg bg-blue-600 text-white"><Share2 className="h-8 w-8" /></span>
        <h2 id="share-prompt" className="mx-auto mt-5 max-w-md font-brand text-2xl font-semibold leading-snug text-navy-900">{t('mylink.prompt')}</h2>
        <Button size="lg" className="mx-auto mt-6 flex w-full max-w-sm text-lg" onClick={() => shareLink(url, shareIntro(vendor?.business_name ?? ''))}>
          <Share2 className="h-5 w-5" aria-hidden="true" /> {t('common.shareLink')}
        </Button>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <Button variant="secondary" onClick={() => copyText(url)}><Copy className="h-5 w-5" aria-hidden="true" /> {t('common.copyLink')}</Button>
        </div>
      </section>

      <div className="mx-auto mt-6 max-w-md">
        <section className="rounded-2xl border border-ink-100 bg-white shadow-sm p-6 text-center shadow-sm" aria-labelledby="share-qr">
          <h2 id="share-qr" className="font-brand text-xl font-semibold text-navy-900">{t('share.qrTitle')}</h2>
          <p className="mt-1 text-md text-muted">{t('share.qrHelp')}</p>
          {qr ? <img src={qr} alt={t('share.qrAlt', { url })} className="mx-auto mt-4 h-56 w-56 rounded-sm border border-ink-200" /> : <div className="mx-auto mt-4 h-56 w-56 animate-pulse rounded-sm bg-surface" />}
          {qr && (
            <Button variant="secondary" className="mt-4" asChild>
              <a href={qr} download={`${vendor?.slug ?? 'shop'}-qr.png`}><Download className="h-5 w-5" aria-hidden="true" /> {t('share.qrDownload')}</a>
            </Button>
          )}
        </section>
      </div>
    </>
  )
}
