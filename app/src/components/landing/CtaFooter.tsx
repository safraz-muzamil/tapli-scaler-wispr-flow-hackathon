import { useState } from 'react'
import { isTrackingOff, setTrackingOff } from '@/lib/analytics'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import { Reveal } from './Reveal'
import { SignInLink } from './SignInChoice'
import whiteLogo from '@/assets/tapli-F-horizontal-white.svg'

export function FinalCta() {
  const { t } = useTranslation()
  const { guest, prepareDemo } = useAuth()
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const enterAsGuest = async () => {
    setBusy(true)
    try { await guest(); nav('/') } catch { toast.error(t('errors.couldNotOpenDemo')) } finally { setBusy(false) }
  }
  return (
    <section className="relative isolate overflow-hidden bg-blue-600 py-10 text-white sm:py-20" aria-labelledby="cta-h">
      <div aria-hidden="true" className="absolute -bottom-40 -right-40 -z-10 h-[460px] w-[460px] rounded-full border-[44px] border-amber-500/90" />
      <div aria-hidden="true" className="absolute -left-32 -top-32 -z-10 h-[340px] w-[340px] rounded-full border-[30px] border-white/10" />
      <Reveal>
        <div className="mx-auto max-w-[820px] px-5 text-center sm:px-8">
          <h2 id="cta-h" className="font-brand text-[clamp(2rem,3.6vw+0.5rem,3.5rem)] font-semibold leading-[1.12] tracking-tight text-balance">{t('landing.cta.title')}</h2>
          <p className="mx-auto mt-5 max-w-xl text-xl text-blue-50">{t('landing.cta.text')}</p>
          <p className="mx-auto mt-2 max-w-xl text-md text-blue-100">{t('landing.cta.try')}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center sm:mt-9 gap-3">
            <Button size="lg" className="w-full bg-white text-navy-900 hover:bg-blue-50 sm:w-auto" onClick={enterAsGuest} onPointerEnter={prepareDemo} onFocus={prepareDemo} disabled={busy}>
              {busy ? t('auth.guestOpening') : t('auth.guest')} {!busy && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
            </Button>
            <Button asChild size="lg" variant="ghost" className="w-full border border-white/70 text-white hover:bg-white/10 hover:text-white sm:w-auto">
              <SignInLink>{t('landing.hero.cta')}</SignInLink>
            </Button>
          </div>
        </div>
      </Reveal>
    </section>
  )
}

export function LandingFooter() {
  const { t } = useTranslation()
  const [off, setOff] = useState(isTrackingOff())
  const links = [['#how', t('landing.nav.how')], ['#features', t('landing.nav.features')], ['#film', t('landing.nav.film')]]
  return (
    <footer className="bg-navy-900 py-8 text-blue-100 sm:py-12">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-5 sm:px-8 md:flex-row md:items-center md:justify-between">
        <div>
          <img src={whiteLogo} alt="tapli" className="h-9" />
          <p className="mt-3 max-w-xs text-base">{t('landing.footer.tag')}</p>
        </div>
        <nav aria-label={t('landing.footer.nav')} className="hidden flex-wrap items-center gap-x-2 gap-y-1 text-lg sm:flex">
          {links.map(([h, l]) => (
            <a key={h} href={h} className="flex min-h-[48px] items-center rounded-sm px-3 transition-colors hover:text-white">{l}</a>
          ))}
          <SignInLink className="flex min-h-[48px] items-center rounded-sm px-3 font-medium text-white underline-offset-4 hover:underline">{t('landing.nav.cta')}</SignInLink>
        </nav>
      </div>
      <div className="mx-auto mt-4 max-w-[1200px] border-t border-white/10 px-5 pt-6 text-base sm:px-8">
        <p className="max-w-3xl text-blue-100">
          {t('landing.privacy.text')}{' '}
          <button type="button" onClick={() => { setTrackingOff(!off); setOff(!off) }} className="inline-flex min-h-[44px] items-center rounded-sm font-medium text-white underline underline-offset-4 hover:text-blue-50">
            {off ? t('landing.privacy.turnOn') : t('landing.privacy.turnOff')}
          </button>
        </p>
      </div>
    </footer>
  )
}
