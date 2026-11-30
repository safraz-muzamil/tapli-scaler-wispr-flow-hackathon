import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { LandingNav } from '@/components/landing/LandingNav'
import { Hero } from '@/components/landing/Hero'
import { AskSection, Features, HowItWorks, Promises, WhatsAppSection } from '@/components/landing/Sections'
import { FilmSection } from '@/components/landing/FilmSection'
import { FinalCta, LandingFooter } from '@/components/landing/CtaFooter'
import { SignInChoice } from '@/components/landing/SignInChoice'

/** Public front door at "/" for visitors who are not signed in. */
export default function LandingPage() {
  const { t } = useTranslation()
  useEffect(() => {
    const prev = document.title
    document.title = t('landing.docTitle')
    document.documentElement.classList.add('landing-scroll')
    return () => { document.title = prev; document.documentElement.classList.remove('landing-scroll') }
  }, [t])
  return (
    <div className="min-h-screen bg-surface font-brand text-navy-900">
      <a href="#how" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-white focus:px-4 focus:py-3 focus:text-navy-900 focus:shadow">{t('landing.skip')}</a>
      <LandingNav />
      <main id="main">
        <Hero />
        <Promises />
        <AskSection />
        <HowItWorks />
        <Features />
        <FilmSection />
        <WhatsAppSection />
        <FinalCta />
      </main>
      <LandingFooter />
      <SignInChoice />
    </div>
  )
}
