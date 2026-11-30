import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { SignInLink } from './SignInChoice'
import { PhoneViewButton } from '@/components/shared/PhoneView'
import { LanguageDropdown } from '@/components/shared/LanguageDropdown'
import { cn } from '@/lib/utils'
import logo from '@/assets/tapli-F-horizontal.svg'

export function LandingNav() {
  const { t } = useTranslation()
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  const links = [
    { href: '#how', label: t('landing.nav.how') },
    { href: '#features', label: t('landing.nav.features') },
    { href: '#film', label: t('landing.nav.film') },
  ]
  return (
    <header className={cn('sticky top-0 z-40 transition-all duration-250 ease-tap', scrolled ? 'border-b border-ink-200 bg-white/90 shadow-sm backdrop-blur-md' : 'border-b border-transparent bg-white/0')}>
      <div className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8">
        <a href="#top" aria-label={t('landing.nav.top')} className="flex min-h-[48px] shrink-0 items-center rounded-sm"><img src={logo} alt="tapli" className="h-8 sm:h-9" /></a>
        <nav aria-label={t('landing.nav.sections')} className="hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="flex min-h-[48px] items-center whitespace-nowrap rounded-sm px-4 text-md font-medium text-ink-700 transition-colors hover:bg-surface hover:text-navy-900">{l.label}</a>
          ))}
        </nav>
        <div className="flex items-center gap-2 sm:gap-3">
          <PhoneViewButton className="whitespace-nowrap md:hidden lg:inline-flex" />
          <LanguageDropdown />
          <Button asChild size="lg" className="whitespace-nowrap px-4 sm:px-6">
            <SignInLink>
              <span className="lg:hidden">{t('auth.signIn')}</span>
              <span className="hidden lg:inline">{t('landing.nav.cta')}</span>
            </SignInLink>
          </Button>
        </div>
      </div>
    </header>
  )
}
