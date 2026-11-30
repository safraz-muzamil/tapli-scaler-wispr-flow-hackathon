import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Play } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import { MobileStory, PhoneMock } from './PhoneMock'
import { SignInLink } from './SignInChoice'

const TRADES = ['electrician', 'acMechanic', 'plumber', 'tailor', 'movers', 'driver'] as const

/** "For people who work with their hands": one tidy row. On a phone it sits lower on the page, not in the first screen. */
export function TradesRow({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <div className={className}>
      <p className="mb-3 text-sm font-medium text-muted">{t('landing.hero.tradesTitle')}</p>
      <ul tabIndex={0} aria-label={t('landing.hero.tradesTitle')} className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {TRADES.map((k) => <li key={k} className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-medium text-navy-800 shadow-sm">{t(`landing.trade.${k}`)}</li>)}
      </ul>
    </div>
  )
}

export function Hero() {
  const { t } = useTranslation()
  const { guest, prepareDemo } = useAuth()
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const enterAsGuest = async () => {
    setBusy(true)
    try { await guest(); nav('/') } catch { toast.error(t('errors.couldNotOpenDemo')) } finally { setBusy(false) }
  }
  return (
    <section id="top" className="relative isolate overflow-hidden">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-[780px] bg-surface" />
      <div aria-hidden="true" className="absolute -left-40 top-24 -z-10 h-[420px] w-[420px] rounded-full border-[44px] border-blue-100/80" />
      <div className="mx-auto grid max-w-[1200px] items-center gap-8 px-5 pb-6 pt-6 sm:gap-14 sm:px-8 sm:pb-8 sm:pt-8 lg:grid-cols-[1.08fr_0.92fr] lg:gap-8 lg:pb-10 lg:pt-10">
        <div className="min-w-0">
          <p className="mb-4 hidden sm:mb-6 sm:inline-flex items-center gap-2.5 rounded-full bg-white px-4 py-2 text-sm font-medium text-navy-800 shadow-sm">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-amber-500" /> {t('landing.hero.pill')}
          </p>
          <h1 className="font-brand text-[clamp(1.875rem,3.6vw+0.75rem,3.25rem)] font-semibold leading-[1.15] tracking-tight text-navy-900 text-balance">
            {t('landing.hero.title1')}{' '}
            <span className="text-blue-700">{t('landing.hero.title2')}</span>
          </h1>
          <p className="mt-4 max-w-xl text-md sm:mt-5 sm:text-lg leading-relaxed text-muted">{t('landing.hero.text')}</p>
          <div className="mt-6 flex flex-wrap sm:mt-9 items-center gap-3">
            <Button size="lg" className="w-full sm:w-auto" onClick={enterAsGuest} onPointerEnter={prepareDemo} onFocus={prepareDemo} disabled={busy}>
              {busy ? t('auth.guestOpening') : t('auth.guest')} {!busy && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
            </Button>
            <Button asChild size="lg" variant="secondary" className="hidden w-full sm:inline-flex sm:w-auto">
              <SignInLink>{t('landing.hero.cta')}</SignInLink>
            </Button>
            <a href="#film" className="hidden min-h-[48px] sm:inline-flex items-center gap-2 rounded-full px-3 text-md font-medium text-blue-700 transition-colors hover:text-blue-800">
              <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft"><Play className="h-4 w-4 fill-current" /></span>
              {t('landing.hero.film')}
            </a>
          </div>
          <TradesRow className="mt-6 hidden sm:mt-12 sm:block" />
        </div>
        <div className="hidden lg:block"><PhoneMock className="lg:justify-self-end" /></div>
        <MobileStory className="lg:hidden" />
      </div>
    </section>
  )
}
