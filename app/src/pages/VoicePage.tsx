import { useId, useState } from 'react'
import { Check, ChevronDown, Clock, PhoneCall, PhoneMissed, PhoneOff, SkipForward, UserPlus, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/layout/PageHeader'
import { LiveReceptionist } from '@/components/voice/LiveReceptionist'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { inputClass } from '@/components/ui/input'
import { CardSkeleton } from '@/components/shared/LoadingSpinner'
import { useSaveVoiceSettings, useVoiceSettings, useVoiceStats } from '@/hooks/useStats'
import { currentLocale } from '@/i18n'
import { cn } from '@/lib/utils'
import { formatDateShort, timeAgo } from '@/lib/dates'
import { formatMoney } from '@/lib/formatMoney'
import type { VoiceCall, VoiceSettings } from '@/types'

/**
 * AI Receptionist: the AI agent that calls back missed callers.
 * The guest workspace sees how it is set up and every call it made. Every other account sees the plan (199 rupees, 20 minutes).
 * Payment is not open yet, so the Pay button only says it is coming.
 */
export default function VoicePage() {
  const { t } = useTranslation()
  const { data, isLoading } = useVoiceStats()
  const [soon, setSoon] = useState(false)

  return (
    <>
      <PageHeader title={t('autovoice.title')} subtitle={t('autovoice.sub')} />
      {isLoading || !data ? <CardSkeleton rows={3} /> : data.guest ? (
        <>
          <LiveReceptionist />
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: t('autovoice.called'), v: data.called, icon: PhoneCall },
              { label: t('autovoice.pickedUp'), v: data.picked_up, icon: Users },
              { label: t('autovoice.added'), v: data.customers_added, icon: UserPlus },
              { label: t('autovoice.minutes'), v: data.minutes, icon: Clock },
            ].map((s) => (
              <div key={s.label} className="flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-4 shadow-sm sm:block sm:p-5">
                <s.icon className="h-6 w-6 shrink-0 text-blue-600" aria-hidden="true" />
                <div className="min-w-0"><dd className="font-brand text-2xl font-semibold tabular-nums text-navy-900 sm:mt-2">{s.v}</dd>
                <dt className="text-base text-muted sm:mt-1 sm:text-md">{s.label}</dt></div>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-base text-muted">{t('autovoice.sample')}</p>

          <VoiceSettingsCard />

          <CallLog log={data.log} />
        </>
      ) : (
        <section className="mx-auto max-w-lg rounded-md border border-blue-200 bg-blue-50 p-6 text-center sm:p-10" aria-labelledby="voice-plan">
          <span aria-hidden="true" className="mx-auto flex h-16 w-16 items-center justify-center rounded-lg bg-blue-600 text-white"><PhoneCall className="h-8 w-8" /></span>
          <h2 id="voice-plan" className="mt-5 font-brand text-2xl font-semibold text-navy-900">{t('autovoice.planTitle')}</h2>
          <p className="mt-3 font-brand text-2xl font-semibold tabular-nums text-navy-900">{formatMoney(data.plan.price)}</p>
          <p className="mt-1 text-md text-muted">{t('autovoice.planMinutes', { count: data.plan.minutes })}</p>
          <ul className="mx-auto mt-6 max-w-xs space-y-3 text-left text-md text-navy-800">
            {['autovoice.f1', 'autovoice.f2', 'autovoice.f3'].map((k) => (
              <li key={k} className="flex items-start gap-2"><Check className="mt-1 h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" /> {t(k)}</li>
            ))}
          </ul>
          <Button size="lg" className="mx-auto mt-5 sm:mt-8 flex w-full max-w-xs text-lg" onClick={() => setSoon(true)}>{t('autovoice.pay', { amount: formatMoney(data.plan.price) })}</Button>
          <p role="status" className="mt-4 min-h-[28px] font-brand text-lg font-semibold text-blue-700">{soon ? t('autovoice.soon') : ''}</p>
        </section>
      )}
    </>
  )
}

/** Calls where the vendor has something to do: the caller asked again, spoke another language, wants another day, or gave partial details. */
const NEEDS_YOU = ['asked_after', 'other_language', 'other_date', 'needs_review', 'hung_up']
type LogFilter = 'needs' | 'all' | 'added' | 'skipped'

/** The call log, with filters. "All" comes first; the count on "Needs you" shows when something wants an action. */
function CallLog({ log }: { log: VoiceCall[] }) {
  const { t } = useTranslation()
  const match: Record<LogFilter, (c: VoiceCall) => boolean> = {
    needs: (c) => NEEDS_YOU.includes(c.result), all: () => true, added: (c) => c.customer_added, skipped: (c) => c.outcome === 'skipped',
  }
  const counts = (Object.keys(match) as LogFilter[]).reduce((m, k) => ({ ...m, [k]: log.filter(match[k]).length }), {} as Record<LogFilter, number>)
  const [filter, setFilter] = useState<LogFilter>('all')
  const shown = log.filter(match[filter])
  const order: LogFilter[] = ['all', 'needs', 'added', 'skipped']
  return (
    <section className="mt-5 sm:mt-8" aria-labelledby="voice-log">
      <h2 id="voice-log" className="mb-3 font-brand text-xl font-semibold text-navy-900">{t('autovoice.log')}</h2>
      <div role="group" aria-label={t('autovoice.filterLabel')} className="mb-1 flex flex-wrap gap-2">
        {order.map((k) => {
          const on = filter === k
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(k)}
              className={cn('flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-base font-medium sm:gap-2 sm:px-4 sm:text-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600', on ? 'bg-blue-600 text-white shadow-sm' : 'bg-surface text-navy-800 ring-1 ring-ink-200 hover:bg-surface-2')}
            >
              {t(`autovoice.f.${k}`)}
              <span className={cn('min-w-[26px] rounded-xl px-2 py-0.5 text-center text-sm font-semibold', on ? 'bg-white text-blue-700' : 'bg-white text-navy-800 ring-1 ring-ink-200')}>{counts[k]}</span>
            </button>
          )
        })}
      </div>
      {shown.length === 0 ? (
        <p className="mt-3 rounded-md border border-dashed border-ink-300 bg-surface/60 px-4 py-6 text-center text-md text-muted">{t(filter === 'needs' ? 'autovoice.f.emptyNeeds' : 'autovoice.f.empty')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white shadow-sm">
          {shown.map((c) => <CallRow key={c.id} call={c} />)}
        </ul>
      )}
    </section>
  )
}

