import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { VoiceInput, VoiceTextarea } from '@/components/ui/voice'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PublicFooter, PublicHeader, PublicPage } from '@/components/shared/PublicShell'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { api, qs } from '@/lib/api'
import { errorText } from '@/lib/apiError'
import { todayISO } from '@/lib/dates'
import { normalizePhone } from '@/lib/formatPhone'
import type { PublicVendor } from '@/types'

type Errors = Partial<Record<'name' | 'phone' | 'service', string>>

/** The customer's Book Now page. Opens straight from a link, in the customer's own language. */
export default function BookNowPage() {
  const { t } = useTranslation()
  const { slug = '' } = useParams()
  const [sp] = useSearchParams()
  const { data: vendor, isLoading, error } = useQuery({ queryKey: ['public-vendor', slug], queryFn: () => api.get<PublicVendor>(`/public/vendor/${slug}`), retry: false })

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [service, setService] = useState('')
  const [date, setDate] = useState('')
  const [details, setDetails] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const started = useRef(false)
  const opened = useRef(false)

  useEffect(() => {
    if (!vendor || opened.current) return
    opened.current = true
    api.post('/lead-machine/track', { vendor_slug: slug, event: 'page_open', utm_source: sp.get('utm_source') ?? undefined, referrer: document.referrer || undefined }).catch(() => {})
  }, [vendor, slug, sp])

  const onStart = () => {
    if (started.current) return
    started.current = true
    api.post('/lead-machine/track', { vendor_slug: slug, event: 'form_start', utm_source: sp.get('utm_source') ?? undefined }).catch(() => {})
  }

  if (isLoading) return <PublicPage><LoadingSpinner className="py-40" /></PublicPage>
  if (error || !vendor) return (
    <PublicPage><main id="main" className="mx-auto max-w-md px-6 py-32 text-center"><h1 className="font-brand text-2xl font-semibold">{t('public.pageNotFound')}</h1><p className="mt-2 text-md text-muted">{t('public.pageNotFoundText')}</p></main><PublicFooter /></PublicPage>
  )

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const err: Errors = {}
    if (name.trim().length < 2) err.name = t('validation.name')
    if (!normalizePhone(phone)) err.phone = t('validation.phone')
    if (!service) err.service = t('validation.work')
    setErrors(err)
    if (Object.keys(err).length) return
    setBusy(true)
    try {
      const utm = { utm_source: sp.get('utm_source'), utm_medium: sp.get('utm_medium'), utm_campaign: sp.get('utm_campaign') }
      await api.post(`/public/enquiry/${slug}${qs(utm)}`, { name, phone, service, preferred_date: date || undefined, details: details || undefined })
      setDone(true)
    } catch (e2) {
      setErrors({ phone: errorText(e2) })
    } finally { setBusy(false) }
  }

  return (
    <PublicPage>
      <PublicHeader name={vendor.business_name} color={vendor.brand_color} logoUrl={vendor.logo_url} subtitle={t('public.bookSub')} showLanguage />
      <main id="main" className="mx-auto max-w-xl px-6 pb-4">
        <div className="-mt-4 rounded-md border border-ink-200 bg-white p-7 shadow">
          {done ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center" role="status">
              <CheckCircle2 className="h-14 w-14 text-success" aria-hidden="true" />
              <h2 className="font-brand text-2xl font-semibold text-navy-900">{t('public.thanks')}</h2>
              <p className="text-lg text-muted">{t('public.thanksText', { name: vendor.business_name })}</p>
              <Button variant="secondary" onClick={() => { setDone(false); setName(''); setPhone(''); setService(''); setDate(''); setDetails('') }}>{t('public.sendAnother')}</Button>
            </div>
          ) : (
            <>
              {vendor.welcome_message && <p className="mb-6 text-lg text-navy-800">{vendor.welcome_message}</p>}
              <form onSubmit={submit} className="grid gap-5" noValidate onFocusCapture={onStart}>
                <Field label={t('public.yourName')} required error={errors.name}><VoiceInput value={name} onValueChange={setName} placeholder={t('public.yourNamePh')} autoComplete="name" aria-invalid={!!errors.name} /></Field>
                <Field label={t('public.whatsapp')} required error={errors.phone}>
                  <div className="flex">
                    <span className="flex items-center rounded-l-sm border border-r-0 border-ink-200 bg-surface-2 px-3 text-md text-navy-800">+91</span>
                    <Input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, '').slice(0, 11))} inputMode="tel" autoComplete="tel-national" placeholder="98450 12345" className="rounded-l-none" aria-invalid={!!errors.phone} />
                  </div>
                </Field>
                <Field label={t('public.work')} required error={errors.service}>
                  <Select value={service} onValueChange={setService}>
                    <SelectTrigger aria-invalid={!!errors.service}><SelectValue placeholder={t('public.pickWork')} /></SelectTrigger>
                    <SelectContent>{vendor.services.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label={t('public.day')}><Input type="date" min={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
                <Field label={t('public.details')}>
                  <VoiceTextarea value={details} onValueChange={setDetails} maxLength={300} placeholder={t('public.detailsPh')} />
                </Field>
                <Button type="submit" size="lg" disabled={busy} className="w-full">{busy ? t('public.sending') : t('public.book')}</Button>
              </form>
            </>
          )}
        </div>
      </main>
      <PublicFooter />
    </PublicPage>
  )
}
