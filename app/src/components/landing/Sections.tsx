import { BellRing, CalendarCheck2, ClipboardList, FileText, Inbox, Languages, Mic, PhoneCall, PhoneIncoming, QrCode, IndianRupee, Repeat, Send, TrendingUp, Wallet, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Reveal, SectionHeading } from './Reveal'
import { SAMPLE_MESSAGES } from './sampleMessages'
import { TradesRow } from './Hero'

// ------------------------------------------------------------------------------------------ the three promises
const PROMISES: { icon: LucideIcon; key: string }[] = [
  { icon: PhoneIncoming, key: 'c1' },
  { icon: BellRing, key: 'c2' },
  { icon: Wallet, key: 'c3' },
]
export function Promises() {
  const { t } = useTranslation()
  return (
    <section className="bg-surface pb-8 pt-2 sm:pb-20 sm:pt-8" aria-labelledby="promises-h">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <Reveal>
          <SectionHeading eyebrow={t('landing.promises.eyebrow')} titleId="promises-h" title={t('landing.promises.title')}>{t('landing.promises.sub')}</SectionHeading>
        </Reveal>
        <ul className="mt-6 grid gap-3 sm:mt-14 sm:gap-5 md:grid-cols-3">
          {PROMISES.map((p, i) => (
            <li key={p.key}>
              <Reveal delay={i * 90} className="h-full">
                <div className="flex h-full gap-4 rounded-2xl bg-white p-5 shadow-sm sm:block sm:p-7 transition-all duration-250 ease-tap hover:-translate-y-1 hover:shadow">
                  <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-blue-700 sm:h-14 sm:w-14"><p.icon className="h-6 w-6 sm:h-7 sm:w-7" /></span>
                  <div className="min-w-0"><h3 className="font-brand text-xl font-semibold text-navy-900 sm:mt-5 sm:text-2xl">{t(`landing.promises.${p.key}Title`)}</h3>
                  <p className="mt-1 text-md leading-snug text-muted sm:mt-2 sm:text-lg sm:leading-relaxed">{t(`landing.promises.${p.key}Text`)}</p></div>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
        <TradesRow className="mt-6 sm:hidden" />
      </div>
    </section>
  )
}

// ------------------------------------------------------------------------------------------ Ask Tapli
// Two real examples: open something by voice, and add a walk-in (which asks for the phone number, so the example says so).
export function AskSection() {
  const { t } = useTranslation()
  const examples = [{ say: 'say1', reply: 'reply1', note: null }, { say: 'say2', reply: 'reply2', note: 'note2' }] as const
  return (
    <section id="ask" className="scroll-mt-20 bg-surface pb-10 pt-2 sm:pb-20 sm:pt-8" aria-labelledby="ask-h">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <Reveal>
          <SectionHeading eyebrow={t('landing.ask.eyebrow')} titleId="ask-h" title={t('landing.ask.title')}>{t('landing.ask.sub')}</SectionHeading>
        </Reveal>
        <ul className="mx-auto mt-6 grid max-w-[900px] gap-4 sm:mt-12 sm:gap-6 md:grid-cols-2">
          {examples.map((e, i) => (
            <li key={e.say}>
              <Reveal delay={i * 100} className="h-full">
                <div className="flex h-full flex-col rounded-2xl border border-ink-100 bg-white p-5 shadow-sm sm:p-6">
                  <p className="flex items-center gap-2 text-sm font-medium text-muted"><Mic className="h-5 w-5 text-blue-700" aria-hidden="true" />{t('landing.ask.you')}</p>
                  <p className="mt-2 self-start rounded-2xl rounded-tl-md bg-blue-600 px-4 py-3 text-md font-medium text-white sm:text-lg">{t(`landing.ask.${e.say}`)}</p>
                  <p className="mt-4 text-sm font-medium text-muted">{t('landing.ask.tapli')}</p>
                  <p className="mt-2 self-start rounded-2xl rounded-tl-md bg-surface-2 px-4 py-3 text-md text-navy-900 sm:text-lg">{t(`landing.ask.${e.reply}`)}</p>
                  {e.note && <p className="mt-auto pt-4 text-sm text-muted">{t(`landing.ask.${e.note}`)}</p>}
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------------------------------ how it works
const STEPS: { icon: LucideIcon; key: string }[] = [
  { icon: PhoneIncoming, key: 's1' },
  { icon: FileText, key: 's2' },
  { icon: ClipboardList, key: 's3' },
  { icon: Wallet, key: 's4' },
  { icon: Repeat, key: 's5' },
]
export function HowItWorks() {
  const { t } = useTranslation()
  return (
    <section id="how" className="scroll-mt-20 bg-white py-10 sm:py-20" aria-labelledby="how-h">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <Reveal>
          <SectionHeading eyebrow={t('landing.how.eyebrow')} titleId="how-h" title={t('landing.how.title')}>{t('landing.how.sub')}</SectionHeading>
        </Reveal>
        <ol className="scrollbar-none relative -mx-5 mt-4 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 pt-8 sm:mx-0 sm:mt-16 sm:grid sm:snap-none sm:gap-6 sm:overflow-visible sm:px-0 sm:pb-0 sm:pt-0 lg:grid-cols-5" tabIndex={0} aria-label={t('landing.how.title')}>
          <div aria-hidden="true" className="absolute left-[10%] right-[10%] top-6 hidden h-0.5 bg-gradient-to-r from-blue-200 via-blue-400 to-blue-600 lg:block" />
          {STEPS.map((s, i) => (
            <li key={s.key} className="relative w-[72%] shrink-0 snap-start sm:w-auto sm:shrink">
              <Reveal delay={i * 110} className="h-full max-sm:!translate-y-0 max-sm:!opacity-100">
                <div className="flex h-full flex-col rounded-2xl bg-surface p-5 sm:p-6">
                  <span className="relative z-10 -mt-9 mb-3 flex h-10 w-10 sm:-mt-12 sm:mb-5 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-blue-600 font-brand text-xl font-semibold text-white ring-8 ring-white">
                    <span aria-hidden="true">{i + 1}</span><span className="sr-only">{t('landing.how.step', { n: i + 1 })}</span>
                  </span>
                  <s.icon className="hidden h-8 w-8 text-blue-700 sm:block" aria-hidden="true" />
                  <h3 className="font-brand text-xl font-semibold leading-snug text-navy-900 sm:mt-4">{t(`landing.how.${s.key}Title`)}</h3>
                  <p className="mt-1 text-md leading-snug text-muted sm:mt-2 sm:text-lg sm:leading-relaxed">{t(`landing.how.${s.key}Text`)}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------------------------------ features
// Ten things in three groups, so the page reads as three ideas instead of one long list.
const FEATURE_GROUPS: { key: string; items: { icon: LucideIcon; key: string }[] }[] = [
  { key: 'g1', items: [{ icon: Inbox, key: 'f1' }, { icon: PhoneCall, key: 'f7' }, { icon: Repeat, key: 'f10' }, { icon: QrCode, key: 'f5' }] },
  { key: 'g2', items: [{ icon: Send, key: 'f2' }, { icon: ClipboardList, key: 'f3' }, { icon: TrendingUp, key: 'f6' }] },
  { key: 'g3', items: [{ icon: CalendarCheck2, key: 'f4' }, { icon: Languages, key: 'f8' }, { icon: Mic, key: 'f9' }] },
]
export function Features() {
  const { t } = useTranslation()
  return (
    <section id="features" className="scroll-mt-20 bg-surface py-10 sm:py-20" aria-labelledby="features-h">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <Reveal>
          <SectionHeading eyebrow={t('landing.features.eyebrow')} titleId="features-h" title={t('landing.features.title')}>{t('landing.features.sub')}</SectionHeading>
        </Reveal>
        <div className="scrollbar-none -mx-5 mt-6 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 sm:mx-0 sm:mt-14 sm:grid sm:snap-none sm:gap-6 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3" tabIndex={0} aria-label={t('landing.features.title')}>
          {FEATURE_GROUPS.map((g, i) => (
            <Reveal key={g.key} delay={i * 100} className="h-auto w-[82vw] max-w-[340px] shrink-0 snap-start max-sm:!translate-y-0 max-sm:!opacity-100 sm:h-full sm:w-auto sm:max-w-none sm:shrink">
              <section aria-labelledby={`features-${g.key}`} className="h-full min-w-0 rounded-2xl bg-white p-5 shadow-sm sm:p-7">
                <h3 id={`features-${g.key}`} className="break-words font-brand text-xl font-semibold text-navy-900 sm:text-2xl">{t(`landing.features.${g.key}`)}</h3>
                <span aria-hidden="true" className="mt-3 block h-1 w-10 rounded-full bg-amber-500" />
                <ul className="mt-2 divide-y divide-ink-100 sm:mt-4">
                  {g.items.map((f) => (
                    <li key={f.key} className="flex items-start gap-3 py-3 last:pb-0 sm:gap-4 sm:py-4">
                      <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-blue-700"><f.icon className="h-6 w-6" /></span>
                      <div className="min-w-0">
                        <p className="font-brand text-lg font-semibold leading-snug text-navy-900">{t(`landing.features.${f.key}Title`)}</p>
                        <p className="mt-0.5 text-md leading-snug text-muted sm:leading-relaxed">{t(`landing.features.${f.key}Text`)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------------------------------ WhatsApp-native
export function WhatsAppSection() {
  const { t } = useTranslation()
  const messages = [
    { label: t('leads.sendPrice'), text: SAMPLE_MESSAGES.price },
    { label: t('orders.sendReminder'), text: SAMPLE_MESSAGES.reminder },
    { label: t('landing.wa.done'), text: SAMPLE_MESSAGES.done },
  ]
  return (
    <section className="hidden bg-white py-10 sm:block sm:py-20" aria-labelledby="wa-h">
      <div className="mx-auto grid max-w-[1200px] items-center gap-6 px-5 sm:gap-14 sm:px-8 lg:grid-cols-[0.95fr_1.05fr]">
        <Reveal>
          <SectionHeading align="left" eyebrow={t('landing.wa.eyebrow')} titleId="wa-h" title={t('landing.wa.title')}>{t('landing.wa.text')}</SectionHeading>
          <ul className="mt-4 space-y-2 text-md text-navy-800 sm:mt-8 sm:space-y-4 sm:text-lg">
            {['b1', 'b2', 'b3'].map((k) => (
              <li key={k} className="flex gap-3"><span aria-hidden="true" className="mt-2.5 h-2.5 w-2.5 shrink-0 rounded-full bg-blue-600" />{t(`landing.wa.${k}`)}</li>
            ))}
          </ul>
        </Reveal>
        <div className="space-y-4">
          {messages.map((m, i) => (
            <Reveal key={m.label} delay={i * 120} className={i > 0 ? 'hidden sm:block' : undefined}>
              <div className={`max-w-[560px] rounded-2xl bg-surface p-5 ${i === 1 ? 'lg:ml-10' : i === 2 ? 'lg:ml-20' : ''}`}>
                <p className="mb-2 flex items-center gap-2 text-base font-semibold text-blue-700"><IndianRupee className="h-5 w-5" aria-hidden="true" />{m.label}</p>
                <p className="text-lg leading-relaxed text-navy-900">{m.text}</p>
              </div>
            </Reveal>
          ))}
          <p className="pl-1 text-sm text-muted">{t('landing.wa.example')}</p>
        </div>
      </div>
    </section>
  )
}
