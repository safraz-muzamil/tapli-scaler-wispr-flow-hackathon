import { useTranslation } from 'react-i18next'
import { Reveal, SectionHeading } from './Reveal'

export function FilmSection() {
  const { t } = useTranslation()
  return (
    <section id="film" className="relative scroll-mt-20 overflow-hidden bg-navy-900 py-10 sm:py-20" aria-labelledby="film-h">
      <div aria-hidden="true" className="absolute -right-32 -top-32 h-[420px] w-[420px] rounded-full border-[40px] border-blue-800/60" />
      <div aria-hidden="true" className="absolute -bottom-40 -left-24 h-[360px] w-[360px] rounded-full border-[34px] border-amber-500/25" />
      <div className="relative mx-auto max-w-[1040px] px-5 sm:px-8">
        <Reveal>
          <SectionHeading invert eyebrow={t('landing.film.eyebrow')} titleId="film-h" title={t('landing.film.title')}>{t('landing.film.sub')}</SectionHeading>
        </Reveal>
        <Reveal delay={120} className="mt-6 sm:mt-12">
          <div className="overflow-hidden rounded-lg bg-black shadow-lg ring-1 ring-white/10">
            <video controls playsInline preload="none" poster="/video/tapli-intro-poster.jpg" aria-label={t('landing.film.label')} className="aspect-video h-auto w-full bg-navy-900">
              <source src="/video/tapli-intro.mp4" type="video/mp4" />
              {t('landing.film.fallback')} <a href="/video/tapli-intro.mp4" className="underline">{t('landing.film.download')}</a>
            </video>
          </div>
          <p className="mt-3 text-center text-base text-blue-100">{t('landing.film.oldNote')}</p>
          <details className="group mt-5 rounded-md bg-white/5 text-blue-50 ring-1 ring-white/10">
            <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-lg font-medium marker:hidden">
              {t('landing.film.voiceover')}
              <span aria-hidden="true" className="text-2xl leading-none transition-transform duration-250 ease-tap group-open:rotate-45">+</span>
            </summary>
            <div className="px-5 pb-5">
              <p className="mb-3 text-base text-blue-100">{t('landing.film.voiceNote')}</p>
              <ol className="space-y-3 text-lg leading-relaxed text-blue-50">
                {Array.from({ length: 10 }, (_, i) => <li key={i}>{t(`landing.film.l${i + 1}`)}</li>)}
              </ol>
            </div>
          </details>
        </Reveal>
      </div>
    </section>
  )
}