/** One call in the log: who, what happened in one line, and how it ended. */
function CallRow({ call: c }: { call: VoiceCall }) {
  const { t } = useTranslation()
  const summary = t(`autovoice.sum.${c.result}`, {
    service: c.service ?? t('autovoice.anotherService'),
    date: c.date ? formatDateShort(c.date) : t('autovoice.anotherDay'),
  })
  const tone = {
    picked_up: 'bg-[#D1FAE5] text-[#065F46]', declined: 'bg-[#FEE2E2] text-[#991B1B]', no_answer: 'bg-ink-100 text-ink-700', skipped: 'bg-amber-100 text-amber-800',
  }[c.outcome]
  const Icon = { picked_up: Check, declined: PhoneOff, no_answer: PhoneMissed, skipped: SkipForward }[c.outcome]
  const label = { picked_up: 'autovoice.pickedUp', declined: 'autovoice.declined', no_answer: 'autovoice.noAnswer', skipped: 'autovoice.skipped' }[c.outcome]
  return (
    <li className="flex min-h-[72px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="truncate text-md font-medium text-navy-900">{c.name ?? t('autovoice.noName')}</p>
        <p className="text-md text-navy-800">{summary}</p>
        <p className="text-base text-muted">{[c.service, timeAgo(c.created_at)].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* a customer is only ever added by a call somebody picked up */}
        {c.customer_added && (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-blue-100 px-2.5 py-1 text-sm font-medium text-blue-700">
            <UserPlus className="h-4 w-4" aria-hidden="true" /> {t('autovoice.customerAdded')}
          </span>
        )}
        <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1 text-sm font-medium', tone)}>
          <Icon className="h-4 w-4" aria-hidden="true" /> {t(label)}
          {c.outcome === 'picked_up' && c.seconds > 0 && <span className="tabular-nums">· {t('autovoice.seconds', { count: c.seconds })}</span>}
        </span>
      </div>
    </li>
  )
}

const LANGUAGE_NAMES: Record<string, string> = { en: 'English', hi: 'हिन्दी', ta: 'தமிழ்' }
const hourLabel = (h: number) => new Date(2000, 0, 1, h % 24).toLocaleTimeString(currentLocale(), { hour: 'numeric' })

/** The switches and pickers. Every change is saved on its own, straight away. */
function VoiceSettingsCard() {
  const { t } = useTranslation()
  const { data } = useVoiceSettings()
  const save = useSaveVoiceSettings()
  const [saved, setSaved] = useState(false)
  const [more, setMore] = useState(false)
  const base = useId()
  if (!data) return <div className="mt-5 sm:mt-8"><CardSkeleton rows={4} /></div>
  const s = data.settings
  const set = (patch: Partial<VoiceSettings>) => save.mutate(patch, { onSuccess: () => setSaved(true) })

  const toggle = (k: keyof VoiceSettings & string, hint = true) => (
    <Row key={k} id={`${base}-${k}`} label={t(`autovoice.s.${k}`)} hint={hint ? t(`autovoice.s.${k}Hint`) : undefined}>
      <Switch checked={s[k] === (k === 'mode' ? 'all' : true)} labelledBy={`${base}-${k}-l`} describedBy={hint ? `${base}-${k}-h` : undefined} onChange={(v) => set(k === 'mode' ? { mode: v ? 'all' : 'missed' } : ({ [k]: v } as Partial<VoiceSettings>))} />
    </Row>
  )
  const pick = (k: keyof VoiceSettings & string, children: React.ReactNode) => (
    <Row key={k} id={`${base}-${k}`} label={t(`autovoice.s.${k}`)} hint={t(`autovoice.s.${k}Hint`)}>
      <select
        aria-labelledby={`${base}-${k}-l`}
        aria-describedby={`${base}-${k}-h`}
        value={String(s[k])}
        onChange={(e) => set({ [k]: k === 'language' ? e.target.value : Number(e.target.value) } as Partial<VoiceSettings>)}
        className={cn(inputClass, 'h-11 w-auto min-w-[120px] py-1')}
      >
        {children}
      </select>
    </Row>
  )

  return (
    <section className="mt-5 sm:mt-8" aria-labelledby="voice-settings">
      <h2 id="voice-settings" className="font-brand text-xl font-semibold text-navy-900">{t('autovoice.settings')}</h2>
      <p className="mb-3 text-md text-muted">{t('autovoice.settingsHelp')}</p>
      <p role="status" className="sr-only">{saved ? t('common.saved') : ''}</p>

      {/* the four things most people set once */}
      <div className={cn('rounded-2xl border border-ink-100 bg-white shadow-sm')}>
        <ul className={cn('divide-y divide-ink-100', !s.enabled && '[&>li:not(:first-child)]:opacity-60')}>
          {toggle('enabled')}
          {toggle('mode')}
          {toggle('working_hours_only')}
          {s.working_hours_only && (
            <li className="flex flex-wrap items-center gap-3 bg-surface/60 px-4 py-3">
                <label className="flex items-center gap-2 text-md text-navy-800">{t('autovoice.s.hours_from')}
                  <select value={s.hours_from} onChange={(e) => set({ hours_from: Number(e.target.value) })} className={cn(inputClass, 'h-11 w-auto py-1')}>
                    {Array.from({ length: 24 }, (_, h) => h).filter((h) => h < s.hours_to).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-md text-navy-800">{t('autovoice.s.hours_to')}
                  <select value={s.hours_to} onChange={(e) => set({ hours_to: Number(e.target.value) })} className={cn(inputClass, 'h-11 w-auto py-1')}>
                    {Array.from({ length: 24 }, (_, h) => h + 1).filter((h) => h > s.hours_from).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
                  </select>
                </label>
            </li>
          )}
          {pick('wait_minutes', data.options.wait_minutes.map((m) => <option key={m} value={m}>{m === 0 ? t('autovoice.o.now') : t('autovoice.o.min', { count: m })}</option>))}
        </ul>
      </div>

      <button
        type="button"
        aria-expanded={more}
        aria-controls={`${base}-more`}
        onClick={() => setMore(!more)}
        className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-sm px-2 text-md font-semibold text-blue-700 hover:text-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <ChevronDown className={cn('h-5 w-5 transition-transform duration-150', more && 'rotate-180')} aria-hidden="true" />
        {more ? t('autovoice.less') : t('autovoice.more')}
      </button>

      {more && (
        <div id={`${base}-more`} className="mt-2 space-y-4">
          <Group title={t('autovoice.groupWho')} dim={!s.enabled}>
            {toggle('only_unknown')}
            {toggle('skip_not_interested')}
            {toggle('mobile_only')}
          </Group>
          <Group title={t('autovoice.groupWhen')} dim={!s.enabled}>
            {toggle('no_night')}
            {toggle('skip_sundays')}
          </Group>
          <Group title={t('autovoice.groupHow')} dim={!s.enabled}>
            {pick('retries', data.options.retries.map((n) => <option key={n} value={n}>{n === 0 ? t('autovoice.o.never') : n === 1 ? t('autovoice.o.times1') : t('autovoice.o.times2')}</option>))}
            {toggle('once_a_day')}
            {pick('daily_limit', data.options.daily_limit.map((n) => <option key={n} value={n}>{n}</option>))}
          </Group>
          <Group title={t('autovoice.groupAfter')} dim={!s.enabled}>
            {toggle('auto_add_customer')}
            {pick('language', [<option key="auto" value="auto">{t('autovoice.o.auto')}</option>, ...Object.entries(LANGUAGE_NAMES).map(([code, name]) => <option key={code} value={code}>{name}</option>)])}
          </Group>
        </div>
      )}
    </section>
  )
}

function Group({ title, dim, children }: { title: string; dim: boolean; children: React.ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cn('rounded-2xl border border-ink-100 bg-white shadow-sm', dim && 'opacity-60')}>
      <h3 id={id} className="border-b border-ink-100 px-4 py-3 font-brand text-lg font-semibold text-navy-900">{title}</h3>
      <ul className="divide-y divide-ink-100">{children}</ul>
    </section>
  )
}

function Row({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <li className="flex min-h-[64px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-40">
        <p id={`${id}-l`} className="text-md font-medium text-navy-900">{label}</p>
        {hint && <p id={`${id}-h`} className="text-base text-muted">{hint}</p>}
      </div>
      {children}
    </li>
  )
}
